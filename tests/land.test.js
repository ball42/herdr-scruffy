import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/gpui-stub.js";
import { keyboardLanding } from "../herdr/mods/kit-rail/land.js";
import { landPick, landStep, landed } from "../herdr/mods/herdr-signals/grid.js";

const { cardClick } = await import("../herdr/mods/kit-rail/look.js");

test("every jump lands now and leaves a request for herdr-signals to make sure", () => {
  assert.deepEqual(keyboardLanding({ focus: "t1" }, "s1"), { terminal: "t1", request: { address: "t1", space: "s1", grid: false } });
  assert.deepEqual(keyboardLanding({ grid: "t1" }, "s1"), { terminal: "t1", request: { address: "t1", space: "s1", grid: true } });
  assert.deepEqual(keyboardLanding({ spotlight: "t2" }, "s1").request, { address: "t2", space: "s1", grid: false });
});

test("nothing to land on gives null", () => {
  assert.equal(keyboardLanding(null), null);
  assert.equal(keyboardLanding({}), null);
});

test("every cardClick result has a landing", () => {
  const cases = [
    cardClick("t1", "s1", { view: "focus" }),
    cardClick("t1", "s1", { view: "grid", space: "s2" }),
    cardClick("t1", "s1", { view: "grid", space: "s1", tiles: ["t1"] }),
    cardClick("t1", "s1", { view: "grid", space: "s1", spotlight: "t9" }),
  ];
  for (const act of cases) assert.equal(keyboardLanding(act, "s1")?.terminal, "t1", JSON.stringify(act));
});

const want = (o = {}) => ({ address: "t5", space: "s2", grid: false, at: 1000, ...o });

test("landPick waits for the Claude's space to be shown", () => {
  assert.equal(landPick(want(), { space: "s1", view: "grid" }, 1100), null);
  assert.equal(landPick(want(), { space: "s2", view: "grid" }, 1100), "t5");
  assert.equal(landPick(want(), { space: "s2", view: "focus" }, 1100), "t5");
});

test("landPick waits for the grid when the click opened it", () => {
  assert.equal(landPick(want({ grid: true }), { space: "s2", view: "focus" }, 1100), null);
  assert.equal(landPick(want({ grid: true }), { space: "s2", view: "grid" }, 1100), "t5");
});

test("landPick: no request waits, a stale one is dropped", () => {
  assert.equal(landPick(null, { space: "s1", view: "focus" }, 1), null);
  assert.equal(landPick(want({ at: 0 }), { space: "s2", view: "focus" }, 6000), "drop");
});

test("landed: in the grid only the tile counts, not the model pane behind it", () => {
  assert.equal(landed({ terminal: "t5", pane: null }, "t5", "grid"), true);
  assert.equal(landed({ terminal: "t5", pane: "p1" }, "t5", "grid"), false);
  assert.equal(landed({ terminal: "t5", pane: "p1" }, "t5", "focus"), true);
  assert.equal(landed({ terminal: "t1", pane: null }, "t5", "grid"), false);
  assert.equal(landed(null, "t5", "focus"), false);
});

const st = (o = {}) => ({ f: { terminal: "t5", pane: "p1" }, view: "grid", tiled: false, blocked: false, maxTries: 20, ...o });

test("landStep sends until landed, remembering where the person came from", () => {
  let r = landStep("t5", st({ f: { terminal: "t1", pane: null } }), null);
  assert.equal(r.send, true);
  assert.equal(r.mem.from, "t1");
  r = landStep("t5", st(), r.mem);
  assert.equal(r.send, true);
  r = landStep("t5", st({ f: { terminal: "t5", pane: null } }), r.mem);
  assert.deepEqual([r.send, r.done], [false, true]);
});

test("landStep: a null or stale reading right after a send is not moving on", () => {
  let r = landStep("t5", st({ f: { terminal: "t1", pane: null } }), null);
  r = landStep("t5", st({ f: null }), r.mem);
  assert.equal(r.done, false);
  r = landStep("t5", st({ f: { terminal: "t1", pane: null } }), r.mem);
  assert.equal(r.done, false, "still the terminal the click came from");
  r = landStep("t5", st({ f: { terminal: "t9", pane: null } }), r.mem);
  assert.deepEqual([r.send, r.done], [false, true], "a third terminal: the person moved on");
});

test("landStep stops two sends after the tile is published, at the cap, and while a kit dialog is up", () => {
  let r = landStep("t5", st({ tiled: true }), null);
  r = landStep("t5", st({ tiled: true }), r.mem);
  r = landStep("t5", st({ tiled: true }), r.mem);
  assert.deepEqual([r.send, r.done], [false, true]);
  assert.equal(landStep("t5", st({ maxTries: 2 }), { tries: 2, from: null, afterTile: 0 }).done, true);
  assert.deepEqual(landStep("t5", st({ blocked: true }), null).send, false);
});
