// A permission prompt's buttons: up until it is allowed, denied or dismissed, whatever other scripts do
// beside it, and never again once answered. The hook keeps the prompts waiting (claude/perms.js) and
// herdr-signals says which one is on screen (herdr-signals/perms.js).
import { host, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseEvent } from "../scripts/merge-config.js";
import { callKey, callSeen, permDone, permUp } from "../claude/perms.js";
import { permFiles, permStep, promptsWait, saysPrompt } from "../herdr/mods/herdr-signals/perms.js";
import { permOnScreen, saysPrompt as railSays } from "../herdr/mods/kit-rail/answer.js";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = join(ROOT, "claude", "name-hook.mjs");
const TOOL_END = join(ROOT, "claude", "tool-end.sh");

function rig() {
  const home = mkdtempSync(join(tmpdir(), "kit-perm-"));
  const transcript = join(home, "t.jsonl");
  writeFileSync(transcript, "");
  const env = { ...process.env, HOME: home, HC_TERMINAL_ID: "t1" };
  delete env.CLAUDE_JOB_DIR;
  delete env.CLAUDE_CODE_SESSION_KIND;
  const input = (hook_event_name, extra) => JSON.stringify({ session_id: "s1", transcript_path: transcript, hook_event_name, ...extra });
  const hook = (event, extra = {}) => {
    const r = spawnSync("node", [HOOK], { env, encoding: "utf8", input: input(event, extra) });
    assert.equal(r.status, 0, r.stderr);
  };
  // A tool's end goes through the guard Claude Code runs, as installed.
  const end = (command, id, { event = "PostToolUse", tool_name = "Bash", ...more } = {}) => {
    const r = spawnSync("sh", [TOOL_END], { env, encoding: "utf8", input: input(event, { tool_name, tool_input: { command }, tool_use_id: id, ...more }) });
    assert.equal(r.status, 0, r.stderr);
  };
  const read = () => JSON.parse(readFileSync(join(home, ".config", "herdr-kit", "names", "t1.json"), "utf8"));
  const tool = (command, id, more = {}) => hook("PreToolUse", { tool_name: "Bash", tool_input: { command }, tool_use_id: id, ...more });
  const asks = (command, more = {}) => hook("PermissionRequest", { tool_name: "Bash", tool_input: { command }, ...more });
  hook("UserPromptSubmit", { prompt: "go" });
  return { home, env, hook, end, read, tool, asks };
}
const detail = (f) => f.perm?.detail ?? null;

test("a permission prompt keeps its command and its words while other scripts run tools", () => {
  const h = rig();
  h.tool("touch x", "b1");
  h.asks("touch x");
  h.tool("echo tick", "b2");
  h.hook("PreToolUse", { tool_name: "REPL", tool_input: { code: "1", description: "Another script" }, tool_use_id: "r1" });
  h.end("echo tick", "b2");
  h.end("false", "b3", { event: "PostToolUseFailure" });
  const f = h.read();
  assert.deepEqual(f.perm, { tool: "Bash", detail: "touch x" });
  assert.equal(f.ask.text, "Bash: touch x");
});

test("an allowed one goes when its own tool ends, well or badly, and never shows again", () => {
  for (const event of ["PostToolUse", "PostToolUseFailure"]) {
    const h = rig();
    h.tool("touch x", "b1");
    h.asks("touch x");
    h.end("touch x", "b1", { event });
    assert.deepEqual([h.read().perm, h.read().ask], [null, null], event);
    h.tool("ls", "b2");
    assert.equal(h.read().perm, null);
  }
});

test("two scripts' prompts wait their turn: the first stays, then the second shows", () => {
  const h = rig();
  h.tool("touch x", "b1");
  h.asks("touch x");
  h.tool("touch y", "b2");
  h.asks("touch y");
  assert.equal(detail(h.read()), "touch x");
  h.end("touch x", "b1");
  assert.equal(detail(h.read()), "touch y");
  assert.equal(h.read().ask.text, "Bash: touch y");
  h.end("touch y", "b2");
  assert.equal(detail(h.read()), null);
});

test("a dismissed prompt, a new prompt from the user and the turn's end each clear every one", () => {
  for (const [event, extra] of [["Interrupt", { source: "user", reason: "permission_denied" }], ["UserPromptSubmit", { prompt: "never mind" }], ["Stop", { last_assistant_message: "Done." }]]) {
    const h = rig();
    h.tool("touch x", "b1");
    h.asks("touch x");
    h.asks("touch y");
    h.hook(event, extra);
    assert.deepEqual([h.read().perm, h.read().perms, h.read().ask], [null, [], null], event);
  }
});

test("a subagent's prompt ends with the subagent's tool, by what it ran", () => {
  const h = rig();
  h.tool("touch s", "s1", { agent_id: "sub" });
  h.asks("touch s", { agent_id: "sub" });
  h.end("ls", "s2", { agent_id: "sub" });
  assert.equal(detail(h.read()), "touch s");
  h.end("touch s", "s1", { agent_id: "sub" });
  assert.equal(detail(h.read()), null);
});

test("a tool's end starts the name hook only while a permission prompt is waiting", () => {
  const h = rig();
  // A node that only says it was started.
  const bin = join(h.home, "bin");
  const ran = join(h.home, "ran");
  mkdirSync(bin);
  writeFileSync(join(bin, "node"), `#!/bin/sh\necho x >> "${ran}"\n`);
  chmodSync(join(bin, "node"), 0o755);
  const end = () => spawnSync("sh", [TOOL_END], { env: { ...h.env, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8", input: "{}" });
  assert.equal(end().status, 0);
  assert.equal(existsSync(ran), false, "nothing waits: no node");
  h.asks("touch x");
  end();
  assert.equal(existsSync(ran), true, "a prompt waits: the hook runs");
  h.hook("Stop", { last_assistant_message: "Done." });
  assert.deepEqual(readdirSync(join(h.home, ".config", "herdr-kit", "perm")), [], "the mark goes with the prompt");
  // Outside Herdr it does nothing at all.
  const env = { ...h.env };
  delete env.HC_TERMINAL_ID;
  assert.equal(spawnSync("sh", [TOOL_END], { env, input: "{}" }).status, 0);
});

test("install and the plugin run the guard, not the hook, at every tool's end, in the background", () => {
  const sh = readFileSync(join(ROOT, "install.sh"), "utf8");
  const events = sh.match(/^TOOL_END_EVENTS=(.+)$/m)[1].split(",").map(parseEvent);
  assert.deepEqual(events.map((e) => [e.ev, e.async, e.timeout, e.matcher]), [["PostToolUse", true, 5, null], ["PostToolUseFailure", true, 5, null]]);
  const { hooks } = JSON.parse(readFileSync(join(ROOT, "hooks/hooks.json"), "utf8"));
  const guard = { hooks: [{ type: "command", command: 'sh "${CLAUDE_PLUGIN_ROOT}/claude/tool-end.sh"', async: true, timeout: 5 }] };
  assert.deepEqual(hooks.PostToolUse.at(-1), guard);
  assert.deepEqual(hooks.PostToolUseFailure, [guard]);
});

test("perms.js: a prompt takes the id of its own call, whichever event lands first", () => {
  const key = callKey("Bash", { command: "ls" });
  const p = (at) => ({ id: null, key, at, perm: { tool: "Bash", detail: "ls" }, ask: null });
  let s = callSeen([], [], { id: "a", key, at: 1 });
  s = permUp(s.calls, s.perms, p(2));
  assert.equal(s.perms[0].id, "a");
  assert.deepEqual(s.calls, []);
  // The request first, then its PreToolUse.
  s = callSeen([], [p(2)], { id: "b", key, at: 3 });
  assert.equal(s.perms[0].id, "b");
  // The same command run again long after is another call.
  s = callSeen([], [p(2)], { id: "c", key, at: 60_000 });
  assert.equal(s.perms[0].id, null);
  assert.deepEqual(permDone([{ ...p(2), id: "a" }], "z", key).length, 1, "another call of the same command");
  assert.deepEqual(permDone([p(2)], "z", key), [], "its id never came");
});

// ---- Which one is on screen ----

const P = (n, at) => ({ id: n, key: n, at, perm: { tool: "Bash", detail: n }, ask: { text: `Bash: ${n}`, at } });
const agent = (status, since) => [{ address: "t1", status, since }];
const file = (...perms) => ({ t1: { perms, perm: perms[0]?.perm ?? null, ask: perms[0]?.ask ?? null, menu: null } });
/** Plays polls: [status, since, perms]; the detail each one shows. */
function play(steps, state = {}) {
  return steps.map(([status, since, ...perms]) => {
    const files = file(...perms);
    const r = permStep(state, agent(status, since), files, 100_000);
    state = r.state;
    return permFiles(files, r.shown).t1.perm?.detail ?? null;
  });
}

test("the prompt on screen shows for as long as the agent stays blocked on it", () => {
  assert.deepEqual(play([["blocked", 1000, P("x", 1100)], ["blocked", 1000, P("x", 1100)]]), ["x", "x"]);
});

test("one answered in the terminal goes at once, and isn't offered at the next, unrelated prompt", () => {
  const x = P("x", 1100);
  assert.deepEqual(play([["blocked", 1000, x], ["working", 5000, x], ["blocked", 6000, x]]), ["x", null, null]);
  // Answered and blocked again between two polls.
  assert.deepEqual(play([["blocked", 1000, x], ["blocked", 6000, x]]), ["x", null]);
  assert.equal(permFiles(file(x), permStep({}, agent("working", 5000), file(x), 9e4).shown).t1.ask, null, "nor its words");
});

test("a denial with a reason sends no event: the next prompt is the one shown", () => {
  const x = P("x", 1100), y = P("y", 6100);
  assert.deepEqual(play([["blocked", 1000, x], ["blocked", 6000, x, y]]), ["x", "y"]);
});

test("one that waited behind another shows when its turn comes, though it was asked earlier", () => {
  const x = P("x", 1100), y = P("y", 1500);
  assert.deepEqual(play([["blocked", 1000, x, y], ["blocked", 9000, x, y]]), ["x", "y"]);
  assert.deepEqual(play([["blocked", 1000, x, y], ["blocked", 1000, y]]), ["x", "y"], "with no change of state between");
});

test("two asked within moments: the one already answered never shows, and two queued together show the first", () => {
  const first = P("first", 10_000), second = P("second", 12_500);
  // Denied with a reason, or allowed and still running: still listed, but the block began with the second.
  assert.deepEqual(play([["blocked", 12_500, first, second]]), ["second"]);
  assert.deepEqual(play([["blocked", 12_300, first, second], ["blocked", 12_300, first]]), ["second", null], "nor once the second is answered");
  assert.equal(play([["blocked", 12_500, first], ["blocked", 12_500, first, second]])[1], "second", "its file landed a poll later");
  // Subagents asking together: Herdr's time is the first one's, a little early or late.
  for (const since of [9_900, 10_000, 10_600]) {
    assert.deepEqual(play([["blocked", since, first, P("other", 10_300)], ["blocked", 20_000, first, P("other", 10_300)]]), ["first", "other"], String(since));
  }
  assert.deepEqual(play([["blocked", 10_100, first, second], ["blocked", 20_000, first, second]]), ["first", "second"], "seconds apart, behind the first");
});

test("one whose turn came isn't taken for answered when another is asked right after", () => {
  const x = P("x", 1100), y = P("y", 7000), z = P("z", 9100);
  assert.deepEqual(play([["blocked", 1000, x, y], ["blocked", 9000, x, y], ["blocked", 9000, y, z]]), ["x", "y", "y"]);
});

test("Herdr's own words pick the prompt on screen when they name one that waits", () => {
  const first = P("first", 10_000), second = P("second", 10_400);
  const see = (state, msg, ...perms) => { const r = permStep(state, agent("blocked", 10_000), file(...perms), 1e5, { t1: msg }); return [r.state, r.shown.t1?.id ?? null]; };
  assert.equal(see({}, "approve Bash: second", first, second)[1], "second");
  assert.equal(see({}, "approve Bash: first", first, second)[1], "first");
  assert.equal(see({}, "approve Bash", first, second)[1], "first", "names both");
  assert.equal(see({}, "approval", first, second)[1], "first", "names none");
  assert.equal(see({}, "approve Write: z", first, second)[1], "first", "names one the hook hasn't listed");
  // The first is allowed and still running, with no change of state between.
  const [s1, on] = see({}, "approve Bash: first", first, second);
  assert.equal(on, "first");
  const [s2, next] = see(s1, "approve Bash: second", first, second);
  assert.equal(next, "second");
  assert.equal(see(s2, "approve Bash: second", first, second)[1], "second");
  assert.equal(saysPrompt.toString(), railSays.toString(), "perms.js's saysPrompt is a copy of kit-rail/answer.js's");
});

test("herdr-signals asks Herdr for its words only for an agent with two prompts listed", () => {
  const x = P("x", 1100), y = P("y", 1500);
  assert.deepEqual(promptsWait(agent("blocked", 1000), file(x, y)), ["t1"]);
  for (const [status, files] of [["working", file(x, y)], ["blocked", file(x)], ["blocked", {}]]) assert.deepEqual(promptsWait(agent(status, 1000), files), []);
  resetHost();
  host.terminals = [{ address: "t1", status: "blocked", report: { state: "blocked", kind: "permission", msg: "approve Bash: x" } }, { address: "t2", report: null }, null];
  const words = (list) => Signals.prototype.promptWords.call({}, list);
  assert.deepEqual(words(["t1"]), { t1: "approve Bash: x" });
  assert.deepEqual(words(["t2"]), { t2: null });
  host.terminals = null;
  assert.deepEqual([words([]), words(["t1"])], [{}, {}], "no list: the times decide");
});

test("one that waited behind a question shows once the question is answered", () => {
  const x = P("x", 1500);
  const up = { t1: { ...file(x).t1, menu: { questions: [] } } };
  const a = permStep({}, agent("blocked", 1000), up, 1e5);
  assert.equal(permFiles(up, a.shown).t1.menu, up.t1.menu);
  assert.deepEqual(play([["blocked", 9000, x]], a.state), ["x"]);
});

test("an old prompt never seen on screen isn't taken for the one there now, at any poll", () => {
  const x = P("x", 1100), y = P("y", 90_500), z = P("z", 95_100);
  assert.deepEqual(play([["blocked", 90_000, x], ["blocked", 90_000, x]]), [null, null]);
  assert.deepEqual(play([["blocked", 90_000, x], ["blocked", 90_000, x, y]]), [null, "y"], "the new one's file landed a poll later");
  assert.deepEqual(play([["blocked", 90_000, x, y], ["blocked", 95_000, x, y, z]]), ["y", "z"]);
});

test("with no start time from Herdr, the poll that first saw it blocked stands in", () => {
  assert.deepEqual(play([["blocked", null, P("x", 1100)], ["blocked", null, P("x", 1100)]]), [null, null]);
  assert.deepEqual(play([["blocked", null, P("x", 1100), P("y", 99_000)]]), ["y"]);
});

test("a question asked while a permission prompt is up waits behind it: its picks aren't offered on that prompt", () => {
  const x = P("x", 1100);
  const menu = { questions: [{ question: "Pick?" }] };
  const both = (at) => ({ t1: { ...file(x).t1, menu, ask: { text: "Pick?", at }, questions: [{ id: "q", menu, ask: { text: "Pick?", at } }] } });
  const show = (state, status, since, files) => { const r = permStep(state, agent(status, since), files, 1e5); return [r.state, permFiles(files, r.shown).t1]; };
  // Seen up before the question came, then both first seen together.
  const [s1] = show({}, "blocked", 1000, file(x));
  for (const state of [s1, {}]) {
    const [s2, f] = show(state, "blocked", 1000, both(1500));
    assert.deepEqual([f.menu, f.perm.detail, f.ask.text], [null, "x", "Bash: x"]);
    // Answered: the question is on screen.
    const [, g] = show(s2, "blocked", 9000, both(1500));
    assert.deepEqual([g.menu, g.ask.text], [menu, "Pick?"]);
  }
  // The question was first: it stands.
  const [, q] = show({}, "blocked", 500, both(600));
  assert.equal(q.menu, menu);
});

test("a names file from an older hook, with no list, is left as it is", () => {
  const files = { t1: { perm: { tool: "Bash", detail: "ls" }, ask: null } };
  const r = permStep({}, agent("blocked", 1000), files, 1e5);
  assert.equal(permFiles(files, r.shown).t1, files.t1);
});

test("an open card trusts Herdr's own words over the hook's when they name another prompt", () => {
  const a = { status: "blocked", ask: "Bash: touch x", perm: { tool: "Bash", detail: "touch x" }, menu: null };
  const shown = (msg, kind = "permission") => ({ state: "blocked", kind, msg });
  assert.equal(permOnScreen(a, shown("approve Bash: touch x")), a);
  assert.equal(permOnScreen(a, shown("approve Bash: tou…")), a, "cut short");
  assert.equal(permOnScreen(a, shown("approval")), a, "names nothing");
  assert.equal(permOnScreen(a, null), a);
  for (const msg of ["approve Bash: rm y", "approve Write: touch x"]) {
    assert.deepEqual([permOnScreen(a, shown(msg)).perm, permOnScreen(a, shown(msg)).ask], [null, null], msg);
  }
});
