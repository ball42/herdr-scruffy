import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/gpui-stub.js";
import { keyboardLanding } from "../herdr/mods/kit-rail/land.js";
import { landPick, landed } from "../herdr/mods/herdr-signals/grid.js";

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
