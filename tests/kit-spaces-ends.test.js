// The sidebar's top row and foot on Herdr's newer main layout (look.base "sheet"), drawn by kit-spaces (ends.js): the
// fold button, Search or run, the machine picker and Settings with its update dot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { pressables, unspoken } from "./support/spoken.js";

// As Herdr's: a store for each mod and props, so the top row and the list don't see each other's.
const stores = new Map();
const store = () => { const k = JSON.stringify(host.props); if (!stores.has(k)) stores.set(k, new Map()); return stores.get(k); };
globalThis.localStorage = { getItem: (k) => store().get(k) ?? null, setItem: (k, v) => { store().set(k, String(v)); } };
const { default: Spaces } = await import("../herdr/mods/kit-spaces/main.js");

const T = { background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", selected: "#2a2a2a", dim: "#777777", accent: "#88aaff", chrome: "#181818", blocked: "#ff8800", done: "#58a6ff", working: "#aaaa00" };
const APP = { version: "0.1.21", available: null, ready: null, updates: true, downloading: false, error: null };
const MAC = { platform: "macos", titlebar: "none", fullscreen: false };
const LINUX = { platform: "linux", titlebar: "none", fullscreen: false };

const cxOf = () => Object.assign(fakeCx(), { stopped: 0, stop_propagation() { this.stopped++; } });
function draw(part, { width = 200, win = MAC, machine = null, share = false, app = {}, mode = "auto", kept, ...more } = {}) {
  resetHost();
  Object.assign(host, {
    themeJson: JSON.stringify(T), props: { part }, window: win, layout: { id: "root", children: [{ id: "sidebar", size: { px: width }, background: "chrome" }] },
    spaces: [{ id: "a", name: "alpha", active: true, machine, tabs: [], folder: "/w/a" }], updates: { app: { ...APP, ...app }, mode },
    keys: [{ section: "global", keys: "cmd-shift-p", action: "app.palette" }], ...more,
  });
  host.shared["kit.share"] = share;
  if (kept !== undefined) host.shared["kit.sidebarWidth"] = kept;
  host.shared["space.colors"] = { a: "ansi6" };
  const v = new Spaces();
  const cx = cxOf();
  v.init({}, cx);
  const el = v.render(cx);
  return { v, cx, el, press: Object.fromEntries(pressables(el).map((p) => [p.id, p])) };
}
const calls = (el, k) => el.calls.filter(([n]) => n === k).map(([, ...a]) => a);
const find = (el, id) => {
  for (const [, ...a] of el?.calls ?? []) for (const x of a.flat()) if (Array.isArray(x?.calls)) {
    if (x.calls.some(([k, y]) => k === "id" && y === id)) return x;
    const hit = find(x, id);
    if (hit) return hit;
  }
  return null;
};
const texts = (el, out = []) => {
  for (const [k, ...a] of el?.calls ?? []) for (const x of a.flat()) {
    if (k === "child" && typeof x === "string") out.push(x);
    else if (Array.isArray(x?.calls)) texts(x, out);
  }
  return out;
};
const click = (p, cx = cxOf()) => { calls(p.el, "on_click")[0][0]({}, cx); return cx; };

test("the top row and the foot start nothing: no git, machine list or timer of their own", async () => {
  for (const part of ["top", "foot"]) {
    const { cx } = draw(part);
    await cx.advance(120000);
    assert.deepEqual([host.execs, host.hcs, host.sets, host.writes], [[], [], [], []], part);
  }
});

test("on a Mac the window buttons take the top row's left, so Search or run sits over the spaces", () => {
  const top = draw("top");
  assert.deepEqual(Object.keys(top.press), ["sidebar-fold"]);
  const list = draw("spaces");
  assert.equal(list.press["sidebar-search"].name, "Search or run: open the command palette");
  const said = texts(list.el);
  assert.deepEqual(said.slice(0, 3), ["Search or run", "⇧⌘P", "Spaces"]);
  click(list.press["sidebar-search"]);
  assert.deepEqual(host.runs, [["app.palette", undefined]]);
});

test("with no window buttons there, Search or run is in the top row beside the fold button", () => {
  for (const win of [LINUX, { ...MAC, fullscreen: true }]) {
    const top = draw("top", { win, width: 260 });
    assert.deepEqual(Object.keys(top.press), ["sidebar-search", "sidebar-fold"]);
    assert.equal(draw("spaces", { win }).press["sidebar-search"], undefined);
  }
  assert.ok(!texts(draw("top", { win: LINUX, width: 200 }).el).includes("Ctrl ⇧ P"), "the key goes before the words are cut");
});

test("without a key for the palette, no key is shown", () => {
  assert.deepEqual(texts(draw("spaces", { keys: [] }).el).slice(0, 2), ["Search or run", "Spaces"]);
});

test("the fold button folds to a rail with room for the window buttons, and brings the width back", () => {
  for (const [win, rail] of [[MAC, 76], [LINUX, 44]]) {
    const open = draw("top", { width: 312, win });
    assert.equal(open.press["sidebar-fold"].name, "Sidebar, open: fold it to a rail");
    click(open.press["sidebar-fold"]);
    assert.deepEqual(host.runs, [["layout.resize", { id: "sidebar", px: rail }]]);
    // On a Mac another block than the one that folded it opens it: the width goes between them through shared state.
    const folded = draw(win === MAC ? "spaces" : "top", { width: rail, win, kept: host.shared["kit.sidebarWidth"] });
    assert.equal(folded.press["sidebar-fold"].name, "Sidebar, folded to a rail: open it");
    click(folded.press["sidebar-fold"]);
    assert.deepEqual(host.runs, [["layout.resize", { id: "sidebar", px: 312 }]]);
  }
});

test("a folded sidebar whose width was never kept, or is no width to open to, opens to the kit's own", () => {
  for (const was of [undefined, null, 76, "312", NaN]) {
    click(draw("spaces", { width: 76, kept: was }).press["sidebar-fold"]);
    assert.deepEqual(host.runs, [["layout.resize", { id: "sidebar", px: 200 }]], String(was));
  }
});

test("folded, exactly one of the top row and the list has the fold button, and nothing is under the window buttons", () => {
  for (const win of [MAC, LINUX, { ...MAC, fullscreen: true }, { ...MAC, titlebar: "system" }]) {
    const has = ["top", "spaces"].filter((part) => draw(part, { width: 76, win }).press["sidebar-fold"]);
    assert.equal(has.length, 1, JSON.stringify(win));
    assert.equal(has[0], win === MAC ? "spaces" : "top", JSON.stringify(win));
    for (const part of ["top", "spaces"]) assert.equal(draw(part, { width: 76, win }).press["sidebar-search"], undefined);
  }
});

test("a press on the top row's buttons doesn't drag the window", () => {
  const { press } = draw("top", { win: LINUX, width: 260 });
  for (const p of Object.values(press)) {
    const cx = cxOf();
    calls(p.el, "on_mouse_down").find(([b]) => b === "left")[1]({}, cx);
    assert.equal(cx.stopped, 1, p.id);
  }
});

test("the machine picker says where you are and opens Herdr's own machine menu", () => {
  const here = draw("foot");
  assert.deepEqual(texts(here.el), ["This computer"]);
  assert.equal(here.press["sidebar-machine"].name, "Machine: This computer. Opens the machine menu");
  const there = draw("foot", { machine: "studio" });
  assert.deepEqual(texts(there.el), ["studio"]);
  click(there.press["sidebar-machine"]);
  assert.deepEqual(host.overlays, [{ mod: "sheet-side", kind: "popup", width: 220, height: 320, props: { menu: "machines" } }]);
});

test("while sharing the picker names no machine, and says that Herdr's menu does", () => {
  for (const width of [200, 76]) {
    const { el, press } = draw("foot", { machine: "studio", share: true, width });
    assert.doesNotMatch(JSON.stringify([texts(el), press["sidebar-machine"].name, calls(press["sidebar-machine"].el, "tooltip")]), /studio/);
    assert.equal(press["sidebar-machine"].name, "Machine: Another computer. Opens the machine menu, which shows machine names");
    assert.match(calls(press["sidebar-machine"].el, "tooltip")[0][0], /menu shows machine names/);
    if (width === 200) assert.deepEqual(texts(el), ["Another computer"]);
  }
});

test("Settings has a dot, and says why in words, when an update waits on you", () => {
  const cases = [
    [{}, "auto", null],
    [{ available: "0.1.22" }, "notify", "an update is available"],
    [{ available: "0.1.22" }, "auto", "an update is available"],
    [{ available: "0.1.22", downloading: true }, "auto", null],
    [{ available: "0.1.22", downloading: true }, "notify", "an update is available"],
    [{ available: "0.1.22", ready: "0.1.22" }, "auto", "an update is ready"],
  ];
  for (const width of [200, 76]) for (const [app, mode, why] of cases) {
    const at = JSON.stringify([width, app, mode]);
    const { el, press } = draw("foot", { app, mode, width });
    assert.equal(press["sidebar-settings"].name, why ? `Settings, ${why}` : "Settings", at);
    assert.deepEqual(calls(press["sidebar-settings"].el, "tooltip")[0], [why ? `Settings: ${why}` : "Settings"], at);
    assert.equal(Boolean(find(el, "settings-dot")), why !== null, at);
    click(press["sidebar-settings"]);
    assert.deepEqual(host.runs, [["app.settings", undefined]]);
  }
});

test("everything that can be pressed has a role and a spoken name, at every width, sharing or not", () => {
  for (const part of ["top", "spaces", "foot"]) for (const width of [320, 200, 76, 44]) for (const win of [MAC, LINUX]) for (const share of [true, false]) {
    const { press } = draw(part, { width, win, share, machine: "studio" });
    assert.deepEqual(unspoken(Object.values(press)), [], `${part} ${width} ${win.platform}`);
  }
});

test("Herdr's check, with no window, draws both ends and writes nothing", () => {
  for (const part of ["top", "foot"]) {
    draw(part, { checking: true, win: null });
    assert.deepEqual([host.sets, host.runs], [[], []]);
  }
});

test("on the classic layout the list has neither Search nor the fold button", () => {
  for (const width of [200, 76]) {
    const { press } = draw(undefined, { width });
    assert.deepEqual(Object.keys(press).filter((id) => id.startsWith("sidebar-")), []);
  }
});
