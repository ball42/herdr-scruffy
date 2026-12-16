// The ↻ Resume rows: which ended agents get one, what is typed, and when nothing is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PIN_GRACE_MS } from "../herdr/mods/herdr-signals/pins.js";
import { codexQuit, RECHECK_MS, RESUME_GRACE_MS, RESUME_KEEP_MS, STARTING_MS, bareShell, dropResume, looked, resumeCommand, resumeRows, resumeStep } from "../herdr/mods/herdr-signals/resume.js";

const S1 = "11111111-2222-4333-8444-555555555555";
const S2 = "99999999-2222-4333-8444-555555555555";
const live = (over = {}) => ({ address: "t1", app: "claude-code", session: S1, name: "alpha", cwd: "/work/a", space: "s1", space_name: "S", ...over });
const shell = (terminal = "t1") => ({ terminal, program: { shell: true } });
const step = (state, over = {}) => resumeStep(state, { agents: [], panes: [shell()], files: {}, now: 0, ...over });
/** alpha seen at 0 and gone from 1000 on. */
const gone = () => step(step(undefined, { agents: [live()] }).state, { now: 1000 }).state;
const due = 1000 + RESUME_GRACE_MS;

test("an agent that went leaves a row once its terminal is seen to be a bare shell, and not before", () => {
  let s = step(undefined, { agents: [live()] }).state;
  assert.deepEqual(resumeRows(s, {}, {}, 0), [], "still running");
  s = gone();
  assert.deepEqual(step(s, { now: due - 1 }).check, [], "in its grace");
  const r = step(s, { now: due });
  assert.deepEqual(r.check, ["t1"]);
  s = looked(r.state, "t1", S1, { ended: 900, cwd: "/work/a" }, due);
  const files = { t1: { session_id: S1, turns: 86 } };
  assert.deepEqual(resumeRows(s, files, {}, due), [{ address: "t1", space: "s1", space_name: "S", name: "alpha", app: "claude-code", ended: 900, turns: 86, starting: false }]);
  assert.equal(resumeRows(s, { t1: { session_id: S2, turns: 5 } }, {}, due)[0].turns, null, "another session's length isn't its");
  assert.deepEqual(step(s, { now: due + 1 }).check, [], "looked at once");
});

test("a terminal that isn't a bare shell gets no row, and is looked at again only much later", () => {
  const s = looked(step(gone(), { now: due }).state, "t1", S1, null, due);
  assert.deepEqual(resumeRows(s, {}, {}, due), []);
  assert.deepEqual(step(s, { now: due + RECHECK_MS - 1 }).check, []);
  assert.deepEqual(step(s, { now: due + RECHECK_MS }).check, ["t1"]);
  const editor = step(s, { now: due + 5000, panes: [{ terminal: "t1", program: { shell: false } }] });
  assert.deepEqual([editor.check, resumeRows(editor.state, {}, {}, due)], [[], []]);
});

test("a row goes when an editor opens there, and when an agent runs there again", () => {
  const s = looked(step(gone(), { now: due }).state, "t1", S1, { ended: null, cwd: null }, due);
  assert.equal(resumeRows(s, {}, {}, due)[0].ended, 1000, "without Herdr's time, when it was first missed");
  assert.deepEqual(resumeRows(step(s, { now: due + 1, panes: [{ terminal: "t1", program: { shell: false } }] }).state, {}, {}, due), []);
  const again = step(s, { now: due + 1, agents: [live({ session: S2, name: "beta" })] }).state;
  assert.deepEqual([again.t1.session, again.t1.gone, resumeRows(again, {}, {}, due)], [S2, null, []]);
  assert.deepEqual(step(s, { now: due + 1, agents: [live({ session: null, app: "other" })] }).state, {}, "any agent");
  const elsewhere = step(s, { now: due + 1, agents: [live({ address: "t2" })] }).state;
  assert.deepEqual(Object.keys(elsewhere), ["t2"], "resumed by hand in another terminal: never two of one session");
});

test("the user closing it, its terminal closing, and a day going by leave nothing", () => {
  const s = looked(step(gone(), { now: due }).state, "t1", S1, { ended: 900, cwd: null }, due);
  assert.deepEqual(step(s, { now: due, files: { t1: { session_id: S1, ended: 950 } } }).state, {});
  assert.ok(step(s, { now: due, files: { t1: { session_id: S2, ended: 950 } } }).state.t1, "another session's exit isn't this one's");
  const lost = step(s, { now: due, panes: [] }).state;
  assert.deepEqual(resumeRows(lost, {}, {}, due), [], "no row for a terminal that isn't there");
  assert.equal(resumeRows(step(lost, { now: due + 5000 }).state, {}, {}, due).length, 1, "Herdr came back with it");
  assert.deepEqual(step(lost, { now: due + PIN_GRACE_MS, panes: [] }).state, {});
  assert.deepEqual(step(s, { now: 1000 + RESUME_KEEP_MS }).state, {});
  assert.deepEqual(dropResume(s, "t1"), {}, "dismissed");
});

test("only local agents with a resume command and a real session id are followed", () => {
  for (const over of [{ address: "box/t1" }, { app: "antigravity" }, { app: "constructor" }, { session: null }, { session: "x'; rm -rf ~ #" }, { session: "bg-1" }]) {
    assert.deepEqual(step(undefined, { agents: [live(over)] }).state, {}, JSON.stringify(over));
  }
});

test("nothing is written back while nothing changes, and a renamed agent keeps the folder it started in", () => {
  const s = step(undefined, { agents: [live()] }).state;
  assert.equal(step(s, { agents: [live()], now: 5000 }).changed, false);
  const moved = step(s, { agents: [live({ name: "beta", cwd: "/elsewhere" })] });
  assert.deepEqual([moved.changed, moved.state.t1.name, moved.state.t1.cwd], [true, "beta", "/work/a"]);
  assert.equal(step(gone(), { now: 3000 }).changed, false);
});

test("the command quotes the id, and goes to its folder when the shell is elsewhere", () => {
  assert.equal(resumeCommand(live(), "/work/a"), `claude --resume '${S1}'`);
  assert.equal(resumeCommand(live({ app: "codex" })), `codex resume '${S1}'`);
  assert.equal(resumeCommand(live({ cwd: "/work/it's $HOME" }), "/"), `cd '/work/it'\\''s $HOME' && claude --resume '${S1}'`);
  assert.equal(resumeCommand(live({ cwd: "/a\nrm" }), "/"), null);
  for (const session of ["", "abc", `${S1}'; ls`, `${S1}\n`, 5]) assert.equal(resumeCommand(live({ session })), null, String(session));
});

test("bareShell: a shell at its prompt and nothing else", () => {
  const t = (foreground, over = {}) => bareShell(JSON.stringify({ address: "t1", status: null, status_ms: 900, foreground: { name: "zsh", argv: ["/bin/zsh", "-l"], cwd: "/a", ...foreground }, ...over }));
  assert.deepEqual(t({}), { ended: 900, cwd: "/a" });
  assert.deepEqual(t({ name: "-zsh", argv: ["-zsh"] }, { status_ms: null }), { ended: null, cwd: "/a" });
  assert.ok(t({ name: "bash", argv: ["bash", "--login", "-i"] }));
  assert.equal(t({ argv: ["/bin/zsh", "-c", "sleep 9"] }), null);
  assert.equal(t({ argv: ["/bin/zsh", "-lc", "sleep 9"] }), null);
  assert.equal(t({ argv: ["/bin/zsh", "build.sh"] }), null);
  assert.equal(t({ name: "vim", argv: ["vim"] }), null);
  assert.equal(t({ name: "zsh", argv: ["node", "x"] }), null);
  assert.equal(t({ argv: [] }), null);
  assert.equal(t({}, { status: { state: "idle" } }), null, "an agent is there");
  assert.equal(t({}, { foreground: null }), null);
  for (const bad of ["", "{", "null", "[]", undefined]) assert.equal(bareShell(bad), null);
});

test("a press shows as starting until its time is up", () => {
  const s = looked(step(gone(), { now: due }).state, "t1", S1, { ended: 900, cwd: null }, due);
  assert.equal(resumeRows(s, {}, { t1: due }, due + 1)[0].starting, true);
  assert.equal(resumeRows(s, {}, { t1: due }, due + STARTING_MS)[0].starting, false);
});

test("codexQuit: Codex's own goodbye for this session, wrapped or named, not an older one", () => {
  const id = "11111111-2222-4333-8444-555555555555";
  assert.equal(codexQuit(`x\nTo continue this session, run: codex resume ${id}\n$ ls\na\nb\nc\nd\ne\nf\ng\nh\n$ `, id), true);
  assert.equal(codexQuit(`To continue this ses\nsion, run codex resu\nme ${id.slice(0, 20)}\n${id.slice(20)}\n`, id), true, "a narrow terminal, the older words");
  assert.equal(codexQuit("To continue this session, run: codex resume my-thread\n$ ", id), true, "a named one, right above the prompt");
  assert.equal(codexQuit(`To continue this session, run: codex resume other\n${"line\n".repeat(20)}$ `, id), false);
  assert.equal(codexQuit(`$ codex resume '${id}'\nthread panicked\n$ `, id), false, "the command the row typed isn't a goodbye");
  assert.equal(codexQuit(undefined, id), false);
});
