import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readReply, findLate } from "../scripts/launch-tab.js";

const ROOT = new URL("..", import.meta.url).pathname;
const STUB = join(ROOT, "tests/support/herdr-app-stub.sh");
const ARGS = { space: "sp1", name: "Lane", folder: "/repo", argv: ["claude", "-n", "Lane"], task: "go" };

function launch(mode, extra = []) {
  const dir = mkdtempSync(join(tmpdir(), "launch-tab-"));
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/launch-tab.js"), JSON.stringify(ARGS),
    "--timeout", "20", "--wait", "30", "--poll", "0.05", ...extra],
  { env: { ...process.env, HERDR_APP: STUB, STUB_DIR: dir, STUB_MODE: mode }, encoding: "utf8" });
  const sent = (() => { try { return JSON.parse(readFileSync(join(dir, "do.json"), "utf8")); } catch { return null; } })();
  rmSync(dir, { recursive: true, force: true });
  return { code: r.status, out: r.stdout.trim() ? JSON.parse(r.stdout) : null, err: r.stderr, sent };
}

test("readReply: a terminal is an opened tab", () => {
  assert.deepEqual(readReply('{"space":"sp1","tab":"tb2","terminal":"t9"}', 0), { kind: "opened", space: "sp1", tab: "tb2", terminal: "t9" });
});

test("readReply: the window's own error means no tab will open", () => {
  assert.deepEqual(readReply('{"error":"no space sp1"}', 1), { kind: "refused", error: "no space sp1" });
});

test("readReply: a hang-up, a timeout or garbage leaves the tab unknown", () => {
  assert.equal(readReply("", 2).kind, "unknown");
  assert.equal(readReply("", null).kind, "unknown");
  assert.equal(readReply("{not json", 0).kind, "unknown");
  assert.equal(readReply('{"space":"sp1"}', 0).kind, "unknown");
});

test("findLate: only a tab of that name in that space, new since the launch, with a terminal", () => {
  const ls = (tabs) => ({ spaces: [{ id: "sp1", tabs }, { id: "sp2", tabs: [{ id: "tbX", name: "Lane", terminals: [{ terminal: "t7" }] }] }] });
  const before = new Set(["tbOLD"]);
  const old = { id: "tbOLD", name: "Lane", terminals: [{ terminal: "t1" }] };
  assert.equal(findLate(ls([old]), "sp1", "Lane", before), null);
  assert.equal(findLate(ls([old, { id: "tbNEW", name: "Lane", terminals: [] }]), "sp1", "Lane", before), null);
  assert.equal(findLate(ls([old, { id: "tbNEW", name: "Other", terminals: [{ terminal: "t9" }] }]), "sp1", "Lane", before), null);
  assert.deepEqual(findLate(ls([old, { id: "tbNEW", name: "Lane", terminals: [{ terminal: "t9" }] }]), "sp1", "Lane", before),
    { space: "sp1", tab: "tbNEW", terminal: "t9" });
  assert.equal(findLate({ spaces: [] }, "sp1", "Lane", before), null);
});

test("an answered launch prints the terminal and passes the args through", () => {
  const r = launch("ok");
  assert.equal(r.code, 0);
  assert.equal(r.out.terminal, "t9");
  assert.deepEqual(r.sent, ARGS);
});

test("a refusal exits 1 with the window's error: no tab will open", () => {
  const r = launch("refuse");
  assert.equal(r.code, 1);
  assert.equal(r.out.error, "no space sp1");
});

test("a hang-up whose tab opens late still returns that tab's terminal, not an older same-name tab", () => {
  const r = launch("late");
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.terminal, "t9");
  assert.equal(r.out.tab, "tbNEW");
  assert.equal(r.out.recovered, true);
  assert.match(r.out.reply, /hung up/);
});

test("readReply: 'the window did not answer' isn't a refusal: the window opens the tab when it catches up", () => {
  assert.equal(readReply('{\n  "error": "the window did not answer"\n}\n', 1).kind, "unknown");
  assert.equal(readReply('{"error":"the window hung up"}', 1).kind, "unknown");
});

test("a window that did not answer, whose tab opens late, still returns that tab's terminal", () => {
  const r = launch("busylate");
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.terminal, "t9");
  assert.equal(r.out.recovered, true);
  assert.match(r.out.reply, /did not answer/);
});

test("a stalled window is waited for before tab.new is sent", () => {
  const r = launch("wakes");
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.terminal, "t9");
  assert.deepEqual(r.sent, ARGS);
});

test("a window that never answers is sent nothing: exit 1 with busy, so a retry can't open the tab twice", () => {
  const r = launch("deaf", ["--wait", "1"]);
  assert.equal(r.code, 1);
  assert.equal(r.out.busy, true);
  assert.match(r.out.error, /nothing was sent/);
  assert.equal(r.sent, null);
});

test("a command that outlives --timeout is stopped, and its late tab is found", () => {
  const r = launch("slow", ["--timeout", "3"]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.terminal, "t9");
});

test("no answer and no tab by --wait exits 3, naming the tab to look for", () => {
  const r = launch("never", ["--wait", "1"]);
  assert.equal(r.code, 3);
  assert.equal(r.out.pending, true);
  assert.equal(r.out.name, "Lane");
  assert.equal(r.out.space, "sp1");
});

test("the probe launches each claude tab through launch-tab and closes the ones it opened", () => {
  const dir = mkdtempSync(join(tmpdir(), "launch-tab-"));
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/launch-probe.js"), "--space", "sp1", "--count", "2"],
    { env: { ...process.env, HERDR_APP: STUB, STUB_DIR: dir, STUB_MODE: "ok" }, encoding: "utf8" });
  const sent = JSON.parse(readFileSync(join(dir, "do.json"), "utf8"));
  const closed = JSON.parse(readFileSync(join(dir, "close.json"), "utf8"));
  rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /2\/2 launches returned a terminal/);
  assert.equal(sent.argv[0], "claude");
  assert.equal(sent.focus, false);
  assert.deepEqual(closed, { id: "tbNEW", confirmed: true });
});

test("the probe fails when a launch gets no terminal", () => {
  const dir = mkdtempSync(join(tmpdir(), "launch-tab-"));
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/launch-probe.js"), "--space", "sp1", "--count", "1"],
    { env: { ...process.env, HERDR_APP: STUB, STUB_DIR: dir, STUB_MODE: "refuse" }, encoding: "utf8" });
  rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /0\/1 launches returned a terminal/);
});

test("a launch without a space or a name is refused before tab.new runs", () => {
  const dir = mkdtempSync(join(tmpdir(), "launch-tab-"));
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/launch-tab.js"), JSON.stringify({ argv: ["claude"] })],
    { env: { ...process.env, HERDR_APP: STUB, STUB_DIR: dir, STUB_MODE: "ok" }, encoding: "utf8" });
  rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 64);
  assert.match(r.stderr, /space and name/);
});
