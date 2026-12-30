// Settings, Look, Panes: "One sheet" (square panes, a thin line between them, a veil, the selected tab joined to its pane)
// beside "Cards", the default, which stays exactly as it was. Only on Herdr's newer main layout.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { call, walk } from "./support/dialog-window.js";
import { last, over, words } from "./support/ink.js";
import { faintUnderVeil } from "./support/term-ink.js";
import { applyPlan, dress } from "../herdr/mods/herdr-signals/dress.js";
import { GLASS, glassTint } from "../herdr/mods/herdr-signals/glass.js";
import { gridLayout, gridSpec } from "../herdr/mods/herdr-signals/grid.js";
import { layoutChoices } from "../herdr/mods/herdr-signals/options.js";
import { VEIL } from "../herdr/mods/herdr-signals/panes.js";
import { SCENES, isGridTree } from "../herdr/mods/herdr-signals/scenes.js";
import { stepPlan } from "../herdr/mods/herdr-signals/view.js";
import { withKitChrome, withSignals } from "../scripts/make-layout.js";
import { fromSheet } from "../scripts/sheet-base.js";

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { default: KitTabs } = await import("../herdr/mods/kit-tabs/main.js");
const { default: KitPane } = await import("../herdr/mods/kit-pane/main.js");
const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const looks = await import("../herdr/mods/kit-tabs/look.js");

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const json = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const fixture = (v) => json(`tests/fixtures/herdr-${v}-main.json`);
const PANELS = json("tests/fixtures/theme-panels.json");
const node = (t, id) => (t.id === id ? t : (t.children ?? []).map((c) => node(c, id)).find(Boolean) ?? null);
const newer = () => withKitChrome(withSignals(fromSheet(fixture("0.1.21"))));
const classic = () => withKitChrome(withSignals(fixture("0.1.15")));
const agents = [1, 2, 3].map((i) => ({ address: `t${i}`, space: "s1", attention: { kind: null }, runs: [] }));
const spec = gridSpec(agents, "s1");
const LOOKS = [{}, { wallpaper: "" }, { glass: false }];
const depth = (v) => (v && typeof v === "object" ? 1 + Math.max(0, ...Object.values(v).map(depth)) : 0);

test("Panes is a choice on the newer layout alone, in words, and Cards is the default", () => {
  const { panes } = dress(newer(), { scene: "hoth" }).options;
  assert.deepEqual([panes.kind, panes.label, panes.default, panes.choices], ["choice", "Panes", "cards", [{ value: "cards", label: "Cards" }, { value: "sheet", label: "One sheet" }]]);
  assert.equal(panes.set, undefined, "herdr-signals lays it: Herdr's docs don't say a choice may set the veil, and one refused field is a layout that won't load");
  assert.equal(dress(classic(), { scene: "hoth", panes: "sheet" }).options.panes, undefined);
  assert.equal(dress(gridLayout(newer(), spec), { scene: "hoth" }).options.panes.label, "Panes", "listed in the grid too");
  for (const [chosen, want] of [[null, "cards"], [{ panes: "sheet" }, "sheet"], [{ panes: "x" }, "cards"]]) assert.equal(layoutChoices(chosen).panes, want);
});

test("Cards is the layout as it was: nothing is laid for it, and the panes are the classic build's cards", () => {
  for (const look of LOOKS) for (const light of [false, true]) {
    const o = { scene: "kamino", light, look };
    const cards = dress(newer(), { ...o, panes: "cards" });
    assert.deepEqual(cards, dress(newer(), o));
    for (const id of ["main", "panel", "rail", "status"]) assert.deepEqual(node(cards, id), node(dress(classic(), o), id), id);
    assert.equal(node(cards, "work-body").padding, 8);
    assert.deepEqual(cards.options.pane_gaps.set[12], { main: { content: { pane: { gap: 12 } } } });
    assert.deepEqual(cards.options.pane_corners.set.square, { main: { content: { pane: { radius: 0 } } } });
  }
});

test("One sheet over a picture: square panes with a line between them, a 32 px header, the veil, and the tabs right above", () => {
  const out = dress(newer(), { scene: "kamino", panes: "sheet" });
  const { header, ...pane } = node(out, "main").content.pane;
  assert.deepEqual(pane, { gap: 0, radius: 0, lone: true, border: { width: 1, color: "border" }, focus: { width: 1, color: "accent" }, focus_lone: false, veil: VEIL });
  assert.deepEqual(header, { content: { mod: "kit-pane" }, program_background: true, height: 32, position: "top", reveal: "always" });
  assert.equal(node(out, "main").background, undefined, "nothing solid hides the picture");
  assert.deepEqual(node(out, "work-body").padding, [0, 8]);
  for (const f of ["background", "corners", "radius"]) assert.equal(node(out, "sheet")[f], undefined, f);
});

test("One sheet with no picture is Herdr's own: solid panes, and the line is what shows between them", () => {
  const main = node(dress(newer(), { scene: "kamino", look: { wallpaper: "" }, panes: "sheet" }), "main");
  assert.equal(main.background, "border");
  const { gap, background, border } = main.content.pane;
  assert.deepEqual({ gap, background, border }, { gap: 1, background: "background", border: { width: 1, color: "background" } });
});

test("while One sheet is on, Pane gaps and Pane corners change nothing and say so; Cards has them back", () => {
  const { pane_gaps: g, pane_corners: c } = dress(newer(), { scene: "hoth", panes: "sheet" }).options;
  for (const o of [g, c]) {
    assert.equal(o.set, undefined);
    assert.match(o.description, /Cards only: One sheet/);
  }
  assert.match(dress(newer(), { scene: "hoth" }).options.pane_gaps.description, /Cards only: One sheet/, "said before it is picked, too");
  assert.doesNotMatch(JSON.stringify(dress(classic(), { scene: "hoth" }).options), /One sheet/);
});

test("there and back is the layout it was, in every look, and dressing again changes nothing", () => {
  for (const look of LOOKS) for (const light of [false, true]) {
    const o = { scene: "tatooine", light, look };
    const cards = dress(newer(), o);
    const one = dress(cards, { ...o, panes: "sheet" });
    assert.deepEqual(one, dress(newer(), { ...o, panes: "sheet" }), "laid over the shown tree as over the built one");
    assert.deepEqual(dress(one, { ...o, panes: "sheet" }), one);
    assert.deepEqual(dress(one, o), cards);
    assert.equal(applyPlan(cards, dress(cards, o)), null);
    assert.ok(applyPlan(cards, one) && applyPlan(one, cards), "and each is a change to write");
    assert.ok(depth({ layout: one }) <= 16, "Herdr's limit for layout.set");
  }
});

test("a picture that comes or goes under One sheet changes its lines with it", () => {
  const o = { scene: "tatooine", panes: "sheet" };
  const bare = { ...o, look: { wallpaper: "" } };
  assert.deepEqual(node(dress(dress(newer(), o), bare), "main"), node(dress(newer(), bare), "main"));
  assert.deepEqual(node(dress(dress(newer(), bare), o), "main"), node(dress(newer(), o), "main"));
});

test("a classic layout with One sheet left chosen is built as ever", () => {
  assert.deepEqual(dress(classic(), { scene: "hoth", panes: "sheet" }), dress(classic(), { scene: "hoth" }));
});

test("the grid is the same in both, and going back to focus has the panes as chosen", () => {
  const go = (shown, view, panes, extra = {}) => stepPlan({ shown, cur: { scene: "kamino", view: isGridTree(shown) ? "grid" : "focus" }, want: { scene: "kamino", view }, plan: view === "grid" ? { spec, sig: "s" } : null, focus: newer(), panes, ...extra });
  const grids = ["cards", "sheet"].map((panes) => {
    const shown = dress(newer(), { scene: "kamino", panes });
    const g = go(shown, "grid", panes);
    assert.equal(g.error, null);
    assert.ok(depth({ layout: g.write }) <= 16);
    assert.deepEqual(go(g.write, "focus", panes, { aside: g.aside }).write, shown, panes);
    return g.write;
  });
  assert.deepEqual(grids[0], grids[1]);
  const shown = dress(newer(), { scene: "kamino" });
  const key = go(shown, "focus", "sheet").key;
  assert.equal(go(shown, "focus", "sheet", { failedKey: key }).skip, true);
  assert.equal(go(shown, "focus", "cards", { failedKey: key }).skip, false, "a refused One sheet doesn't stop the way back");
});

test("an install builds the panes as chosen, and a classic one leaves the choice alone", (t) => {
  const root = mkdtempSync(join(tmpdir(), "one-sheet-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "layouts");
  mkdirSync(dir);
  const settings = JSON.stringify({ layouts: { scruffy: { panes: "sheet", pane_gaps: "12" } } });
  writeFileSync(join(root, "settings.json"), settings);
  const build = (config, main = "0.1.21") => {
    writeFileSync(join(root, "config.json"), JSON.stringify(config));
    const r = spawnSync(process.execPath, [join(ROOT, "scripts/make-layout.js"), join(ROOT, `tests/fixtures/herdr-${main}-main.json`), dir, join(root, "config.json")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, "");
    return readFileSync(join(dir, "scruffy.json"), "utf8");
  };
  const one = build({});
  assert.equal(node(JSON.parse(one), "main").content.pane.veil, VEIL);
  assert.equal(build({}), one);
  assert.equal(build({ look: { base: "classic" } }), readFileSync(join(ROOT, "herdr/layouts/scruffy.json"), "utf8"));
  assert.equal(build({}), one, "and back on the newer layout it holds again");
  assert.equal(node(JSON.parse(readFileSync(join(root, "layout-focus-scruffy.json"), "utf8")), "main").content.pane.veil, undefined, "the undressed tree stays Cards");
  assert.equal(readFileSync(join(root, "settings.json"), "utf8"), settings);
  writeFileSync(join(root, "settings.json"), "{nope");
  assert.equal(node(JSON.parse(build({})), "main").content.pane.veil, undefined);
});

// The running strip.
const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

test("picking One sheet in Settings lays it at once, and picking Cards puts the cards back", async () => {
  resetHost();
  host.themeJson = readFileSync(join(ROOT, "herdr/themes/hoth-night.json"), "utf8");
  const cards = dress(newer(), { scene: "hoth" });
  host.layout = cards;
  host.layouts = ["scruffy"];
  host.shared.layout = "scruffy";
  host.files = { "/app/settings.json": "{}", "/app/layouts/scruffy.json": JSON.stringify(cards) };
  const cx = fakeCx();
  // Never fakeCx's own: it waits for the tasks that wait for a command, which never comes.
  const settle = cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  const v = new Signals();
  const log = console.log;
  console.log = () => {};
  try {
    v.init({}, cx); await settle(); await cx.advance(3_000); await settle();
    const sets = () => host.runs.filter(([a]) => a === "layout.set").length;
    const before = sets();
    host.layoutOptions = { panes: "sheet" };
    await cx.advance(400); await settle();
    assert.equal(sets(), before + 1, "well inside a poll");
    assert.equal(node(host.layout, "main").content.pane.veil, VEIL);
    await cx.advance(6_000); await settle();
    assert.equal(sets(), before + 1, "written once");
    host.layoutOptions = {};
    await cx.advance(400); await settle();
    assert.equal(sets(), before + 2);
    assert.deepEqual(node(host.layout, "main"), node(cards, "main"));
    assert.equal(node(host.layout, "work-body").padding, 8);
  } finally { console.log = log; }
});

// The tab bar.
const THEME = (scene, file) => ({ border: "#808080", working: "#808080", ...PANELS[`${scene}-${file}`] });
const byId = (el, id) => walk(el).find((e) => call(e, "id") === id);
/** The bar over a tree: tab "a" is selected; `panes` are its panes. */
function bar(tree, { t = THEME("hoth", "night"), scene = "hoth", panes = [{ pane: "p1", tab: "a" }], kinds = {}, share = false, tabs = ["a", "b", "c"] } = {}) {
  resetHost();
  Object.assign(host, { themeJson: JSON.stringify(t), props: {}, settings: { zoom: 1 }, layout: tree, panes, layoutOptions: {},
    spaces: [{ id: "s1", active: true, name: "S", tabs: tabs.map((id) => ({ id, name: `name-${id}`, active: id === "a", status: null })) }] });
  host.shared["kit.scene"] = scene;
  host.shared["kit.share"] = share;
  host.shared["herdr-kit"] = { agents: [], tabs: Object.fromEntries(tabs.map((id) => [id, { name: `name-${id}`, kind: kinds[id] ?? null, since: 1 }])) };
  const v = new KitTabs();
  const cx = Object.assign(fakeCx(), { stop_propagation() {} });
  v.init({}, cx);
  return { v, cx, el: v.render(cx), draw: () => v.render(cx) };
}
const one = (o = {}) => dress(newer(), { scene: "hoth", panes: "sheet", ...o });
const tab = (u, id) => byId(u.el, `tab-${id}`);
const joined = (e) => e.calls.some(([k]) => k === "self_end");
/** The pane header's own fill, drawn by kit-pane. */
function headerFill(t, program_background) {
  resetHost();
  Object.assign(host, { themeJson: JSON.stringify(t), props: { pane: "p1" }, panes: [{ pane: "p1", terminal: "t1", tab: "a", program_background }] });
  const v = new KitPane();
  const cx = fakeCx();
  v.init({}, cx);
  return last(v.render(cx), "bg");
}

test("the selected tab, and no other, reaches down to its pane in the colour of the pane's header", () => {
  const t = THEME("hoth", "night");
  for (const program_background of [null, "#1e1e2e", "#fdf6e3"]) {
    const u = bar(one(), { panes: [{ pane: "p1", tab: "a", program_background }] });
    assert.deepEqual(["a", "b", "c"].map((id) => joined(tab(u, id))), [true, false, false]);
    assert.equal(last(tab(u, "a"), "bg"), headerFill(t, program_background), String(program_background));
    assert.equal(call(tab(u, "a"), "border_b"), undefined, "no line of its own under it");
    assert.equal(call(u.el, "border_b"), undefined);
    assert.ok(byId(u.el, "tab-line"), "the bar's line goes behind the tabs");
  }
});

test("a split tab takes a program's colour only from the one pane on screen", () => {
  const t = THEME("hoth", "night");
  const split = [{ pane: "p1", tab: "a", program_background: "#1e1e2e" }, { pane: "p2", tab: "a" }];
  assert.equal(last(tab(bar(one(), { panes: split }), "a"), "bg"), t.background);
  assert.equal(last(tab(bar(one(), { panes: [{ ...split[0], zoomed: true }, split[1]] }), "a"), "bg"), "#1e1e2e");
  assert.equal(last(tab(bar(one(), { panes: [{ pane: "p9", tab: "b", program_background: "#1e1e2e" }] }), "a"), "bg"), t.background);
});

test("no tab is joined in Cards, on the classic layout or in the grid, whatever is chosen", () => {
  for (const tree of [dress(newer(), { scene: "hoth" }), dress(classic(), { scene: "hoth", panes: "sheet" }), dress(gridLayout(one(), spec), { scene: "hoth", panes: "sheet" })]) {
    const u = bar(tree);
    assert.ok(!["a", "b", "c"].some((id) => joined(tab(u, id))));
    assert.equal(call(u.el, "border_b"), 1);
    assert.equal(byId(u.el, "tab-line"), undefined);
  }
});

test("a joined tab keeps its state's outline and glyph on the three sides it has, and its spoken name", () => {
  for (const [kind, px, colour] of [["blocked", 2, "ORANGE"], ["done", 1, "BLUE"]]) {
    const e = tab(bar(one(), { kinds: { a: kind } }), "a");
    for (const side of ["border_t", "border_l", "border_r"]) assert.equal(call(e, side), px, side);
    assert.equal(last(e, "border_color"), looks[colour]);
    assert.match(call(e, "accessibility_label"), kind === "blocked" ? /needs you, current tab/ : /done, current tab/);
  }
});

test("every word on a joined tab reads 4.5:1 in every scene, night and day, over a program too", () => {
  const drawn = [];
  for (const scene of Object.keys(SCENES)) for (const file of ["night", "day"]) for (const program_background of [null, "#000000", "#ffffff", "#808080", "#0000ff"]) for (const kind of [null, "blocked", "done"]) {
    const t = { ...THEME(scene, file), chrome: "#00000000" };
    const u = bar(one({ scene, light: file === "day" }), { t, scene, kinds: { a: kind }, panes: [{ pane: "p1", tab: "a", program_background }] });
    const bg = last(tab(u, "a"), "bg");
    assert.equal(bg, program_background ?? t.background);
    for (const hovered of [false, true]) for (const w of words(tab(u, "a"), { bg, ink: t.foreground, opacity: 1, hovered })) {
      if (/[\p{L}\p{N}]/u.test(w.text) && w.ratio < 4.5) drawn.push(`${scene}-${file} "${w.text}" on ${w.bg} ${w.ratio.toFixed(2)}`);
    }
    // The others sit on the bar's glass as before.
    const under = over(glassTint(scene, file === "day", GLASS, "tabs"), "#000000");
    for (const w of words(tab(u, "b"), { bg: under, ink: t.foreground, opacity: 1 })) assert.ok(w.ratio >= 4.5, `${scene}-${file} ${w.text}`);
  }
  assert.deepEqual(drawn, []);
});

test("joining a tab changes nothing that sets its width, so the hidden-tab counts and a drag's mark stay true", () => {
  const cards = bar(dress(newer(), { scene: "hoth" }));
  const sheet = bar(one());
  const wide = (e) => ["px", "gap", "text_size", "flex_none"].map((k) => call(e, k));
  const inside = (e) => walk(e).filter((x) => x !== e && !x.calls.some(([k]) => k === "absolute")).length;
  for (const id of ["a", "b"]) {
    assert.deepEqual(wide(tab(sheet, id)), wide(tab(cards, id)));
    assert.equal(inside(tab(sheet, id)), inside(tab(cards, id)));
  }
  assert.equal(call(tab(sheet, "a"), "border_l"), call(tab(cards, "a"), "border"));
  for (const u of [cards, sheet]) {
    for (const id of ["a", "b", "c"]) call(tab(u, id), "on_size_change")({ width: 100, height: 29 }, u.cx);
    u.v.scroll.wide = 1000;
    const down = tab(u, "c").calls.find(([k, b]) => k === "on_mouse_down" && b === "left")[2];
    down({ click_count: 1, position: { x: 250, y: 20 } }, u.cx);
    const at = { position: { x: 20, y: 20 }, local_position: { x: 20, y: 20 }, bounds: { width: 1000, height: 46 }, pressed_button: "left" };
    for (const e of walk(u.draw())) for (const [k, f] of e.calls) if (k === "on_window_mouse_move") f(at, u.cx);
    const el = u.draw();
    assert.ok(byId(byId(el, "tab-c"), "tab-dragged"));
    assert.ok(byId(byId(el, "tab-a"), "tab-lands"), "before the joined tab");
    u.v.off = { left: ["b"], right: ["c"] };
    assert.ok(byId(u.draw(), "more-left") && byId(u.draw(), "more-right"));
  }
});

test("sharing masks a joined tab's name as any other", () => {
  const u = bar(one(), { share: true });
  const said = walk(u.el).flatMap((e) => e.calls.flat()).filter((x) => typeof x === "string");
  assert.ok(!said.some((s) => s.includes("name-")), said.filter((s) => s.includes("name-")).join());
});

test("under the veil body text still reads 4.5:1 and coloured words 3:1 over the middle of every scene's picture, night and day", () => {
  const luma = json("herdr/backgrounds/luma.json");
  const faults = Object.entries(SCENES).flatMap(([k, s]) => ["dark", "light"].flatMap((mode) =>
    faintUnderVeil(json(`herdr/themes/${s.theme[mode]}.json`), luma[s.walls[mode].replace("backgrounds/", "")].under, VEIL).map((f) => `${k} ${mode}: ${f}`)));
  assert.deepEqual(faults, []);
});
