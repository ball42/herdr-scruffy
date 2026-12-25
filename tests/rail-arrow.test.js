// The rail's and the chip row's arrow points at a waiting agent whose row is out of view, and only then. Rows and
// chips have no set size, so the rail works from the sizes Herdr reports; layout.js and across.js play Herdr here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { across } from "./support/across.js";
import { kidsOf, layout } from "./support/layout.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const all = (el, out = []) => { if (typeof el !== "string") { out.push(el); for (const k of kidsOf(el)) all(k, out); } return out; };
const byId = (el, id) => all(el).find((e) => last(e, "id") === id);
const words = (el) => all(el).flatMap((e) => kidsOf(e).filter((k) => typeof k === "string"));

const agent = (address, waits = false, over = {}) => ({
  address, name: address, space: "s1", space_name: "S", status: waits ? "blocked" : "working", tool: null, ctx_left: 80,
  attention: waits ? { kind: "blocked", since: 1, pulse: true } : { kind: null }, card: null, ask: waits ? "Proceed?" : null, ask_text: null, said: null, hint: null, pr: null, runs: [], asks: [], snoozed: null, model: null, ...over,
});

/** The rail `size` px tall, or the chip row `size` px wide, as Herdr lays it out: the sizes are told after each draw until nothing changes. */
function list(agents, size, { compact = false, zoom = 1, share = false } = {}) {
  resetHost();
  host.props = compact ? { compact: true } : {};
  host.settings = { zoom };
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#ffffff0e", selected: "#ffffff17", border: "#444444", accent: "#8fbf6a" });
  host.focused = { terminal: "here" };
  host.shared = { "herdr-kit": { agents, current_space: "s1" }, "kit.view": compact ? "grid" : "focus", "kit.share": share };
  const timers = new Set();
  const every = (ms, fn) => { const t = { fn, cancel() { timers.delete(t); } }; if (ms <= 200) timers.add(t); return t; }; // not the 30 s clock, which always redraws
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }), timer: { every, after: every }, notifies: 0, notify() { cx.notifies++; } };
  const r = new Rail();
  r.init({}, cx);
  const u = { r, cx, size, told: true };
  const [LIST, ENDS] = compact ? ["kit-chips-list", ["left", "right"]] : ["kit-rail-list", ["up", "down"]];
  u.tick = () => { for (const t of [...timers]) t.fn(cx); };
  u.draw = (at = r.scroll[compact ? "left" : "at"]) => {
    for (let i = 0; i < 12; i++) {
      u.root = r.render(cx);
      const area = byId(u.root, LIST);
      const n = cx.notifies;
      if (u.told) {
        const boxes = new Map();
        if (!compact) layout(u.root, 0, boxes);
        for (const el of all(u.root)) {
          const fn = last(el, "on_size_change");
          if (!fn) continue;
          const own = el === u.root ? (compact ? { width: size, height: 30 } : { width: 300, height: size }) : compact ? { width: across(el), height: 24 } : { width: 280, height: boxes.get(el).h };
          fn({ width: own.width * zoom, height: own.height * zoom }, cx);
        }
        const ends = kidsOf(u.root).filter((k) => all(k).some((e) => /^alert-arrow-(up|down|left|right)$/.test(last(e, "id") ?? "")));
        const room = compact ? size - 16 - ends.reduce((s, k) => s + across(k) + 4, 0) : size - boxes.get(byId(u.root, "rail-order-row")).h - ends.reduce((s, k) => s + boxes.get(k).h, 0);
        const long = compact ? kidsOf(area).reduce((s, k) => s + across(k) + 4, -4) : kidsOf(area).reduce((s, k) => s + boxes.get(k).h, 16);
        const to = Math.max(0, Math.min(at, long - room));
        Object.assign(r.scroll, compact ? { left: to, wide: room } : { at: to, view: room });
        u.long = long;
      }
      u.tick();
      if (cx.notifies === n) break;
      assert.ok(i < 11, "it settles");
    }
    const [before, after] = ENDS.map((d) => byId(u.root, `alert-arrow-${d}`));
    return { before, after };
  };
  return u;
}
const none = (a, what) => assert.ok(!a.before && !a.after, `${what}: ${[a.before, a.after].filter(Boolean).map((e) => words(e).join(" "))}`);
const names = (el, name) => assert.ok(el && words(el).includes(name), `${name} in ${el ? words(el).join(" ") : "no arrow"}`);
const MIXED = [agent("top", true, { hint: "a line more", pr: { state: "OPEN", number: 4, url: "https://example.com" } }), agent("here"), agent("q1"), agent("two", false, { space: "s2", space_name: "Two", hint: "x" }), agent("low", true, { space: "s2", space_name: "Two" })];

for (const [what, compact, big] of [["the rail", false, 1200], ["the chip row", true, 1500]]) for (const zoom of [1, 1.25]) {
  test(`${what} with every agent in view shows no arrow, at zoom ${zoom}`, () => {
    none(list(MIXED, big, { compact, zoom }).draw(), what);
  });

  test(`${what} with a waiting agent scrolled out names that one, on its side, at zoom ${zoom}`, () => {
    const u = list([...MIXED.slice(0, 4), ...[1, 2, 3, 4, 5, 6].map((n) => agent(`q-long-name-${n}`, false, { space: "s2", space_name: "Two" })), MIXED[4]], compact ? 420 : 300, { compact, zoom });
    const start = u.draw(0);
    assert.ok(!start.before, "top is in view");
    names(start.after, "low");
    const end = u.draw(9999);
    assert.ok(!end.after, "low is in view");
    names(end.before, "top");
  });
}

test("a row cut by the rail's edge counts as out, and the tray's edge under a whole card doesn't", () => {
  const u = list([agent("here"), agent("low", true)], 1200);
  u.draw();
  const long = u.long;
  const order = 40; // more than the order buttons' row
  const cut = list([agent("here"), agent("low", true)], long - 20);
  names(cut.draw(0).after, "low");
  none(list([agent("here"), agent("low", true)], long + order).draw(0), "all of it fits");
});

test("before Herdr has told every size over a row, nothing is claimed of it", () => {
  const u = list(MIXED, 200);
  u.told = false;
  Object.assign(u.r.scroll, { at: 0, view: 150, size: 900 });
  none(u.draw(), "no sizes yet");
});

test("scrolling by hand moves the arrow, a scroll that changes no arrow draws nothing, and nothing is timed while nobody waits", () => {
  const u = list([agent("top", true), agent("here"), ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => agent(`h${n}`, false, { hint: "x" }))], 260);
  none(u.draw(0), "at the top");
  u.r.scroll.at = 150;
  let n = u.cx.notifies;
  u.tick();
  assert.ok(u.cx.notifies > n, "it asks for a redraw");
  names(u.draw(150).before, "top");
  n = u.cx.notifies;
  u.r.scroll.at = 160;
  u.tick();
  assert.equal(u.cx.notifies, n);
  host.shared["herdr-kit"].agents = [agent("here")];
  u.r.render(u.cx);
  assert.equal(u.r.looking ?? null, null);
});

test("share mode and an open card have arrows by the same rule", () => {
  const list9 = [agent("top", true), agent("here"), ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => agent(`h${n}`, false, { hint: "x" }))];
  assert.ok(list(list9, 260, { share: true }).draw(9999).before);
  const u = list(list9, 260);
  u.draw(0);
  u.r.answer.expand(host.shared["herdr-kit"].agents[0], { ...u.cx, spawn() {} });
  none(u.draw(0), "its open card fills the rail");
  names(u.draw(9999).before, "top");
});
test.after(() => { host.props = {}; host.focused = null; });
