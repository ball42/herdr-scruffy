import { test } from "node:test";
import assert from "node:assert/strict";
import { HOOKS_GRACE_MS, HOOKS_NOTES, hooksFolder, hooksInstalled, hooksMissing, isClaude, isLocal, trackSeen } from "../herdr/mods/herdr-signals/hooks-note.js";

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

test("hooks note: the strip has a glyph and a few words for each state", () => {
  for (const n of Object.values(HOOKS_NOTES)) { assert.match(n.text, /^⚠ hooks /); assert.ok(n.text.length <= 24); assert.ok(n.tip.length > n.text.length); }
  assert.match(HOOKS_NOTES.off.tip, /\.\/install\.sh --hooks/);
});

test("hooksInstalled: the kit's own entry or its plugin in Claude Code's settings, and no other", () => {
  const cmd = (command) => JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: "command", command }] }] } });
  assert.equal(hooksInstalled(cmd('node "/x/claude/name-hook.mjs"')), true);
  assert.equal(hooksInstalled(cmd("/x/guard.sh")), false);
  assert.equal(hooksInstalled('{"enabledPlugins":{"scruffyherdr@scruffyherdr":true}}'), true);
  assert.equal(hooksInstalled('{"enabledPlugins":{"scruffyherdr@scruffyherdr":false}}'), false);
  assert.equal(hooksInstalled('{"permissions":{"allow":["Read(/x/name-hook.mjs)"]}}'), false);
  for (const t of [null, "{", "null", "[]"]) assert.equal(hooksInstalled(t), false);
});

test("hooksFolder: the folder install was run from, short under home, or null", () => {
  assert.equal(hooksFolder({ root: "/home/test/code/kit" }, "/home/test"), "~/code/kit");
  assert.equal(hooksFolder({ root: "/opt/kit" }, "/home/test"), "/opt/kit");
  assert.equal(hooksFolder({ root: "/home/tester/kit" }, "/home/test"), "/home/tester/kit");
  assert.equal(hooksFolder(null, "/home/test"), null);
});

test("isLocal: another machine's agent has the machine in its address", () => {
  assert.equal(isLocal({ address: "t1" }), true);
  assert.equal(isLocal({ address: "studio/t1" }), false);
});
