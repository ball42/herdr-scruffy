// A question's answer buttons: up until it is answered or dismissed, whatever else runs beside it.
// The order and fields of these events are what Claude Code 2.1.351 sent, with Code Mode on and off.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promptKey } from "../herdr/mods/kit-rail/answer.js";
import { questionDone, questionUp } from "../claude/questions.js";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "..", "claude", "name-hook.mjs");
const ask = (question, ...labels) => ({ questions: [{ header: "H", question, multiSelect: false, options: labels.map((label) => ({ label })) }] });
const PICK = ask("Pick?", "A", "B");
const SECOND = ask("Second?", "C", "D");

function rig() {
  const home = mkdtempSync(join(tmpdir(), "kit-question-"));
  const transcript = join(home, "t.jsonl");
  writeFileSync(transcript, "");
  const env = { ...process.env, HOME: home, HC_TERMINAL_ID: "t1" };
  delete env.CLAUDE_JOB_DIR;
  delete env.CLAUDE_CODE_SESSION_KIND;
  const hook = (hook_event_name, extra = {}) => {
    const r = spawnSync("node", [HOOK], { env, encoding: "utf8", input: JSON.stringify({ session_id: "s1", transcript_path: transcript, hook_event_name, ...extra }) });
    assert.equal(r.status, 0, r.stderr);
  };
  const read = () => JSON.parse(readFileSync(join(home, ".config", "herdr-kit", "names", "t1.json"), "utf8"));
  const tool = (tool_name, tool_input = {}, id = "x") => hook("PreToolUse", { tool_name, tool_input, tool_use_id: id });
  // Claude Code sends both as the question goes up; PermissionRequest has no id.
  const up = (input, id) => { tool("AskUserQuestion", input, id); hook("PermissionRequest", { tool_name: "AskUserQuestion", tool_input: input }); };
  const answered = (input, id) => hook("PostToolUse", { tool_name: "AskUserQuestion", tool_input: input, tool_use_id: id, tool_response: { answers: {} } });
  hook("UserPromptSubmit", { prompt: "go" });
  return { hook, read, tool, up, answered };
}
const asked = (f) => f.menu?.questions[0].question ?? null;

test("a question keeps its buttons and its words while other scripts run tools", () => {
  const h = rig();
  h.up(PICK, "q1");
  const { menu, ask: words, card } = h.read();
  assert.equal(asked({ menu }), "Pick?");
  h.tool("Bash", { command: "echo tick" });
  h.tool("REPL", { code: "1", description: "Another script" });
  h.tool("Poll");
  const f = h.read();
  assert.deepEqual([f.menu, f.ask, f.card], [menu, words, card]);
});

test("an answered question goes, and doesn't come back at the next permission prompt", () => {
  const h = rig();
  h.up(PICK, "q1");
  h.tool("Bash", { command: "echo tick" });
  h.answered(PICK, "q1");
  assert.equal(h.read().menu, null);
  assert.equal(h.read().ask, null);
  h.tool("Bash", { command: "touch x" });
  h.hook("PermissionRequest", { tool_name: "Bash", tool_input: { command: "touch x" } });
  const f = h.read();
  assert.equal(f.menu, null);
  assert.deepEqual(f.perm, { tool: "Bash", detail: "touch x" });
});

test("a dismissed question goes at once: Claude Code sends Interrupt, and no Stop", () => {
  const h = rig();
  h.up(PICK, "q1");
  h.hook("Interrupt", { source: "user", reason: "permission_denied" });
  const f = h.read();
  assert.deepEqual([f.menu, f.ask, f.card, f.perm], [null, null, null, null]);
  // An older Claude Code sends nothing: the next prompt ends it.
  h.up(PICK, "q2");
  h.hook("UserPromptSubmit", { prompt: "never mind" });
  assert.equal(h.read().menu, null);
});

test("an interrupt with no question up leaves the open cards", () => {
  const h = rig();
  h.hook("Stop", { last_assistant_message: "Done.\n\n## Your action items\n\n**? Ask:** which box?" });
  const before = h.read();
  assert.equal(before.card, "ask");
  h.hook("Interrupt", { source: "user", reason: "stop" });
  assert.equal(h.read().card, "ask");
});

test("two scripts' questions wait their turn: the first stays until it is answered, then the second shows", () => {
  const h = rig();
  h.up(PICK, "q1");
  h.up(SECOND, "q2");
  assert.equal(asked(h.read()), "Pick?");
  assert.equal(h.read().ask.text, "Pick?");
  h.answered(PICK, "q1");
  assert.equal(asked(h.read()), "Second?");
  assert.equal(h.read().ask.text, "Second?");
  h.answered(SECOND, "q2");
  assert.equal(h.read().menu, null);
});

test("a permission asked behind a question shows once the question is answered", () => {
  const h = rig();
  h.up(PICK, "q1");
  h.tool("Bash", { command: "touch x" }, "b1");
  h.hook("PermissionRequest", { tool_name: "Bash", tool_input: { command: "touch x" } });
  h.tool("Bash", { command: "echo tick" }, "b2");
  assert.equal(h.read().ask.text, "Pick?");
  h.answered(PICK, "q1");
  const f = h.read();
  assert.equal(f.menu, null);
  assert.deepEqual(f.perm, { tool: "Bash", detail: "touch x" });
  assert.equal(f.ask.text, "Bash: touch x");
});

test("a harness note typed while a question is up leaves it, and only the question's own answer ends it", () => {
  const h = rig();
  h.up(PICK, "q1");
  h.hook("UserPromptSubmit", { prompt: "<task-notification>\ndone" });
  assert.equal(asked(h.read()), "Pick?");
  assert.equal(h.read().ask.text, "Pick?");
  h.hook("PostToolUse", { tool_name: "Bash", tool_input: { command: "ls" }, tool_use_id: "b1" });
  h.hook("PostToolUse", { tool_name: "AskUserQuestion", tool_input: PICK, tool_use_id: "q1", agent_id: "sub" });
  assert.equal(asked(h.read()), "Pick?");
  h.hook("Stop", { last_assistant_message: "Done." });
  assert.equal(h.read().menu, null);
});

test("questionUp and questionDone: one entry a question, whichever of its two events lands first", () => {
  const q = (id, menu = PICK) => ({ id, menu, ask: null });
  assert.deepEqual(questionUp([q("a")], q(null)), [q("a")]);
  assert.deepEqual(questionUp([q(null)], q("a")), [q("a")]);
  assert.equal(questionUp([q("a")], q("b")).length, 2, "the same question asked twice is two");
  assert.deepEqual(questionDone([q("a"), q("b", SECOND)], "b", SECOND), [q("a")]);
  assert.deepEqual(questionDone([q(null)], "a", PICK), [], "its id was never seen");
  assert.deepEqual(questionDone([q("a")], "z", PICK), [q("a")]);
});

test("picks already made survive a permission that queues behind the question", () => {
  const a = { status: "blocked", ask: "Pick?", menu: PICK, perm: null };
  assert.equal(promptKey(a), promptKey({ ...a, perm: { tool: "Bash", detail: "ls" } }));
  assert.notEqual(promptKey({ ...a, menu: null }), promptKey({ ...a, menu: null, perm: { tool: "Bash", detail: "ls" } }));
});
