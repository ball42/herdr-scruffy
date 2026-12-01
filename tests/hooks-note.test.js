import { test } from "node:test";
import assert from "node:assert/strict";
import { HOOKS_GRACE_MS, hooksMissing, isClaude, trackSeen } from "../herdr/mods/herdr-signals/hooks-note.js";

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

test("isClaude: by app or program key, unknown counts as Claude", () => {
  assert.equal(isClaude({ app: "claude-code", program: { key: null } }), true);
  assert.equal(isClaude({ app: null, program: { key: "claude" } }), true);
  assert.equal(isClaude({ app: null, program: { key: null } }), true);
  assert.equal(isClaude({}), true);
  assert.equal(isClaude({ app: "codex", program: { key: "codex" } }), false);
  assert.equal(isClaude({ app: null, program: { key: "codex" } }), false);
});

test("hooks note: a Codex-only window never shows it; a mixed one checks the Claudes", () => {
  const codex = { address: "x", app: "codex", program: { key: "codex" } };
  const claude = { address: "c", app: "claude-code", program: { key: "claude" } };
  const seen = { x: OLD, c: OLD };
  const check = (agents) => hooksMissing(agents.filter(isClaude).map((a) => a.address), seen, {}, NOW);
  assert.equal(check([codex]), false);
  assert.equal(check([codex, claude]), true);
});
