// A title bar never changes under the pointer: its other actions are in the menu its ⋯ opens, always there and always whole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { call, walk, windowed } from "./support/dialog-window.js";
import { kidsOf } from "./support/layout.js";
import { across } from "./support/across.js";

const { default: KitPane } = await import("../herdr/mods/kit-pane/main.js");
const { MENU, menuGroups, menuHeight, menuSpec } = await import("../herdr/mods/kit-pane/menu.js");

const ME = { pane: "p1", terminal: "t1", tab: "tab1", cwd: "/home/test/some/repo", title: "claude", name: null, status: "blocked", zoomed: false, program: { name: "claude", agent: true, icon: "icons/claude.svg", tint: true } };
const RUN = { pane: "p2", terminal: "t2", tab: "tab1", title: "zsh", name: "▶ Build", status: null, program: { name: "zsh", shell: true } };
const agent = (over = {}) => ({
  address: "t1", name: "alpha", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 80,
  attention: { kind: "blocked", since: 999_000, pulse: false }, card: "run", ask: "Run it?", ask_text: null, hint: "a hint", pr: null, snoozed: null,
  model: { family: "opus", label: "Opus 5.5", short: "Opus", letter: "O" },
  runs: [{ id: "a", label: "Build", command: "make", state: { state: "running", terminal: "t2", since: 1 } }, { id: "b", label: "Ship", command: "make ship", state: null }], ...over,
});
const byId = (el, id) => walk(el).find((e) => call(e, "id") === id);
const NONE = { stop_propagation() {}, notify() {} };

function header({ tile = false, width = null, agents = [agent()], share = false } = {}) {
  resetHost();
  host.themeJson = JSON.stringify({ background: "#000000", foreground: "#ffffff", hover: "#333333", popover: "#111111", border: "#444444", muted: "#aaaaaa" });
  host.props = tile ? "t1" : { pane: "p1" };
  host.panes = [ME, RUN];
  Object.assign(host.shared, { "herdr-kit": { agents }, "kit.view": tile ? "grid" : "focus", "kit.viewKey": "⇧⌘G", "kit.share": share });
  const v = new KitPane();
  const cx = fakeCx();
  v.init({}, cx);
  const u = { v, cx, el: v.render(cx) };
  if (width) { call(u.el, "on_size_change")({ width, height: 28 }, NONE); u.el = v.render(cx); }
  return u;
}
/** Where each thing on the bar starts and how wide it is, the ⋯ from the right. */
function places(el) {
  const [said, dots] = kidsOf(el);
  let x = 0;
  const out = kidsOf(said).map((k) => { const at = [call(k, "id") ?? null, x, across(k)]; x += at[2] + call(el, "gap"); return at; });
  return [...out, [call(dots, "id"), "right", across(dots)]];
}

test("the pointer coming and going moves nothing on a title bar and adds nothing, in the focus view and on a tile", () => {
  for (const tile of [false, true]) for (const width of [190, 300, 420, 900]) {
    const u = header({ tile, width });
    const off = places(u.el);
    assert.ok(off.length > 3);
    for (const over of [true, false]) {
      for (const e of walk(u.el)) call(e, "on_hover")?.(over, NONE);
      call(u.el, "on_mouse_move")?.({}, NONE);
      assert.deepEqual(places(u.v.render(u.cx)), off, `${tile ? "tile" : "pane"} at ${width}, pointer ${over}`);
    }
    for (const e of walk(u.el)) assert.ok(!/^kp-(zz-.*|[rdzxpso])-p1$/.test(call(e, "id") ?? ""), call(e, "id"));
  }
});

test("a split pane's title bar keeps its Run button whole too, by giving up its other words first", () => {
  const u = header({ width: 900, agents: [agent({ runs: [{ id: "b", label: "Ship", command: "make ship", state: null }] })] });
  for (const width of [900, 500, 400, 260]) {
    call(u.el, "on_size_change")({ width, height: 28 }, NONE);
    u.el = u.v.render(u.cx);
    const at = places(u.el);
    const go = at.find(([id]) => id === "kp-run-p1");
    assert.ok(go && go[1] + go[2] <= width - 2 * call(u.el, "px") - at.at(-1)[2] - call(u.el, "gap"), `${width}: ${JSON.stringify(at)}`);
  }
});

test("the ⋯ is the last thing on every title bar, whole, with a tooltip and a spoken name, and a Tab stop", () => {
  for (const u of [header(), header({ agents: [] }), header({ tile: true, width: 190 }), header({ tile: true, width: 700 })]) {
    const [said, dots] = kidsOf(u.el);
    assert.deepEqual([call(said, "min_w"), said.calls.some(([k]) => k === "overflow_hidden")], [0, true], "what is cut is the words");
    assert.ok(dots.calls.some(([k]) => k === "flex_none"));
    assert.deepEqual([call(dots, "role"), call(dots, "tab_index")], ["button", 0]);
    assert.match(call(dots, "accessibility_label"), /^More actions for /);
    assert.match(call(dots, "tooltip"), /^More: snooze/);
    assert.equal(typeof call(dots, "focus"), "function");
  }
});

test("a click on ⋯ opens the menu under it and does nothing to the bar; the bar's own click still works", () => {
  for (const [tile, zoom] of [[false, 1], [true, 1], [true, 1.25]]) {
    const u = header({ tile, width: 300 });
    host.settings = { zoom };
    let stopped = 0;
    const cx = { stop_propagation() { stopped++; } };
    const dots = byId(u.el, "kp-menu-p1");
    call(dots, "on_mouse_down"); // ("left", handler)
    dots.calls.find(([k]) => k === "on_mouse_down")[2]({ bounds: { x: 900, y: 40, width: 20, height: 20 } }, cx);
    call(dots, "on_click")({}, cx);
    assert.equal(stopped, 2, "neither the press nor the click reaches the bar");
    const o = host.overlays[0];
    assert.deepEqual([o.mod, o.kind, o.width], ["kit-pane", "popup", MENU.W]);
    assert.deepEqual(o.props, { menu: tile ? "tile" : "pane", pane: "p1", terminal: "t1" });
    assert.equal(o.at.x + MENU.W * zoom, 920, "their right edges are in line");
    assert.equal(o.at.y, 60 + MENU.UNDER * zoom);
    assert.deepEqual([host.sets.length, host.runs.length], [0, 0]);
  }
  const u = header({ tile: true });
  call(u.el, "on_click")({}, NONE);
  assert.equal(host.shared["kit.spotlight"], "t1");
});

test("enter on ⋯ opens it where the pointer's last move said the ⋯ is, and at the pointer when nothing has", () => {
  const u = header();
  call(byId(u.el, "kp-menu-p1"), "on_click")({}, NONE);
  assert.equal(host.overlays[0].at, undefined);
  call(byId(u.el, "kp-menu-p1"), "on_window_mouse_move")({ bounds: { x: 500, y: 10, width: 20, height: 20 } }, NONE);
  const el = u.v.render(u.cx);
  assert.equal(call(byId(el, "kp-menu-p1"), "on_window_mouse_move"), undefined, "known now: no listening to every move");
  call(byId(el, "kp-menu-p1"), "on_click")({}, NONE);
  assert.deepEqual(host.overlays[1].at, { x: 520 - MENU.W, y: 34 });
});

test("a menu that can't open yet says so", () => {
  const u = header();
  host.openOverlay = () => { throw new Error("no"); };
  call(byId(u.el, "kp-menu-p1"), "on_click")({}, NONE);
  assert.equal(host.notes.length, 1);
});

const realNow = Date.now;
const ids = (m) => menuGroups(m).map((g) => g.map((i) => i.id));
test("the menu says what the hover buttons did: a pane's end on Close, by itself; a tile's have none", () => {
  const zz = ["snooze-15m", "snooze-1h", "snooze-done"];
  assert.deepEqual(ids({ tile: false, agent: true }), [zz, ["split-right", "split-down", "zoom"], ["close"]]);
  assert.deepEqual(ids({ tile: false, agent: false }), [["split-right", "split-down", "zoom"], ["close"]], "a plain terminal isn't snoozed");
  assert.deepEqual(ids({ tile: true, agent: true }), [zz, ["pin", "spotlight", "open"]]);
  assert.deepEqual(ids({ tile: true, agent: true, snoozed: true }), [["end-snooze"], ["pin", "spotlight", "open"]]);
  assert.deepEqual(ids({ tile: true, agent: true, snoozed: true, settled: true })[0], ["unsettle"]);
  assert.deepEqual(menuGroups({ tile: true, agent: true, snoozed: true })[0].map((i) => i.label), ["End snooze"], "Wake is a sleeping agent's word");
  assert.deepEqual(ids({ tile: true, agent: true, snoozed: true, focused: true })[0], zz, "focus mode's own snooze isn't woken here");
  assert.deepEqual(ids({ tile: true, agent: true, opening: true })[1], ["pin", "spotlight"], "Open already waits, and the bar says so");
  for (const m of [{ tile: false, zoomed: true }, { tile: true, pinned: true, lit: true }]) for (const i of menuGroups(m).flat()) assert.ok(i.label && (i.icon || i.glyph), i.id);
  assert.ok(menuGroups({ tile: false, zoomed: true }).flat().some((i) => i.label === "Unzoom"));
  assert.ok(menuGroups({ tile: true, pinned: true, lit: true }).flat().some((i) => i.label === "Unpin"));
});

/** The open menu in a window with other things in it. */
async function menu({ tile = false, agents = [agent()], ...more } = {}) {
  header({ tile, agents, ...more });
  host.props = { menu: tile ? "tile" : "pane", pane: "p1", terminal: "t1", overlay: "ov9" };
  const cx = fakeCx();
  return Object.assign(await windowed(cx, (c) => { const v = new KitPane(); v.init({}, c); return v; }), { cx });
}

test("every row of the menu does its action once and closes the menu first", async () => {
  const pane = { "split-right": ["pane.split", { direction: "right", pane: "p1" }], "split-down": ["pane.split", { direction: "down", pane: "p1" }], zoom: ["pane.zoom", { pane: "p1" }], close: ["pane.close", { pane: "p1" }] };
  for (const [id, ran] of Object.entries(pane)) {
    const u = await menu();
    const row = u.byId(`kpm-${id}`);
    host.onRun = () => assert.deepEqual(host.closed, ["ov9"], "closed before the pane can go");
    call(row, "on_click")({}, NONE); call(row, "on_click")({}, NONE);
    assert.deepEqual(host.runs, [ran]);
    assert.deepEqual(host.closed, ["ov9"]);
  }
  const press = async (id, over) => { const u = await menu({ tile: true, ...over }); call(u.byId(`kpm-${id}`), "on_click")({}, NONE); return host.shared; };
  const until = (await press("snooze-15m"))["kit.snooze"].t1;
  assert.ok(Math.abs(until - realNow() - 15 * 60_000) < 60_000);
  assert.ok((await press("snooze-done"))["kit.snooze"].t1);
  assert.deepEqual((await press("end-snooze", { agents: [agent({ snoozed: true })] }))["kit.snooze"], {});
  assert.ok((await press("unsettle", { agents: [agent({ snoozed: true, settled: true, status: "done" })] }))["kit.settle"], "a settled one is unsettled, never snoozed");
  assert.deepEqual((await press("pin"))["kit.pins"], ["t1"]);
  assert.equal((await press("spotlight"))["kit.spotlight"], "t1");
  const s = await press("open");
  assert.deepEqual([s["kit.afterView"], s["kit.viewWant"]], [{ view: "focus", address: "t1" }, "focus"]);
});

test("the menu by keyboard: arrows and Tab go round its rows, enter picks one, esc closes it and does nothing else", async () => {
  const u = await menu();
  assert.equal(call(u.root, "role"), "menu");
  assert.equal(call(u.root, "accessibility_label"), "Actions for alpha");
  assert.deepEqual(await u.go("down", 3), ["Snooze for 15 minutes", "Snooze for 1 hour", "Snooze until done"]);
  assert.deepEqual(await u.go("up", 1), ["Snooze for 1 hour"]);
  await u.go("up", 1);
  assert.deepEqual(await u.go("shift-tab", 1), ["Close"], "round to the last, never out of the menu");
  assert.deepEqual(await u.go("tab", 1), ["Snooze for 15 minutes"]);
  await u.go("down", 3);
  assert.equal(u.at(), "Split right");
  await u.key("enter");
  assert.deepEqual(host.runs, [["pane.split", { direction: "right", pane: "p1" }]]);
  const w = await menu();
  await w.key("escape");
  assert.deepEqual([host.closed, host.runs, host.sets], [["ov9"], [], []]);
});

test("a click outside the menu closes it and reaches nothing under it", async () => {
  const u = await menu();
  let stopped = 0;
  const cx = { stop_propagation() { stopped++; } };
  call(u.root, "on_mouse_down_out")({}, cx); call(u.root, "on_mouse_down_out")({}, cx);
  assert.deepEqual([stopped, host.closed, host.runs, host.sets], [2, ["ov9"], [], []]);
});

test("a menu whose pane closed, or whose view was left, goes away by itself", async () => {
  for (const gone of [() => { host.panes = [RUN]; }, () => { host.shared["kit.view"] = "grid"; }]) {
    const u = await menu();
    gone();
    u.draw();
    await u.cx.advance(1);
    u.draw();
    await u.cx.advance(1);
    assert.deepEqual([host.closed, host.runs], [["ov9"], []], "once, and it does nothing else");
  }
});

test("the popup is exactly as tall as its rows, and sharing hides the name", async () => {
  const { layout } = await import("./support/layout.js");
  for (const tile of [false, true]) {
    const u = await menu({ tile });
    const at = new Map();
    layout(u.root, 0, at);
    const rows = kidsOf(u.root).filter((e) => !e.calls.some(([k]) => k === "absolute"));
    const last = at.get(rows.at(-1));
    const m = { tile, agent: true };
    assert.ok(Math.abs(last.y + last.h + MENU.PAD - menuHeight(menuGroups(m))) < 1, `${last.y + last.h} against ${menuHeight(menuGroups(m))}`);
    assert.ok(menuSpec(null, menuGroups(m), {}).height <= 260);
  }
  assert.ok(!call((await menu({ share: true })).root, "accessibility_label").includes("alpha"));
});
