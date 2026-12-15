// A Run card is offered only when its command block is closed.
// A reply cut off mid-fence (a truncated model turn) must not hand the user a
// partial script. Both hooks read cards through cards.js (Claude's name-hook
// and Codex's run-card-hook call nextRuns), so these cover both.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/gpui-stub.js";
import { runCards, nextRuns } from "../claude/cards.js";

const { planRuns } = await import("../herdr/mods/kit-rail/look.js");

const B = String.fromCharCode(96); // a backtick
const F = B + B + B;
const T = "~~~";
const AI = "## Your action items";
const strip = (r) => r.map(({ id, ...rest }) => rest);
const msg = (...parts) => parts.join("\n");

test("an unclosed backtick fence under a Run label is no card", () => {
  assert.deepEqual(runCards(msg(AI, "", "**▶ Run:** check", "", F + "sh", "printf ok")), []);
  assert.deepEqual(runCards(msg("**▶ Run:** check", "", F + "sh", "printf ok", "")), [], "a closing card without the section too");
});

test("an unclosed tilde fence is no card; a closing fence of the other kind doesn't close it", () => {
  assert.deepEqual(runCards(msg(AI, "", "**▶ Run:** check", "", T + "sh", "printf ok")), []);
  assert.deepEqual(runCards(msg(AI, "", "**▶ Run:** check", "", T + "sh", "printf ok", F)), []);
  assert.deepEqual(runCards(msg(AI, "", "**▶ Run:** check", "", F + B + "sh", "printf ok", F)), [], "a shorter fence doesn't close a longer one");
});

test("closed backtick, tilde and long fences keep their command text exactly", () => {
  assert.deepEqual(strip(runCards(msg(AI, "", "**▶ Run:** a", "", F + "sh", "printf ok", F))), [{ label: "a", command: "printf ok" }]);
  assert.deepEqual(strip(runCards(msg(AI, "", "**▶ Run:** b", "", T + "sh", "npm test \\", "  --watch=false", T))), [{ label: "b", command: "npm test \\\n  --watch=false" }]);
  assert.deepEqual(strip(runCards(msg(AI, "", "**▶ Run:** c", "", F + B + "sh", "echo one", F + B))), [{ label: "c", command: "echo one" }]);
});

test("a complete independent card before a cut-off one is kept", () => {
  const m = msg(AI, "", "**▶ Run:** fine", "", F + "sh", "npm test", F, "", "**▶ Run:** cut", "", F + "sh", "rm -rf build &&");
  assert.deepEqual(strip(runCards(m)), [{ label: "fine", command: "npm test" }]);
});

test("a numbered set with a cut-off step has no Run all, and its complete steps stay", () => {
  const m = msg(AI, "", "**▶ Run 1/2:** build", "", F + "sh", "npm run build", F, "", "**▶ Run 2/2:** ship", "", F + "sh", "npm run");
  const runs = runCards(m);
  assert.deepEqual(strip(runs), [{ label: "build", command: "npm run build", step: 1, of: 2 }]);
  const plan = planRuns({ address: "t1", runs }, {});
  assert.equal(plan.length, 1);
  assert.deepEqual(plan[0].gaps, [{ step: 2, why: "missing" }], "the rail says step 2 is missing");
  assert.ok(plan[0].wait !== null, "a set with a gap offers no Run all");
});

test("nextRuns (both hooks' path) never takes a cut-off card, and keeps the open ones", () => {
  const kept = nextRuns([], msg(AI, "", "**▶ Run:** old", "", F + "sh", "ls", F));
  assert.equal(kept.length, 1);
  const next = nextRuns(kept, msg("Working on it.", "", "**▶ Run:** cut", "", F + "sh", "printf ok"));
  assert.deepEqual(strip(next), [{ label: "old", command: "ls" }]);
});
