import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/gpui-stub.js";

const { div } = await import("gpui-kit");
const { HERE_BORDER, HERE_PAD, hereBar, hereBorder, hereFill, railRows, scrollStep } = await import("../herdr/mods/kit-rail/here.js");
const { railAgents } = await import("../herdr/mods/herdr-signals/rail-order.js");

test("scrollStep: no scroll on the first render", () => {
  assert.deepEqual(scrollStep(undefined, "t1", 3), { index: null, prev: "t1" });
});

test("scrollStep: a focus change scrolls to the new Claude's row", () => {
  assert.deepEqual(scrollStep("t1", "t2", 5), { index: 5, prev: "t2" });
});

test("scrollStep: a reorder with focus unchanged doesn't scroll", () => {
  assert.deepEqual(scrollStep("t2", "t2", 7), { index: null, prev: "t2" });
});

test("scrollStep: focus on a terminal that isn't a Claude doesn't scroll, and stays pending", () => {
  assert.deepEqual(scrollStep("t2", "sh", -1), { index: null, prev: "t2" });
});

test("scrollStep: a new Claude focused before its card exists is scrolled to when the card appears", () => {
  let s = scrollStep("t1", "t9", -1);
  assert.equal(s.index, null);
  s = scrollStep(s.prev, "t9", 6);
  assert.deepEqual(s, { index: 6, prev: "t9" });
  assert.equal(scrollStep(s.prev, "t9", 6).index, null, "only once");
});

test("scrollStep: back to a Claude, even at row 0, scrolls", () => {
  assert.deepEqual(scrollStep("sh", "t2", 0), { index: 0, prev: "t2" });
});

test("scrollStep: focus lost (null) doesn't scroll", () => {
  assert.deepEqual(scrollStep("t2", null, -1), { index: null, prev: null });
  assert.equal(scrollStep(null, "t2", 3).index, 3, "focus coming back scrolls");
});

test("hereBar: a 5-px bar in kit.here's colour, else foreground", () => {
  const calls = hereBar({ here: "#5fd4d0" }, { foreground: "#ffffff" }).calls;
  assert.ok(calls.some((c) => c[0] === "w" && c[1] === 5));
  assert.ok(calls.some((c) => c[0] === "bg" && c[1] === "#5fd4d0"));
  assert.ok(calls.some((c) => c[0] === "absolute"));
  assert.ok(hereBar(null, { foreground: "#fff" }).calls.some((c) => c[0] === "bg" && c[1] === "#fff"));
});

test("hereFill: kit.here's fill, else the theme's selected tint on a card's fill, solid", () => {
  assert.equal(hereFill({ hereFill: "#1d2a33" }, { selected: "#222" }), "#1d2a33");
  assert.equal(hereFill(null, { selected: "#222222", raised: "#111111" }), "#222222");
  assert.equal(hereFill(null, { selected: "#ffffff80", raised: "#000000" }), "#808080");
});

test("hereBar: the card's full height inside its border, clear of a needs-you outline", () => {
  const calls = hereBar({ here: "#5fd4d0" }, { foreground: "#fff" }).calls;
  const at = (k) => calls.find((c) => c[0] === k)?.[1];
  assert.ok(at("top") >= 2 && at("bottom") >= 2, "inside a 2-px outline");
  assert.ok(at("top") <= 2 && at("bottom") <= 2, "nearly the card's full height");
  assert.ok(at("left") >= 1, "inside a 2-px outline");
  assert.ok(calls.some((c) => c[0] === "rounded_full"));
  assert.ok(HERE_PAD.card > 5 + at("left") && HERE_PAD.chip > 5 + at("left") && HERE_PAD.open > 5 + at("left"), "every card reserves the bar's width");
});

const claude = (address, space) => ({ address, space });

test("railRows: the multi bar, each Claude with its place in its space's tray, loose rows, and each Claude's own row index", () => {
  const agents = [claude("a", "s1"), claude("b", "s1"), claude("c", "s2")];
  const { rows, rowOf } = railRows(agents, { bar: true, loose: [{ id: "r1" }] });
  assert.deepEqual(rows.map((r) => r.kind), ["bar", "claude", "claude", "claude", "looseHead", "loose"]);
  assert.deepEqual(rows.filter((r) => r.kind === "claude").map((r) => r.tray.pos), ["first", "last", "only"]);
  assert.deepEqual(rowOf, { a: 1, b: 2, c: 3 });
});

test("railRows: no bar and no Claudes is one empty row; rowOf is empty", () => {
  const { rows, rowOf } = railRows([], { bar: false, loose: [] });
  assert.deepEqual(rows.map((r) => r.kind), ["empty"]);
  assert.deepEqual(rowOf, {});
});

test("railRows: an add-on's top rows come before the Claudes, the rest stay under their heading", () => {
  const loose = [{ id: "r1" }, { id: "g", top: true }];
  const { rows, rowOf } = railRows([claude("a", "s1")], { bar: true, loose });
  assert.deepEqual(rows.map((r) => r.kind), ["bar", "top", "claude", "looseHead", "loose"]);
  assert.equal(rows[1].r.id, "g");
  assert.deepEqual(rowOf, { a: 2 }, "scrolling still finds the Claude's own row");
  assert.deepEqual(railRows([], { loose: [{ id: "g", top: true }] }).rows.map((r) => r.kind), ["top", "empty"], "no heading with nothing under it");
});

test("railAgents: grouped Claudes leave the rail, except one that waits on the user", () => {
  const list = [{ address: "a" }, { address: "b", group: "g", status: "working" }, { address: "c", group: "g", status: "blocked" }, { address: "d", group: "g", status: "done" }];
  assert.deepEqual(railAgents(list).map((a) => a.address), ["a", "c"]);
  assert.deepEqual(railAgents(list, "b").map((a) => a.address), ["a", "b", "c"], "an open card isn't pulled from under the user");
  assert.deepEqual(railAgents(undefined), []);
});

test("hereBorder: a 1.5-px border in kit.here's colour, else foreground, with padding that gives the half pixel back", () => {
  const calls = hereBorder(div(), { here: "#5fd4d0" }, { foreground: "#fff" }, { l: 16, r: 10, y: 6 }).calls;
  const at = (k) => calls.find((c) => c[0] === k)?.[1];
  assert.equal(HERE_BORDER, 1.5);
  assert.equal(at("border"), 1.5);
  assert.equal(at("border_color"), "#5fd4d0");
  assert.deepEqual([at("pl"), at("pr"), at("py")], [15.5, 9.5, 5.5]);
  const bare = hereBorder(div(), null, { foreground: "#fff" }, { l: 14, r: 8 }).calls;
  assert.equal(bare.find((c) => c[0] === "border_color")[1], "#fff");
  assert.ok(!bare.some((c) => c[0] === "py"), "no y padding unless the card has one");
});
