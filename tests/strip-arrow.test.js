// The spotlight strip's arrow points at a waiting agent whose card is out of view, and only then.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { kidsOf } from "./support/layout.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const all = (el, out = []) => { if (typeof el !== "string") { out.push(el); for (const k of kidsOf(el)) all(k, out); } return out; };
const byId = (el, id) => all(el).find((e) => last(e, "id") === id);
const words = (el) => all(el).flatMap((e) => kidsOf(e).filter((k) => typeof k === "string"));

const agent = (address, waits = true, since = 1) => ({
  address, name: address, space: "s1", space_name: "S", status: waits ? "blocked" : "working", tool: null, ctx_left: 80,
  attention: waits ? { kind: "blocked", since, pulse: true } : { kind: null }, card: null, ask: waits ? "Proceed?" : null, ask_text: null, hint: "x", pr: null, runs: [], asks: [], snoozed: null, model: null,
});

/** The strip under the spotlight on "spot", `width` px wide inside. `at(left, view)` is Herdr's report of where its cards are. */
function strip(agents, width) {
  resetHost();
  host.props = { strip: true };
  host.settings = {};
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#ffffff0e", selected: "#ffffff17", border: "#444444", accent: "#8fbf6a" });
  host.focused = { terminal: "spot" };
  host.shared = { "herdr-kit": { agents, current_space: "s1" }, "kit.grid": { spotlight: "spot" }, "kit.view": "grid" };
  // The rail's timers, run by hand: fakeCx's advance waits for every task, and the rail's command loop never ends.
  const timers = new Set();
  const every = (_ms, fn) => { const t = { fn, cancel() { timers.delete(t); } }; timers.add(t); return t; };
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }), timer: { every, after: every }, notifies: 0, notify() { cx.notifies++; } };
  const tick = () => { for (const t of [...timers]) t.fn(cx); };
  const r = new Rail();
  r.init({}, cx);
  const draw = () => {
    const el = r.render(cx);
    return { left: byId(el, "alert-arrow-left"), right: byId(el, "alert-arrow-right"), el };
  };
  const at = (left, view = width) => {
    Object.assign(r.scroll, { left, wide: view });
    tick();
    return draw();
  };
  const first = draw();
  last(first.el, "on_size_change")?.({ width: width + 16, height: 104 }, cx);
  return { r, cx, at, first, draw, tick };
}
const end = () => { host.props = {}; host.focused = null; };

test("with every card of the strip in view no arrow shows", () => {
  const s = strip([agent("spot"), agent("paint", true, 5), agent("tide")], 900);
  for (const a of [s.first, s.at(0)]) assert.ok(!a.left && !a.right, words(a.el).join(" | "));
  end();
});

test("with one scrolled out the arrow names that one, on its side", () => {
  // Five cards of 220 px, 6 apart, in 600 px: the first two are whole, the rest are cut or out.
  const list = [agent("spot"), agent("a"), agent("b", false), agent("c", false), agent("d", false), agent("e", true, 9)];
  const s = strip(list, 600);
  const right = s.at(0);
  assert.ok(!right.left);
  assert.ok(words(right.right).includes("e") && !words(right.right).some((w) => w.startsWith("+")), words(right.right).join(" "));
  // Scrolled to the end: e is in view, and a is out to the left.
  const left = s.at(5 * 226 - 6 - 600);
  assert.ok(!left.right);
  assert.ok(words(left.left).includes("a"));
  // In the middle, both are out, whichever came first in the rail's order.
  const both = s.at(300);
  assert.ok(words(both.left).includes("a") && words(both.right).includes("e"));
  end();
});

test("a card cut by the strip's edge counts as out of view", () => {
  const s = strip([agent("spot"), agent("a", false), agent("b", false), agent("c")], 600);
  assert.ok((s.at(0)).right, "the third card ends at 672 px of 600");
  assert.ok(!(s.at(72)).right, "scrolled whole into view");
  end();
});

test("an arrow that takes the strip's room doesn't keep itself there", () => {
  // Three cards need 672 px and have 680. An arrow was up (another card just closed), so the cards have 560 of it.
  const s = strip([agent("spot"), agent("a", false), agent("b", false), agent("c")], 680);
  const a = s.at(0, 560);
  assert.ok(!a.left && !a.right);
  // One more card: the arrow is due, and a card its own width covers counts too.
  const t = strip([agent("spot"), agent("a", false), agent("b", false), agent("c"), agent("d")], 680);
  assert.ok(words((t.at(0, 560)).right).includes("+1"));
  end();
});

test("scrolling the strip by hand redraws the arrow, and nothing is timed while nobody waits", () => {
  const s = strip([agent("spot"), agent("a"), agent("b", false), agent("c", false)], 460);
  s.at(0);
  const n = s.cx.notifies;
  s.r.scroll.left = 226;
  s.tick();
  assert.ok(s.cx.notifies > n, "it asks for a redraw");
  assert.ok(s.draw().left);
  s.r.scroll.scrolled.length = 0;
  last(s.draw().left, "on_click")({}, s.cx);
  assert.deepEqual(s.r.scroll.scrolled, [0], "a click scrolls to that card");
  host.shared["herdr-kit"].agents = [agent("spot"), agent("a", false)];
  s.draw();
  assert.equal(s.r.looking ?? null, null);
  end();
});
