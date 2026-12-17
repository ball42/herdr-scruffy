// A run whose terminal was closed says so in its own runstate file, so the note an agent's hook
// writes from that file doesn't call it running. The same sh runs here and on another machine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { readRunState } from "../herdr/mods/herdr-signals/model.js";
import { SAVE_STOPPED, stopRuns, stoppedArgs } from "../herdr/mods/herdr-signals/stopped.js";

const running = (terminal, at, extra = "") => `{"state":"running","exit":null,"terminal":"${terminal}","at":${at}${extra}}\n`;

function folder(files) {
  const home = mkdtempSync(join(tmpdir(), "kit-stopped-"));
  const dir = join(home, ".config", "herdr-kit", "runstate");
  mkdirSync(dir, { recursive: true });
  for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, `${f}.json`), text);
  const read = () => Object.fromEntries(readdirSync(dir).map((f) => [f.replace(/\.json$/, ""), JSON.parse(readFileSync(join(dir, f), "utf8"))]));
  const save = (args) => {
    const r = spawnSync("/bin/sh", ["-c", SAVE_STOPPED, "sh", ...args], { encoding: "utf8", env: { PATH: "/usr/bin:/bin", HOME: home } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, "");
  };
  return { read, save };
}

/** What herdr-signals makes of those files once `closed` is gone: the states, after both looks. */
function look(files, machine = null) {
  const pre = machine ? `${machine}/` : "";
  const states = {};
  for (const [k, d] of Object.entries(files)) {
    const s = readRunState(d);
    states[pre + k] = { ...s, terminal: s.terminal ? pre + s.terminal : null };
  }
  const at = (readAt) => ({ terminals: [{ address: `${pre}t9` }], panes: [], machines: [{ name: machine, layout: "ready" }], readAt: () => readAt });
  const first = stopRuns(states, {}, at(0), 1000);
  return { raw: states, states: stopRuns(states, first.seen, at(2000), 3000).states };
}

for (const machine of [null, "studio"]) {
  test(`a closed run is saved as stopped and its later steps as skipped, ${machine ? "on another machine" : "here"}`, () => {
    const label = 'ship "it", {now}';
    const f = folder({ "t9-a1": running("t42", 500, `,"rest":["b2","c3"],"label":${JSON.stringify(label)}`), "t9-c3": '{"state":"done","exit":0,"terminal":"t40","at":400}\n' });
    const { raw, states } = look(f.read(), machine);
    const args = stoppedArgs(raw, states);
    assert.deepEqual([...args], [[machine, ["t9-a1", "t42", "500", "b2 c3"]]]);
    f.save(args.get(machine));
    const saved = f.read();
    assert.deepEqual(Object.keys(saved).sort(), ["t9-a1", "t9-b2", "t9-c3"], "no temp file stays");
    assert.deepEqual(saved["t9-a1"], { state: "stopped", exit: null, terminal: "t42", at: 500, rest: ["b2", "c3"], label });
    for (const k of ["t9-b2", "t9-c3"]) assert.deepEqual(saved[k], { state: "skipped", exit: null, terminal: "t42", at: 500 });
    // Read back, the rail shows what it showed, and there is nothing left to save.
    const again = look(saved, machine);
    const bare = ({ rest, ...s }) => s;
    for (const k of Object.keys(states)) assert.deepEqual(bare(again.states[k]), bare(states[k]), k);
    assert.equal(stoppedArgs(again.raw, again.states).size, 0);
  });
}

test("a run still going stays running", () => {
  const f = folder({ "t9-a1": running("t42", 500) });
  const raw = { "t9-a1": readRunState(f.read()["t9-a1"]) };
  const open = { terminals: [{ address: "t9" }, { address: "t42" }], panes: [], machines: [{ name: null, layout: "ready" }], readAt: () => 9 };
  assert.equal(stoppedArgs(raw, stopRuns(raw, {}, open, 1).states).size, 0);
  // It ended, or started again, between the look and the save: that stands.
  for (const now of ['{"state":"done","exit":0,"terminal":"t42","at":600}\n', running("t50", 700), running("t42", 701)]) {
    const g = folder({ "t9-a1": now });
    g.save(["t9-a1", "t42", "500", "b2"]);
    assert.deepEqual(g.read(), { "t9-a1": JSON.parse(now) });
  }
});

test("a later step that has run by itself since keeps its own result", () => {
  const f = folder({ "t9-a1": running("t42", 500, ',"rest":["b2","c3"]'), "t9-b2": '{"state":"done","exit":0,"terminal":"t50","at":600}\n', "t9-c3": running("t51", 450) });
  const before = f.read();
  f.save(["t9-a1", "t42", "500", "b2 c3"]);
  const { "t9-a1": a, ...others } = f.read();
  assert.equal(a.state, "stopped");
  assert.deepEqual(others, { "t9-b2": before["t9-b2"], "t9-c3": before["t9-c3"] });
});

test("what a file holds never runs, and one missing file doesn't stop the rest", () => {
  const f = folder({ "t9-b2": running("t42", 500, ',"label":"$(touch PWNED) `id` \\\\ %s"') });
  f.save(["t9-gone", "t1", "5", "", "t9-b2", "t42", "500", ""]);
  assert.equal(f.read()["t9-b2"].state, "stopped");
  assert.equal(f.read()["t9-b2"].label, "$(touch PWNED) `id` \\ %s");
});
