// claude/card-hook.mjs, stdin -> stdout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CARD_SPEC, openRunsNote } from "../claude/cards.js";
import { SAVE_STOPPED } from "../herdr/mods/herdr-signals/stopped.js";
import { spawnTimed } from "./support/cpu-clock.mjs";

const CARD_HOOK = join(dirname(fileURLToPath(import.meta.url)), "..", "claude", "card-hook.mjs");
const hook = (input, raw) =>
  spawnSync(process.execPath, [CARD_HOOK], { input: raw ?? JSON.stringify(input), env: { PATH: process.env.PATH } });

// CARD_SPEC states the rail's Run card cap, so the hook hands it on as is and the cap heading comes once.
test("card-hook SessionStart prints the spec, with one Run card cap section", () => {
  const r = hook({ hook_event_name: "SessionStart" });
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout.toString());
  assert.deepEqual(out, { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: CARD_SPEC } });
  assert.equal(out.hookSpecificOutput.additionalContext.match(/^## At most 8 Run cards$/gm)?.length, 1);
});

test("card-hook Stop names an 11-card section's dropped cards once", () => {
  const cards = Array.from({ length: 11 }, (_, i) => `**▶ Run:** step ${i + 1}\n\n\`\`\`sh\necho ${i + 1}\n\`\`\``).join("\n\n");
  const r = hook({ hook_event_name: "Stop", last_assistant_message: `Done.\n\n## Your action items\n\n${cards}\n` });
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout.toString());
  assert.equal(out.decision, "block");
  assert.equal(out.reason.match(/drops 3: "step 9", "step 10", "step 11"/g)?.length, 1, out.reason);
  assert.equal(out.reason.match(/the section has 11 Run cards/g)?.length, 1, out.reason);
});

test("card-hook Stop blocks a bad message, passes a good one", () => {
  const r = hook({ hook_event_name: "Stop", last_assistant_message: "Pick one?\n\n1. a\n2. b" });
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout.toString());
  assert.equal(out.decision, "block");
  assert.equal(out.reason, "Card format: use AskUserQuestion for options instead of a list in prose — rewrite your last message to fix this.");
  const ok = hook({ hook_event_name: "Stop", last_assistant_message: "All done." });
  assert.equal(ok.status, 0);
  assert.equal(ok.stdout.toString(), "");
});

test("card-hook Stop reads the transcript when there is no last_assistant_message", () => {
  const tp = join(mkdtempSync(join(tmpdir(), "ch-")), "t.jsonl");
  writeFileSync(tp, JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Please run `npm test`." }] } }) + "\n");
  const r = hook({ hook_event_name: "Stop", transcript_path: tp });
  assert.equal(JSON.parse(r.stdout.toString()).decision, "block");
});

test("card-hook is silent when stop_hook_active, and exits 0 on bad input", () => {
  const r = hook({ hook_event_name: "Stop", stop_hook_active: true, last_assistant_message: "Pick one?\n\n1. a\n2. b" });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.toString(), "");
  for (const raw of ["{", "", "null", '{"hook_event_name":"Stop","transcript_path":"/nope"}', '{"hook_event_name":"PreToolUse"}']) {
    const x = hook(null, raw);
    assert.equal(x.status, 0, raw);
    assert.equal(x.stdout.toString(), "", raw);
  }
});

// The hook's own CPU time, not the clock on the wall: a busy Mac can hold any process
// up for seconds. It takes about 10 ms, and under 30 on a starved
// efficiency core.
test("card-hook Stop on a 4 MB transcript takes the hook under 200 ms of work", () => {
  const tp = join(mkdtempSync(join(tmpdir(), "ch-")), "big.jsonl");
  const line = JSON.stringify({ type: "user", message: { role: "user", content: "x".repeat(1000) } }) + "\n";
  const last = JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "All done." }] } }) + "\n";
  writeFileSync(tp, line.repeat(Math.ceil((4 * 1024 * 1024) / line.length)) + last);
  const r = spawnTimed(CARD_HOOK, { input: JSON.stringify({ hook_event_name: "Stop", transcript_path: tp }), env: { PATH: process.env.PATH } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.toString(), "", "read the tail and passed the last message");
  assert.ok(r.cpuMs < 200, `took ${Math.round(r.cpuMs)} ms of CPU`);
});

// Claude reads the rail's open Run cards at each prompt.
/** Session "s" had its SessionStart: these tests are about the Run cards note alone. */
function givenRules(home, key) {
  mkdirSync(join(home, ".config", "herdr-kit", "card-rules"), { recursive: true });
  writeFileSync(join(home, ".config", "herdr-kit", "card-rules", `${key}.json`), JSON.stringify({ session_id: "s", state: "given", at: 1 }));
}

function railHome(rec, states = {}, dismissed = null, remote = null) {
  const home = mkdtempSync(join(tmpdir(), "card-rail-"));
  mkdirSync(join(home, ".config", "herdr-kit", "names"), { recursive: true });
  mkdirSync(join(home, ".config", "herdr-kit", "runstate"), { recursive: true });
  writeFileSync(join(home, ".config", "herdr-kit", "names", "t1.json"), JSON.stringify(rec));
  for (const [id, st] of Object.entries(states)) writeFileSync(join(home, ".config", "herdr-kit", "runstate", `t1-${id}.json`), JSON.stringify(st));
  givenRules(home, "t1");
  for (const [f, d] of [["runs-dismissed.json", dismissed], ["runs-dismissed-remote.json", remote]]) {
    if (d !== null) writeFileSync(join(home, ".config", "herdr-kit", f), typeof d === "string" ? d : JSON.stringify(d));
  }
  const run = (input, env = {}) => spawnSync(process.execPath, [CARD_HOOK], { input: JSON.stringify(input), env: { PATH: process.env.PATH, HOME: home, HC_TERMINAL_ID: "t1", ...env } });
  return Object.assign(run, { home });
}
const RUNS = [
  { id: "a1", label: "deploy", command: "make deploy" },
  { id: "b2", label: "check", command: "make check" },
  { id: "c3", label: "open it", command: "open x" },
];

test("card-hook UserPromptSubmit hands Claude the open Run cards with their last run", () => {
  const run = railHome({ session_id: "s", runs: RUNS }, { a1: { state: "done", exit: 0 }, b2: { state: "done", exit: 2 } });
  const ctx = (r) => JSON.parse(r.stdout.toString()).hookSpecificOutput;
  // A prompt the user typed: the clean card leaves, as the name hook drops it.
  const typed = ctx(run({ hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "next" }));
  assert.equal(typed.hookEventName, "UserPromptSubmit");
  assert.equal(typed.additionalContext, openRunsNote(RUNS.slice(1), { b2: { state: "done", exit: 2 } }));
  assert.match(typed.additionalContext, /"check" · ✗ exit 2\n- "open it" · not run/);
  // A Run note keeps it, with its ✓.
  const note = ctx(run({ hook_event_name: "UserPromptSubmit", session_id: "s", prompt: '[herdr-kit] ▶ Run finished: "deploy" exited 0.' }));
  assert.match(note.additionalContext, /"deploy" · ✓ exit 0/);
});

// A closed terminal leaves "running" behind. herdr-signals writes the stop into the run's own
// file, on this Mac or over there for an agent on another machine, with the sh below: the note reads that.
test("card-hook UserPromptSubmit says a closed run stopped and its later steps were skipped", () => {
  const runs = RUNS.map((r, i) => ({ ...r, step: i + 1, of: 3 }));
  const going = { state: "running", exit: null, terminal: "t42", at: 500, rest: ["c3"] };
  const run = railHome({ session_id: "s", runs }, { a1: { state: "done", exit: 0, terminal: "t42", at: 400 }, b2: going });
  const note = () => JSON.parse(run({ hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "next" }).stdout.toString()).hookSpecificOutput.additionalContext;
  assert.match(note(), /2\/3 "check" · running\n- 3\/3 "open it" · not run/, "still going");
  const env = { PATH: "/usr/bin:/bin", HOME: run.home };
  // Another run's stop changes nothing.
  for (const [args, want] of [
    [["t1-b2", "t41", "500", "c3"], /"check" · running\n- 3\/3 "open it" · not run/],
    [["t1-b2", "t42", "500", "c3"], /"check" · ✗ stopped, its terminal was closed before it finished\n- 3\/3 "open it" · skipped/],
  ]) {
    assert.equal(spawnSync("/bin/sh", ["-c", SAVE_STOPPED, "sh", ...args], { env }).status, 0);
    assert.match(note(), want);
  }
});

test("card-hook UserPromptSubmit says nothing without cards, for another session, or outside Herdr", () => {
  const empty = railHome({ session_id: "s", runs: [] });
  assert.equal(empty({ hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "hi" }).stdout.toString(), "");
  const other = railHome({ session_id: "old", runs: RUNS });
  assert.equal(other({ hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "hi" }).stdout.toString(), "");
  const outside = railHome({ session_id: "s", runs: RUNS });
  const r = outside({ hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "hi" }, { HC_TERMINAL_ID: "" });
  assert.equal(r.status, 0);
  assert.equal(r.stdout.toString(), "");
});

// A card the owner hid with ✕ or Clear stays hidden while the session
// lists it unchanged, so the note marks it, from herdr-signals' runs-dismissed.json.
test("card-hook UserPromptSubmit marks the cards the owner dismissed", () => {
  const ctx = (r) => JSON.parse(r.stdout.toString()).hookSpecificOutput.additionalContext;
  const prompt = { hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "next" };
  // b2 failed and was hidden; another Claude's hidden card with the same id doesn't count.
  const run = railHome({ session_id: "s", runs: RUNS }, { b2: { state: "done", exit: 2 } }, { "t1:b2": true, "t9:c3": true });
  const note = ctx(run(prompt));
  assert.equal(note, openRunsNote(RUNS, { b2: { state: "done", exit: 2 } }, new Set(["b2"])));
  assert.match(note, /"check" · ✗ exit 2 · dismissed\n- "open it" · not run\n/);
  assert.match(note, /A dismissed card is hidden from the owner/);
  // No file, or a broken one: no marks, the note still comes.
  assert.doesNotMatch(ctx(railHome({ session_id: "s", runs: RUNS })(prompt)), /dismissed/);
  assert.doesNotMatch(ctx(railHome({ session_id: "s", runs: RUNS }, {}, "{not json")(prompt)), /dismissed/);
});

// Both halves: what another Mac's rail sends (remote.js), run here as it would be, then this Mac's hook.
test("a card dismissed on another Mac's rail is marked in this session's next prompt note", async () => {
  const { REMOTE_LIST, remoteDismissed } = await import("../herdr/mods/herdr-signals/remote.js");
  const home = mkdtempSync(join(tmpdir(), "card-far-"));
  mkdirSync(join(home, ".config", "herdr-kit", "names"), { recursive: true });
  writeFileSync(join(home, ".config", "herdr-kit", "names", "t1.json"), JSON.stringify({ session_id: "s", runs: RUNS }));
  givenRules(home, "t1");
  const env = { PATH: process.env.PATH, HOME: home, HC_TERMINAL_ID: "t1" };
  const note = (d) => {
    assert.equal(spawnSync("sh", ["-c", REMOTE_LIST, "sh", remoteDismissed(d, "studio")], { env }).status, 0);
    const r = spawnSync(process.execPath, [CARD_HOOK], { input: JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "next" }), env });
    return JSON.parse(r.stdout.toString()).hookSpecificOutput.additionalContext;
  };
  assert.equal(note({ "studio/t1:b2": true, "t1:a1": true }), openRunsNote(RUNS, {}, new Set(["b2"])));
  assert.doesNotMatch(note({}), /dismissed/, "brought back with Show");
});

// Both halves: a background session's hook knows its session and not the terminal that shows it, where
// the rail hid the card. herdr-signals writes the card under both.
test("a card dismissed for a background session is marked in its next prompt note", async () => {
  const { backgroundHomes, dismissedForHooks } = await import("../herdr/mods/herdr-signals/folder.js");
  const { remoteDismissed } = await import("../herdr/mods/herdr-signals/remote.js");
  const rec = { session_id: "s", name: "Night shift", runs: RUNS };
  const note = (file, dismissed) => {
    const home = mkdtempSync(join(tmpdir(), "card-bg-"));
    const kit = join(home, ".config", "herdr-kit");
    mkdirSync(join(kit, "names"), { recursive: true });
    writeFileSync(join(kit, "names", "bg-s.json"), JSON.stringify(rec));
    givenRules(home, "bg-s");
    writeFileSync(join(kit, file), dismissed);
    // t1 is the terminal the session was started from; t5 shows it.
    const env = { PATH: process.env.PATH, HOME: home, HC_TERMINAL_ID: "t1", CLAUDE_JOB_DIR: join(home, ".claude", "jobs", "s") };
    const r = spawnSync(process.execPath, [CARD_HOOK], { input: JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "next" }), env });
    return JSON.parse(r.stdout.toString()).hookSpecificOutput.additionalContext;
  };
  const hidden = openRunsNote(RUNS, {}, new Set(["b2"]));
  const here = backgroundHomes([{ address: "t5", title: "✳ Night shift" }], { "bg-s": rec });
  assert.equal(note("runs-dismissed.json", JSON.stringify(dismissedForHooks({ "t5:b2": true, "t1:a1": true }, here))), hidden);
  const far = backgroundHomes([{ address: "studio/t5", title: "Night shift" }], { "studio/bg-s": rec });
  assert.equal(note("runs-dismissed-remote.json", remoteDismissed(dismissedForHooks({ "studio/t5:b2": true }, far), "studio")), hidden);
});

// The rail on another Mac saves what it hid here in a file of its own, since this Mac's Herdr writes
// runs-dismissed.json.
test("card-hook UserPromptSubmit marks the cards dismissed on another Mac's rail too", () => {
  const ctx = (r) => JSON.parse(r.stdout.toString()).hookSpecificOutput.additionalContext;
  const prompt = { hook_event_name: "UserPromptSubmit", session_id: "s", prompt: "next" };
  const go = (here, there) => ctx(railHome({ session_id: "s", runs: RUNS }, {}, here, there)(prompt));
  const want = (...ids) => openRunsNote(RUNS, {}, new Set(ids));
  assert.equal(go(null, { "t1:b2": true, "t9:c3": true }), want("b2"));
  assert.equal(go({ "t1:a1": true }, { "t1:b2": true }), want("a1", "b2"), "hidden on either rail");
  assert.equal(go("{not json", { "t1:b2": true }), want("b2"), "one broken file doesn't lose the other");
  assert.equal(go({ "t1:a1": true }, "{not json"), want("a1"));
});

// A SessionStart that never landed (a starved node start past the
// hook's 10 s timeout) left the session without the card rules, and nothing said so.
function rulesHome() {
  const home = mkdtempSync(join(tmpdir(), "card-rules-"));
  const run = (input, env = {}) =>
    spawnSync(process.execPath, [CARD_HOOK], { input: JSON.stringify(input), env: { PATH: process.env.PATH, HOME: home, HC_TERMINAL_ID: "t5", ...env } });
  const file = join(home, ".config", "herdr-kit", "card-rules", "t5.json");
  const mark = () => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);
  return Object.assign(run, { home, mark, file });
}
const ctxOf = (r) => (r.stdout.length ? JSON.parse(r.stdout.toString()).hookSpecificOutput.additionalContext : null);

test("card-hook SessionStart records that the session has the card rules", () => {
  const run = rulesHome();
  assert.equal(ctxOf(run({ hook_event_name: "SessionStart", session_id: "s1" })), CARD_SPEC);
  const { agent, ...m } = run.mark();
  assert.deepEqual({ ...m, at: 0 }, { session_id: "s1", state: "given", at: 0 });
  assert.equal(agent.pid, process.pid, "the process the hook ran for");
  // The first prompt then adds nothing: the rules are there.
  assert.equal(run({ hook_event_name: "UserPromptSubmit", session_id: "s1", prompt: "hi" }).stdout.toString(), "");
  run({ hook_event_name: "Stop", session_id: "s1", last_assistant_message: "Done." });
  assert.equal(run.mark().state, "given");
});

test("a missed SessionStart: the first prompt gives the rules and records them late", () => {
  const run = rulesHome();
  // The terminal's last session had them; this one's SessionStart never ran.
  run({ hook_event_name: "SessionStart", session_id: "old" });
  const r = run({ hook_event_name: "UserPromptSubmit", session_id: "s2", prompt: "hi" });
  assert.equal(r.status, 0);
  assert.equal(ctxOf(r), CARD_SPEC);
  assert.equal(run.mark().session_id, "s2");
  assert.equal(run.mark().state, "late");
  // Given once: the next prompt adds nothing, and Stop leaves the mark.
  assert.equal(run({ hook_event_name: "UserPromptSubmit", session_id: "s2", prompt: "more" }).stdout.toString(), "");
  run({ hook_event_name: "Stop", session_id: "s2", last_assistant_message: "Done." });
  assert.equal(run.mark().state, "late");
});

test("a missed SessionStart and first prompt: Stop records the session missed, and a later prompt still gives the rules", () => {
  const run = rulesHome();
  run({ hook_event_name: "Stop", session_id: "s3", last_assistant_message: "Done." });
  assert.equal(run.mark().session_id, "s3");
  assert.equal(run.mark().state, "missed");
  assert.equal(ctxOf(run({ hook_event_name: "UserPromptSubmit", session_id: "s3", prompt: "next" })), CARD_SPEC);
  assert.equal(run.mark().state, "late");
});

// Another session's SessionStart prunes marks a week old, and nothing rewrote a live session's.
test("a session open for over a week keeps its mark: no second copy of the rules, no late mark", () => {
  for (const first of ["given", "late"]) {
    const run = rulesHome();
    const prompt = (session_id) => run({ hook_event_name: "UserPromptSubmit", session_id, prompt: "hi" });
    if (first === "given") run({ hook_event_name: "SessionStart", session_id: "s1" });
    else prompt("s1");
    const text = readFileSync(run.file, "utf8");
    const ago = (days) => { const t = new Date(Date.now() - days * 86_400_000); utimesSync(run.file, t, t); };
    ago(8);
    assert.equal(prompt("s1").stdout.toString(), "", first);
    run({ hook_event_name: "SessionStart", session_id: "s2" }, { HC_TERMINAL_ID: "t6" });
    const r = prompt("s1");
    assert.equal(r.status, 0);
    assert.equal(r.stdout.toString(), "", "no second copy of the rules");
    assert.equal(readFileSync(run.file, "utf8"), text, `still marked ${first}`);
    // A fresh one isn't touched at every prompt.
    ago(0.5);
    const at = statSync(run.file).mtimeMs;
    prompt("s1");
    assert.equal(statSync(run.file).mtimeMs, at);
  }
});

test("a session open for over a week with no prompt keeps its mark; a closed one's goes", () => {
  const run = rulesHome();
  const old = new Date(Date.now() - 8 * 86_400_000);
  const other = () => run({ hook_event_name: "SessionStart", session_id: "s2" }, { HC_TERMINAL_ID: "t6" });
  run({ hook_event_name: "SessionStart", session_id: "s1" });
  utimesSync(run.file, old, old);
  other();
  assert.equal(run({ hook_event_name: "UserPromptSubmit", session_id: "s1", prompt: "hi" }).stdout.toString(), "", "no second copy of the rules");
  assert.equal(run.mark().state, "given");
  // The same session, its hook run for a process that has ended since.
  const once = `require("node:child_process").spawnSync(process.execPath, [${JSON.stringify(CARD_HOOK)}], { stdio: "inherit" })`;
  spawnSync(process.execPath, ["-e", once], { input: JSON.stringify({ hook_event_name: "SessionStart", session_id: "s1" }), env: { PATH: process.env.PATH, HOME: run.home, HC_TERMINAL_ID: "t5" } });
  assert.equal(run.mark().state, "given");
  utimesSync(run.file, old, old);
  other();
  assert.equal(run.mark(), null, "closed: pruned");
  // One from before marks named their process gets it at its session's next prompt, its state as it was.
  const bare = JSON.stringify({ session_id: "s1", state: "late", at: old.getTime() });
  writeFileSync(run.file, bare);
  assert.equal(run({ hook_event_name: "UserPromptSubmit", session_id: "s1", prompt: "hi" }).stdout.toString(), "");
  assert.deepEqual([run.mark().state, run.mark().at, run.mark().agent.pid], ["late", old.getTime(), process.pid]);
  // With no prompt since, it goes by its age, as it did.
  writeFileSync(run.file, JSON.stringify({ session_id: "s1", state: "given", at: old.getTime() }));
  utimesSync(run.file, old, old);
  other();
  assert.equal(run.mark(), null);
});

test("a mark that can't be kept fresh fails nothing: exit 0, no output", () => {
  const run = rulesHome();
  run({ hook_event_name: "SessionStart", session_id: "s1" });
  // Another user's file: utimes is refused, which a root-owned or locked mark would do too.
  const old = new Date(Date.now() - 8 * 86_400_000);
  utimesSync(run.file, old, old);
  assert.equal(spawnSync("chflags", ["uchg", run.file]).status, 0);
  try {
    const r = run({ hook_event_name: "UserPromptSubmit", session_id: "s1", prompt: "hi" });
    assert.deepEqual([r.status, r.stdout.toString(), r.stderr.toString()], [0, "", ""]);
  } finally {
    spawnSync("chflags", ["nouchg", run.file]);
  }
});

test("a session begun before this hook was installed is taken to have the rules", () => {
  const run = rulesHome();
  const transcript = join(run.home, "old.jsonl");
  writeFileSync(transcript, "{}\n");
  // On macOS, an mtime set before a file's birth moves its birthtime back too: a transcript a year older than the hook.
  const old = new Date(Date.now() - 365 * 86_400_000);
  utimesSync(transcript, old, old);
  const r = run({ hook_event_name: "UserPromptSubmit", session_id: "s4", prompt: "hi", transcript_path: transcript });
  assert.equal(r.stdout.toString(), "");
  assert.equal(run.mark().state, "given");
});

test("outside Herdr no mark is written, and every path exits 0", () => {
  const run = rulesHome();
  for (const ev of ["SessionStart", "UserPromptSubmit", "Stop"]) {
    assert.equal(run({ hook_event_name: ev, session_id: "s5", prompt: "hi" }, { HC_TERMINAL_ID: "" }).status, 0);
  }
  assert.equal(run.mark(), null);
});
