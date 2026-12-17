import { test } from "node:test";
import assert from "node:assert/strict";
import { cacheMinutes, coldIn, isCold } from "../herdr/mods/herdr-signals/cold.js";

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

test("isCold: a 1-hour cache is warm at 59 minutes and cold at 60", () => {
  assert.equal(isCold(1, "idle", 1 + 59 * MIN, 60), false);
  assert.equal(isCold(1, "idle", 1 + 60 * MIN, 60), true);
});

test("cacheMinutes: the recorded lifetime wins, config covers a session without one, 0 is off", () => {
  assert.equal(cacheMinutes(60, 5), 60);
  assert.equal(cacheMinutes(5, 60), 5);
  for (const r of [null, undefined, 0, -1, NaN, "60"]) assert.equal(cacheMinutes(r, 5), 5, String(r));
  for (const c of [0, -1, NaN, undefined, null, "5"]) assert.equal(cacheMinutes(60, c), 0, String(c));
});

test("coldIn: the last 10 minutes of an hour, rounded down, until it is cold", () => {
  const at = (ms) => coldIn(1, "idle", 1 + ms, 60);
  assert.equal(at(50 * MIN - 1), null);
  assert.equal(at(50 * MIN), 10);
  assert.equal(at(50 * MIN + 1), 9);
  assert.equal(at(59 * MIN + 1), 0);
  assert.equal(at(60 * MIN - 1), 0);
  assert.equal(at(60 * MIN), null);
});

test("coldIn: a 5-minute cache counts only its last minute", () => {
  assert.equal(coldIn(1, "done", 1 + 4 * MIN - 1, 5), null);
  assert.equal(coldIn(1, "done", 1 + 4 * MIN, 5), 1);
  assert.equal(coldIn(1, "done", 1 + 5 * MIN - 1, 5), 0);
});

test("coldIn: nothing while working or blocked, when off, or without a stamp", () => {
  const now = 1 + 55 * MIN;
  for (const s of ["working", "blocked", "unknown", undefined]) assert.equal(coldIn(1, s, now, 60), null, String(s));
  for (const m of [0, -1, NaN, undefined, null, "60"]) assert.equal(coldIn(1, "idle", now, m), null, String(m));
  for (const t of [null, undefined, 0, NaN, "5", -3]) assert.equal(coldIn(t, "idle", now, 60), null, String(t));
});
