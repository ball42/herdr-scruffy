import { test } from "node:test";
import assert from "node:assert/strict";
import { focusPath, withSignals } from "../scripts/make-layout.js";

const base = {
  id: "root", type: "row", children: [
    { id: "sidebar", type: "column", children: [] },
    { id: "work", type: "column", children: [
      { id: "tabs", type: "block", content: { mod: "tabs" } },
      { id: "status", type: "block", size: { px: 28 }, content: { mod: "workspace-status" } },
    ] },
  ],
};

test("status bar becomes a row with the signals strip", () => {
  const out = withSignals(base);
  const status = out.children[1].children[1];
  assert.equal(status.id, "status");
  assert.equal(status.type, "row");
  assert.deepEqual(status.size, { px: 28 });
  assert.equal(status.children[0].content.mod, "workspace-status");
  assert.equal(status.children[1].content.mod, "herdr-signals");
  assert.deepEqual(status.children[1].size, { px: 540 });
});

test("does not mutate the input", () => {
  const before = JSON.stringify(base);
  withSignals(base);
  assert.equal(JSON.stringify(base), before);
});

test("is idempotent", () => {
  const once = withSignals(base);
  assert.deepEqual(withSignals(once), once);
});

test("throws when there is no status block", () => {
  assert.throws(() => withSignals({ id: "root", type: "row", children: [] }), /status/);
});

import { withKitChrome } from "../scripts/make-layout.js";

const herdrMain = {
  id: "root", type: "row", children: [
    { id: "sidebar", type: "column", size: { px: 268 }, children: [
      { id: "sidebar-lists", type: "column", children: [
        { id: "spaces", type: "block", content: { mod: "spaces" } },
        { id: "agents", type: "block", content: { mod: "agents" } },
      ] },
    ] },
    { id: "work", type: "column", children: [
      { id: "tabs", type: "block", size: { px: 42 }, content: { mod: "tabs" } },
      { id: "work-body", type: "row", children: [
        { id: "main", type: "block", content: { tab: "active", pane: { header: { content: { mod: "pane" }, height: 30 } } } },
        { id: "panel", type: "column", hidden: true, children: [] },
      ] },
    ] },
  ],
};
const node = (l, id) => {
  if (l.id === id) return l;
  for (const c of l.children ?? []) { const n = node(c, id); if (n) return n; }
  return null;
};

test("kit chrome swaps tabs and pane header", () => {
  const out = withKitChrome(herdrMain);
  assert.deepEqual(node(out, "tabs").content, { mod: "kit-tabs" });
  assert.deepEqual(node(out, "main").content.pane.header, { content: { mod: "kit-pane" }, height: 30, program_background: true }, "and the header may take a full-screen program's background");
  assert.equal(node(out, "main").content.pane.header.height, 30);
});

test("adds rail to work-body", () => {
  const body = node(withKitChrome(herdrMain), "work-body");
  const rail = body.children.at(-1);
  assert.deepEqual(rail, { id: "rail", type: "block", size: { px: 260 }, min: 200, max: 420, content: { mod: "kit-rail" } });
});

test("hides agents block and narrows sidebar", () => {
  const out = withKitChrome(herdrMain);
  assert.equal(node(out, "agents").hidden, true);
  assert.deepEqual(node(out, "sidebar").size, { px: 200 });
});

test("kit chrome draws the spaces list with kit-spaces, and leaves another mod there alone", () => {
  assert.deepEqual(node(withKitChrome(herdrMain), "spaces").content, { mod: "kit-spaces" });
  const own = structuredClone(herdrMain);
  node(own, "spaces").content = { mod: "my-spaces" };
  assert.deepEqual(node(withKitChrome(own), "spaces").content, { mod: "my-spaces" });
});

test("kit chrome draws the status bar with kit-tabs, and leaves another mod there alone", () => {
  const main = JSON.parse(readFileSync(new URL("./fixtures/herdr-0.1.15-main.json", import.meta.url), "utf8"));
  const out = withKitChrome(withSignals(main));
  assert.deepEqual(node(out, "status-bar").content, { mod: "kit-tabs", props: { status: true } });
  assert.deepEqual(withKitChrome(out), out);
  const own = withSignals(main);
  node(own, "status-bar").content = { mod: "my-status" };
  assert.deepEqual(node(withKitChrome(own), "status-bar").content, { mod: "my-status" });
});

test("kit chrome is idempotent and pure", () => {
  const before = JSON.stringify(herdrMain);
  const once = withKitChrome(herdrMain);
  assert.deepEqual(withKitChrome(once), once);
  assert.equal(JSON.stringify(herdrMain), before);
});

test("kit chrome throws without work-body", () => {
  assert.throws(() => withKitChrome({ id: "root", type: "row", children: [] }), /work-body/);
});

import { pickView } from "../scripts/make-layout.js";

test("pickView maps an old layout to the scene and view it showed", () => {
  assert.equal(pickView("kamino-grid"), "kamino grid");
  assert.equal(pickView("endor"), "endor focus");
  assert.equal(pickView("scruffy"), "");
  assert.equal(pickView("main"), "tatooine focus");
  assert.equal(pickView(""), "tatooine focus");
  assert.equal(pickView("kit", '{"light":"endor-day","dark":"github-dark-colorblind"}'), "endor focus");
  assert.equal(pickView("kit-grid", "endor-night"), "endor grid");
  assert.equal(pickView("kit", ""), "tatooine focus");
  assert.equal(pickView("main", "endor-day"), "tatooine focus");
});

test("pickView reads the layout's old name, scruffyherdr, from its tree", () => {
  const kamino = { id: "root", theme: { light: "kamino-day", dark: "kamino-night" }, children: [{ id: "kit-grid", type: "column", children: [] }] };
  assert.equal(pickView("scruffyherdr", "", kamino), "kamino grid");
  assert.equal(pickView("scruffyherdr", "", { id: "root", theme: { light: "endor-day", dark: "endor-night" }, children: [{ id: "main" }] }), "endor focus");
  assert.equal(pickView("scruffyherdr", "", null), "", "no old file: no scene to impose");
});

import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MAKE = new URL("../scripts/make-layout.js", import.meta.url).pathname;
const MAIN = {
  id: "root", type: "row", children: [
    { id: "sidebar", type: "column", size: { px: 268 }, children: [{ id: "agents", type: "block", content: { mod: "agents" } }] },
    { id: "work", type: "column", children: [
      { id: "tabs", type: "block", size: { px: 42 }, content: { mod: "tabs" } },
      { id: "work-body", type: "row", children: [{ id: "main", type: "block", content: { tab: "active" } }] },
      { id: "status", type: "block", content: { mod: "workspace-status" } },
    ] },
  ],
};
/** A fake app home and kit home: <app>/layouts/main.json and <kit>/config.json. */
function homes(config = {}) {
  const root = mkdtempSync(join(tmpdir(), "make-layout-"));
  const dir = join(root, "app", "layouts");
  const kit = join(root, "kit");
  mkdirSync(join(dir, ".state"), { recursive: true });
  mkdirSync(kit, { recursive: true });
  writeFileSync(join(dir, "main.json"), JSON.stringify(MAIN));
  writeFileSync(join(kit, "config.json"), JSON.stringify(config));
  return { dir, kit, cfg: join(kit, "config.json"), main: join(dir, "main.json") };
}
const build = (h, ...extra) => spawnSync("node", [MAKE, h.main, h.dir, h.cfg, ...extra], { encoding: "utf8" });
const read = (f) => JSON.parse(readFileSync(f, "utf8"));

test("make-layout builds one scruffy.json in focus and layout-focus-scruffy.json beside the config", () => {
  const h = homes();
  const r = build(h);
  assert.equal(r.status, 0, r.stderr);
  const files = readdirSync(h.dir).filter((f) => f.endsWith(".json")).sort();
  assert.deepEqual(files, ["main.json", "scruffy.json"]);
  const out = read(join(h.dir, "scruffy.json"));
  assert.deepEqual(out.theme, { light: "tatooine-day", dark: "tatooine-night" });
  assert.equal(out.preview, "layouts/scruffy.svg");
  assert.equal(node(out, "rail").content.mod, "kit-rail");
  assert.equal(node(out, "kit-grid"), null, "focus, not grid");
  const focus = read(join(h.kit, "layout-focus-scruffy.json"));
  assert.equal(focus.theme, undefined, "the focus file is undressed");
  assert.equal(focus.background, undefined);
  assert.equal(node(focus, "rail").content.mod, "kit-rail");
  assert.ok(existsSync(join(h.kit, "layout-source.json")));
});

test("make-layout takes the scene from --scene, else the existing file, else the default", () => {
  const h = homes();
  build(h, "--scene", "kamino");
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "kamino-night");
  build(h);
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "kamino-night", "a rebuild keeps the scene");
  const r = build(h, "--scene", "nope");
  assert.equal(r.status, 0);
  assert.match(r.stderr, /nope/);
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "kamino-night", "an unknown --scene falls back");
});

test("make-layout keeps panel sizes from the existing file and its .state, and never writes .state", () => {
  const h = homes();
  build(h);
  const f = join(h.dir, "scruffy.json");
  const t = read(f);
  node(t, "rail").size = { px: 300 };
  writeFileSync(f, JSON.stringify(t));
  const state = join(h.dir, ".state", "scruffy.json");
  const stateText = JSON.stringify({ nodes: { sidebar: { size: { px: 333 } } }, theme: { light: "endor-day", dark: "endor-night" } });
  writeFileSync(state, stateText);
  const before = statSync(state).mtimeMs;
  build(h);
  const out = read(f);
  assert.deepEqual(node(out, "rail").size, { px: 300 });
  assert.deepEqual(node(out, "sidebar").size, { px: 333 });
  assert.deepEqual(out.theme, { light: "tatooine-day", dark: "tatooine-night" }, "a .state theme pick is not a click to keep");
  assert.equal(readFileSync(state, "utf8"), stateText);
  assert.equal(statSync(state).mtimeMs, before);
});

test("make-layout widens a strip left at the old 300 px default, and keeps any other width", () => {
  const h = homes();
  build(h);
  const f = join(h.dir, "scruffy.json");
  const t = read(f);
  node(t, "signals").size = { px: 300 };
  writeFileSync(f, JSON.stringify(t));
  build(h);
  assert.deepEqual(node(read(f), "signals").size, { px: 540 });
  const t2 = read(f);
  node(t2, "signals").size = { px: 420 };
  writeFileSync(f, JSON.stringify(t2));
  build(h);
  assert.deepEqual(node(read(f), "signals").size, { px: 420 });
});

test("make-layout survives a malformed existing file or .state", () => {
  const h = homes();
  writeFileSync(join(h.dir, "scruffy.json"), "{");
  writeFileSync(join(h.dir, ".state", "scruffy.json"), "{\"nodes\":");
  const r = build(h);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "tatooine-night");
});

test("make-layout rebuilds a grid file as focus, keeping shared sizes but not the grid's rail", () => {
  const h = homes();
  build(h, "--scene", "endor");
  const f = join(h.dir, "scruffy.json");
  const t = read(f);
  node(t, "work-body").children = [{ id: "kit-grid", type: "column", children: [] }, node(t, "rail")];
  node(t, "rail").size = { px: 410 };
  node(t, "sidebar").size = { px: 250 };
  writeFileSync(f, JSON.stringify(t));
  build(h);
  const out = read(f);
  assert.equal(node(out, "kit-grid"), null);
  assert.ok(node(out, "main"));
  assert.deepEqual(node(out, "sidebar").size, { px: 250 });
  assert.deepEqual(node(out, "rail").size, { px: 260 }, "the rail's grid size stays with the grid");
  assert.equal(out.theme.dark, "endor-night");
});

test("make-layout warns about a bad config look instead of throwing", () => {
  const h = homes({ look: { terminal_opacity: 7 } });
  const r = build(h);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /terminal_opacity/);
  assert.equal(read(join(h.dir, "scruffy.json")).terminal_opacity, 0.45);
});

test("make-layout --view reads a layout file's view", () => {
  const h = homes();
  build(h);
  const f = join(h.dir, "scruffy.json");
  assert.equal(execFileSync("node", [MAKE, "--view", f], { encoding: "utf8" }).trim(), "focus");
  const t = read(f);
  node(t, "work-body").children[0] = { id: "kit-grid", type: "column", children: [] };
  writeFileSync(f, JSON.stringify(t));
  assert.equal(execFileSync("node", [MAKE, "--view", f], { encoding: "utf8" }).trim(), "grid");
  assert.equal(execFileSync("node", [MAKE, "--view", join(h.dir, "none.json")], { encoding: "utf8" }).trim(), "");
});

test("make-layout --pick and --list print for install.sh", () => {
  const run = (...a) => execFileSync("node", [MAKE, ...a], { encoding: "utf8" });
  assert.equal(run("--pick", "kamino-grid"), "kamino grid\n");
  assert.equal(run("--pick", "scruffy"), "");
  assert.equal(run("--pick", "main"), "tatooine focus\n");
  assert.equal(run("--list"), "scruffy\n");
  assert.equal(run("--legacy").trim().split(" ").length, 23, "20 scene layouts, kit, kit-grid and scruffyherdr");
  assert.equal(run("--old"), "scruffyherdr\n", "the layout's old name, for install.sh");
});

test("make-layout --from carries an old layout's .state sizes on the first migration, read only", () => {
  const h = homes();
  const state = join(h.dir, ".state", "scarif.json");
  const text = JSON.stringify({ nodes: { rail: { size: { px: 300 } } }, theme: { light: "x", dark: "y" } });
  writeFileSync(state, text);
  const before = statSync(state).mtimeMs;
  const r = build(h, "--scene", "scarif", "--from", "scarif");
  assert.equal(r.status, 0, r.stderr);
  const out = read(join(h.dir, "scruffy.json"));
  assert.deepEqual(node(out, "rail").size, { px: 300 });
  assert.equal(out.theme.dark, "scarif-night");
  assert.equal(readFileSync(state, "utf8"), text);
  assert.equal(statSync(state).mtimeMs, before);
});

test("make-layout --from: an existing scruffy.json wins, and a grid source keeps its rail to itself", () => {
  const h = homes();
  writeFileSync(join(h.dir, ".state", "naboo-grid.json"), JSON.stringify({ nodes: { rail: { size: { px: 410 } }, sidebar: { size: { px: 250 } }, "tile-x": { size: { px: 9 } } } }));
  build(h, "--scene", "naboo", "--from", "naboo-grid");
  let out = read(join(h.dir, "scruffy.json"));
  assert.deepEqual(node(out, "sidebar").size, { px: 250 });
  assert.deepEqual(node(out, "rail").size, { px: 260 });
  assert.equal(node(out, "tile-x"), null);
  writeFileSync(join(h.dir, ".state", "endor.json"), JSON.stringify({ nodes: { sidebar: { size: { px: 111 } } } }));
  build(h, "--scene", "endor", "--from", "endor");
  out = read(join(h.dir, "scruffy.json"));
  assert.deepEqual(node(out, "sidebar").size, { px: 250 }, "not the first migration: the kit file's sizes stay");
  const bad = build(h, "--from", "../../etc");
  assert.equal(bad.status, 0);
  assert.match(bad.stderr, /--from/);
});

test("make-layout: a reinstall from the grid takes the focus rail from sizes.json", () => {
  const h = homes();
  build(h, "--scene", "endor");
  const f = join(h.dir, "scruffy.json");
  const t = read(f);
  node(t, "work-body").children[0] = { id: "kit-grid", type: "column", children: [] };
  node(t, "rail").size = { px: 400 };
  writeFileSync(f, JSON.stringify(t));
  const sizes = join(h.kit, "sizes.json");
  const text = JSON.stringify({ focus: { rail: { size: { px: 333 } }, sidebar: { size: { px: 180 } } }, grid: { rail: { size: { px: 400 } } } });
  writeFileSync(sizes, text);
  build(h);
  const out = read(f);
  assert.deepEqual(node(out, "rail").size, { px: 333 });
  assert.deepEqual(node(out, "sidebar").size, { px: 200 }, "the grid file's shared sizes are fresher than sizes.json");
  assert.equal(readFileSync(sizes, "utf8"), text, "sizes.json is only read");
});

test("make-layout: sizes.json sits beneath a focus file's own sizes", () => {
  const h = homes();
  build(h);
  const f = join(h.dir, "scruffy.json");
  const t = read(f);
  node(t, "rail").size = { px: 280 };
  writeFileSync(f, JSON.stringify(t));
  writeFileSync(join(h.kit, "sizes.json"), JSON.stringify({ focus: { rail: { size: { px: 333 } } } }));
  build(h);
  assert.deepEqual(node(read(f), "rail").size, { px: 280 });
  writeFileSync(join(h.kit, "sizes.json"), "{");
  assert.equal(build(h).status, 0, "a malformed sizes.json is ignored");
});

test("make-layout --from <scene>-grid reads the focus sizes from the sibling <scene>.json and its .state", () => {
  const h = homes();
  const sib = JSON.parse(JSON.stringify(MAIN));
  node(sib, "sidebar").size = { px: 210 };
  sib.children[1].children[1].children.push({ id: "rail", type: "block", size: { px: 300 }, content: { mod: "kit-rail" } });
  writeFileSync(join(h.dir, "endor.json"), JSON.stringify(sib));
  writeFileSync(join(h.dir, ".state", "endor.json"), JSON.stringify({ nodes: { sidebar: { size: { px: 222 } } } }));
  writeFileSync(join(h.dir, "endor-grid.json"), JSON.stringify({ id: "root", type: "row", children: [{ id: "rail", type: "block", size: { px: 410 } }, { id: "kit-grid", type: "column", children: [] }] }));
  const r = build(h, "--scene", "endor", "--from", "endor-grid");
  assert.equal(r.status, 0, r.stderr);
  const out = read(join(h.dir, "scruffy.json"));
  assert.deepEqual(node(out, "rail").size, { px: 300 });
  assert.deepEqual(node(out, "sidebar").size, { px: 222 });
});

import { unlinkSync } from "node:fs";

test("make-layout --pick scruffyherdr reads the old file", () => {
  const h = homes();
  const old = join(h.dir, "scruffyherdr.json");
  writeFileSync(old, JSON.stringify({ id: "root", theme: { light: "kamino-day", dark: "kamino-night" }, children: [{ id: "kit-grid", type: "column", children: [] }] }));
  assert.equal(execFileSync("node", [MAKE, "--pick", "scruffyherdr", "", old], { encoding: "utf8" }), "kamino grid\n");
  assert.equal(execFileSync("node", [MAKE, "--pick", "scruffyherdr", "", join(h.dir, "nope.json")], { encoding: "utf8" }), "");
});

test("make-layout --from scruffyherdr: the old file is the existing file, its scene and sizes carry", () => {
  const h = homes();
  build(h, "--scene", "kamino");
  const fresh = read(join(h.dir, "scruffy.json"));
  node(fresh, "rail").size = { px: 300 };
  writeFileSync(join(h.dir, "scruffyherdr.json"), JSON.stringify(fresh));
  writeFileSync(join(h.dir, ".state", "scruffyherdr.json"), JSON.stringify({ nodes: { sidebar: { size: { px: 240 } } } }));
  unlinkSync(join(h.dir, "scruffy.json"));
  const r = build(h, "--from", "scruffyherdr");
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /--from/);
  const out = read(join(h.dir, "scruffy.json"));
  assert.equal(out.theme.dark, "kamino-night");
  assert.deepEqual(node(out, "rail").size, { px: 300 });
  assert.deepEqual(node(out, "sidebar").size, { px: 240 });
  assert.ok(existsSync(join(h.dir, "scruffyherdr.json")), "make-layout leaves the old file to install");
});

test("make-layout: with no scruffy.json, an old scruffyherdr.json stands in even without --from", () => {
  const h = homes();
  build(h, "--scene", "endor");
  const t = read(join(h.dir, "scruffy.json"));
  node(t, "rail").size = { px: 310 };
  writeFileSync(join(h.dir, "scruffyherdr.json"), JSON.stringify(t));
  unlinkSync(join(h.dir, "scruffy.json"));
  build(h);
  const out = read(join(h.dir, "scruffy.json"));
  assert.equal(out.theme.dark, "endor-night");
  assert.deepEqual(node(out, "rail").size, { px: 310 });
});

test("make-layout --from scruffyherdr in the grid keeps the grid's rail to itself", () => {
  const h = homes();
  build(h, "--scene", "kamino");
  const t = read(join(h.dir, "scruffy.json"));
  node(t, "work-body").children[0] = { id: "kit-grid", type: "column", children: [] };
  node(t, "rail").size = { px: 410 };
  writeFileSync(join(h.dir, "scruffyherdr.json"), JSON.stringify(t));
  unlinkSync(join(h.dir, "scruffy.json"));
  writeFileSync(join(h.kit, "sizes.json"), JSON.stringify({ focus: { rail: { size: { px: 300 } } }, grid: { rail: { size: { px: 410 } } } }));
  build(h, "--from", "scruffyherdr");
  const out = read(join(h.dir, "scruffy.json"));
  assert.equal(out.theme.dark, "kamino-night");
  assert.deepEqual(node(out, "rail").size, { px: 300 }, "the focus rail from sizes.json");
  assert.equal(node(out, "kit-grid"), null, "built in focus");
});

test("focusPath names the layout's one file", () => {
  assert.ok(focusPath("/x/kit/config.json").endsWith("/x/kit/layout-focus-scruffy.json"));
});

// ---- --scenes: a scene file's scenes added to scruffy's own ----
const SCENE_FILE = fileURLToPath(new URL("./fixtures/extra-scenes/scenes.json", import.meta.url));
// The herdr-signals strip, found by its mod.
const strip = (tree) => {
  if (tree?.content?.mod === "herdr-signals") return tree;
  for (const c of tree?.children ?? []) { const hit = strip(c); if (hit) return hit; }
  return null;
};
const signalsProps = (tree) => strip(tree).content.props;

// herdr-signals reads the scene file path from its block's props once, at start, so a build that
// names a scene file the strip hasn't started with says to restart. The file's own edits load live.
const RESTART_SCENES = /^restart Herdr to load the new scenes/m;
test("make-layout --scenes says to restart Herdr when the scene file it names is new, and only then", () => {
  const h = homes();
  const first = build(h, "--scenes", SCENE_FILE);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, RESTART_SCENES);
  // An install rebuilds plain first, then the overlay's --scenes build: the same file, no hint.
  assert.doesNotMatch(build(h).stdout, RESTART_SCENES);
  assert.doesNotMatch(build(h, "--scenes", SCENE_FILE).stdout, RESTART_SCENES);
  const moved = join(h.kit, "elsewhere", "scenes.json");
  mkdirSync(dirname(moved), { recursive: true });
  writeFileSync(moved, readFileSync(SCENE_FILE, "utf8"));
  assert.match(build(h, "--scenes", moved).stdout, RESTART_SCENES);
  assert.doesNotMatch(build(h, "--scenes", moved).stdout, RESTART_SCENES);
});

// The overlay's build when its scene file lists no scene: the props drop the file, but a running
// strip keeps the props it started with, so the build says to restart and forgets the path it had seen, so
// listing the same file again later says so too. Core install's own plain build, which the overlay's
// --scenes build follows, stays quiet.
const DROP_SCENES = /^restart Herdr to drop the old scenes/m;
test("make-layout --no-scenes says to restart Herdr when the strip had a scene file, and clears scenes-seen", () => {
  const h = homes();
  assert.doesNotMatch(build(h, "--no-scenes").stdout, /^restart Herdr/m, "no scene file seen yet: nothing to say");
  assert.match(build(h, "--scenes", SCENE_FILE).stdout, RESTART_SCENES);
  assert.doesNotMatch(build(h).stdout, RESTART_SCENES, "install's plain build stays quiet");
  const dropped = build(h, "--no-scenes");
  assert.equal(dropped.status, 0, dropped.stderr);
  assert.match(dropped.stdout, DROP_SCENES);
  assert.doesNotMatch(dropped.stdout, RESTART_SCENES);
  assert.equal(signalsProps(read(join(h.dir, "scruffy.json"))), undefined, "the props name no scene file");
  assert.ok(!existsSync(join(h.kit, "scenes-seen")), "scenes-seen is cleared");
  assert.doesNotMatch(build(h, "--no-scenes").stdout, /^restart Herdr/m, "said once");
  assert.match(build(h, "--scenes", SCENE_FILE).stdout, RESTART_SCENES, "the same file listed again needs a restart too");
});

test("make-layout refuses --scenes with --no-scenes", () => {
  const h = homes();
  const r = build(h, "--scenes", SCENE_FILE, "--no-scenes");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--scenes and --no-scenes/);
});

test("make-layout without --scenes writes the same layout as before", () => {
  const h = homes();
  assert.equal(build(h).status, 0);
  const golden = fileURLToPath(new URL("./fixtures/scruffy-default-layout.json", import.meta.url));
  assert.equal(readFileSync(join(h.dir, "scruffy.json"), "utf8"), readFileSync(golden, "utf8"));
  assert.equal(signalsProps(read(join(h.dir, "scruffy.json"))), undefined);
  assert.equal(strip(read(join(h.dir, "scruffy.json"))).id, "signals");
});

test("make-layout --scenes adds the file to scruffy: the props name it, the core scenes stay, no second layout", () => {
  const h = homes();
  const r = build(h, "--scenes", SCENE_FILE);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readdirSync(h.dir).filter((f) => f.endsWith(".json")).sort(), ["main.json", "scruffy.json"]);
  const out = read(join(h.dir, "scruffy.json"));
  assert.deepEqual(signalsProps(out), { layout: "scruffy", scenes: SCENE_FILE });
  assert.equal(strip(out).id, "signals");
  assert.deepEqual(out.theme, { light: "tatooine-day", dark: "tatooine-night" }, "still the core default scene");
  assert.ok(existsSync(join(h.kit, "layout-focus-scruffy.json")));
  assert.deepEqual(readdirSync(h.kit).filter((f) => f.startsWith("layout-focus")), ["layout-focus-scruffy.json"]);
  assert.equal(signalsProps(read(join(h.kit, "layout-focus-scruffy.json"))).scenes, SCENE_FILE);
});

test("--scene names a scene of the file or a core scene; an unknown one keeps the layout's own with a warning", () => {
  const h = homes();
  const r = build(h, "--scenes", SCENE_FILE, "--scene", "fixture-scene");
  assert.equal(r.status, 0, r.stderr);
  const out = read(join(h.dir, "scruffy.json"));
  assert.deepEqual(out.theme, { light: "fixture-day", dark: "fixture-night" });
  assert.equal(out.background.image, "backgrounds/fixture.jpg");
  // The next rebuild keeps it, whether or not the flag is repeated.
  assert.equal(build(h, "--scenes", SCENE_FILE).status, 0);
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "fixture-night");
  const u = build(h, "--scenes", SCENE_FILE, "--scene", "nope");
  assert.match(u.stderr, /unknown scene "nope"/);
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "fixture-night");
  assert.equal(build(h, "--scenes", SCENE_FILE, "--scene", "hoth").status, 0);
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "hoth-night");
});

test("a scene of the file is unknown without the file", () => {
  const h = homes();
  const r = build(h, "--scene", "fixture-scene");
  assert.match(r.stderr, /unknown scene "fixture-scene"/);
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "tatooine-night");
});

test("the config's wallpaper keys apply to the file's scenes as they do to the core ones", () => {
  const h = homes({ look: { wallpaper: "/custom/wall.jpg" } });
  assert.equal(build(h, "--scenes", SCENE_FILE, "--scene", "fixture-scene").status, 0);
  assert.equal(read(join(h.dir, "scruffy.json")).background.image, "/custom/wall.jpg");
});

test("a scene file with no good scene still builds scruffy with the core scenes, names the problems and keeps the props", () => {
  const h = homes();
  const bad = join(h.kit, "bad-scenes.json");
  writeFileSync(bad, JSON.stringify({ "fixture-scene": { label: "x" } }));
  const r = build(h, "--scenes", bad);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /fixture-scene/);
  assert.match(r.stderr, /core scenes only/);
  const out = read(join(h.dir, "scruffy.json"));
  assert.equal(out.theme.dark, "tatooine-night");
  assert.equal(signalsProps(out).scenes, bad, "herdr-signals names the problem on the strip");
});

test("a scene file that is missing or isn't JSON builds scruffy with the core scenes too", () => {
  const h = homes();
  const none = build(h, "--scenes", join(h.kit, "none.json"));
  assert.equal(none.status, 0, none.stderr);
  assert.match(none.stderr, /can't be read/);
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "tatooine-night");
  const junk = join(h.kit, "junk.json");
  writeFileSync(junk, "{nope");
  assert.equal(build(h, "--scenes", junk).status, 0);
  assert.equal(read(join(h.dir, "scruffy.json")).theme.dark, "tatooine-night");
});

test("a scene file listing no scene is no problem: scruffy builds with the core scenes", () => {
  const h = homes();
  const empty = join(h.kit, "empty-scenes.json");
  writeFileSync(empty, "{}");
  const r = build(h, "--scenes", empty);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, "");
});

test("make-layout warns about a dropped scene but keeps the good ones", () => {
  const h = homes();
  const raw = JSON.parse(readFileSync(SCENE_FILE, "utf8"));
  const mixed = join(h.kit, "mixed-scenes.json");
  mkdirSync(join(h.kit, "themes"), { recursive: true });
  for (const t of ["fixture-night", "fixture-day"]) writeFileSync(join(h.kit, "themes", `${t}.json`), readFileSync(new URL(`./fixtures/extra-scenes/themes/${t}.json`, import.meta.url)));
  writeFileSync(mixed, JSON.stringify({ ...raw, broken: { label: "x" } }));
  const r = build(h, "--scenes", mixed, "--scene", "fixture-scene");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /broken/);
  assert.deepEqual(read(join(h.dir, "scruffy.json")).theme, { light: "fixture-day", dark: "fixture-night" });
});

test("--name is gone: it warns and is ignored; no second layout is built", () => {
  const h = homes();
  const r = build(h, "--name", "alt", "--scenes", SCENE_FILE);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /--name is gone/);
  assert.ok(!existsSync(join(h.dir, "alt.json")));
  assert.ok(!existsSync(join(h.kit, "layout-focus-alt.json")));
  assert.equal(signalsProps(read(join(h.dir, "scruffy.json"))).scenes, SCENE_FILE);
});

test("a plain rebuild keeps an extra scene's theme by reading the file the existing layout names, and drops the props", () => {
  const h = homes();
  assert.equal(build(h, "--scenes", SCENE_FILE, "--scene", "fixture-scene").status, 0);
  const r = build(h);
  assert.equal(r.status, 0, r.stderr);
  const out = read(join(h.dir, "scruffy.json"));
  assert.deepEqual(out.theme, { light: "fixture-day", dark: "fixture-night" });
  assert.equal(signalsProps(out), undefined);
  assert.equal(build(h, "--scenes", SCENE_FILE).status, 0);
  assert.deepEqual(read(join(h.dir, "scruffy.json")).theme, { light: "fixture-day", dark: "fixture-night" }, "and the overlay's build after it keeps it too");
});

test("--list still prints only scruffy", () => {
  assert.equal(execFileSync("node", [MAKE, "--list"], { encoding: "utf8" }).trim(), "scruffy");
});

test("make-layout keeps the existing file's link_handlers, with or without --scenes", () => {
  const h = homes();
  for (const extra of [[], ["--scenes", SCENE_FILE]]) {
    assert.equal(build(h, ...extra).status, 0);
    const f = join(h.dir, "scruffy.json");
    writeFileSync(f, JSON.stringify({ ...read(f), link_handlers: ["viewer", "browser"] }));
    const r = build(h, ...extra);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(read(f).link_handlers, ["viewer", "browser"], "a rewrite keeps the order");
    writeFileSync(f, JSON.stringify({ ...read(f), link_handlers: [] }));
    build(h, ...extra);
    assert.deepEqual(read(f).link_handlers, [], "an emptied list stays empty");
    assert.equal(read(join(h.kit, "layout-focus-scruffy.json")).link_handlers, undefined, "the focus file stays Herdr's main shape");
  }
});

test("make-layout keeps the existing file's terminal_menu and toast, with or without --scenes", () => {
  const h = homes();
  const f = join(h.dir, "scruffy.json");
  for (const extra of [[], ["--scenes", SCENE_FILE]]) {
    assert.equal(build(h, ...extra).status, 0);
    writeFileSync(f, JSON.stringify({ ...read(f), terminal_menu: "my-menu", toast: "my-toast" }));
    assert.equal(build(h, ...extra).status, 0);
    assert.deepEqual([read(f).terminal_menu, read(f).toast], ["my-menu", "my-toast"]);
    const focus = read(join(h.kit, "layout-focus-scruffy.json"));
    assert.equal("terminal_menu" in focus || "toast" in focus, false, "the focus file stays Herdr's main shape");
  }
  // Taken out by hand or malformed, the menu goes, and the notifications go back to the kit's own mod.
  for (const [terminal_menu, toast] of [[undefined, undefined], ["", 3], [null, ["my-toast"]]]) {
    writeFileSync(f, JSON.stringify({ ...read(f), terminal_menu, toast }));
    assert.equal(build(h).status, 0);
    assert.deepEqual(["terminal_menu" in read(f), read(f).toast], [false, "kit-toast"]);
  }
  writeFileSync(f, JSON.stringify({ ...read(f), toast: "toast" }));
  assert.equal(build(h).status, 0);
  assert.equal(read(f).toast, "toast", "Herdr's own, chosen by name, stays");
});

test("make-layout drops a malformed link_handlers", () => {
  for (const bad of ["viewer", ["viewer", 3], { viewer: true }, null]) {
    const h = homes();
    build(h);
    const f = join(h.dir, "scruffy.json");
    writeFileSync(f, JSON.stringify({ ...read(f), link_handlers: bad }));
    assert.equal(build(h).status, 0);
    assert.equal("link_handlers" in read(f), false, JSON.stringify(bad));
  }
});

const FIXTURE = (v) => fileURLToPath(new URL(`./fixtures/herdr-${v}-main.json`, import.meta.url));

// Install certifies a range of Herdr versions, kept in install.sh alone: TESTED_HERDR, the oldest
// tested, up to HERDR_BELOW, the first not covered. The oldest has its main.json here, so the layout is
// tested on the main it ships, and the README and the gallery recipe state the same range.
test("the certified Herdr range starts at a version with a fixture main.json, and the README and recipe state it", () => {
  const root = new URL("../", import.meta.url);
  const sh = readFileSync(new URL("install.sh", root), "utf8");
  const tested = sh.match(/^TESTED_HERDR="([0-9]+\.[0-9]+\.[0-9]+)"$/m)?.[1];
  const below = sh.match(/^HERDR_BELOW="([0-9]+\.[0-9]+\.[0-9]+)"$/m)?.[1];
  assert.ok(tested, "install.sh sets TESTED_HERDR");
  assert.ok(below, "install.sh sets HERDR_BELOW");
  const num = (v) => v.split(".").map(Number);
  const [a, b] = [num(tested), num(below)];
  assert.ok(a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2]))), tested + " is below " + below);
  assert.ok(existsSync(FIXTURE(tested)), "tests/fixtures/herdr-" + tested + "-main.json");
  const esc = (v) => v.replaceAll(".", "\\.");
  const range = esc(tested) + " or newer, below " + esc(below);
  for (const f of ["README.md", "docs/install.md"]) {
    assert.match(readFileSync(new URL(f, root), "utf8"), new RegExp("\\[Herdr\\]\\(https://herdr.dev\\) " + range + "[,.]"), f);
  }
  assert.match(readFileSync(new URL("herdr/RECIPE.md", root), "utf8"), new RegExp("tested with Herdr " + range + "\\."));
});

test("buildBase keeps a main with a status row and takes the classic shape for one without", async () => {
  const { buildBase } = await import("../scripts/make-layout.js");
  const classic = read(FIXTURE("0.1.15"));
  const old = read(FIXTURE("0.1.15"));
  const sheet = read(FIXTURE("0.1.21"));
  assert.equal(buildBase(old, classic), old);
  assert.equal(buildBase(sheet, classic), classic);
  assert.equal(buildBase(null, classic), classic);
});

test("make-layout with look.base classic on Herdr 0.1.21's main (no status row) builds the classic scruffy and records Herdr's own main as the source", () => {
  const h = homes({ look: { base: "classic" } });
  writeFileSync(h.main, readFileSync(FIXTURE("0.1.21"), "utf8"));
  const r = build(h);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /no status row/);
  const out = read(join(h.dir, "scruffy.json"));
  const ids = [];
  (function walk(n) { if (n && typeof n === "object") { if (n.id) ids.push(n.id); (n.children ?? []).forEach(walk); } })(out);
  for (const id of ["status", "signals", "rail", "work-body"]) assert.ok(ids.includes(id), id);
  const c = new URL("../herdr/mods/herdr-signals/layout.js", import.meta.url).pathname;
  return import(c).then(({ canonical }) => {
    assert.equal(readFileSync(join(h.kit, "layout-source.json"), "utf8").trim(), canonical(read(FIXTURE("0.1.21"))));
    // A rebuild from the classic copy and one from 0.1.21's main write the same layout.
    const h2 = homes();
    writeFileSync(h2.main, readFileSync(FIXTURE("0.1.15"), "utf8"));
    assert.equal(build(h2).status, 0);
    assert.deepEqual(read(join(h2.dir, "scruffy.json")), out);
  });
});
