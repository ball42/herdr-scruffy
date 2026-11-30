import { test } from "node:test";
import assert from "node:assert/strict";
import { HOOKS_GRACE_MS, hooksMissing, trackSeen } from "../herdr/mods/herdr-signals/hooks-note.js";

const NOW = 10_000_000;
const OLD = NOW - HOOKS_GRACE_MS - 1;

test("hooks note: never with no Claudes", () => {
  assert.equal(hooksMissing([], {}, {}, NOW), false);
});

test("hooks note: not while every Claude is young", () => {
  assert.equal(hooksMissing(["a"], { a: NOW - 30_000 }, {}, NOW), false);
});

test("hooks note: an old Claude with no names files", () => {
  assert.equal(hooksMissing(["a", "b"], { a: OLD, b: NOW }, {}, NOW), true);
});

test("hooks note: gone once any current Claude has a names file", () => {
  assert.equal(hooksMissing(["a", "b"], { a: OLD, b: OLD }, { b: { name: "x" } }, NOW), false);
  // a file for a Claude that is gone doesn't count
  assert.equal(hooksMissing(["a"], { a: OLD }, { z: {} }, NOW), true);
});

test("trackSeen keeps first-seen times and drops the gone", () => {
  assert.deepEqual(trackSeen({ a: 1, z: 2 }, ["a", "b"], 5), { a: 1, b: 5 });
});
