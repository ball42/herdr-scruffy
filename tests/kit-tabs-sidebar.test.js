// The tab bar beside a sidebar that is open, folded to a rail, narrow or hidden: room for a Mac's window buttons, the
// button that brings a hidden sidebar back, and the 8 px edge around the panes. Numbers for each state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { call, walk } from "./support/dialog-window.js";
import { pressables, unspoken } from "./support/spoken.js";
import { dress } from "../herdr/mods/herdr-signals/dress.js";
import { withKitChrome, withSignals } from "../scripts/make-layout.js";
import { fitClicks, fromSheet } from "../scripts/sheet-base.js";

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { default: KitTabs } = await import("../herdr/mods/kit-tabs/main.js");
const { default: KitSpaces } = await import("../herdr/mods/kit-spaces/main.js");
const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", working: "#aaaa00", raised: "#181818", chrome: "#181818", accent: "#4488ff" });
const fixture = (v) => JSON.parse(readFileSync(new URL(`./fixtures/herdr-${v}-main.json`, import.meta.url), "utf8"));
const built = (sheet) => dress(withKitChrome(withSignals(sheet ? fromSheet(fixture("0.1.21")) : fixture("0.1.15"))), { scene: "tatooine" });
const node = (t, id) => (t.id === id ? t : (t.children ?? []).map((c) => node(c, id)).find(Boolean) ?? null);
const byId = (el, id) => walk(el).find((e) => call(e, "id") === id);

const MAC = { platform: "macos", titlebar: "none", fullscreen: false };
const LINUX = { platform: "linux", titlebar: "none", fullscreen: false, buttons: true };
const STATES = { open: { px: 200 }, folded: { px: 76 }, narrow: { px: 44 }, hidden: { px: 200, hidden: true } };
/** What Herdr's layout commands do to the tree. */
function acts(a, { id, px } = {}) {
  const n = id && node(host.layout, id);
  if (a === "layout.resize") n.size = { px };
  if (a === "layout.show") n.hidden = false;
  if (a === "layout.hide") n.hidden = true;
}
function stage({ sheet = true, state = "open", win = MAC, zoom = 1, button = "rail", kept } = {}) {
  resetHost();
  const layout = built(sheet);
  const { px, hidden } = STATES[state];
  Object.assign(node(layout, "sidebar"), { size: { px } }, hidden ? { hidden } : {});
  Object.assign(host, { themeJson: THEME, props: {}, window: win, settings: { zoom }, layout, layoutOptions: sheet ? { sidebar_button: button } : {}, onRun: acts,
    spaces: [{ id: "s1", active: true, name: "S", folder: "/w", tabs: [{ id: "a", name: "a", active: true, status: null }] }] });
  if (kept !== undefined) host.shared["kit.sidebarWidth"] = kept;
}
const cxOf = () => Object.assign(fakeCx(), { stop_propagation() {} });
function bar(o) {
  stage(o);
  const v = new KitTabs();
  const cx = cxOf();
  v.init({}, cx);
  const u = { v, cx, draw: () => { u.el = v.render(cx); return u.el; } };
  u.draw();
  u.left = () => call(u.el, "pl");
  u.show = () => byId(u.el, "sidebar-show");
  return u;
}
const sidebar = () => { const n = node(host.layout, "sidebar"); return { px: n.size.px, hidden: Boolean(n.hidden) }; };

test("room for a Mac's window buttons (12 px in, 64 wide): what the sidebar doesn't cover of it, in each state", () => {
  const cases = [
    // [zoom, open 200, folded 76, narrow 44, hidden]
    [1, 10, 10, 32, 76],
    [0.8, 10, 19, 51, 95],
    [1.25, 10, 10, 16.8, 60.8],
  ];
  for (const sheet of [true, false]) for (const [zoom, ...want] of cases) {
    const got = Object.keys(STATES).map((state) => Math.round(bar({ sheet, state, zoom }).left() * 100) / 100);
    assert.deepEqual(got, want, `zoom ${zoom}, ${sheet ? "sheet" : "classic"}`);
  }
});

test("no room is left where there are no window buttons: full screen, Herdr's own title bar, and other systems", () => {
  for (const win of [{ ...MAC, fullscreen: true }, { ...MAC, titlebar: "system" }, LINUX]) {
    for (const state of Object.keys(STATES)) assert.equal(bar({ state, win }).left(), 10, `${state} ${JSON.stringify(win)}`);
  }
});

test("the button that brings the sidebar back is there while it is hidden and in no other state, first on the bar", () => {
  for (const win of [MAC, LINUX]) for (const button of ["rail", "hide"]) for (const state of Object.keys(STATES)) {
    const u = bar({ state, win, button });
    assert.equal(Boolean(u.show()), state === "hidden", `${state} ${win.platform} ${button}`);
    assert.deepEqual(unspoken(pressables(u.el)), []);
    if (!u.show()) continue;
    assert.ok(u.el.calls.find(([k]) => k === "child")[1] === u.show(), "right after the window buttons, before the tabs");
    assert.deepEqual([call(u.show(), "role"), call(u.show(), "accessibility_label"), call(u.show(), "tooltip")], ["button", "Sidebar, hidden: show it", "Show the sidebar"]);
    assert.equal(call(u.show(), "size"), 26);
  }
});

test("the classic layout's tab bar has no such button, whatever its sidebar does", () => {
  for (const state of Object.keys(STATES)) assert.equal(bar({ sheet: false, state }).show(), undefined, state);
});

test("a click brings the sidebar back at the width it had; one hidden while it was a rail opens to the last full width", () => {
  const u = bar({ state: "hidden" });
  call(u.show(), "on_click")({}, u.cx);
  assert.deepEqual(sidebar(), { px: 200, hidden: false });
  u.draw();
  assert.equal(u.show(), undefined);
  for (const [kept, px] of [[312, 312], [undefined, 200], [76, 200], ["312", 200]]) {
    const w = bar({ state: "hidden", kept });
    node(host.layout, "sidebar").size = { px: 76 };
    call(w.draw() && w.show(), "on_click")({}, w.cx);
    assert.deepEqual(sidebar(), { px, hidden: false }, String(kept));
  }
});

test("the panes keep 8 px to the window's edge in every state, and Herdr's own margin never adds to it", () => {
  for (const state of Object.keys(STATES)) {
    const u = bar({ state });
    if (u.show()) { call(u.show(), "on_click")({}, u.cx); u.draw(); }
    assert.equal(node(host.layout, "work-body").padding, 8, state);
    assert.equal(node(host.layout, "sheet-left-margin").hidden, true, state);
    assert.ok(!host.runs.some(([, a]) => /margin/.test(a?.id ?? "")), state);
  }
});

/** The sidebar's fold button, wherever kit-spaces draws it. */
function fold(o) {
  for (const part of ["top", "spaces"]) {
    stage(o);
    host.props = { part };
    const v = new KitSpaces();
    const cx = cxOf();
    v.init({}, cx);
    const el = byId(v.render(cx), "sidebar-fold");
    if (el) return { el, cx, name: call(el, "accessibility_label"), tip: call(el, "tooltip") };
  }
  return null;
}

test("Sidebar button on Hide: the fold button hides the sidebar, says so, and the tab bar's button brings it back as it was", () => {
  const f = fold({ button: "hide" });
  assert.deepEqual([f.name, f.tip], ["Sidebar, open: hide it", "Hide the sidebar"]);
  node(host.layout, "sidebar").size = { px: 312 };
  call(f.el, "on_click")({}, f.cx);
  assert.deepEqual(sidebar(), { px: 312, hidden: true });
  assert.equal(host.shared["kit.sidebarWidth"], 312);
  host.props = {};
  const v = new KitTabs();
  v.init({}, f.cx);
  call(byId(v.render(f.cx), "sidebar-show"), "on_click")({}, f.cx);
  assert.deepEqual(sidebar(), { px: 312, hidden: false });
});

test("Sidebar button on Fold, or unset: the button folds to the rail and never hides", () => {
  for (const button of ["rail", undefined, "nonsense"]) {
    const f = fold({ button });
    assert.equal(f.name, "Sidebar, open: fold it to a rail");
    call(f.el, "on_click")({}, f.cx);
    assert.deepEqual(sidebar(), { px: 76, hidden: false }, String(button));
  }
});

test("on Hide, a sidebar that is a rail still opens on the button", () => {
  const f = fold({ button: "hide", state: "folded", kept: 260 });
  assert.equal(f.name, "Sidebar, folded to a rail: open it");
  call(f.el, "on_click")({}, f.cx);
  assert.deepEqual(sidebar(), { px: 260, hidden: false });
});

test("changing the choice moves a sidebar that is put away to the new way, and leaves an open one alone", () => {
  const to = (button, o) => { const u = bar({ button: button === "hide" ? "rail" : "hide", ...o }); host.layoutOptions = { sidebar_button: button }; u.draw(); u.draw(); return sidebar(); };
  assert.deepEqual(to("hide", { state: "folded", kept: 312 }), { px: 312, hidden: true });
  assert.deepEqual(to("rail", { state: "hidden" }), { px: 76, hidden: false });
  assert.equal(host.shared["kit.sidebarWidth"], 200, "and it opens to the width it had");
  assert.deepEqual(to("rail", { state: "hidden", win: LINUX }), { px: 44, hidden: false });
  for (const button of ["hide", "rail"]) assert.deepEqual(to(button, { state: "open" }), { px: 200, hidden: false });
});

test("the bar's first draw moves no sidebar, under Herdr's check neither", () => {
  for (const button of ["hide", "rail"]) for (const state of Object.keys(STATES)) {
    const u = bar({ button, state });
    u.draw();
    assert.deepEqual(host.runs.filter(([, a]) => a?.id === "sidebar"), [], `${button} ${state}`);
  }
});

test("Sidebar button is a choice of the newer layout alone", () => {
  assert.equal(built(false).options.sidebar_button, undefined);
  const { options } = built(true);
  assert.deepEqual(Object.keys(options), ["panes", "pane_gaps", "pane_corners", "sidebar_button", "rail", "strip"]);
  assert.deepEqual(options.sidebar_button.choices, [{ value: "rail", label: "Fold to a rail" }, { value: "hide", label: "Hide" }]);
  assert.equal(options.sidebar_button.default, "rail");
  assert.equal(options.sidebar_button.set, undefined);
});

test("going back to the classic layout, which has no button for it, shows a sidebar that was hidden", () => {
  const clicks = { "sidebar-top": { size: { px: 46 } }, sidebar: { size: { px: 240 }, hidden: true }, rail: { hidden: true } };
  assert.deepEqual(fitClicks(clicks, false).sidebar, { size: { px: 240 } });
  assert.deepEqual(fitClicks(clicks, false).rail, { hidden: true });
  assert.deepEqual(fitClicks(clicks, true), { ...clicks, "sidebar-top": {} }, "on the sheet it stays hidden; the top row's height is the layout's own");
  const classic = { sidebar: { size: { px: 240 }, hidden: true } };
  assert.deepEqual(fitClicks(classic, false), classic, "one hidden there stays as it is");
  assert.deepEqual(fitClicks(classic, true), classic);
});
