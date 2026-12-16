import { test } from "node:test";
import assert from "node:assert/strict";
import { dialogSize, jumpFilter, jumpRows, jumpStart, jumpStep, rowScore, stateOf, tokenScore } from "../herdr/mods/kit-jump/jump.js";
import { JUMP_DIALOG } from "../herdr/mods/herdr-signals/strip-fit.js";

const row = (name, space = "", state = "idle", address = `t-${name}`) => ({ address, name, space, state });
const names = (rows) => rows.map((r) => r.name);

test("dialog size matches what herdr-signals opens", () => {
  assert.deepEqual(dialogSize(), JUMP_DIALOG);
});

test("jumpRows: every Claude in rail order, with name, space and state", () => {
  const rows = jumpRows([
    { address: "a", name: "api", space_name: "Work", status: "blocked", settled: false },
    { address: "b", name: "docs", space_name: "Home", status: "done", settled: true },
    { name: "no address" },
    null,
  ]);
  assert.deepEqual(rows, [
    { address: "a", name: "api", space: "Work", state: "blocked" },
    { address: "b", name: "docs", space: "Home", state: "settled" },
  ]);
  assert.deepEqual(jumpRows(undefined), []);
});

test("stateOf: settled beats done; unknown reads idle", () => {
  assert.equal(stateOf({ status: "done", settled: true }), "settled");
  assert.equal(stateOf({ status: "working" }), "working");
  assert.equal(stateOf({ status: "???" }), "idle");
  assert.equal(stateOf({ status: "done", stopped: { since: 1 } }), "stopped", "one that stopped without finishing isn't done");
  assert.equal(stateOf({ status: "done", stopped: { since: 1 }, settled: true }), "settled");
});

test("tokenScore: prefix > word start > substring > subsequence > none", () => {
  const p = tokenScore("api", "api server");
  const w = tokenScore("ser", "api server");
  const s = tokenScore("erv", "api server");
  const q = tokenScore("asv", "api server");
  assert.ok(p > w && w > s && s > q && q > 0);
  assert.equal(tokenScore("xyz", "api server"), null);
  assert.equal(tokenScore("", "anything"), 0);
});

test("tokenScore: a subsequence in order matches, out of order does not; word-initial letters score more", () => {
  assert.equal(tokenScore("vs", "sv"), null);
  assert.ok(tokenScore("ps", "pick server") > tokenScore("ps", "xpxxxsxx"));
});

test("jumpFilter: an empty query keeps rail order", () => {
  const rows = [row("zeta"), row("alpha"), row("mid")];
  assert.deepEqual(names(jumpFilter(rows, "")), ["zeta", "alpha", "mid"]);
  assert.deepEqual(names(jumpFilter(rows, "   ")), ["zeta", "alpha", "mid"]);
});

test("jumpFilter: prefix first, then word start, then substring, then subsequence", () => {
  const rows = [row("xxapixx"), row("my api"), row("api"), row("a-p-i")];
  const out = names(jumpFilter(rows, "api"));
  assert.equal(out[0], "api");
  assert.ok(out.indexOf("my api") < out.indexOf("xxapixx"));
  assert.ok(out.indexOf("xxapixx") < out.indexOf("a-p-i"));
});

test("jumpFilter: ties keep rail order, case is ignored, non-matches drop out", () => {
  const rows = [row("beta one"), row("Beta two"), row("gamma")];
  assert.deepEqual(names(jumpFilter(rows, "BETA")), ["beta one", "Beta two"]);
});

test("jumpFilter: the space name matches too, but a name match ranks above it", () => {
  const rows = [row("docs", "Alpha"), row("alpha-api", "Home"), row("misc", "Zed")];
  assert.deepEqual(names(jumpFilter(rows, "alpha")), ["alpha-api", "docs"]);
  // Two tokens: one for the name, one for the space.
  assert.deepEqual(names(jumpFilter(rows, "docs alp")), ["docs"]);
  assert.equal(rowScore(row("docs", "Alpha"), "docs zzz"), null);
});

test("jumpStep: typing filters and puts the cursor on the best match; backspace undoes", () => {
  const rows = [row("alpha"), row("beta")];
  let r = jumpStep({ ...jumpStart(), index: 1 }, { keystroke: "b", key_char: "b" }, rows);
  assert.deepEqual(r.state, { query: "b", index: 0 });
  assert.equal(r.handled, true);
  r = jumpStep(r.state, { keystroke: "shift-e", key_char: "E" }, rows);
  assert.equal(r.state.query, "bE");
  r = jumpStep(r.state, { keystroke: "backspace" }, rows);
  assert.equal(r.state.query, "b");
  r = jumpStep({ query: "", index: 0 }, { keystroke: "space", key_char: " " }, rows);
  assert.equal(r.state.query, " ");
});

test("jumpStep: arrows move and stop at the ends", () => {
  const rows = [row("a"), row("b"), row("c")];
  let s = jumpStart();
  s = jumpStep(s, { keystroke: "up" }, rows).state;
  assert.equal(s.index, 0);
  s = jumpStep(s, { keystroke: "down" }, rows).state;
  s = jumpStep(s, { keystroke: "ctrl-n" }, rows).state;
  s = jumpStep(s, { keystroke: "down" }, rows).state;
  assert.equal(s.index, 2);
  s = jumpStep(s, { keystroke: "ctrl-p" }, rows).state;
  assert.equal(s.index, 1);
});

test("jumpStep: enter picks the filtered row under the cursor and closes; none matching picks nothing", () => {
  const rows = [row("alpha", "", "idle", "A"), row("beta", "", "idle", "B"), row("bravo", "", "idle", "C")];
  let r = jumpStep({ query: "b", index: 1 }, { keystroke: "enter" }, rows);
  assert.deepEqual([r.pick, r.close], ["C", true]);
  r = jumpStep({ query: "", index: 0 }, { keystroke: "enter" }, rows);
  assert.equal(r.pick, "A");
  r = jumpStep({ query: "zzz", index: 0 }, { keystroke: "enter" }, rows);
  assert.deepEqual([r.pick, r.close], [null, false]);
  r = jumpStep({ query: "", index: 0 }, { keystroke: "enter" }, []);
  assert.deepEqual([r.pick, r.close], [null, false]);
});

test("jumpStep: escape closes; chords and unknown keys change nothing", () => {
  const rows = [row("a")];
  assert.equal(jumpStep(jumpStart(), { keystroke: "escape" }, rows).close, true);
  for (const ev of [{ keystroke: "cmd-k", key_char: "k" }, { keystroke: "tab", key_char: "\t" }, { keystroke: "f5" }]) {
    const r = jumpStep(jumpStart(), ev, rows);
    assert.equal(r.handled, false);
    assert.deepEqual(r.state, jumpStart());
  }
});
