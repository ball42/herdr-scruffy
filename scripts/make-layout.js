#!/usr/bin/env node
// Builds the kit layout, scruffy.json: Herdr's shipped main layout
// with the herdr-signals strip beside the bottom status bar and herdr-kit's
// focus view, dressed dark as a scene (dress.js). herdr-signals swaps it to
// the grid and back, and to other scenes, in place. Shipped layouts reject
// structural edits, so the strip needs a personal layout; generating it keeps
// upstream changes. The undressed focus tree goes to layout-focus-scruffy.json beside
// the config, for herdr-signals to go back to focus from the grid.
//   node scripts/make-layout.js <main.json> <layouts dir> [herdr-kit config.json] [--scene <key>] [--from <old layout>]
//                                [--scenes <scene file> | --no-scenes]
//   node scripts/make-layout.js --pick <shown layout> [theme pick] [old layout.json]   prints "<scene> <view>"
//   node scripts/make-layout.js --view <layout.json>                 prints "focus", "grid" or nothing
//   node scripts/make-layout.js --retired <layout.json>              prints "yes" for a second kit layout from before there was one
//   node scripts/make-layout.js --list | --legacy | --old | --names   (--names: all three, a line each)
//   node scripts/make-layout.js --gallery | --gallery-keys   prints the gallery's herdr/layouts/scruffy.json
//                                                            or herdr/keys.json (tests/gallery.test.js)
// --scenes <file> adds an overlay's scenes (extra-scenes.js) to scruffy's own: the
// signals block's props name the file, herdr-signals loads it and the picker shows
// its scenes under More scenes. A theme a scene names is read from
// <the file's folder>/themes/<name>.json. A scene that fails a check is dropped
// with a warning; a file with no good scene still goes in the props, so the strip
// names the problem, and scruffy builds with the core scenes either way.
// --no-scenes is the plain build for an overlay whose scene file lists no scene:
// when the last --scenes build's path is still in scenes-seen, it says to restart
// Herdr (the running strip keeps the props it started with) and clears it.
// The scene: --scene, else the existing scruffy.json's, else the default.
// Panel sizes carry over from the existing file and its .state (read only);
// on the first migration (no scruffy.json yet), from --from's old layout
// file and its .state instead. Until scruffy.json exists, the layout's old
// name's file (scruffyherdr.json, OLD_KIT_LAYOUT) and its .state stand in as
// the existing file, with or without --from scruffyherdr.
// The existing file's root link_handlers carries over when it is an array of strings, and its
// terminal_menu and toast when each is a non-empty string; without a toast it gets kit-toast ("toast" names Herdr's own).
// The config's optional "look" key overrides the defaults in herdr-signals/dress.js. Its "base" picks the shape the
// build starts from: "sheet", Herdr's newer main layout (sheet-base.js), or "classic". Without it, whichever Herdr has.
// Its optional "addons" list names add-on mods (docs/addons.md): each one
// present under <layouts dir>/../mods gets a 0-px block beside the strip.
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_SCENE, KIT_LAYOUT, LEGACY_LAYOUTS, OLD_KIT_LAYOUT, SCENES, activeScenes, defaultScene, isGridTree, kitLayouts, legacyView, sceneOfTree, setActiveScenes } from "../herdr/mods/herdr-signals/scenes.js";
import { dress, validLook, withRootFields } from "../herdr/mods/herdr-signals/dress.js";
import { loadSceneFile, themeNameOk } from "../herdr/mods/herdr-signals/extra-scenes.js";
import { readClicks } from "../herdr/mods/herdr-signals/clicks.js";
import { readSizes } from "../herdr/mods/herdr-signals/sizes.js";
import { canonical, layoutChanged } from "../herdr/mods/herdr-signals/layout.js";
import { addonBlocks, withAddons } from "../herdr/mods/herdr-signals/addons.js";
import { kitKeys } from "./merge-config.js";
import { fitClicks, fromSheet, isSheetMain } from "./sheet-base.js";
import { layoutChoices } from "../herdr/mods/herdr-signals/options.js";
import { DEFAULT_STRIP_PX } from "../herdr/mods/herdr-signals/strip-fit.js";

export const SIGNALS_PROPS = (scenes) => ({ layout: KIT_LAYOUT, scenes });
const findSignals = (n) => (n?.content?.mod === "herdr-signals" ? n : (n?.children ?? []).map(findSignals).find(Boolean) ?? null);
const SIGNALS = { id: "signals", type: "block", size: { px: DEFAULT_STRIP_PX }, content: { mod: "herdr-signals" } };
// The strip's width before it held both usage meters. A carried 300 is that old default, not a pick, so a rebuild widens it.
const OLD_STRIP_PX = 300;

function find(node, id) {
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const hit = find(c, id);
    if (hit) return hit;
  }
  return null;
}

/** Returns a copy of `layout` whose `status` block is a row: [status bar, signals]. */
export function withSignals(layout, props = null) {
  const out = structuredClone(layout);
  const status = find(out, "status");
  if (!status) throw new Error("layout has no node with id 'status'");
  if (status.type === "row") return out; // already converted
  const bar = { id: "status-bar", type: "block", content: status.content };
  for (const k of Object.keys(status)) if (!["id", "size"].includes(k)) delete status[k];
  status.type = "row";
  const signals = structuredClone(SIGNALS);
  if (props) signals.content.props = props;
  status.children = [bar, signals];
  return out;
}

/** The mod that shows notifications (the layout's root `toast`), unless the shown layout names another. Herdr shows its own while it isn't loaded. */
const TOAST = { toast: "kit-toast" };

const RAIL = { id: "rail", type: "block", size: { px: 260 }, min: 200, max: 420, content: { mod: "kit-rail" } };

/**
 * Herdr's newer main layout draws the whole sidebar with one mod, a part a block. kit-spaces takes the top row, the
 * list and the foot, and the agents list goes. Changes `node` in place; the classic sidebar has no such block.
 */
function sheetSidebar(node) {
  const part = (n) => (n.content?.mod === "sheet-side" ? n.content.props?.part : null);
  if (["top", "spaces", "foot"].includes(part(node))) node.content = { mod: "kit-spaces", props: { part: part(node) } };
  if (!node.children) return;
  node.children = node.children.filter((c) => part(c) !== "agents");
  node.children.forEach(sheetSidebar);
}

/**
 * Returns a copy of `layout` with herdr-kit's focus view: named tabs
 * (kit-tabs), pane headers with alerts (kit-pane), the urgency rail at the
 * right of work-body, Herdr's own agents list hidden (the rail replaces it), and
 * the spaces list drawn by kit-spaces (Herdr's spaces, fitted to a narrow sidebar),
 * and the status bar by kit-tabs (status.js: Herdr's, with share mode). On Herdr's newer main layout kit-spaces draws
 * the sidebar's top row and foot too, and there is no agents list to hide.
 */
export function withKitChrome(layout) {
  const out = structuredClone(layout);
  const body = find(out, "work-body");
  if (!body) throw new Error("layout has no node with id 'work-body'");
  if (!body.children.some((c) => c.id === "rail")) body.children.push(structuredClone(RAIL));
  const tabs = find(out, "tabs");
  if (tabs) tabs.content = { mod: "kit-tabs" };
  const header = find(out, "main")?.content?.pane?.header;
  // Over a full-screen program the header takes the program's background (kit-pane/program.js). Herdr does it on square panes only.
  if (header) Object.assign(header, { content: { mod: "kit-pane" }, program_background: true });
  const agents = find(out, "agents");
  if (agents) agents.hidden = true;
  const sidebar = find(out, "sidebar");
  if (sidebar) sidebar.size = { px: 200 };
  const spaces = find(out, "spaces");
  if (spaces?.content?.mod === "spaces") spaces.content = { ...spaces.content, mod: "kit-spaces" };
  if (sidebar) sheetSidebar(sidebar);
  const bar = find(out, "status-bar");
  if (bar?.content?.mod === "workspace-status") bar.content = { ...bar.content, mod: "kit-tabs", props: { ...bar.content.props, status: true } };
  return out;
}

/**
 * "<scene> <view>" install lands on from the shown layout `shown`: an old
 * scene layout's own ("kamino-grid" gives "kamino grid"); from the older
 * "kit" layouts, the scene matching its theme pick; from the layout's old
 * name, the scene and view its tree `tree` holds ("" without one); "" for
 * the kit layout itself; the default scene in focus for any other layout.
 */
export function pickView(shown, themePick = "", tree = null) {
  if (shown === KIT_LAYOUT) return "";
  if (shown === OLD_KIT_LAYOUT) return isObj(tree) ? `${sceneOfTree(tree)} ${isGridTree(tree) ? "grid" : "focus"}` : "";
  const old = legacyView(shown);
  if (old) return `${old.scene} ${old.view}`;
  if (shown === "kit" || shown === "kit-grid") {
    // Any pick of a non-default scene's theme wins: the default's themes were the old kit's own.
    const picked = (s) => Object.values(SCENES[s].theme).some((t) => themePick.includes(t));
    const scene = Object.keys(SCENES).find((s) => s !== DEFAULT_SCENE && picked(s)) ?? DEFAULT_SCENE;
    return `${scene} ${shown === "kit-grid" ? "grid" : "focus"}`;
  }
  return `${DEFAULT_SCENE} focus`;
}

/** Where the main.json the kit layout was built from is kept: beside the herdr-kit config. */
export function sourcePath(cfg) {
  return join(dirname(cfg), "layout-source.json");
}

/** The scene file path the last --scenes build wrote into the strip's props, beside the herdr-kit config. */
export function scenesSeenPath(cfg) {
  return join(dirname(cfg), "scenes-seen");
}

/** Where the layout's undressed focus tree goes: beside the herdr-kit config (herdr-signals reads it there). */
export function focusPath(cfg) {
  return join(dirname(cfg), `layout-focus-${KIT_LAYOUT}.json`);
}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Every node's `size`, by id, in `tree`; `skip` ids left out. */
function treeSizes(tree, skip = new Set()) {
  const out = {};
  const walk = (n) => {
    if (!isObj(n)) return;
    if (typeof n.id === "string" && isObj(n.size) && !skip.has(n.id)) out[n.id] = { size: n.size };
    if (Array.isArray(n.children)) n.children.forEach(walk);
  };
  walk(tree);
  return out;
}

/**
 * The clicks a rebuild keeps (node id -> fields for dress): sizes from the
 * existing kit layout `existing`, then Herdr's `.state` nodes over them. A
 * grid file's rail is the grid's own size (sizes are per shape), so it stays
 * out of the focus build. `grid` says the source was a grid shape (an old
 * `-grid` layout's .state, which has no tree here).
 */
export function carriedClicks(existing, stateText, grid = isGridTree(existing)) {
  const skip = new Set(grid ? ["rail"] : []);
  const out = treeSizes(existing, skip);
  for (const [id, v] of Object.entries(readClicks(stateText).nodes)) {
    if (skip.has(id)) continue;
    out[id] = { ...(out[id] ?? {}), ...v };
  }
  return out;
}

const LATE_SAVE_MS = 60_000; // how long after a layout.set a save that was already on its way can still land
const OWN_BUILD_MS = 60_000; // the layout file and the focus file this close: the last to write the layout was a build

/**
 * Herdr's saved clicks (`.state` text) without the sizes that are older than the ones in the layout file `tree`. Herdr
 * saves a resize a while after it was made, and such a save can land after a layout.set has deleted the file: it then
 * holds the grid's sizes beside a focus tree. Two kinds go:
 * - in a save from before the layout file, when a build wrote that last: the build had read them. From the grid it left
 *   the rail out, and the next build, which finds a focus tree, can't tell;
 * - in one from within LATE_SAVE_MS of it, a size that is the grid's (`grid`, sizes.json) and not the tree's own.
 * Any other size is a click made since. Times are in ms: the save's, the layout file's and the last build's, null for none.
 */
export function currentSave(text, { tree, grid = {}, savedAt, writtenAt, builtAt = null }) {
  if (!isObj(tree) || isGridTree(tree) || savedAt === null || writtenAt === null) return text;
  const own = treeSizes(tree);
  const read = builtAt !== null && Math.abs(writtenAt - builtAt) <= OWN_BUILD_MS && savedAt < writtenAt;
  const late = savedAt - writtenAt <= LATE_SAVE_MS;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const { nodes } = readClicks(text);
  for (const [id, c] of Object.entries(nodes)) {
    if (!own[id] || c.size === undefined) continue;
    if (read || (late && same(c.size, grid[id]?.size) && !same(c.size, own[id].size))) delete c.size;
  }
  return JSON.stringify({ nodes });
}

/** The click maps merged in order, later ones winning per field. */
export function mergeClicks(...layers) {
  const out = {};
  for (const l of layers) for (const [id, v] of Object.entries(isObj(l) ? l : {})) out[id] = { ...(out[id] ?? {}), ...v };
  return out;
}

/** Where herdr-signals keeps each view's sizes: beside the herdr-kit config. */
export function sizesPath(cfg) {
  return join(dirname(cfg), "sizes.json");
}

const readJson = (f) => {
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};
const readText = (f) => {
  try {
    return readFileSync(f, "utf8");
  } catch {
    return null;
  }
};

const writtenMs = (f) => {
  try {
    return statSync(f).mtimeMs;
  } catch {
    return null;
  }
};

// realpath: a repo reached through a symlink (/var -> /private/var) must still run.
const MAIN_SCRIPT = Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
const OPS = ["--changed", "--pick", "--list", "--legacy", "--old", "--names", "--view", "--retired", "--gallery", "--gallery-keys"];

// The classic shape of Herdr's main layout (0.1.15 to 0.1.18: spaces, agents, tabs, pane and
// workspace-status, which Herdr still ships). The gallery copy is built from it, and so is a
// look.base "classic" build on a Herdr whose main layout has no status row (0.1.19 rebuilt it around sheet-* mods).
const CLASSIC_MAIN = join(dirname(fileURLToPath(import.meta.url)), "..", "tests", "fixtures", "herdr-0.1.15-main.json");
const GALLERY_MAIN = CLASSIC_MAIN;

/** The main layout to build from: Herdr's own while it has a status row, else the classic shape. */
export function buildBase(live, classic) {
  return isObj(live) && find(live, "status") ? live : classic;
}

/** Whether to build from Herdr's newer main layout: what config look.base says, else when Herdr's own has no status row. */
export function wantsSheet(base, live) {
  return isSheetMain(live) && (base === undefined ? !find(live, "status") : base === "sheet");
}

/**
 * The gallery's one build (herdr/layouts/scruffy.json): `main` with the strip
 * and the focus view, dressed dark as the default scene, with the default
 * look, no add-ons and no carried sizes.
 */
export function galleryLayout(main) {
  return dress(withRootFields(withKitChrome(withSignals(main)), TOAST), { scene: DEFAULT_SCENE, light: false, look: validLook(undefined).look, clicks: {} });
}

if (MAIN_SCRIPT && process.argv[2] === "--gallery") {
  process.stdout.write(JSON.stringify(galleryLayout(JSON.parse(readFileSync(GALLERY_MAIN, "utf8"))), null, 2) + "\n");
}
if (MAIN_SCRIPT && process.argv[2] === "--gallery-keys") process.stdout.write(JSON.stringify(kitKeys(), null, 2) + "\n");

// make-layout.js --changed <main.json> <layout-source.json>: prints "changed" and exits 1 when
// Herdr's main layout no longer matches what the kit layout was built from (install.sh --check).
// The word is the answer: a node that dies exits non-zero too, and that isn't a change.
if (MAIN_SCRIPT && process.argv[2] === "--changed") {
  const read = (f) => (f && existsSync(f) ? readFileSync(f, "utf8") : null);
  const changed = layoutChanged(read(process.argv[3]), read(process.argv[4]));
  if (changed) console.log("changed");
  process.exit(changed ? 1 : 0);
}

// --list: the kit layout names (install.sh's KIT_LAYOUTS); --legacy: the old ones install removes.
if (MAIN_SCRIPT && process.argv[2] === "--list") console.log(kitLayouts().join(" "));
if (MAIN_SCRIPT && process.argv[2] === "--legacy") console.log(LEGACY_LAYOUTS.join(" "));
// --old: the one layout's old name (install.sh's OLD_KIT_LAYOUT), whose .state goes with its file.
if (MAIN_SCRIPT && process.argv[2] === "--old") console.log(OLD_KIT_LAYOUT);
// --names: the three above in that order, a line each, so install.sh starts node once for them.
if (MAIN_SCRIPT && process.argv[2] === "--names") console.log([kitLayouts().join(" "), LEGACY_LAYOUTS.join(" "), OLD_KIT_LAYOUT].join("\n"));

if (MAIN_SCRIPT && process.argv[2] === "--pick") {
  const out = pickView(process.argv[3] ?? "", process.argv[4] ?? "", process.argv[5] ? readJson(process.argv[5]) : null);
  if (out) console.log(out);
}

// --view <layout.json>: the view a kit layout file holds; nothing for a missing or malformed file.
if (MAIN_SCRIPT && process.argv[2] === "--view") {
  const tree = readJson(process.argv[3] ?? "");
  if (isObj(tree)) console.log(isGridTree(tree) ? "grid" : "focus");
}

// --retired <layout.json>: "yes" when its strip was built for another kit layout than scruffy, one an overlay
// used to make (herdr-signals calls such a copy retired); nothing for any other file.
if (MAIN_SCRIPT && process.argv[2] === "--retired") {
  const tree = readJson(process.argv[3] ?? "");
  const made = isObj(tree) ? findSignals(tree)?.content?.props?.layout : null;
  if (typeof made === "string" && made !== "" && made !== KIT_LAYOUT) console.log("yes");
}

if (MAIN_SCRIPT && !OPS.includes(process.argv[2])) {
  const args = process.argv.slice(2);
  const flag = (name) => {
    const at = args.indexOf(name);
    return at >= 0 ? args.splice(at, 2)[1] ?? null : null;
  };
  let want = flag("--scene");
  let from = flag("--from");
  const scenesFile = flag("--scenes");
  const noScenes = args.includes("--no-scenes");
  if (noScenes) args.splice(args.indexOf("--no-scenes"), 1);
  if (noScenes && scenesFile !== null) {
    console.error("make-layout.js: --scenes and --no-scenes can't go together");
    process.exit(2);
  }
  if (flag("--name") !== null) console.error("warning: --name is gone (there is one kit layout, scruffy); ignored");
  if (from !== null && !LEGACY_LAYOUTS.includes(from)) {
    console.error(`warning: --from ${JSON.stringify(from)} isn't an old kit layout; ignored`);
    from = null;
  }
  const [src, dir, cfg] = args;
  if (!src || !dir) {
    console.error("usage: make-layout.js <main.json> <layouts dir> [config.json] [--scene <key>] [--scenes <scene file> | --no-scenes]");
    process.exit(2);
  }
  // A scene file's extras, checked; a theme resolves to <the file's folder>/themes/<name>.json. A bad entry is dropped with a warning, and a bad file leaves the core scenes.
  let scenesPath = null;
  let extra = null;
  if (scenesFile !== null) {
    scenesPath = resolve(scenesFile);
    const themes = join(dirname(scenesPath), "themes");
    const loaded = loadSceneFile(readText(scenesPath), (n) => (themeNameOk(n) ? readJson(join(themes, `${n}.json`)) : null));
    for (const p of loaded.problems) console.error(`warning: ${p}`);
    if (Object.keys(loaded.scenes).length === 0 && loaded.problems.length) console.error(`warning: ${scenesPath} has no usable scene; ${KIT_LAYOUT} has the core scenes only`);
    extra = loaded.scenes;
  }
  const config = cfg && existsSync(cfg) ? readJson(cfg) : null;
  if (cfg && existsSync(cfg) && !isObj(config)) console.error(`warning: ${cfg} isn't valid JSON; building with the default look`);
  const { look, problems } = validLook(isObj(config) ? config.look : undefined);
  for (const p of problems) console.error(`warning: ${p}`);
  const live = JSON.parse(readFileSync(src, "utf8"));
  const onSheet = wantsSheet(look.base, live);
  const main = onSheet ? fromSheet(live) : buildBase(live, JSON.parse(readFileSync(CLASSIC_MAIN, "utf8")));
  if (look.base === "sheet" && !onSheet) console.log(`look.base is "sheet", but this Herdr's main layout isn't the newer shape: built the classic way`);
  else if (!onSheet && main !== live) console.log("Herdr's main layout has no status row (Herdr 0.1.19 and later): built from the classic shape");
  let base = withSignals(main, scenesPath ? SIGNALS_PROPS(scenesPath) : null);
  try {
    base = withKitChrome(base);
  } catch (e) {
    console.error(`skipped the focus view (${e.message}); Herdr's main layout changed shape`);
  }
  // A listed add-on missing from mods/ is skipped: the layout still builds.
  let present = [];
  try {
    present = readdirSync(join(dir, "..", "mods"));
  } catch {
    present = [];
  }
  base = withAddons(base, addonBlocks(isObj(config) ? config.addons : undefined, present));
  const dst = join(dir, `${KIT_LAYOUT}.json`);
  // The kit file, else (no scruffy.json yet, and no older layout named by --from) its old name's.
  let existing = readJson(dst);
  let existingName = KIT_LAYOUT;
  if (!isObj(existing) && (from === null || from === OLD_KIT_LAYOUT)) {
    const prev = readJson(join(dir, `${OLD_KIT_LAYOUT}.json`));
    if (isObj(prev)) {
      existing = prev;
      existingName = OLD_KIT_LAYOUT;
    }
  }
  // A plain rebuild (no --scenes) still reads the scene file the existing layout names, so the scene it is dressed as keeps its theme.
  if (extra === null && isObj(existing)) {
    const props = findSignals(existing)?.content?.props;
    if (typeof props?.scenes === "string" && props.scenes !== "" && props.scenes !== "core") {
      const file = resolve(props.scenes);
      extra = loadSceneFile(readText(file), (n) => (themeNameOk(n) ? readJson(join(dirname(file), "themes", `${n}.json`)) : null)).scenes;
    }
  }
  setActiveScenes(extra);
  if (want !== null && !Object.prototype.hasOwnProperty.call(activeScenes(), want)) {
    console.error(`warning: unknown scene ${JSON.stringify(want)}; keeping the layout's own`);
    want = null;
  }
  const scene = want ?? (isObj(existing) ? sceneOfTree(existing) : defaultScene());
  // Herdr's own click record; read, never written (Herdr owns layouts/.state).
  // Sizes, freshest last: herdr-signals' saved focus sizes (sizes.json), then
  // the kit file and its .state; on a first migration (no kit file yet), the
  // old layout's instead, with a -grid one's focus sibling beneath it. Every
  // source is only read; layouts/.state belongs to Herdr.
  // Each may be from a build on the other base (look.base).
  // A .state can be behind the kit file: currentSave leaves out what is.
  const sizes = readSizes(cfg ? readText(sizesPath(cfg)) : null);
  const saved = fitClicks(sizes.focus, onSheet);
  const fileClicks = (name, grid) => {
    const tree = readJson(join(dir, `${name}.json`));
    return fitClicks(carriedClicks(isObj(tree) ? tree : null, readText(join(dir, ".state", `${name}.json`)), grid), onSheet);
  };
  let clicks;
  if (isObj(existing) || from === null) {
    const file = join(dir, ".state", `${existingName}.json`);
    const state = currentSave(readText(file), {
      tree: existing, grid: sizes.grid, savedAt: writtenMs(file), writtenAt: writtenMs(join(dir, `${existingName}.json`)), builtAt: cfg ? writtenMs(focusPath(cfg)) : null,
    });
    clicks = mergeClicks(saved, fitClicks(carriedClicks(isObj(existing) ? existing : null, state), onSheet));
  } else {
    // Part 1 wrote kept clicks into the old files, and layout.set deletes .state, so read both.
    const old = legacyView(from);
    const grid = from === "kit-grid" || old?.view === "grid";
    const sibling = from === "kit-grid" ? "kit" : grid ? old.scene : null;
    clicks = mergeClicks(saved, sibling ? fileClicks(sibling, false) : {}, fileClicks(from, grid));
  }
  if (clicks.signals?.size?.px === OLD_STRIP_PX) delete clicks.signals.size;
  // The panes as chosen in Settings, Look, which Herdr keeps beside layouts/ (read only); herdr-signals lays a later choice.
  const { panes } = layoutChoices(readJson(join(dir, "..", "settings.json"))?.layouts?.[KIT_LAYOUT]);
  // Herdr's root link_handlers (the link mods it added, in the user's order), terminal_menu and toast survive the rewrite.
  writeFileSync(dst, JSON.stringify(dress(withRootFields({ ...base, ...TOAST }, existing), { scene, light: false, look, clicks, panes }), null, 2) + "\n");
  console.log(`wrote ${dst} (${activeScenes()[scene].label})`);
  setActiveScenes(null);
  if (cfg) {
    // herdr-signals goes back to focus from this, and compares main.json with the source to say when it's out of date.
    writeFileSync(focusPath(cfg), JSON.stringify(base, null, 2) + "\n");
    // Herdr's own main, even when the build used the classic shape, so a later change to it still shows.
    writeFileSync(sourcePath(cfg), canonical(live) + "\n");
    // herdr-signals reads its props once, at start, so a scene file path it hasn't seen needs a restart (the
    // file's own edits load live). Compared with the last --scenes build, since install rebuilds plain first.
    if (scenesPath !== null && (readText(scenesSeenPath(cfg)) ?? "").trim() !== scenesPath) {
      writeFileSync(scenesSeenPath(cfg), scenesPath + "\n");
      console.log("restart Herdr to load the new scenes (the strip reads its scene file's path at start)");
    }
    // The overlay's scene file lists no scene now, but a running strip keeps the props it started with.
    // Install's own plain build stays quiet: the overlay's --scenes build follows it.
    if (noScenes && (readText(scenesSeenPath(cfg)) ?? "").trim() !== "") {
      rmSync(scenesSeenPath(cfg), { force: true });
      console.log("restart Herdr to drop the old scenes (the strip reads its scene file's path at start)");
    }
  }
}
