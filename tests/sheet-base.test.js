// look.base: scruffy built from Herdr's newer main layout (its panes in one "sheet") with the classic build's look, which
// is the default where Herdr has it, and the classic build, the way back, left exactly as it was.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_LOOK, dress, validLook } from "../herdr/mods/herdr-signals/dress.js";
import { gridLayout, gridSpec } from "../herdr/mods/herdr-signals/grid.js";
import { stepPlan } from "../herdr/mods/herdr-signals/view.js";
import { isGridTree } from "../herdr/mods/herdr-signals/scenes.js";
import { wantsSheet, withKitChrome, withSignals } from "../scripts/make-layout.js";
import { fromSheet, isSheetMain } from "../scripts/sheet-base.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MAKE = join(ROOT, "scripts/make-layout.js");
const text = (v) => readFileSync(join(ROOT, `tests/fixtures/herdr-${v}-main.json`), "utf8");
const main = (v) => JSON.parse(text(v));
const SHEET = "0.1.21";
const CLASSIC = "0.1.15";
const SHIPPED = readFileSync(join(ROOT, "herdr/layouts/scruffy.json"), "utf8");
const node = (t, id) => (t.id === id ? t : (t.children ?? []).map((c) => node(c, id)).find(Boolean) ?? null);
const kids = (t, id) => node(t, id).children.map((c) => c.id);
const read = (f) => JSON.parse(readFileSync(f, "utf8"));

function homes(t, mainText, config = {}) {
  const root = mkdtempSync(join(tmpdir(), "sheet-base-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "app", "layouts");
  const kit = join(root, "kit");
  mkdirSync(join(dir, ".state"), { recursive: true });
  mkdirSync(kit, { recursive: true });
  writeFileSync(join(dir, "main.json"), mainText);
  const h = { dir, kit, out: join(dir, "scruffy.json"), focus: join(kit, "layout-focus-scruffy.json") };
  h.config = (c) => writeFileSync(join(kit, "config.json"), JSON.stringify(c));
  h.config(config);
  h.build = (...extra) => {
    const r = spawnSync(process.execPath, [MAKE, join(dir, "main.json"), dir, join(kit, "config.json"), ...extra], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r;
  };
  return h;
}
const sheet = { look: { base: "sheet" } };
const classic = { look: { base: "classic" } };

test("look.base classic builds the layout this repo ships, byte for byte, on either of Herdr's main layouts", (t) => {
  for (const v of [CLASSIC, SHEET]) {
    const h = homes(t, text(v), classic);
    const r = h.build();
    assert.equal(readFileSync(h.out, "utf8"), SHIPPED, v);
    assert.equal(r.stderr, "");
    assert.doesNotMatch(r.stdout, /look\.base/);
  }
});

test("without look.base the build is the newer layout where Herdr has it, and the classic one on an older Herdr or a main neither knows", (t) => {
  const b = homes(t, text(SHEET), sheet);
  b.build();
  const newer = readFileSync(b.out, "utf8");
  assert.ok(node(JSON.parse(newer), "sheet"));
  const neither = JSON.stringify({ id: "root", type: "row", children: [{ id: "somewhere", type: "block", content: { mod: "new" } }] });
  for (const config of [{}, { look: {} }, { look: { glass: 0.9 } }]) for (const [m, want] of [[text(SHEET), newer], [text(CLASSIC), SHIPPED], [neither, SHIPPED]]) {
    const h = homes(t, m, config);
    const r = h.build();
    assert.equal(r.stderr, "");
    assert.doesNotMatch(r.stdout, /look\.base/, "nobody set it, so nothing is said about it");
    if (!config.look?.glass) assert.equal(readFileSync(h.out, "utf8"), want);
    else assert.equal(Boolean(node(read(h.out), "sheet")), want === newer);
  }
  // A main with a status row of its own is built from as it is, whatever else it has.
  const both = main(SHEET);
  node(both, "work").children.push({ id: "status", type: "block", content: { mod: "workspace-status" } });
  assert.deepEqual([wantsSheet(undefined, both), wantsSheet("sheet", both), wantsSheet("classic", main(SHEET))], [false, true, false]);
});

test("look.base takes classic or sheet; anything else is named in plain words and builds the default one", (t) => {
  assert.deepEqual(validLook({ base: "sheet" }), { look: { ...DEFAULT_LOOK, base: "sheet" }, problems: [] });
  for (const bad of ["shete", "", null, true, 2]) {
    const { look, problems } = validLook({ base: bad });
    assert.deepEqual(look, DEFAULT_LOOK);
    assert.deepEqual(problems, [`⚠ look.base ${JSON.stringify(bad)} isn't "classic" or "sheet": default used`]);
  }
  const h = homes(t, text(SHEET), { look: { base: "shete" } });
  assert.match(h.build().stderr, /look\.base "shete" isn't "classic" or "sheet": default used/);
  assert.ok(node(read(h.out), "sheet"));
});

test("sheet on a Herdr whose main layout isn't the newer shape builds the classic one and says so", (t) => {
  const neither = { id: "root", type: "row", children: [{ id: "somewhere", type: "block", content: { mod: "new" } }] };
  for (const m of [text(CLASSIC), JSON.stringify(neither)]) {
    const h = homes(t, m, sheet);
    const r = h.build();
    assert.match(r.stdout, /look\.base is "sheet", but this Herdr's main layout isn't the newer shape: built the classic way/);
    assert.equal(readFileSync(h.out, "utf8"), SHIPPED);
  }
});

test("isSheetMain needs every part the build uses", () => {
  assert.equal(isSheetMain(main(SHEET)), true);
  assert.equal(isSheetMain(main(CLASSIC)), false);
  for (const v of [null, [], "x", {}]) assert.equal(isSheetMain(v), false);
  for (const id of ["sidebar", "tabs", "work-body", "sheet", "main", "work-bottom"]) {
    const m = main(SHEET);
    node(m, id).id = "renamed";
    assert.equal(isSheetMain(m), false, id);
  }
  const bare = main(SHEET);
  delete node(bare, "main").content.pane;
  assert.equal(isSheetMain(bare), false, "a main with no pane look");
});

test("sheet builds from Herdr's newer main: the status row, kit-spaces, the rail after the sheet, and the strip", (t) => {
  const h = homes(t, text(SHEET), sheet);
  const r = h.build();
  assert.doesNotMatch(r.stdout, /classic/);
  assert.equal(r.stderr, "");
  const out = read(h.out);
  assert.equal(node(out, "work-bottom"), null);
  assert.deepEqual(kids(out, "work"), ["tabs", "work-body", "status"]);
  assert.deepEqual(node(out, "status").size, { px: 28 });
  assert.deepEqual(kids(out, "status"), ["status-bar", "signals"]);
  assert.deepEqual(node(out, "status-bar").content, { mod: "kit-tabs", props: { status: true } });
  assert.deepEqual(kids(out, "sidebar"), ["sidebar-top", "sidebar-lists", "sidebar-footer"]);
  for (const [id, part] of [["sidebar-top", "top"], ["spaces", "spaces"], ["sidebar-footer", "foot"]]) assert.deepEqual(node(out, id).content, { mod: "kit-spaces", props: { part } });
  assert.deepEqual(kids(out, "sidebar-lists"), ["spaces"], "Herdr's agents list is gone, not hidden: the rail is the list");
  assert.equal(node(out, "sidebar-top").window_drag, true);
  assert.deepEqual(kids(out, "work-body"), ["sheet-left-margin", "sheet", "sheet-right-margin", "rail"]);
  assert.deepEqual(kids(out, "sheet"), ["main", "panel"]);
  assert.deepEqual(node(out, "tabs").content, { mod: "kit-tabs" });
  assert.doesNotMatch(JSON.stringify(out), /"mod":"sheet-/, "none of Herdr's sheet mods is left");
  assert.equal(read(join(h.kit, "layout-source.json")).id, "root", "Herdr's own main is still recorded");
});

test("sheet looks as the classic build does: the same pane cards, gaps, edges, files panel and glass", (t) => {
  for (const look of [{}, { wallpaper: "" }, { glass: false }]) {
    const a = homes(t, text(SHEET), { look: { ...look, base: "classic" } });
    const b = homes(t, text(SHEET), { look: { ...look, base: "sheet" } });
    a.build();
    b.build();
    const [was, now] = [read(a.out), read(b.out)];
    for (const k of ["theme", "background", "colors", "terminal_opacity", "terminal_padding", "divider", "titlebar", "traffic_lights", "preview", "toast"]) assert.deepEqual(now[k], was[k], k);
    // Two choices of its own: the classic layout has no sidebar button and no One sheet, which these two say they aren't for.
    const { sidebar_button, panes, ...options } = now.options;
    assert.ok(sidebar_button && panes);
    for (const k of ["pane_gaps", "pane_corners"]) {
      assert.ok(options[k].description.startsWith(was.options[k].description), k);
      options[k].description = was.options[k].description;
    }
    assert.deepEqual(options, was.options);
    for (const id of ["main", "panel", "rail", "status"]) assert.deepEqual(node(now, id), node(was, id), id);
    for (const id of ["sidebar", "tabs"]) assert.equal(node(now, id).background, node(was, id).background, id);
    assert.deepEqual(node(now, "sidebar").size, node(was, "sidebar").size);
    const [body, wasBody] = [node(now, "work-body"), node(was, "work-body")];
    assert.deepEqual([body.padding, body.gap], [wasBody.padding, wasBody.gap]);
    assert.equal(node(now, "sheet").gap, wasBody.gap, "the files panel keeps its distance from the panes");
    assert.equal(node(now, "sheet").divider, undefined);
    // work-body's own edge is the margin, so Herdr's two empty ones take no room.
    for (const id of ["sheet-left-margin", "sheet-right-margin"]) assert.equal(node(now, id).hidden, true, id);
  }
});

test("dress clears the sheet's fills and corners, in focus and in the grid, and leaves a classic tree's alone", () => {
  const base = withKitChrome(withSignals(fromSheet(main(SHEET))));
  const agents = [1, 2, 3].map((i) => ({ address: `t${i}`, space: "s1", attention: { kind: null } }));
  const grid = gridLayout(base, gridSpec(agents, "s1"));
  assert.equal(isGridTree(grid), true);
  for (const tree of [base, grid]) {
    const out = dress(tree, { scene: "tatooine" });
    for (const f of ["background", "corners"]) assert.equal(node(out, "sheet")?.[f], undefined, f);
    assert.equal(node(out, "main")?.background, undefined);
    assert.equal(node(out, "main")?.content.pane.background, undefined);
    for (const c of Object.values(out.options)) for (const patch of Object.values(c.set ?? {})) for (const id of Object.keys(patch)) assert.ok(node(out, id), id);
  }
  const mine = withKitChrome(withSignals(main(CLASSIC)));
  node(mine, "main").background = "border";
  assert.equal(node(dress(mine, { scene: "tatooine" }), "main").background, "border");
});

const depth = (v) => (v && typeof v === "object" ? 1 + Math.max(0, ...Object.values(v).map(depth)) : 0);
const agents = (n) => Array.from({ length: n }, (_, i) => ({ address: `t${i}`, space: "s1", attention: { kind: ["blocked", "done", null][i % 3], since: 1 }, runs: [] }));
const treeSizes = (tree) => { const o = {}; (function walk(n) { if (n.size) o[n.id] = n.size; (n.children ?? []).forEach(walk); })(tree); return o; };

// The view switch as main.js runs it: `shown` to `view`, the undressed focus file beside it.
const go = (shown, view, { focus, aside = null, spec = gridSpec(agents(12), "s1") }) => {
  const from = isGridTree(shown) ? "grid" : "focus";
  const p = stepPlan({ shown, cur: { scene: "kamino", view: from }, want: { scene: "kamino", view }, plan: view === "grid" ? { spec, sig: "s" } : null, focus, aside });
  assert.equal(p.error, null);
  return { tree: p.write, aside: p.aside };
};

test("every grid on the sheet fits layout.set's 16 levels, and sits between the sidebar and the rail as on the classic layout", (t) => {
  const builds = {};
  for (const [name, config] of [["sheet", sheet], ["classic", classic]]) {
    const h = homes(t, text(SHEET), config);
    h.build("--scene", "kamino");
    builds[name] = { shown: read(h.out), focus: read(h.focus) };
  }
  const many = agents(12);
  const specs = {
    "nine tiles and chips": gridSpec(many, "s1"),
    "all spaces": gridSpec(many, "s1", [], null, true),
    "a spotlight and cards": gridSpec(many, "s1", [], "t4"),
    "one tile": gridSpec(many.slice(0, 1), "s1"),
    "none": gridSpec([], "s1"),
  };
  for (const [name, spec] of Object.entries(specs)) {
    const { tree } = go(builds.sheet.shown, "grid", { focus: builds.sheet.focus, spec });
    assert.ok(depth({ layout: tree }) <= 16, `${name}: ${depth({ layout: tree })} deep`);
    assert.equal(node(tree, "sheet"), null, name);
    assert.deepEqual(kids(tree, "work-body"), ["sheet-left-margin", "kit-grid", "sheet-right-margin", "rail"], name);
    const classic = go(builds.classic.shown, "grid", { focus: builds.classic.focus, spec }).tree;
    for (const id of ["kit-grid", "rail", "status"]) assert.deepEqual(node(tree, id), node(classic, id), `${name}: ${id}`);
    // Tiled again, from the tree as written and as Herdr hands it back: a column with one child reads back as the child.
    const again = gridLayout(tree, spec);
    assert.deepEqual(again, gridLayout(again, spec));
    const folded = JSON.parse(JSON.stringify(tree));
    const body = node(folded, "work-body");
    body.children = body.children.map(function fold(c) { return c.children?.length === 1 ? fold(c.children[0]) : c; });
    assert.deepEqual(node(gridLayout(folded, spec), "kit-grid"), node(again, "kit-grid"), `${name}, folded`);
    assert.deepEqual(kids(gridLayout(folded, spec), "work-body"), kids(tree, "work-body"));
  }
});

test("the grid on the sheet takes the sheet's share of the row, not the panes' share of the sheet", () => {
  const base = withKitChrome(withSignals(fromSheet(main(SHEET))));
  node(base, "sheet").size = { weight: 3 };
  node(base, "main").size = { weight: 7 };
  assert.deepEqual(node(gridLayout(base, gridSpec(agents(2), "s1")), "kit-grid").size, { weight: 3 });
  delete node(base, "sheet").size;
  assert.equal(node(gridLayout(base, gridSpec(agents(2), "s1")), "kit-grid").size, undefined);
});

test("from the grid back to focus on the sheet: the sheet, the panes, the files panel as it was, and both views' sizes", (t) => {
  const h = homes(t, text(SHEET), sheet);
  h.build("--scene", "kamino");
  for (const open of [false, true]) {
    const shown = read(h.out);
    node(shown, "sidebar").size = { px: 240 };
    node(shown, "rail").size = { px: 310 };
    node(shown, "panel").size = { px: 500 };
    if (open) node(shown, "panel").hidden = false;
    const focus = read(h.focus);
    const g = go(shown, "grid", { focus });
    node(g.tree, "rail").size = { px: 222 };
    node(g.tree, "tile-t1").size = { weight: 3 };
    const f = go(g.tree, "focus", { focus, aside: g.aside });
    assert.deepEqual(f.tree, shown, `the files panel ${open ? "open" : "hidden"}`);
    const g2 = go(f.tree, "grid", { focus, aside: f.aside });
    assert.deepEqual(treeSizes(g2.tree), treeSizes(g.tree), "the grid's own rail and tiles");
  }
});

test("Herdr's layout changed: on the sheet too, a new main layout is said until the next build", (t) => {
  const h = homes(t, text(SHEET), sheet);
  h.build();
  const changed = () => spawnSync(process.execPath, [MAKE, "--changed", join(h.dir, "main.json"), join(h.kit, "layout-source.json")], { encoding: "utf8" }).stdout.trim();
  assert.equal(changed(), "");
  const m = main(SHEET);
  node(m, "tabs").size = { px: 50 };
  writeFileSync(join(h.dir, "main.json"), JSON.stringify(m));
  assert.equal(changed(), "changed");
  h.build();
  assert.equal(changed(), "");
  assert.deepEqual(node(read(h.out), "tabs").size, { px: 50 }, "what scruffy is built from");
});

test("the focus view on the sheet nests 16 deep at most, Herdr's limit for layout.set's argument", (t) => {
  const h = homes(t, text(SHEET), sheet);
  h.build();
  assert.ok(depth({ layout: read(h.out) }) <= 16);
});

test("fromSheet leaves Herdr's main as it was", () => {
  const m = main(SHEET);
  fromSheet(m);
  assert.deepEqual(m, main(SHEET));
});

test("a rebuild on the sheet changes nothing, and switching there and back keeps the scene, the sizes you set and the link mods", (t) => {
  const h = homes(t, text(SHEET), classic);
  h.build("--scene", "kamino");
  const before = read(h.out);
  node(before, "sidebar").size = { px: 240 };
  node(before, "rail").size = { px: 310 };
  before.link_handlers = ["viewer"];
  writeFileSync(h.out, JSON.stringify(before));
  // What the strip saves holds every node's size, the fixed rows' too.
  const saved = (tree) => { const o = {}; (function walk(n) { if (n.size) o[n.id] = { size: n.size }; (n.children ?? []).forEach(walk); })(tree); writeFileSync(join(h.kit, "sizes.json"), JSON.stringify({ focus: o, grid: {} })); };
  saved(before);
  const kept = (out) => {
    assert.equal(out.theme.dark, "kamino-night");
    assert.deepEqual(node(out, "sidebar").size, { px: 240 });
    assert.deepEqual(node(out, "rail").size, { px: 310 });
    assert.deepEqual(out.link_handlers, ["viewer"]);
  };
  h.config({}); // what an update brings: nobody has to set anything
  h.build();
  const on = read(h.out);
  kept(on);
  // Rows nobody can drag have the height of the shape they are in.
  assert.deepEqual([node(on, "tabs").size, node(on, "sidebar-footer").size], [{ px: 46 }, { px: 32 }]);
  h.build();
  assert.deepEqual(read(h.out), on);
  saved(on);
  h.config(classic);
  h.build();
  const back = read(h.out);
  kept(back);
  assert.deepEqual(node(back, "tabs").size, { px: 42 });
  assert.deepEqual(node(back, "sidebar-footer").size, { px: 69 });
  assert.deepEqual(read(h.focus), withKitChrome(withSignals(main(CLASSIC))));
  // On again before the strip has saved the classic sizes: what it saved last is the sheet's, the file is classic.
  h.config(sheet);
  h.build();
  assert.deepEqual(read(h.out), on);
});
