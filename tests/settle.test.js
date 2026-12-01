import { test } from "node:test";
import assert from "node:assert/strict";
import { pruneSettle, settleToggle, settledNow } from "../herdr/mods/herdr-signals/settle.js";
import { PIN_GRACE_MS } from "../herdr/mods/herdr-signals/pins.js";
import { attentionStep, buildModel } from "../herdr/mods/herdr-signals/model.js";
import { summary } from "../herdr/mods/herdr-signals/policy.js";
import "./support/gpui-stub.js";

const { settleSet, snoozeLabel, snoozeControls } = await import("../herdr/mods/kit-rail/look.js");

const ag = (address, status, extra = {}) => ({ address, tab: "t1", space: "s1", space_name: "S", status, seq: 0, ...extra });
const model = (agents, settle) => buildModel(agents, {}, attentionStep({}, agents, 0), "s1", {}, 0, [], {}, {}, null, settle);

test("settleToggle: settles a done or idle Claude, and a second call undoes it", () => {
  const on = settleToggle({}, "a", "done", 100);
  assert.deepEqual(on, { a: { at: 100 } });
  assert.deepEqual(settleToggle(on, "a", "done", 200), {});
  assert.deepEqual(settleToggle({}, "b", "idle", 5), { b: { at: 5 } });
});

test("settleToggle: a working or blocked Claude can't be settled, but a settled one can be undone", () => {
  assert.deepEqual(settleToggle({}, "a", "blocked", 1), {});
  assert.deepEqual(settleToggle({}, "a", "working", 1), {});
  assert.deepEqual(settleToggle({ a: { at: 1 } }, "a", "working", 2), {});
  assert.deepEqual(settleToggle(null, "a", "done", 1), { a: { at: 1 } });
});

test("look.js settleSet writes what settle.js reads", () => {
  assert.deepEqual(settleSet({}, "a", "done", 7), settleToggle({}, "a", "done", 7));
  assert.deepEqual(settleSet({ a: { at: 7 } }, "a", "done", 8), {});
  assert.deepEqual(settleSet({}, "a", "blocked", 8), {});
});

test("settledNow: only done and idle hold a settle", () => {
  assert.equal(settledNow({ at: 1 }, "done"), true);
  assert.equal(settledNow({ at: 1 }, "idle"), true);
  assert.equal(settledNow({ at: 1 }, "working"), false);
  assert.equal(settledNow({ at: 1 }, "blocked"), false);
  assert.equal(settledNow(undefined, "done"), false);
  assert.equal(settledNow("x", "done"), false);
});

test("pruneSettle: the next turn (working or blocked) unsettles", () => {
  const s = { a: { at: 1 }, b: { at: 1 }, c: { at: 1 } };
  const r = pruneSettle(s, [ag("a", "done"), ag("b", "working"), ag("c", "blocked")], {}, 10);
  assert.deepEqual(r.settle, { a: { at: 1 } });
  assert.equal(r.changed, true);
  assert.equal(pruneSettle({ a: { at: 1 } }, [ag("a", "idle")], {}, 10).changed, false);
});

test("pruneSettle: a gone terminal is dropped after the grace, not before", () => {
  const s = { gone: { at: 1 } };
  let r = pruneSettle(s, [], {}, 1000);
  assert.deepEqual(r.settle, s);
  assert.equal(r.changed, false);
  assert.deepEqual(r.missing, { gone: 1000 });
  r = pruneSettle(s, [], r.missing, 1000 + PIN_GRACE_MS - 1);
  assert.deepEqual(r.settle, s);
  r = pruneSettle(s, [], r.missing, 1000 + PIN_GRACE_MS);
  assert.deepEqual(r, { settle: {}, missing: {}, changed: true });
  // Back within the grace: the missing mark is forgotten.
  r = pruneSettle(s, [], { gone: 1000 }, 2000);
  assert.deepEqual(pruneSettle(s, [ag("gone", "done")], r.missing, 3000).missing, {});
});

test("pruneSettle: junk in kit.settle is dropped", () => {
  assert.equal(pruneSettle({ a: "x" }, [ag("a", "done")], {}, 1).changed, true);
  assert.deepEqual(pruneSettle(undefined, [], {}, 1), { settle: {}, missing: {}, changed: false });
});

test("model: a settled done Claude is dimmed in place and keeps rail order", () => {
  const agents = [ag("a", "done"), ag("b", "done"), ag("c", "working")];
  const m = model(agents, { a: { at: 1 } });
  assert.deepEqual(m.agents.map((r) => r.address), ["a", "b", "c"]);
  const a = m.agents[0];
  assert.equal(a.settled, true);
  assert.equal(a.snoozed, true);
  assert.equal(a.attention.pulse, false);
  assert.equal(m.agents[1].settled, false);
  assert.equal(m.agents[1].snoozed, false);
});

test("model: a blocked Claude is never hidden by a settle, even a stale one", () => {
  const m = model([ag("a", "blocked")], { a: { at: 1 } });
  const a = m.agents[0];
  assert.equal(a.settled, false);
  assert.equal(a.snoozed, false);
  assert.equal(a.attention.pulse, true);
});

test("summary: the DONE count leaves out settled Claudes", () => {
  const m = model([ag("a", "done"), ag("b", "done"), ag("c", "done")], { a: { at: 1 } });
  const s = summary(m.agents);
  assert.equal(s.done, 2);
  assert.equal(s.held, 0);
  assert.equal(s.top, "b");
});

test("model: settled wins over focus mode's hold, so it isn't counted as held", () => {
  const agents = [ag("a", "done")];
  const m = buildModel(agents, {}, attentionStep({}, agents, 0), "s1", {}, 0, [], {}, {}, { since: 1 }, { a: { at: 1 } });
  assert.equal(m.agents[0].snooze_focus, false);
  assert.equal(summary(m.agents).held, 0);
});

test("settled row: label says settled, and the controls offer unsettle", () => {
  const m = model([ag("a", "done"), ag("b", "working")], { a: { at: 1 } });
  assert.equal(snoozeLabel(m.agents[0]), "✓ settled");
  const ids = (el) => el.calls.flatMap(([k, ...a]) => (k === "children" ? a[0] : k === "child" ? [a[0]] : [])).length;
  assert.equal(ids(snoozeControls({}, "x", m.agents[0], () => {})), 1);
  // A working Claude has no settle pill (three snooze choices only).
  assert.equal(ids(snoozeControls({}, "x", m.agents[1], () => {})), 3);
  // A done one has the settle pill too.
  assert.equal(ids(snoozeControls({}, "x", { ...m.agents[1], status: "done" }, () => {})), 4);
});

test("pruneSettle: a turn missed between polls wakes a settle (stop_at after it)", () => {
  const settle = { a: { at: 1000 } };
  const r = pruneSettle(settle, [ag("a", "done")], {}, 5000, { a: { stop_at: 3000 } });
  assert.deepEqual(r.settle, {});
  assert.equal(r.changed, true);
});

test("pruneSettle: a stop_at before the settle keeps it", () => {
  const settle = { a: { at: 1000 } };
  const r = pruneSettle(settle, [ag("a", "done")], {}, 5000, { a: { stop_at: 900 } });
  assert.deepEqual(r.settle, settle);
  assert.equal(r.changed, false);
});

test("pruneSettle: missing names data keeps the old behaviour", () => {
  const settle = { a: { at: 1000 } };
  for (const files of [undefined, null, {}, { a: {} }, { a: { stop_at: null } }]) {
    assert.deepEqual(pruneSettle(settle, [ag("a", "done")], {}, 5000, files).settle, settle);
  }
});
