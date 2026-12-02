import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/gpui-stub.js";
import { keyboardLanding, LAND_AFTER_MS } from "../herdr/mods/kit-rail/land.js";
import { landPick } from "../herdr/mods/herdr-signals/grid.js";

const { cardClick } = await import("../herdr/mods/kit-rail/look.js");

test("a focus click lands on the terminal after the click's own focus handling", () => {
  assert.deepEqual(keyboardLanding({ focus: "t1" }, {}), { terminal: "t1", via: "now" });
  assert.ok(LAND_AFTER_MS > 0);
});

test("opening the grid on a Claude leaves the landing to herdr-signals, which builds the tile", () => {
  assert.deepEqual(keyboardLanding({ grid: "t1" }, {}), { terminal: "t1", via: "signals" });
});

test("a spotlight that changes waits for the re-tile; the one already up is focused at once", () => {
  assert.deepEqual(keyboardLanding({ spotlight: "t2" }, { spotlight: "t1" }), { terminal: "t2", via: "signals" });
  assert.deepEqual(keyboardLanding({ spotlight: "t2" }, { spotlight: null }), { terminal: "t2", via: "signals" });
  assert.deepEqual(keyboardLanding({ spotlight: "t2" }, { spotlight: "t2" }), { terminal: "t2", via: "now" });
});

test("nothing to land on gives null", () => {
  assert.equal(keyboardLanding(null, {}), null);
  assert.equal(keyboardLanding({}, {}), null);
});

test("every cardClick result has a landing", () => {
  const cases = [
    cardClick("t1", "s1", { view: "focus" }),
    cardClick("t1", "s1", { view: "grid", space: "s2" }),
    cardClick("t1", "s1", { view: "grid", space: "s1", tiles: ["t1"] }),
    cardClick("t1", "s1", { view: "grid", space: "s1", spotlight: "t9" }),
  ];
  for (const act of cases) assert.ok(keyboardLanding(act, {}), JSON.stringify(act));
});

test("landPick: a grid landing on the asked Claude focuses its terminal", () => {
  const want = { address: "t1", at: 1000 };
  assert.equal(landPick(want, { land: "focus", req: { address: "t1" }, spotlight: null, retiled: false }, 1500), "t1");
  assert.equal(landPick(want, { land: "spotlight", req: { address: "t1" }, spotlight: "t1", retiled: true }, 1500), "t1");
  assert.equal(landPick(want, { land: "focus", req: { address: "t2" }, spotlight: null, retiled: false }, 1500), null);
});

test("landPick: a spotlight request waits for the re-tile that applies it", () => {
  const want = { address: "t2", at: 1000 };
  assert.equal(landPick(want, { land: null, req: null, spotlight: "t2", retiled: false }, 1100), null);
  assert.equal(landPick(want, { land: null, req: null, spotlight: "t1", retiled: true }, 1100), null);
  assert.equal(landPick(want, { land: null, req: null, spotlight: "t2", retiled: true }, 1100), "t2");
});

test("landPick: no request waits, a stale one is dropped", () => {
  assert.equal(landPick(null, { retiled: true, spotlight: "t1" }, 1), null);
  assert.equal(landPick({ address: "t1", at: 0 }, { land: "focus", req: { address: "t1" } }, 6000), "drop");
});
