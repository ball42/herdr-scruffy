// Dragging a tab: it looks picked up, a mark shows where it will land, and both go however the drag ends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { call, walk } from "./support/dialog-window.js";
import { dropAt } from "../herdr/mods/kit-tabs/drag.js";

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { default: KitTabs } = await import("../herdr/mods/kit-tabs/main.js");
const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", working: "#aaaa00", raised: "#181818", chrome: "#181818" });
const W = 100;
const GAP = 3;
const sheet = { id: "root", children: [{ id: "sidebar-top" }, { id: "sidebar", size: { px: 240 } }] };
const classic = { id: "root", children: [{ id: "sidebar", size: { px: 240 } }] };

/** A laid-out bar with a pointer: positions are px from the left of the tabs' scroll area, at zoom 1. */
function bar({ ids = ["a", "b", "c", "d"], zoom = 1, left = 0, layout = sheet, share = false } = {}) {
  resetHost();
  Object.assign(host, { themeJson: THEME, props: {}, settings: { zoom }, layout, spaces: [{ id: "s1", active: true, name: "S", tabs: ids.map((id) => ({ id, name: id, active: id === ids[0], status: null, terminals: [] })) }] });
  host.shared["kit.share"] = share;
  const v = new KitTabs();
  const cx = Object.assign(fakeCx(), { stop_propagation() {} });
  v.init({}, cx);
  v.scroll.left = left;
  v.scroll.wide = 1000;
  const byId = (id) => walk(v.render(cx)).find((e) => call(e, "id") === id);
  for (const id of ids) call(byId(`tab-${id}`), "on_size_change")({ width: W * zoom, height: 29 * zoom }, cx);
  const event = (x, y, held) => ({ position: { x, y }, local_position: { x: x * zoom, y: y * zoom }, bounds: { x: 0, y: 0, width: 1000 * zoom, height: 42 * zoom }, ...(held ? { pressed_button: "left" } : {}) });
  const all = (op) => walk(v.render(cx)).flatMap((e) => e.calls.filter(([k]) => k === op).map((c) => c.at(-1)));
  const under = (x, y) => (y >= 0 && y < 42 ? host.spaces[0].tabs[Math.floor((x + left) / (W + GAP))]?.id ?? null : null);
  const on = (id, op, e) => byId(`tab-${id}`).calls.find(([k, b]) => k === op && b === "left")?.[2](e, cx);
  const u = {
    v, cx, byId,
    down(id, count = 1) { const i = host.spaces[0].tabs.findIndex((c) => c.id === id); u.from = id; u.x = i * (W + GAP) + 50 - left; u.y = 20; on(id, "on_mouse_down", { ...event(u.x, u.y), click_count: count }); },
    move(x, y = 20, held = true) { u.x = x; u.y = y; for (const f of all("on_window_mouse_move")) f(event(x, y, held), cx); },
    /** The button comes up where the pointer is. Herdr doesn't say whether the window or the tab hears of it first. */
    up(windowFirst = true) {
      const e = event(u.x, u.y);
      const window = () => { for (const f of all("on_window_mouse_up")) f(e, cx); };
      const id = under(u.x, u.y);
      const own = () => {
        if (id) on(id, "on_mouse_up", e);
        if (u.y >= 0 && u.y < 42) v.render(cx).calls.find(([k, b]) => k === "on_mouse_up" && b === "left")?.[2](e, cx);
      };
      if (windowFirst) { window(); own(); } else { own(); window(); }
      if (id !== null && id === u.from) call(byId(`tab-${id}`), "on_click")({ click_count: 1 }, cx);
    },
    /** [the tab that looks picked up, the mark as "before c" or "after c"] */
    seen() {
      const tabs = walk(v.render(cx)).filter((e) => String(call(e, "id")).match(/^tab-[a-z]$/));
      const has = (e, id) => walk(e).some((x) => call(x, "id") === id);
      const held = tabs.find((e) => has(e, "tab-dragged"));
      const to = tabs.find((e) => has(e, "tab-lands"));
      const mark = to && walk(to).find((x) => call(x, "id") === "tab-lands");
      const side = mark && (mark.calls.some(([k]) => k === "left") ? "before" : "after");
      return [held ? call(held, "id").slice(4) : null, to ? `${side} ${call(to, "id").slice(4)}` : null];
    },
    runs: () => host.runs.splice(0).filter(([c]) => c.startsWith("tab.")),
  };
  return u;
}
const NOTHING = [null, null];

test("dropAt: the tab under the pointer, the nearer one in a gap, none off the tabs or before they are measured", () => {
  const ids = ["a", "b", "c"];
  const widths = new Map(ids.map((id) => [id, 100]));
  const at = (x, y = 20, o = {}) => dropAt({ ids, widths, gap: 4, offset: 0, view: 250, height: 42, x, y, ...o });
  assert.deepEqual([0, 99, 101, 103, 105, 210].map((x) => at(x)), ["a", "a", "a", "b", "b", "c"]);
  assert.deepEqual([at(-1), at(251), at(50, -1), at(50, 43)], [null, null, null, null], "off the tabs");
  assert.equal(at(10, 20, { offset: 104 }), "b", "scrolled");
  assert.equal(at(400, 20, { view: 1000 }), null, "past the last tab");
  assert.equal(at(150, 20, { widths: new Map([["a", 100]]) }), null, "not measured yet");
});

for (const [name, layout] of [["newer", sheet], ["classic", classic]]) test(`${name} layout: a dragged tab wears an outline, a mark shows where it lands, and it lands there`, () => {
  for (const windowFirst of [true, false]) {
    const u = bar({ layout });
    u.down("a");
    assert.deepEqual(u.seen(), NOTHING, "a press alone isn't a drag");
    u.move(80);
    assert.deepEqual(u.seen(), ["a", null], "over its own place nothing would move");
    u.move(250);
    assert.deepEqual(u.seen(), ["a", "after c"]);
    u.up(windowFirst);
    assert.deepEqual(u.runs(), [["tab.move", { id: "a", index: 3 }]]);
    assert.deepEqual(u.seen(), NOTHING);

    u.down("d");
    u.move(120);
    assert.deepEqual(u.seen(), ["d", "before b"]);
    u.up(windowFirst);
    assert.deepEqual(u.runs(), [["tab.move", { id: "d", index: 2 }]]);
    assert.deepEqual(u.seen(), NOTHING);
  }
});

test("the mark is a line and the outline is dashed, so neither rests on colour", () => {
  const u = bar();
  const fades = () => walk(u.v.render(u.cx)).filter((e) => e.calls.some(([k]) => k === "opacity")).length;
  const still = fades();
  u.down("a");
  u.move(250);
  const by = (id) => walk(u.v.render(u.cx)).find((e) => call(e, "id") === id);
  assert.ok(by("tab-dragged").calls.some(([k]) => k === "border_dashed"));
  assert.ok(call(by("tab-lands"), "w") >= 3);
  assert.equal(fades(), still, "no word is faded");
});

test("the place is the one under the pointer at any zoom and with the tabs scrolled", () => {
  const u = bar({ zoom: 1.5, left: 103 });
  u.down("b");
  u.move(150);
  assert.deepEqual(u.seen(), ["b", "after c"]);
});

test("a drag that ends off the tabs moves nothing, and both marks go", () => {
  for (const windowFirst of [true, false]) for (const [x, y] of [[250, 400], [700, 20], [-30, 20]]) {
    const u = bar();
    u.down("a");
    u.move(250);
    u.move(x, y);
    assert.deepEqual(u.seen(), ["a", null], "still held, nowhere to land");
    u.up(windowFirst);
    assert.deepEqual(u.runs(), []);
    assert.deepEqual(u.seen(), NOTHING);
  }
});

test("a button let go outside the window ends the drag at the next move", () => {
  const u = bar();
  u.down("a");
  u.move(250);
  const before = u.cx.notifies;
  u.move(260, 20, false);
  assert.ok(u.cx.notifies > before, "it is drawn again");
  assert.deepEqual(u.seen(), NOTHING);
  u.up();
  assert.deepEqual(u.runs(), []);
});

test("a click whose hand shakes a little still selects, and a double click still renames; neither looks like a drag", () => {
  const u = bar();
  u.down("b");
  u.move(155);
  assert.deepEqual(u.seen(), NOTHING);
  u.up();
  assert.deepEqual(u.runs(), [["tab.select", { id: "b" }]]);
  u.down("b", 2);
  u.move(260);
  assert.deepEqual(u.seen(), NOTHING);
  u.up();
  assert.deepEqual(u.runs(), [["tab.rename", { id: "b" }]]);
});

test("a tab that closes while it is dragged, or under the pointer, leaves no mark and moves nothing", () => {
  const u = bar();
  u.down("a");
  u.move(250);
  host.spaces[0].tabs.splice(2, 1);
  assert.deepEqual(u.seen(), ["a", null]);
  u.move(250);
  host.spaces[0].tabs.shift();
  assert.deepEqual(u.seen(), NOTHING);
  u.up();
  assert.deepEqual(u.runs(), []);
});

test("a pointer that moves with nothing pressed draws nothing", () => {
  const u = bar();
  u.v.render(u.cx);
  const before = u.cx.notifies;
  u.move(250, 20, false);
  u.move(250, 20, true);
  assert.equal(u.cx.notifies, before);
});
