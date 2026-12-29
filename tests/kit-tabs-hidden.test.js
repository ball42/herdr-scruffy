// Tabs that don't fit the tab bar: a count on each side of them, which says so when one of them needs you, and the list
// a click on a count opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { call, walk, windowed } from "./support/dialog-window.js";
import { hiddenTabs } from "../herdr/mods/kit-tabs/overflow.js";
import { pressables, unspoken } from "./support/spoken.js";

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { default: KitTabs } = await import("../herdr/mods/kit-tabs/main.js");
const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", working: "#aaaa00", raised: "#181818", chrome: "#181818", popover: "#202020", accent: "#4488ff" });
const IDS = ["a", "b", "c", "d", "e", "f"];
const GAP = 3;
const cxOf = () => Object.assign(fakeCx(), { stop_propagation() {} });
const byId = (el, id) => walk(el).find((e) => call(e, "id") === id);
const texts = (el) => walk(el).flatMap((e) => e.calls.filter(([k, x]) => k === "child" && typeof x === "string").map(([, x]) => x));

const tab = (id, o = {}) => ({ id, name: `zq${id}`, active: false, status: null, terminals: [], ...o });
function setup({ tabs = IDS.map((id) => tab(id, { active: id === "a" })), kit = {}, agents = [], share = false, zoom = 1, layout = { id: "root", children: [] } } = {}) {
  resetHost();
  Object.assign(host, { themeJson: THEME, props: {}, settings: { zoom }, layout, spaces: [{ id: "s1", active: true, name: "Site", tabs }] });
  Object.assign(host.shared, { "kit.share": share, "herdr-kit": { agents, tabs: kit } });
}
/** The bar, laid out: each tab `w` px wide in a row with `room` px for the tabs and their counts, scrolled to `left`. */
async function bar({ w = 100, room = 320, left = 0, zoom = 1, ...o } = {}) {
  setup({ zoom, ...o });
  const v = new KitTabs();
  const cx = cxOf();
  v.init({}, cx);
  const u = { v, cx, draw: () => { u.el = v.render(cx); return u.el; } };
  u.lay = async ({ room: r = room, left: l = left } = {}) => {
    v.scroll.left = l;
    call(byId(u.draw(), "tab-room"), "on_size_change")({ width: r * zoom, height: 42 }, cx);
    for (const t of host.spaces[0].tabs) call(byId(u.el, `tab-${t.id}`), "on_size_change")({ width: w * zoom, height: 29 }, cx);
    // The counts take room from the tabs once they are drawn.
    for (let i = 0; i < 3; i++) {
      u.draw();
      v.scroll.wide = r - ["left", "right"].filter((s) => byId(u.el, `more-${s}`)).length * 40;
      call(byId(u.el, "tab-scroll"), "on_size_change")({ width: v.scroll.wide * zoom, height: 42 }, cx);
      await cx.advance(50);
    }
    u.draw(); // never returned: an element answers to `then`
  };
  u.more = (side) => byId(u.el, `more-${side}`);
  u.says = (side) => (u.more(side) ? texts(u.more(side)).filter((x) => /[\p{L}\p{N}]/u.test(x)).join(" ") : null);
  await u.lay();
  return u;
}

test("hiddenTabs: what is off each side, nearest first, a tab cut at the edge too", () => {
  const widths = new Map(IDS.map((id) => [id, 100]));
  const at = (offset, view, room = view) => hiddenTabs({ ids: IDS, widths, gap: GAP, offset, view, room });
  assert.deepEqual(at(0, 615), { left: [], right: [] }, "six tabs and five gaps fit exactly");
  assert.deepEqual(at(0, 306), { left: [], right: ["d", "e", "f"] });
  assert.deepEqual(at(0, 302), { left: [], right: ["c", "d", "e", "f"] }, "c is cut");
  assert.deepEqual(at(309, 306), { left: ["c", "b", "a"], right: [] });
  assert.deepEqual(at(150, 200), { left: ["b", "a"], right: ["d", "e", "f"] });
  assert.deepEqual(at(0, 575, 615), { left: [], right: [] }, "it all fits once the count's own room is given back");
  assert.equal(hiddenTabs({ ids: IDS, widths: new Map([["a", 100]]), gap: GAP, offset: 0, view: 300, room: 300 }), null, "not measured yet");
  assert.deepEqual(hiddenTabs({ ids: IDS, widths, gap: GAP, offset: 0, view: 0, room: 300 }), { left: [], right: [] }, "before the first frame");
  assert.deepEqual(hiddenTabs({ ids: [], widths, gap: GAP, offset: 0, view: 300, room: 300 }), { left: [], right: [] });
});

test("tabs that all fit have no count, and no scrollbar either way", async () => {
  const u = await bar({ room: 700 });
  assert.equal(u.more("left") ?? u.more("right"), undefined);
  assert.ok(!walk(u.el).some((e) => e.calls.some(([k]) => /scrollbar/.test(k))));
});

test("each side says how many tabs are out of view there, at any zoom", async () => {
  for (const zoom of [1, 1.25]) {
    const u = await bar({ zoom });
    assert.deepEqual([u.says("left"), u.says("right")], [null, "4 ›"]);
    await u.lay({ left: 200 });
    assert.deepEqual([u.says("left"), u.says("right")], ["‹ 2", "2 ›"]);
    await u.lay({ left: 375 });
    assert.deepEqual([u.says("left"), u.says("right")], ["‹ 4", null]);
    await u.lay({ room: 700, left: 0 });
    assert.deepEqual([u.says("left"), u.says("right")], [null, null], "a wider window takes the count away");
  }
});

test("a hidden tab that needs you is said on its side's count with the glyph and in words; a seen, snoozed or offline one is not", async () => {
  const kit = { a: { kind: "blocked" }, d: { kind: "blocked" }, e: { kind: "blocked", snoozed: true }, f: { kind: "blocked", away: true } };
  const u = await bar({ kit, room: 420 });
  assert.equal(u.says("left"), null);
  assert.equal(u.says("right"), "1 needs you 3 ›");
  const marks = (side) => walk(u.more(side)).length;
  assert.ok(marks("right") > 3, "the needs-you glyph is on it");
  assert.equal(call(u.more("right"), "accessibility_label"), "3 more tabs to the right, 1 needs you: list them");
  assert.equal(call(u.more("right"), "tooltip"), "3 more tabs to the right, 1 needs you. Click to list them.");
  host.shared["herdr-kit"].tabs.e = { kind: "blocked" };
  u.draw();
  assert.equal(u.says("right"), "2 need you 3 ›");
  await u.lay({ room: 420, left: 200 });
  assert.equal(u.says("left"), "‹ 2 1 needs you", "and on the left");
  assert.equal(call(u.more("left"), "accessibility_label"), "2 more tabs to the left, 1 needs you: list them");
});

test("a tab Herdr alone calls blocked counts as needing you, as it does on the tab", async () => {
  const u = await bar({ room: 420, tabs: IDS.map((id) => tab(id, { active: id === "a", status: id === "f" ? "blocked" : null })) });
  assert.equal(u.says("right"), "1 needs you 3 ›");
});

test("one hidden tab is one tab, and with little room the words go to the tooltip and the glyph stays", async () => {
  const u = await bar({ w: 60, room: 300, tabs: IDS.slice(0, 5).map((id) => tab(id, { active: id === "a" })), kit: { e: { kind: "blocked" } } });
  assert.equal(u.says("right"), "1 ›");
  assert.equal(call(u.more("right"), "accessibility_label"), "1 more tab to the right, 1 needs you: list them");
  assert.ok(walk(u.more("right")).length > 2);
});

test("the tab you are on is brought into view when it changes, by its place among the tabs", async () => {
  const u = await bar();
  const { tabs } = host.spaces[0];
  u.v.scroll.scrolled.length = 0;
  u.draw();
  assert.deepEqual(u.v.scroll.scrolled, [], "a redraw leaves a bar you scrolled where it is");
  tabs[0].active = false;
  tabs[4].active = true;
  u.draw();
  assert.deepEqual(u.v.scroll.scrolled, [4]);
  // A tab before it that grows would push it out.
  await u.lay({ left: 300 });
  u.v.scroll.scrolled.length = 0;
  call(byId(u.el, "tab-b"), "on_size_change")({ width: 170, height: 29 }, u.cx);
  assert.deepEqual(u.v.scroll.scrolled, [4]);
  // So would a count that comes beside it, or a narrower window.
  u.v.scroll.scrolled.length = 0;
  call(byId(u.el, "tab-scroll"), "on_size_change")({ width: 200, height: 42 }, u.cx);
  assert.deepEqual(u.v.scroll.scrolled, [4]);
  // Unless you scrolled it away yourself.
  await u.lay({ left: 0 });
  u.v.scroll.scrolled.length = 0;
  call(byId(u.el, "tab-b"), "on_size_change")({ width: 100, height: 29 }, u.cx);
  call(byId(u.el, "tab-scroll"), "on_size_change")({ width: 210, height: 42 }, u.cx);
  assert.deepEqual(u.v.scroll.scrolled, []);
});

test("closed tabs leave the count at once", async () => {
  const u = await bar();
  host.spaces[0].tabs.splice(4);
  u.draw();
  assert.equal(u.says("right"), "2 ›");
  host.spaces[0].tabs.splice(0);
  u.draw();
  assert.equal(u.more("right"), undefined);
});

test("a click on a count opens the list of that side's tabs, and drags nothing", async () => {
  const u = await bar({ left: 200 });
  let stopped = 0;
  const press = u.more("left").calls.find(([k, b]) => k === "on_mouse_down" && b === "left")[2];
  press({}, { stop_propagation() { stopped++; } });
  assert.equal(stopped, 1, "the tab bar drags the window");
  for (const side of ["left", "right"]) call(u.more(side), "on_click")({}, u.cx);
  assert.deepEqual(host.overlays.map((o) => [o.mod, o.kind, o.props]), [["kit-tabs", "popup", { hidden: ["a", "b"] }], ["kit-tabs", "popup", { hidden: ["e", "f"] }]]);
  assert.ok(host.overlays.every((o) => o.height > 2 * 30));
});

test("everything pressable on a bar with both counts has a role and a spoken name, and no count is a Tab stop", async () => {
  const u = await bar({ left: 200 });
  assert.deepEqual(unspoken(pressables(u.el)), []);
  for (const s of ["left", "right"]) assert.equal(call(u.more(s), "tab_index"), undefined);
});

const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
function list(hidden, o = {}) {
  setup(o);
  host.props = { overlay: "ov1", hidden };
  const cx = fakeCx();
  return windowed(cx, () => { const v = new KitTabs(); v.init({}, cx); return v; }, flush);
}
const SIX = {
  kit: { b: { name: "zqbravo", kind: "blocked" }, c: { name: "zqcarol", kind: "done" }, d: { name: "zqdelta", kind: "done", snoozed: true }, e: { kind: "blocked", away: true } },
  tabs: IDS.map((id) => tab(id, { active: id === "a", status: id === "f" ? "working" : null })),
};
const rows = (u) => walk(u.root).filter((e) => call(e, "role") === "menu_item");

test("the list has each hidden tab in the bar's order, with its state in a glyph and in words", async () => {
  const u = await list(["f", "e", "d", "c", "b"], SIX);
  assert.deepEqual([call(u.root, "role"), call(u.root, "accessibility_label")], ["menu", "Tabs out of view"]);
  assert.deepEqual(rows(u).map((e) => call(e, "accessibility_label")), ["zqbravo, needs you", "zqcarol, done", "zqdelta, done, snoozed", "zqe, offline", "zqf, working"]);
  const said = rows(u).map((e) => texts(e).join(" "));
  for (const [i, words] of ["needs you", "✓ done", "zz snoozed", "⊘ offline", "working"].entries()) assert.ok(said[i].includes(words), said[i]);
});

test("while sharing, the list shows what the tabs show: placeholders, by their place in the bar", async () => {
  const agents = [{ address: "t2", name: "zqbravo", tab: "b", space: "s1", space_name: "Site" }];
  const u = await list(["b", "c", "f"], { ...SIX, agents, share: true });
  assert.deepEqual(rows(u).map((e) => call(e, "accessibility_label")), ["Agent 1, needs you", "Tab 3, done", "Tab 6, working"]);
  const strings = walk(u.root).flatMap((e) => e.calls.flat().filter((x) => typeof x === "string"));
  assert.deepEqual(strings.filter((s) => /zq|Site/.test(s)), []);
});

test("a click picks a tab once: the list closes, the tab opens and the bar brings it into view, though it was open already", async () => {
  const u = await list(["b", "c"], SIX);
  const row = rows(u)[1];
  call(row, "on_click")({}, {});
  call(row, "on_click")({}, {});
  assert.deepEqual(host.closed, ["ov1"]);
  assert.deepEqual(host.runs, [["tab.select", { id: "c" }]]);
  const show = host.shared["kit.tabShow"];
  assert.equal(show.id, "c");
  const b = await bar();
  b.v.scroll.scrolled.length = 0;
  host.shared["kit.tabShow"] = { id: "a", at: 5 };
  b.draw();
  b.draw();
  assert.deepEqual(b.v.scroll.scrolled, [0], "once");
});

test("the keyboard: arrows and Tab go round the rows, enter picks and esc closes", async () => {
  const u = await list(["b", "c", "f"], SIX);
  assert.deepEqual(await u.go("down", 4), ["zqbravo, needs you", "zqcarol, done", "zqf, working", "zqbravo, needs you"]);
  assert.deepEqual(await u.go("up", 1), ["zqf, working"]);
  assert.deepEqual(await u.go("tab", 1), ["zqbravo, needs you"]);
  await u.key("enter");
  assert.deepEqual(host.runs, [["tab.select", { id: "b" }]]);
  const w = await list(["b"], SIX);
  await w.key("escape");
  assert.deepEqual([host.closed, host.runs], [["ov1"], []]);
});

test("a long list scrolls, and the arrows bring a row into view", async () => {
  const many = Array.from({ length: 24 }, (_, i) => `t${i}`);
  const u = await list(many, { tabs: many.map((id) => tab(id)) });
  const area = byId(u.root, "hidden-tabs");
  assert.ok(area.calls.some(([k]) => k === "overflow_y_scrollbar"));
  assert.equal(area.calls.find(([k]) => k === "children")[1].length, 24, "the rows are its direct children");
  await u.go("up", 1);
  assert.equal(u.v.menu.scroll.scrolled.at(-1), 23);
});

test("a list whose tabs have all gone says so", async () => {
  const u = await list(["x"], SIX);
  assert.equal(rows(u).length, 0);
  assert.ok(texts(u.root).includes("These tabs are gone."));
  assert.equal(call(walk(u.root).find((e) => call(e, "role") === "status"), "accessibility_label"), "These tabs are gone.");
});

test("the list keeps no panel, timer or flare of the bar's", async () => {
  const u = await list(["b", "c"], { ...SIX, layout: { id: "root", children: [{ id: "panel", hidden: false, children: [{ id: "panel-body", active: "files", children: [] }] }] } });
  u.draw();
  assert.deepEqual([host.runs, host.sets, host.notes], [[], [], []]);
});
