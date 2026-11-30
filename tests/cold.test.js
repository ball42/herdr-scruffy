import { test } from "node:test";
import assert from "node:assert/strict";
import { isCold } from "../herdr/mods/herdr-signals/cold.js";

const MIN = 60_000;

test("isCold: the boundary is inclusive at the window", () => {
  assert.equal(isCold(0 + 1, "idle", 1 + 5 * MIN - 1, 5), false);
  assert.equal(isCold(1, "idle", 1 + 5 * MIN, 5), true);
  assert.equal(isCold(1, "done", 1 + 60 * MIN, 5), true);
});

test("isCold: 0, negative or junk minutes is off", () => {
  for (const m of [0, -1, NaN, undefined, null, "5"]) assert.equal(isCold(1, "idle", 1e12, m), false, String(m));
});

test("isCold: a working or blocked Claude is never cold", () => {
  for (const s of ["working", "blocked", "unknown", undefined]) assert.equal(isCold(1, s, 1e12, 5), false, String(s));
});

test("isCold: a missing or junk stamp is not cold", () => {
  for (const t of [null, undefined, 0, NaN, "5", -3]) assert.equal(isCold(t, "idle", 1e12, 5), false, String(t));
});
