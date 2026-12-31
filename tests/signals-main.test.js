// herdr-signals' main.js under a stubbed Herdr: how scruffy takes the extra
// scenes of the scene file its block names, that a bad file leaves the core
// scenes working, and that a copy of a retired second layout stays out of the way.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const { countCopies } = await import("../herdr/mods/herdr-signals/polling.js");
const { dress } = await import("../herdr/mods/herdr-signals/dress.js");
const { SCENES, activeScenes, setActiveScenes } = await import("../herdr/mods/herdr-signals/scenes.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const themeText = (n) => readFileSync(new URL(`../herdr/themes/${n}.json`, import.meta.url), "utf8");
const SCENE_FILE = "/overlay/scenes.json";
const entry = (label) => ({
  label,
  theme: { light: "fixture-day", dark: "fixture-night" },
  walls: { dark: "backgrounds/fixture.jpg", light: "backgrounds/fixture-day.jpg" },
  panel: { dark: "#0f1726", light: "#f6f9fc" },
  needs: { dark: "#ffe5de", light: "#d76549" },
  asks: "*",
  status: "trial",
  tones: { glyph: "layered", dark: { orange: "#ffe5de", blue: "#58a6ff", ink: "#0d1117", body: "#9ab0c4", sun: "#ffd1bd" }, light: { orange: "#d76549", blue: "#0969da", ink: "#ffffff", body: "#4a6680", sun: "#e8896a" } },
});
const sceneFile = (keys) => JSON.stringify(Object.fromEntries(keys.map((k) => [k, entry(k)])));
const BASE_TREE = () => ({
  id: "root", type: "row", children: [
    { id: "sidebar", type: "block", size: { px: 220 } },
    { id: "main", type: "block", size: { weight: 1 }, content: { tab: "active", pane: {} } },
    { id: "strip", type: "block", size: { px: 30 }, content: { mod: "herdr-signals", props: {} } },
  ],
});
const coreTree = () => { setActiveScenes(null); return dress(BASE_TREE(), { scene: "naboo" }); };
const sets = () => host.runs.filter(([a]) => a === "layout.set");

async function start(props, { layoutName = "scruffy", tree, files = {}, sceneWant = null, stale = {} } = {}) {
  host.shared = { ...stale }; // what a past session left behind
  host.sets = [];
  host.runs = [];
  host.files = {
    [`/app/themes/fixture-night.json`]: themeText("hoth-night"),
    [`/app/themes/fixture-day.json`]: themeText("hoth-day"),
    ...files,
  };
  host.themeJson = themeText("hoth-night");
  host.shared.layout = layoutName;
  host.shared["kit.sceneWant"] = sceneWant;
  host.layout = tree;
  host.layouts = [layoutName];
  host.files[`/app/layouts/${layoutName}.json`] = JSON.stringify(tree);
  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  const view = new Signals();
  const log = console.log;
  console.log = () => {};
  try {
    host.props = props; view.init({}, cx); // as Herdr: block props through props(), none to init()
    await cx.settle();
    await cx.advance(11_000);
  } finally {
    console.log = log;
  }
  return { cx, view };
}

const keys = (list) => list.map((s) => s.key);
const CORE = Object.keys(SCENES);
const FILE_BLOCK = { layout: "scruffy", scenes: SCENE_FILE };

test("a scene file's scenes come after the core scenes in kit.scenes; the core list is published first", async () => {
  await start(FILE_BLOCK, { tree: coreTree(), files: { [SCENE_FILE]: sceneFile(["fixture-scene"]) } });
  const lists = host.sets.filter(([k]) => k === "kit.scenes").map(([, v]) => keys(v));
  assert.deepEqual(lists[0], CORE, "the core list at once, before the file loads");
  assert.deepEqual(lists.at(-1), [...CORE, "fixture-scene"]);
  assert.ok(lists.every((l) => CORE.every((k, i) => l[i] === k)), "core is never absent or reordered");
  const extra = host.shared["kit.scenes"].at(-1);
  assert.equal(extra.status, "trial");
  assert.ok(host.shared["kit.scenes"].slice(0, 18).every((s) => !("status" in s)));
  setActiveScenes(null);
});

test("an unreadable scene file leaves the core scenes working, and the strip says why", async () => {
  const { view } = await start(FILE_BLOCK, { tree: coreTree(), sceneWant: "endor" });
  assert.deepEqual(keys(host.shared["kit.scenes"]), CORE);
  assert.equal(view.sceneProblem(), "herdr-signals: scene file can't be read");
  assert.equal(sets().at(-1)?.[1].layout.theme.dark, SCENES.endor.theme.dark, "a core pick still dresses the layout");
  assert.equal(host.shared["kit.scene"], "endor");
  setActiveScenes(null);
});

test("a scene file whose scenes all fail leaves the core scenes working; problems are capped", async () => {
  const bad = JSON.stringify({ a: { label: "x" }, b: { label: "y" } });
  const { view } = await start(FILE_BLOCK, { tree: coreTree(), files: { [SCENE_FILE]: bad }, sceneWant: "hoth" });
  assert.deepEqual(keys(host.shared["kit.scenes"]), CORE);
  assert.match(view.sceneProblem(), /^herdr-signals: extra scene "a".*\(\+\d+ more\)$/);
  assert.equal(sets().at(-1)?.[1].layout.theme.dark, SCENES.hoth.theme.dark);
  setActiveScenes(null);
});

test("a file with one bad scene keeps the good ones and names the bad one", async () => {
  const raw = JSON.parse(sceneFile(["fixture-scene"]));
  const { view } = await start(FILE_BLOCK, { tree: coreTree(), files: { [SCENE_FILE]: JSON.stringify({ ...raw, broken: { label: "x" } }) } });
  assert.deepEqual(keys(host.shared["kit.scenes"]), [...CORE, "fixture-scene"]);
  assert.match(view.sceneProblem(), /^herdr-signals: extra scene "broken"/);
  setActiveScenes(null);
});

test("a file with no scene in it is no problem; the picker has one page", async () => {
  const { view } = await start(FILE_BLOCK, { tree: coreTree(), files: { [SCENE_FILE]: "{}" } });
  assert.deepEqual(keys(host.shared["kit.scenes"]), CORE);
  assert.equal(view.sceneProblem(), null);
  setActiveScenes(null);
});

test("a pick of an extra scene dresses the layout in its theme pair; a core pick still works beside it", async () => {
  const files = { [SCENE_FILE]: sceneFile(["fixture-scene"]) };
  const { cx } = await start(FILE_BLOCK, { tree: coreTree(), files, sceneWant: "fixture-scene:night" });
  assert.equal(host.shared["kit.sceneWant"], null);
  assert.equal(host.shared["kit.scene"], "fixture-scene");
  assert.deepEqual(sets().at(-1)[1].layout.theme, { light: "fixture-day", dark: "fixture-night" });
  host.shared["kit.sceneWant"] = "endor";
  await quiet(cx, 11_000);
  assert.equal(host.shared["kit.scene"], "endor");
  assert.equal(sets().at(-1)[1].layout.theme.dark, SCENES.endor.theme.dark);
  setActiveScenes(null);
});

test("kit.tones carries the full tone set for a scene outside core's, and only then", async () => {
  const bare = JSON.parse(sceneFile(["fixture-scene"]));
  delete bare["fixture-scene"].tones.glyph;
  await start(FILE_BLOCK, { tree: coreTree(), files: { [SCENE_FILE]: JSON.stringify(bare) }, sceneWant: "fixture-scene" });
  const order = host.sets.map((x) => x[0]);
  assert.ok(order.indexOf("kit.tones") < order.indexOf("kit.scene"), "kit.tones is written before kit.scene");
  const t = host.shared["kit.tones"];
  assert.equal(t.scene, "fixture-scene");
  assert.equal(t.full.glyph, "layered", "layered even though the entry names no glyph");
  assert.equal(t.full.dark.orange, "#ffe5de");
  assert.equal(t.full.light.ink, "#ffffff");
  setActiveScenes(null);
  await start({}, { tree: coreTree() });
  assert.equal(host.shared["kit.tones"].full, undefined, "a core scene publishes no full set");
  setActiveScenes(null);
});

/** How often the scene list is built and turned to text while `fn` runs: each scene's label is read once a build. */
async function sceneWork(view, fn) {
  const work = { built: 0, stringified: 0 };
  const label = SCENES.hoth.label, text = JSON.stringify;
  Object.defineProperty(SCENES.hoth, "label", { configurable: true, enumerable: true, get() { work.built++; return label; } });
  JSON.stringify = (v, ...rest) => { if (Array.isArray(v) && v[0]?.thumbs) work.stringified++; return text(v, ...rest); };
  try { await fn(); } finally {
    JSON.stringify = text;
    Object.defineProperty(SCENES.hoth, "label", { configurable: true, enumerable: true, writable: true, value: label });
  }
  return work;
}

test("the scene list is built and compared only when the scenes, the look or the colours change", async () => {
  const CONFIG = "/home/test/.config/herdr-kit/config.json";
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree(), files: { [SCENE_FILE]: sceneFile(["fixture-scene"]), [CONFIG]: "{}" } });
  let passes = 0;
  const step = view.applyStep;
  view.applyStep = function (...a) { passes++; return step.apply(this, a); };
  assert.deepEqual(await sceneWork(view, () => quiet(cx, 60_000)), { built: 0, stringified: 0 });
  assert.ok(passes >= 10, `${passes} passes`);
  for (const [what, change] of [
    ["config", () => { host.files[CONFIG] = JSON.stringify({ alert_colors: { scenes: { hoth: { needs: "#ffd84d" } } } }); }],
    ["the scene file", () => { host.files[SCENE_FILE] = sceneFile(["fixture-scene", "fixture-two"]); }],
  ]) {
    const before = host.shared["kit.scenes"];
    change();
    const work = await sceneWork(view, () => quiet(cx, 60_000));
    assert.ok(work.built >= 1 && work.built <= 2, `${what}: built ${work.built} times`);
    assert.notDeepEqual(host.shared["kit.scenes"], before, what);
  }
  assert.equal(host.shared["kit.scenes"].find((s) => s.key === "hoth").needs.dark, "#ffd84d");
  setActiveScenes(null);
});

test("a scene list that is gone, or that another copy wrote while it polled, is put right", async () => {
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree(), files: { [SCENE_FILE]: sceneFile(["fixture-scene"]) } });
  host.shared["kit.scenes"] = null;
  await quiet(cx, 11_000);
  assert.deepEqual(keys(host.shared["kit.scenes"]), [...CORE, "fixture-scene"]);
  host.shared["kit.poller"] = { owner: "other", at: host.now };
  await quiet(cx, 5_000);
  assert.equal(view.stoodDown, true);
  host.shared["kit.scenes"] = host.shared["kit.scenes"].slice(0, -1); // the other copy closed before it read the scene file
  host.shared["kit.poller"] = null;
  await quiet(cx, 11_000);
  assert.equal(view.stoodDown, false);
  assert.deepEqual(keys(host.shared["kit.scenes"]), [...CORE, "fixture-scene"]);
  setActiveScenes(null);
});

test("the note about a dropped scene request goes by itself: its end asks for the redraw", async () => {
  const { cx, view } = await start({}, { tree: coreTree(), sceneWant: "nowhere" });
  view.sceneNote = null;
  host.shared["kit.sceneWant"] = "nowhere";
  await quiet(cx, 3_000);
  assert.match(view.sceneNote?.text ?? "", /no scene "nowhere"/);
  const until = view.sceneNote.at + 8_000;
  // Nothing draws the strip here, so only the clock can end the note.
  let ended = null;
  while (ended === null && host.now < until + 3_000) {
    const n = cx.notifies;
    await quiet(cx, 100);
    if (view.sceneNote === null) ended = { at: host.now, drew: cx.notifies > n };
  }
  assert.ok(ended, "still up 3 s after its time");
  assert.ok(ended.at >= until && ended.at <= until + 1_000, `gone at ${ended.at - until} ms past its time`);
  assert.ok(ended.drew, "and the strip is asked to draw again in that same step");
  setActiveScenes(null);
});

test("a changed scene file updates the second page on the next config tick", async () => {
  const files = { [SCENE_FILE]: sceneFile(["fixture-scene"]) };
  const { cx } = await start(FILE_BLOCK, { tree: coreTree(), files });
  assert.deepEqual(keys(host.shared["kit.scenes"]), [...CORE, "fixture-scene"]);
  host.files[SCENE_FILE] = sceneFile(["fixture-scene", "fixture-two"]);
  await cx.advance(11_000);
  assert.deepEqual(keys(host.shared["kit.scenes"]), [...CORE, "fixture-scene", "fixture-two"]);
  setActiveScenes(null);
});

test("a file that turns bad after it loaded drops the second page; the core scenes keep working", async () => {
  const files = { [SCENE_FILE]: sceneFile(["fixture-scene"]) };
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree(), files });
  assert.equal(host.shared["kit.scenes"].length, 19);
  host.files[SCENE_FILE] = "{nope";
  await cx.advance(11_000);
  assert.deepEqual(keys(host.shared["kit.scenes"]), CORE);
  assert.equal(view.sceneProblem(), "herdr-signals: scene file isn't JSON");
  host.shared["kit.sceneWant"] = "hoth";
  await quiet(cx, 11_000);
  assert.equal(host.shared["kit.scene"], "hoth");
  host.shared["kit.sceneWant"] = "fixture-scene";
  await quiet(cx, 3_000);
  assert.equal(host.shared["kit.sceneWant"], null, "a request for a scene that is gone is dropped");
  assert.match(view.sceneNote?.text ?? "", /no scene "fixture-scene"/);
  setActiveScenes(null);
});

test("a file that goes bad while one of its scenes is shown puts the layout back on the default scene, and says so", async () => {
  const files = { [SCENE_FILE]: sceneFile(["fixture-scene"]) };
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree(), files, sceneWant: "fixture-scene:night" });
  assert.equal(host.shared["kit.scene"], "fixture-scene");
  host.files[SCENE_FILE] = "{nope";
  const n = sets().length;
  await quiet(cx, 22_000);
  const written = sets().slice(n).map((r) => r[1].layout.theme);
  assert.deepEqual(written.at(-1), { light: SCENES.tatooine.theme.light, dark: SCENES.tatooine.theme.dark }, "the default scene's own pair");
  assert.equal(host.shared["kit.scene"], "tatooine");
  assert.match(view.sceneNote?.text ?? view.sceneProblem(), /left this layout's scenes|isn't JSON/);
  setActiveScenes(null);
});

test("alert_colors.scenes may name a scene of the file, and a key in neither is named", async () => {
  const config = JSON.stringify({ alert_colors: { scenes: { naboo: { needs: "#ffd84d" }, "fixture-scene": { needs: "#ffd84d" }, nowhere: { needs: "#ffd84d" } } } });
  const files = { [SCENE_FILE]: sceneFile(["fixture-scene"]), "/home/test/.config/herdr-kit/config.json": config };
  const { view } = await start(FILE_BLOCK, { tree: coreTree(), files });
  assert.equal(view.alertProblem, 'alert_colors scenes: no scene named "nowhere"');
  setActiveScenes(null);
});

test("a scene file's theme name that isn't a plain file name is never read, and drops its scene", async () => {
  const bad = JSON.parse(sceneFile(["fixture-scene", "fixture-two"]));
  bad["fixture-two"].theme = { light: "../../etc/day", dark: "fixture-night" };
  const reads = [];
  const files = { [SCENE_FILE]: JSON.stringify(bad) };
  const { view } = await start(FILE_BLOCK, { tree: coreTree(), files });
  // Again with every read recorded: the config tick rereads the file and its themes.
  host.files = new Proxy(host.files, { has: (t, p) => { reads.push(p); return p in t; } });
  view.sceneSig = null;
  await view.loadScenes();
  assert.ok(reads.length > 0);
  assert.ok(!reads.some((p) => p.includes("..")), `no read outside themes/: ${reads.filter((p) => p.includes(".."))}`);
  assert.deepEqual(keys(host.shared["kit.scenes"]), [...CORE, "fixture-scene"]);
  assert.match(view.sceneProblem(), /fixture-two.*\.\.\/\.\.\/etc\/day/);
  setActiveScenes(null);
});

// A window left on the old second kit layout (lab): its copy is retired and stays out of the way.
const withBlock = (props) => ({ id: "root", type: "row", children: [{ id: "main", type: "block", content: { tab: "active", pane: {} } }, { id: "strip", type: "block", content: { mod: "herdr-signals", props } }] });

test("a retired layout's copy writes no shared key, sets no layout, and leaves the live copy's scenes alone", async () => {
  const live = await start(FILE_BLOCK, { tree: coreTree(), files: { [SCENE_FILE]: sceneFile(["fixture-scene"]) } });
  assert.deepEqual(Object.keys(activeScenes()), [...CORE, "fixture-scene"]);
  const lab = withBlock({ layout: "lab", scenes: SCENE_FILE });
  const old = await start({ layout: "lab", scenes: SCENE_FILE }, { layoutName: "lab", tree: lab, files: { [SCENE_FILE]: sceneFile(["fixture-scene"]) } });
  assert.equal(old.view.retired, true);
  assert.equal(old.view.owns(), false);
  assert.equal(host.sets.filter(([k]) => k === "kit.scenes").length, 0, "no kit.scenes from a retired copy");
  assert.equal(sets().length, 0);
  assert.equal(host.runs.length, 0, "no scruffy layout to switch to yet");
  assert.deepEqual(Object.keys(activeScenes()), [...CORE, "fixture-scene"], "a retired copy never resets the module's scenes");
  old.view.command("view-grid", old.cx);
  old.view.press("x");
  assert.equal(host.shared["kit.viewWant"] ?? null, null, "its commands do nothing");
  assert.equal(host.shared["kit.addon.press"] ?? null, null);
  live.view.render(live.cx);
  assert.deepEqual(Object.keys(activeScenes()), [...CORE, "fixture-scene"]);
  setActiveScenes(null);
});

test("a retired copy on its own layout asks for scruffy once, when scruffy exists", async () => {
  const lab = withBlock({ layout: "lab", scenes: SCENE_FILE });
  const { cx } = await start({ layout: "lab", scenes: SCENE_FILE }, { layoutName: "lab", tree: lab });
  host.layouts = ["lab", "scruffy"];
  host.runs = [];
  await quiet(cx, 11_000);
  assert.deepEqual(host.runs.filter(([a]) => a === "layout.switch"), [["layout.switch", { name: "scruffy" }]]);
  setActiveScenes(null);
});

test("a retired copy's strip says the layout is retired", async () => {
  const { view } = await start({ layout: "lab", scenes: SCENE_FILE }, { layoutName: "lab", tree: withBlock({ layout: "lab", scenes: SCENE_FILE }) });
  const seen = [];
  const walk = (el) => {
    if (!el || typeof el !== "object" || !Array.isArray(el.calls) || seen.includes(el)) return;
    seen.push(el);
    for (const [, ...args] of el.calls) for (const a of args.flat()) { if (typeof a === "string") seen.push(a); else walk(a); }
  };
  walk(view.render(fakeCx()));
  assert.ok(seen.some((x) => typeof x === "string" && x.includes("this layout is retired; switch to scruffy")));
  setActiveScenes(null);
});

test("a retired copy's strip has a button to scruffy, which works after the one switch went unheard", async () => {
  const lab = withBlock({ layout: "lab", scenes: SCENE_FILE });
  const { view, cx } = await start({ layout: "lab", scenes: SCENE_FILE }, { layoutName: "lab", tree: lab });
  const button = () => {
    const all = [];
    const walk = (el) => {
      if (!el || typeof el !== "object" || !Array.isArray(el.calls) || all.includes(el)) return;
      all.push(el);
      for (const [, ...args] of el.calls) args.flat().forEach(walk);
    };
    walk(view.render(fakeCx()));
    return all.find((el) => el.calls.some(([m, id]) => m === "id" && id === "leave-retired"));
  };
  assert.equal(button(), undefined, "no scruffy layout to go to");
  host.layouts = ["lab", "scruffy"];
  await quiet(cx, 11_000);
  host.runs = [];
  const el = button();
  assert.ok(el, "a button");
  assert.ok(el.calls.some((c) => JSON.stringify(c).includes("open scruffy")), "with words");
  const click = el.calls.find(([m]) => m === "on_click")[1];
  click({}, cx);
  click({}, cx);
  assert.deepEqual(host.runs, [["layout.switch", { name: "scruffy" }], ["layout.switch", { name: "scruffy" }]], "each press asks again");
  setActiveScenes(null);
  const live = await start(FILE_BLOCK, { tree: coreTree(), files: { [SCENE_FILE]: sceneFile(["fixture-scene"]) } });
  const text = JSON.stringify(live.view.render(fakeCx()), (_k, v) => (typeof v === "function" ? undefined : v));
  assert.ok(!text.includes("leave-retired"), "scruffy's own strip has none");
  setActiveScenes(null);
});

test("a window on a layout that is no kit layout (main, lab, the old bare layout): a scene request switches to scruffy", async () => {
  for (const name of ["main", "lab"]) {
    const { cx } = await start({}, { tree: coreTree() });
    host.layouts = [name, "scruffy", "main"];
    host.files["/app/layouts/scruffy.json"] = JSON.stringify(withBlock({}));
    host.runs = [];
    host.shared.layout = name;
    host.layout = name === "main" ? BASE_TREE() : withBlock({ layout: "lab", scenes: SCENE_FILE });
    host.shared["kit.sceneWant"] = "endor";
    await quiet(cx, 11_000);
    assert.deepEqual(host.runs.find(([a]) => a === "layout.switch"), ["layout.switch", { name: "scruffy" }], `switches from ${name}`);
  }
  setActiveScenes(null);
});

test("off the kit layout the scruffy copy works as ever: poll, commands, null scene and view", async () => {
  const { cx, view } = await start({}, { tree: BASE_TREE(), layoutName: "main" });
  host.agents = [];
  host.shared["kit.scene"] = "naboo";
  host.shared["kit.view"] = "focus";
  host.shared["kit.viewWant"] = "grid";
  await quiet(cx, 11_000);
  assert.equal(host.shared["kit.scene"], null, "scruffy publishes null as in v0.1.24");
  assert.equal(host.shared["kit.view"], null);
  assert.equal(host.shared["kit.viewWant"], null, "and clears a stray viewWant");
  assert.ok(host.sets.some(([k]) => k === "herdr-kit"), "the poll ran");
  host.shared["kit.viewWant"] = null;
  view.command("view-grid", cx);
  assert.equal(host.shared["kit.viewWant"], "grid", "a command ran");
  setActiveScenes(null);
});

const quiet = async (cx, ms) => {
  const log = console.log;
  console.log = () => {};
  try { await cx.advance(ms); } finally { console.log = log; }
};

test("a layout file rebuilt under the window is seen at the next draw, not at the next poll", async () => {
  const { cx, view } = await start({}, { tree: coreTree() });
  host.shared["kit.view"] = "grid"; // the window was in the grid; the rebuilt file under it is the focus view
  host.sets = [];
  view.render(cx);
  await quiet(cx, 0);
  assert.deepEqual(host.sets.filter(([k]) => k === "kit.view"), [["kit.view", "focus"]]);
  host.sets = [];
  view.render(cx);
  await quiet(cx, 0);
  assert.deepEqual(host.sets.filter(([k]) => k === "kit.view"), [], "seen once");
  setActiveScenes(null);
});

// An install that reloads the mods left the old copy's poll running beside the new
// copy's, so two copies did the poll's work (names, tab renames, the deck, Discord). The newest owning copy
// claims kit.poller; a copy whose claim was taken stands down at its next tick. Counted by each copy's polls.
async function second(props = {}) {
  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  const view = new Signals();
  host.props = props;
  const log = console.log;
  console.log = () => {};
  try { view.init({}, cx); await cx.settle(); } finally { console.log = log; }
  return { cx, view };
}

test("after a reload starts a second copy, only the new copy polls, and the old one says it stood down", async () => {
  const a = await start({}, { tree: coreTree() });
  const b = await second();
  const lines = [];
  const log = console.log;
  console.log = (...m) => lines.push(m.join(" "));
  const was = { a: a.view.polls, b: b.view.polls };
  try {
    await a.cx.advance(10_000);
    await b.cx.advance(10_000);
    await a.cx.advance(10_000);
  } finally { console.log = log; }
  assert.equal(a.view.polls, was.a, "the old copy's poll stopped");
  assert.ok(b.view.polls - was.b >= 4, "the new copy polls: " + (b.view.polls - was.b));
  assert.equal(lines.filter((l) => /herdr-signals: copy .* stands down/.test(l)).length, 1, lines.join("\n"));
  setActiveScenes(null);
});

test("when the polling copy closes, the copy left takes the poll back", async () => {
  const a = await start({}, { tree: coreTree() });
  const b = await second();
  const before = a.view.polls;
  await quiet(a.cx, 4_000);
  const stood = a.view.polls;
  assert.equal(stood, before, "stood down while the new copy held the poll");
  await b.view.close(b.cx);
  await quiet(a.cx, 10_000);
  assert.ok(a.view.polls - stood >= 4, "the copy left polls again: " + (a.view.polls - stood));
  setActiveScenes(null);
});

// Herdr's close() is best effort (AGENTS.md, Cleanup), so a copy can end holding kit.poller.
// Both copies' clocks run through one window at a time, as two live copies' timers do.
async function together(cxs, ms, step = 50) {
  for (let t = 0; t < ms; t += step) {
    const from = host.now;
    for (const cx of cxs) { host.now = from; await cx.advance(step); }
  }
}

test("a claim whose copy ended without close() is taken over within a minute", async () => {
  const a = await start({}, { tree: coreTree() });
  const b = await second();
  await quiet(a.cx, 4_000);
  const stood = a.view.polls;
  // b ends with no close(): its timers never fire again.
  const lines = [];
  const log = console.log;
  console.log = (...m) => lines.push(m.join(" "));
  try { await a.cx.advance(60_000); } finally { console.log = log; }
  assert.ok(a.view.polls - stood >= 4, "the copy left polls again: " + (a.view.polls - stood));
  assert.equal(host.shared["kit.poller"]?.owner, a.view.copyId);
  assert.ok(lines.some((l) => /herdr-signals: copy .* polls again/.test(l)), lines.join("\n"));
  setActiveScenes(null);
});

test("after a Mac sleep the polling copy keeps the poll, even when another copy wakes first", async () => {
  const a = await start({}, { tree: coreTree() });
  const b = await second();
  await together([a.cx, b.cx], 5_000);
  const HOUR = 3_600_000;
  a.cx.sleep(HOUR);
  host.now -= HOUR; // one Mac: b's timers sleep through the same hour
  b.cx.sleep(HOUR);
  const was = { a: a.view.polls, b: b.view.polls };
  const lines = [];
  const log = console.log;
  console.log = (...m) => lines.push(m.join(" "));
  try { await together([a.cx, b.cx], 120_000); } finally { console.log = log; }
  assert.equal(a.view.polls, was.a, "the copy that stood down stays down");
  assert.ok(b.view.polls - was.b >= 40, "the shown copy polls on: " + (b.view.polls - was.b));
  assert.equal(host.shared["kit.poller"]?.owner, b.view.copyId);
  assert.equal(lines.filter((l) => /polls again|takes the poll/.test(l)).length, 0, lines.join("\n"));
  setActiveScenes(null);
});

// Each polling copy leaves a mark of its own, which ./install.sh --check counts (polling.js, scripts/copies.mjs).
const marksNow = () => Object.entries(host.files).filter(([p]) => /\/\.config\/herdr-kit\/polling\/.*\.json$/.test(p)).map(([p, t]) => ({ id: p.split("/").pop().slice(0, -5), ...JSON.parse(t) }));
const copies = () => countCopies({ marks: marksNow(), now: host.now, since: 0, started: 1_000 });

test("a polling copy marks itself, one that stood down stops, and the count is one after a reload", async () => {
  const a = await start({}, { tree: coreTree() });
  await quiet(a.cx, 60_000);
  assert.deepEqual(marksNow().map((m) => [m.id, m.app]), [[a.view.copyId, "/app"]]);
  assert.equal(copies().copies, 1);
  const b = await second();
  await together([a.cx, b.cx], 55_000);
  assert.equal(marksNow().length, 2, "the old copy's mark is still there");
  assert.deepEqual([copies().state, copies().copies], ["counted", 1]);
  await b.view.close(b.cx);
  await quiet(a.cx, 70_000);
  assert.deepEqual([copies().state, copies().copies], ["counted", 1], "the copy left polls again, and is one");
  setActiveScenes(null);
});

test("two copies that both poll are counted as two", async () => {
  const a = await start({}, { tree: coreTree() });
  const b = await second();
  a.view.standsDown = () => false; // a copy that never heard of the claim
  await together([a.cx, b.cx], 60_000);
  assert.deepEqual([copies().state, copies().copies], ["counted", 2]);
  setActiveScenes(null);
});

test("a mark whose write never ends doesn't stop the next ones", async () => {
  const a = await start({}, { tree: coreTree() });
  const hung = host.holdRead;
  let held = 0;
  host.holdRead = (p) => (p.includes("/polling/") && held++ === 0 ? new Promise(() => {}) : hung?.(p));
  try { await quiet(a.cx, 90_000); } finally { host.holdRead = hung; }
  assert.ok(held > 1, "it tried again");
  assert.ok(host.now - marksNow()[0].at <= 16_000, "and its mark is fresh");
  setActiveScenes(null);
});

test("a mark that is gone is written again", async () => {
  const a = await start({}, { tree: coreTree() });
  await quiet(a.cx, 20_000);
  for (const p of Object.keys(host.files)) if (p.includes("/polling/")) delete host.files[p];
  await quiet(a.cx, 40_000);
  assert.equal(marksNow().length, 1);
  setActiveScenes(null);
});

test("Herdr's own loader check leaves no mark", async () => {
  host.checking = true;
  try {
    const a = await start({}, { tree: coreTree() });
    await quiet(a.cx, 20_000);
    assert.deepEqual(marksNow(), []);
  } finally { host.checking = false; }
  setActiveScenes(null);
});

test("a retired copy started after the live one never takes the poll from it", async () => {
  const live = await start({}, { tree: coreTree() });
  const old = await second({ layout: "lab", scenes: SCENE_FILE });
  assert.equal(old.view.retired, true);
  const was = live.view.polls;
  await quiet(live.cx, 10_000);
  assert.ok(live.view.polls - was >= 4, "the live copy still polls");
  setActiveScenes(null);
});

// The card hook can't read Herdr's shared store, so the owner copy
// mirrors kit.runsDismissed to a file, and the open-runs note marks those cards.
test("the owner mirrors kit.runsDismissed to runs-dismissed.json, only when it changes", async () => {
  const FILE = "/home/test/.config/herdr-kit/runs-dismissed.json";
  const { cx } = await start({}, { layoutName: "scruffy", tree: coreTree() });
  assert.deepEqual(JSON.parse(host.files[FILE]), {}, "written once with nothing dismissed");
  host.shared["kit.runsDismissed"] = { "t1:abc": true };
  await quiet(cx, 3_000);
  assert.deepEqual(JSON.parse(host.files[FILE]), { "t1:abc": true });
  const n = host.writes.filter((p) => p === FILE).length;
  await quiet(cx, 6_000);
  assert.equal(host.writes.filter((p) => p === FILE).length, n, "no rewrite while it stays the same");
  setActiveScenes(null);
});

test("starred scenes are kept in scene-favorites.json: read at start, written when they change, never config.json", async () => {
  resetHost();
  const FILE = "/home/test/.config/herdr-kit/scene-favorites.json";
  const { cx } = await start({}, { layoutName: "scruffy", tree: coreTree(), files: { [FILE]: '{"favorites":["naboo"]}\n' } });
  assert.deepEqual(host.shared["kit.sceneFavorites"], ["naboo"]);
  assert.ok(!host.writes.includes(FILE), "nothing new to keep");
  host.shared["kit.sceneFavorites"] = ["naboo", "endor"];
  await quiet(cx, 3_000);
  assert.deepEqual(JSON.parse(host.files[FILE]), { favorites: ["naboo", "endor"] });
  const n = host.writes.filter((p) => p === FILE).length;
  await quiet(cx, 6_000);
  assert.equal(host.writes.filter((p) => p === FILE).length, n, "no rewrite while they stay the same");
  assert.ok(!host.writes.some((p) => p.endsWith("/config.json")));
  setActiveScenes(null);
});

test("a damaged scene-favorites.json, or one that can't be read, is left as it is", async () => {
  const FILE = "/home/test/.config/herdr-kit/scene-favorites.json";
  for (const [text, locked] of [['{"favorites":["naboo",]}', false], ['{"favorites":["naboo"]}', true]]) {
    resetHost();
    if (locked) host.holdRead = async (p) => { if (p === FILE) throw new Error("no access"); };
    const { cx } = await start({}, { layoutName: "scruffy", tree: coreTree(), files: { [FILE]: text } });
    host.shared["kit.sceneFavorites"] = ["endor"];
    await quiet(cx, 3_000);
    assert.equal(host.files[FILE], text);
    assert.ok(!host.writes.includes(FILE));
  }
  setActiveScenes(null);
});

test("with no scene ever starred, no favorites file is made", async () => {
  resetHost();
  await start({}, { layoutName: "scruffy", tree: coreTree() });
  assert.ok(!host.writes.some((p) => p.endsWith("scene-favorites.json")));
  assert.deepEqual(host.shared["kit.sceneFavorites"] ?? [], []);
  setActiveScenes(null);
});

test("a stalled layout read releases the writer, and a late read cannot apply an old scene", async () => {
  const { cx, view } = await start({}, { tree: coreTree() });
  const statePath = "/app/layouts/.state/scruffy.json";
  let finishRead;
  host.files[statePath] = new Promise((resolve) => { finishRead = resolve; });
  host.shared["kit.sceneWant"] = "endor";
  const stalled = view.apply(cx);
  await quiet(cx, 5000);
  await stalled;
  assert.equal(host.shared["kit.sceneWant"], "endor");
  assert.match(view.problem, /layout read timed out/);
  assert.deepEqual(host.shared["kit.layoutReadTimeout"], { at: host.now, layout: "scruffy", pending: ["state"] });

  delete host.files[statePath];
  host.shared["kit.sceneWant"] = "hoth";
  await view.apply(cx);
  assert.equal(host.shared["kit.scene"], "hoth");
  assert.equal(host.shared["kit.sceneWant"], null);
  assert.equal(view.problem, null);
  const writes = sets().length;
  finishRead(null);
  await cx.settle();
  assert.equal(sets().length, writes);
});

test("an interrupted layout pass expires even when its timer never fires", async () => {
  const { cx, view } = await start({}, { tree: coreTree() });
  const path = "/app/layouts/.state/scruffy.json";
  let finishRead;
  host.files[path] = new Promise((resolve) => { finishRead = resolve; });
  const interruptedCx = { timer: { after: () => ({ cancel() {} }) } };
  host.shared["kit.sceneWant"] = "endor";
  const interrupted = view.apply(interruptedCx);

  // The window runs all along: a look every second.
  for (let i = 0; i < 9; i++) { host.now += 1000; await view.apply(cx); }
  assert.equal(host.shared["kit.sceneWant"], "endor");
  assert.equal(host.shared["kit.layoutApplyRecovered"], undefined);

  host.now += 1000;
  let finishNewRead;
  host.files[path] = new Promise((resolve) => { finishNewRead = resolve; });
  host.shared["kit.sceneWant"] = "hoth";
  const fresh = view.apply(cx);
  assert.deepEqual(host.shared["kit.layoutApplyRecovered"], [{ at: host.now, stuck: "poll", ran_ms: 10000, late_ms: 0 }]);

  const writes = sets().length;
  finishRead(null);
  await interrupted;
  assert.equal(sets().length, writes);
  assert.equal(host.shared["kit.sceneWant"], "hoth");

  finishNewRead(null);
  await fresh;
  assert.equal(host.shared["kit.scene"], "hoth");
  assert.equal(host.shared["kit.sceneWant"], null);
});

test("a pass keeps its turn while the window itself stood still, and a dropped one is still replaced", async () => {
  const { cx, view } = await start({}, { tree: coreTree() });
  const path = "/app/layouts/.state/scruffy.json";
  const noTimer = { timer: { after: () => ({ cancel() {} }) } };
  let finishRead;
  host.files[path] = new Promise((resolve) => { finishRead = resolve; });
  host.shared["kit.sceneWant"] = "endor";
  const slow = view.apply(noTimer);
  // The display is off and Herdr runs once in 20 s: two looks, 40 s, the same pass.
  for (let i = 0; i < 2; i++) { host.now += 20_000; await view.apply(cx); }
  assert.equal(host.shared["kit.layoutApplyRecovered"], undefined, "not taken over");
  finishRead(null);
  await slow;
  assert.equal(host.shared["kit.scene"], "endor", "the slow pass wrote the scene");

  // One that really is gone is replaced after 10 s of the window running, and the record says how late the window was.
  host.shared["kit.sceneWant"] = "hoth";
  host.files[path] = new Promise(() => {});
  view.apply(noTimer);
  host.now += 20_000;
  await view.apply(cx);
  delete host.files[path];
  for (let i = 0; i < 8; i++) { host.now += 1000; await view.apply(cx); }
  assert.deepEqual(host.shared["kit.layoutApplyRecovered"], [{ at: host.now, stuck: "poll", ran_ms: 28_000, late_ms: 18_000 }]);
  assert.equal(host.shared["kit.scene"], "hoth");
});

test("a read timer that fires late with the window gives the read its time before giving up", async () => {
  const { cx, view } = await start({}, { tree: coreTree() });
  const path = "/app/layouts/.state/scruffy.json";
  let finishRead;
  host.files[path] = new Promise((resolve) => { finishRead = resolve; });
  const fires = [];
  const byHand = { timer: { after: (ms, fn) => { fires.push(fn); return { cancel() {} }; } } };
  host.shared["kit.sceneWant"] = "endor";
  const pass = view.apply(byHand);
  host.now += 30_000;
  fires[0]();
  await cx.settle();
  assert.equal(host.shared["kit.layoutReadTimeout"], undefined, "30 s of standing still isn't a slow read");
  assert.equal(fires.length, 2, "asked again");
  finishRead(null);
  await pass;
  assert.equal(host.shared["kit.scene"], "endor");
  assert.equal(view.problem, null);
});

test("the jump key hands kit-jump the past-sessions commands only when the config lists one", async () => {
  const config = "/home/test/.config/herdr-kit/config.json";
  const open = async (cfg) => {
    const { view } = await start({}, { tree: coreTree(), files: { [config]: JSON.stringify(cfg) } });
    host.overlays = [];
    view.command("jump");
    return host.overlays;
  };
  assert.deepEqual(await open({}), [{ mod: "kit-jump", kind: "dialog", width: 560, height: 432 }]);
  const past = { past_sessions_command: ["tool", "recent"], past_search_command: ["tool", "{query}"], past_page_command: [] };
  assert.deepEqual(await open(past), [{ mod: "kit-jump", kind: "dialog", width: 620, height: 576, props: { past } }]);
});

test("cmd-. opens the key sheet, and a second press while it is up closes it", async () => {
  const { view } = await start({ layout: "scruffy" }, { tree: coreTree() });
  host.overlays = [];
  host.closed = [];
  view.command("keys");
  assert.equal(host.overlays.length, 1);
  assert.equal(host.overlays[0].mod, "kit-keys");
  host.shared["kit.keysOpen"] = "ov1"; // kit-keys sets it while it is up
  view.command("keys");
  assert.deepEqual(host.closed, ["ov1"]);
  assert.equal(host.shared["kit.keysOpen"], null);
  view.command("keys"); // closed by esc, flag cleared by kit-keys: the next press opens again
  assert.equal(host.overlays.length, 2);
});

test("the rail's keyboard landing waits for the Claude's space, then focuses it once it holds", async () => {
  const { view } = await start({ layout: "scruffy" }, { tree: coreTree() });
  host.runs = [];
  host.shared["kit.view"] = "grid";
  host.shared["kit.land"] = { address: "t5", space: "s2", grid: false, at: Date.now() };
  host.focused = { space: "s1", terminal: "t1", pane: null };
  view.landKeyboard(Date.now());
  assert.equal(host.runs.some(([a]) => a === "pane.focus"), false);
  host.focused = { space: "s2", terminal: "t5", pane: null }; // the rail's own call already landed
  view.landKeyboard(Date.now());
  assert.equal(host.runs.some(([a]) => a === "pane.focus"), false);
  assert.equal(host.shared["kit.land"], null);
  host.focused = null;
});

test("the landing goes out again until Herdr reports the keyboard on the tile", async () => {
  const { view } = await start({ layout: "scruffy" }, { tree: coreTree() });
  host.runs = [];
  host.shared["kit.view"] = "grid";
  host.shared["kit.grid"] = { space: "s2", spotlight: null, tiles: ["t2"] };
  host.shared["kit.land"] = { address: "t2", space: "s2", grid: false, at: Date.now() };
  host.focused = { space: "s2", terminal: "t2", pane: "p-model" }; // the model pane behind the grid
  view.landKeyboard(Date.now());
  view.landKeyboard(Date.now());
  assert.equal(host.runs.filter(([a]) => a === "pane.focus").length, 2);
  host.focused = { space: "s2", terminal: "t2", pane: null }; // the tile has it
  view.landKeyboard(Date.now());
  assert.equal(host.runs.filter(([a]) => a === "pane.focus").length, 2);
  assert.equal(host.shared["kit.land"], null);
  host.focused = null;
});

test("the landing stops once the person has moved on to another terminal", async () => {
  const { view } = await start({ layout: "scruffy" }, { tree: coreTree() });
  host.runs = [];
  host.shared["kit.view"] = "grid";
  host.shared["kit.land"] = { address: "t2", space: "s2", grid: false, at: Date.now() };
  host.focused = { space: "s2", terminal: "t2", pane: "p-model" }; // the model pane behind the grid
  view.landKeyboard(Date.now());
  assert.equal(host.runs.filter(([a]) => a === "pane.focus").length, 1);
  host.focused = { space: "s2", terminal: "t9", pane: null }; // clicked another terminal
  view.landKeyboard(Date.now());
  assert.equal(host.runs.filter(([a]) => a === "pane.focus").length, 1);
  assert.equal(host.shared["kit.land"], null);
  host.focused = null;
});

test("a restart clears a stale key-sheet flag and a stale keyboard landing", async () => {
  resetHost();
  host.shared["kit.keysOpen"] = "ov-old";
  host.shared["kit.land"] = { address: "t1", space: "s1", grid: false, at: 1 };
  await start({ layout: "scruffy" }, { tree: coreTree() });
  assert.equal(host.shared["kit.keysOpen"], null);
  assert.equal(host.shared["kit.land"], null);
});

// grep -rs '' <folder>/: every line of every file as "<path>:<line>"; code 2 with no folder, 1 with nothing in it.
const GREP = "/usr/bin/grep";
function grepped(dir, files) {
  if (!files) return { code: 2, stdout: "", stderr: "" };
  const stdout = Object.entries(files).flatMap(([f, text]) => String(text).split("\n").filter(Boolean).map((l) => `${dir}${f}:${l}\n`)).join("");
  return { code: stdout ? 0 : 1, stdout, stderr: "" };
}

// Model chips: each published agent carries the chip of its terminal's model record.
async function publishedAgents(modelFiles, after = null) {
  host.agents = [{ address: "t1", status: "idle", focused: false, tab: "tb1", tab_name: "x", space: "s1", space_name: "S", pane: "p1", seq: 1, app: "claude-code" }];
  host.spaces = [{ id: "s1", tabs: [{ id: "tb1", named: false }] }];
  host.exec = async (cmd, args) => {
    if (cmd === GREP && args.at(-1).endsWith("/model/")) return grepped(args.at(-1), modelFiles);
    if (cmd === "find" && args[0].endsWith("/names")) return { code: 0, stdout: "1.0 10 /home/test/.config/herdr-kit/names/t1.json\n", stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
  const files = { "/home/test/.config/herdr-kit/names/t1.json": JSON.stringify({ session_id: "s1", name: "work", at: host.now }) };
  const { cx } = await start({ layout: "scruffy" }, { tree: coreTree(), files });
  if (after) await after(cx);
  return host.shared["herdr-kit"]?.agents ?? [];
}
const rec = (session) => JSON.stringify({ app: "claude-code", session, id: "claude-haiku-5-5", provider: "anthropic" });

test("a published agent carries the chip of its model record", async () => {
  const agents = await publishedAgents({ t1: rec("s1") });
  assert.equal(agents.length, 1);
  assert.equal(agents[0].model.label, "Haiku 5.5");
  assert.equal(agents[0].model.family, "haiku");
});

test("a record from another session reads as model ?", async () => {
  const agents = await publishedAgents({ t1: rec("s0") });
  assert.equal(agents[0].model.label, "model ?");
});

test("junk files, tmp files and a missing model folder leave every agent unknown", async () => {
  assert.equal((await publishedAgents({ t1: "{not json" }))[0].model.family, "unknown");
  assert.equal((await publishedAgents(null))[0].model.family, "unknown");
  assert.equal((await publishedAgents({ "t1.tmp": rec("s1") }))[0].model.family, "unknown");
});

test("a model folder that goes away drops its records, and a /model switch shows within a few polls", async () => {
  const gone = async (cx) => {
    host.exec = async (cmd, args) => (cmd === GREP && args.at(-1).endsWith("/model/") ? grepped(args.at(-1), null) : { code: 0, stdout: cmd === "find" ? "1.0 10 /home/test/.config/herdr-kit/names/t1.json\n" : "", stderr: "" });
    const log = console.log;
    console.log = () => {};
    try { await cx.advance(6_000); await cx.settle(); } finally { console.log = log; }
  };
  const before = await publishedAgents({ t1: rec("s1") });
  assert.equal(before[0].model.label, "Haiku 5.5");
  const after = await publishedAgents({ t1: rec("s1") }, gone);
  assert.equal(after[0].model.label, "model ?");
});

// Which record an agent shows: by its names-file session, not only by address.
async function publishedWith({ agents, names, models, dismissed = null, config = null, ctx = {}, after = null }) {
  host.agents = agents.map((a, i) => ({ status: "idle", focused: false, tab: "tb" + a.address, tab_name: "x", space: "s1", space_name: "S", pane: "p" + a.address, seq: i + 1, ...a }));
  host.spaces = [{ id: "s1", tabs: agents.map((a) => ({ id: "tb" + a.address, named: false })) }];
  const dir = "/home/test/.config/herdr-kit";
  host.exec = async (cmd, args) => {
    if (cmd === GREP && args.at(-1).endsWith("/model/")) return grepped(args.at(-1), Object.fromEntries(Object.entries(models).map(([k, v]) => [k, JSON.stringify(v)])));
    if (cmd === GREP && args.at(-1).endsWith("/ctx/")) return grepped(args.at(-1), ctx);
    if (cmd === "find" && args[0].endsWith("/names")) return { code: 0, stdout: Object.keys(names).map((k) => `1.0 10 ${dir}/names/${k}.json`).join("\n") + "\n", stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
  const files = config ? { [`${dir}/config.json`]: JSON.stringify(config) } : {};
  for (const [k, v] of Object.entries(names)) files[`${dir}/names/${k}.json`] = JSON.stringify({ name: k, at: host.now, ...v });
  const { cx } = await start({ layout: "scruffy" }, { tree: coreTree(), files });
  if (dismissed) { host.shared["kit.runsDismissed"] = dismissed; await quiet(cx, 6_000); }
  if (after) await after(cx);
  return Object.fromEntries((host.shared["herdr-kit"]?.agents ?? []).map((a) => [a.address, a]));
}
// Herdr starts a thread for each file a mod reads, so a week of closed terminals' files read side by side
// was some 500 threads at once, every 6 s.
test("a week of ctx, model and names files is never read one file a thread", async () => {
  const many = Array.from({ length: 500 }, (_, i) => `t${i + 1}`);
  const names = Object.fromEntries(many.map((t) => [t, { session_id: `s-${t}` }]));
  const models = Object.fromEntries(many.map((t) => [t, mrec(`s-${t}`, "claude-haiku-5-5")]));
  const reads = [];
  let open = 0, most = 0;
  host.holdRead = async (p) => {
    if (!/\/herdr-kit\/(ctx|model|names)\//.test(p)) return;
    reads.push(p);
    most = Math.max(most, ++open);
    await new Promise((r) => setImmediate(r));
    open--;
  };
  try {
    const out = await publishedWith({ agents: [{ address: "t500", app: "claude-code" }], names, models, ctx: { t500: 64 }, after: (cx) => quiet(cx, 60_000) }); // two rounds of the 30 s reads, ten of the 6 s ones
    assert.equal(out.t500.model.label, "Haiku 5.5");
    assert.equal(out.t500.ctx_left, 64);
  } finally { host.holdRead = null; }
  assert.deepEqual(reads.filter((p) => /\/(ctx|model)\//.test(p)), [], "one program reads each of these folders whole");
  assert.equal(reads.filter((p) => p.includes("/names/")).length, 500, "a names file that hasn't changed is read once");
  assert.ok(most <= 8, `${most} files read at once`);});

const mrec = (session, id, at = 1) => ({ app: "claude-code", session, id, provider: "anthropic", at });

test("a Claude whose Herdr app is null still gets its record", async () => {
  const out = await publishedWith({ agents: [{ address: "t1", app: null }], names: { t1: { session_id: "s1" } }, models: { t1: mrec("s1", "claude-haiku-5-5") } });
  assert.equal(out.t1.model.label, "Haiku 5.5");
});

test("a record under the origin terminal shows on the terminal whose names file has its session", async () => {
  const out = await publishedWith({
    agents: [{ address: "t1", app: "claude-code", title: "origin" }, { address: "t5", app: "claude-code", title: "bgwork" }],
    names: { t1: { session_id: "s1", name: "origin" }, "bg-s9": { session_id: "s9", name: "bgwork" } },
    models: { t1: mrec("s9", "claude-opus-5-5", 5) },
  });
  assert.equal(out.t5.model.label, "Opus 5.5");
  assert.equal(out.t1.model.label, "model ?");
});

test("a background session's context meter and model are on the terminal showing it, and never on another's", async () => {
  const names = { t1: { session_id: "s1", name: "origin" }, "bg-s9": { session_id: "s9", name: "bgwork" } };
  const agents = [{ address: "t1", app: "claude-code", title: "origin" }, { address: "t5", app: "claude-code", title: "✳ bgwork" }];
  const models = { t1: mrec("s1", "claude-haiku-5-5"), "bg-s9": mrec("s9", "claude-opus-5-5") };
  const out = await publishedWith({ agents, names, models, ctx: { t1: 80, t5: 3, "bg-s9": 41 } });
  assert.deepEqual([out.t1.ctx_left, out.t5.ctx_left], [80, 41], "t5's own file is an earlier session's");
  assert.deepEqual([out.t1.model.label, out.t5.model.label], ["Haiku 5.5", "Opus 5.5"]);
  const none = await publishedWith({ agents, names, models, ctx: { t1: 80, t5: 3 } });
  assert.equal(none.t5.ctx_left, null, "no reading of its own yet: no meter, not another session's");
  // Two terminals of that title: it can't be placed, so neither gets its reading.
  const two = await publishedWith({ agents: [...agents, { address: "t6", app: "claude-code", title: "bgwork" }], names, models, ctx: { "bg-s9": 41 } });
  assert.deepEqual([two.t5.ctx_left ?? null, two.t6.ctx_left ?? null], [null, null]);
});

test("the first model after a start or a reload has each Claude's context meter, not one read 30 s later", async () => {
  const out = await publishedWith({
    agents: [{ address: "t1", app: "claude-code", title: "origin" }], names: { t1: { session_id: "s1", name: "origin" } },
    models: { t1: mrec("s1", "claude-haiku-5-5") }, ctx: { t1: 64 },
  });
  assert.equal(out.t1.ctx_left, 64);
});

test("herdr-signals says when it started, for the add-ons to send again what it ignores", async () => {
  const { view } = await start({ layout: "scruffy" }, { tree: coreTree(), stale: { "kit.addon.since": 5 } });
  assert.equal(host.shared["kit.addon.since"], view.started);
  assert.ok(view.started > 5);
});

test("a card hidden on a background session's terminal is mirrored under the session's own key too", async () => {
  await publishedWith({
    agents: [{ address: "t1", app: "claude-code", title: "origin" }, { address: "t5", app: "claude-code", title: "✳ bgwork" }],
    names: { t1: { session_id: "s1", name: "origin" }, "bg-s9": { session_id: "s9", name: "bgwork" } },
    models: {}, dismissed: { "t5:abc": true, "t1:def": true },
  });
  assert.deepEqual(JSON.parse(host.files["/home/test/.config/herdr-kit/runs-dismissed.json"]), { "t5:abc": true, "t1:def": true, "bg-s9:abc": true });
});

test("a session that went on as a background job in its own terminal shows its Run cards there", async () => {
  const run = { id: "k1", label: "build", command: "make" };
  const out = await publishedWith({
    agents: [{ address: "t1", app: "claude-code", title: "✳ Night shift", status: "done" }],
    names: {
      t1: { session_id: "s1", name: null, hint: "Night shift", at: host.now - 60_000, runs: [] },
      "bg-s9": { session_id: "s9", name: null, hint: "Night shift", at: host.now - 30_000, card: "run", runs: [run] },
    },
    models: {}, config: { run_cards: true },
  });
  assert.equal(out.t1.session, "s9");
  assert.deepEqual(out.t1.runs.map((r) => r.id), ["k1"]);
  assert.equal(JSON.parse(host.files["/home/test/.config/herdr-kit/names/t1.json"]).session_id, "s1", "the names folder is left as it was");
});

test("two sessions alternately writing model/t1 never show the wrong one", async () => {
  const names = { t1: { session_id: "s1" }, t2: { session_id: "s2" } };
  const agents = [{ address: "t1", app: "claude-code" }, { address: "t2", app: "claude-code" }];
  for (const [file, s2rec] of [["t1", mrec("s2", "claude-opus-5-5", 9)], ["t1", mrec("s1", "claude-haiku-5-5", 9)]]) {
    const models = { [file]: s2rec };
    const out = await publishedWith({ agents, names, models });
    const want = { s1: "Haiku 5.5", s2: "Opus 5.5" }[s2rec.session];
    const owner = s2rec.session === "s1" ? "t1" : "t2";
    const other = owner === "t1" ? "t2" : "t1";
    assert.equal(out[owner].model.label, want);
    assert.equal(out[other].model.label, "model ?");
  }
});

test("a live Codex reading reaches the rail model only for the current session", async () => {
  resetHost();
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree() });
  host.agents = [{ address: "t7", pane: "p7", tab: "tab", tab_name: "dev",
    space: "sp", space_name: "Dev", status: "idle", app: "codex" }];
  view.files = { t7: { provider: "codex", session_id: "s7" } };
  view.models = { t7: { app: "codex", session: "s7", id: "gpt-6.2-astra" } };
  view.ctx = { t7: 4 };
  host.shared["kit.codexTelemetry"] = { at: host.now, sessions: {
    t7: { session: "s7", id: "gpt-6.2-sol", effort: "low", ctxLeft: 80 },
  } };
  const agent = () => host.shared["herdr-kit"].agents.find((a) => a.address === "t7");
  view.polls = 0; // keep the injected disk snapshots for both polls
  await cx.advance(2_000);
  assert.equal(agent().model.label, "Codex gpt-6.2-sol");
  assert.equal(agent().model.effort, "low");
  assert.equal(agent().ctx_left, 80);
  host.shared["kit.codexTelemetry"].sessions.t7.session = "old";
  await cx.advance(2_000);
  assert.equal(agent().model.label, "Codex gpt-6.2-astra");
  assert.equal(agent().ctx_left, null);
});

test("a fresh live Codex reading of a switched model beats the older hook record", async () => {
  resetHost();
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree() });
  host.agents = [{ address: "t7", pane: "p7", tab: "tab", tab_name: "dev",
    space: "sp", space_name: "Dev", status: "idle", app: "codex" }];
  view.files = { t7: { provider: "codex", session_id: "s7" } };
  view.models = { t7: { app: "codex", session: "s7", id: "gpt-6.2-astra", at: host.now - 600_000 } };
  host.shared["kit.codexTelemetry"] = { at: host.now, sessions: {
    t7: { session: "s7", id: "gpt-6-luna", effort: "medium", ctxLeft: 70 },
  } };
  view.polls = 0;
  await cx.advance(2_000);
  const model = host.shared["herdr-kit"].agents.find((a) => a.address === "t7").model;
  assert.match(model.label, /luna/);
  assert.doesNotMatch(model.label, /astra/);
});

test("the footer renders both quota meters while focused Codex context is unknown", async () => {
  resetHost();
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree() });
  view.cfg.usage_meter = true;
  view.stripPx = 1200; // labels show above the icons level
  view.usage = { five: { used: 12, text: "5h 12%" }, week: null, tip: "" };
  view.model = { agents: [
    { address: "t1", app: "codex", session: "s1" },
    { address: "t2", app: "codex", session: "s2" },
  ] };
  host.focused = { terminal: "t2" };
  host.shared["kit.codexTelemetry"] = { at: host.now, sessions: {
    t1: { session: "s1", id: "gpt-6.2-sol", ctxLeft: 83, limits: {
      at: host.now / 1000, limits: [{ minutes: 300, used: 27, resets: host.now / 1000 + 600 }],
    } },
  } };
  const texts = [];
  const walk = (el) => {
    for (const [op, arg] of el?.calls ?? []) {
      if (op === "child" && typeof arg === "string") texts.push(arg);
      else for (const child of Array.isArray(arg) ? arg : [arg]) walk(child);
    }
  };
  walk(view.render(cx));
  for (const text of ["Claude", "5h 12%", "Codex", "5h 27%", "ctx —"]) assert.ok(texts.includes(text), text);
});


// The strip's flat 100/108 px Codex allowance ignored the "Claude" and "Codex" labels and the "—" placeholders.
for (const [name, quotaOn] of [["both quota meters and ctx", true], ["the Codex and ctx placeholders", false]]) {
  test(`at 300 px the footer's ${name} fit beside the buttons`, async () => {
    resetHost();
    host.programs = [{ key: "claude", icon: "icons/claude.svg", tint: true }]; // the icons take the words' place
    const { cx, view } = await start(FILE_BLOCK, { tree: coreTree() });
    view.cfg.usage_meter = true;
    view.stripPx = 300;
    view.sceneProblems = []; // no problem line: the left side is empty
    view.usage = { five: { used: 12, text: "5h 12%" }, week: null, tip: "" };
    view.model = { agents: [{ address: "t1", app: "codex", session: "s1" }, { address: "t2", app: "codex", session: "s2" }] };
    host.focused = { terminal: "t2" };
    host.shared["kit.codexTelemetry"] = { at: host.now, sessions: quotaOn ? { t1: { session: "s1", id: "gpt-6.2-sol", ctxLeft: 83, limits: {
      at: host.now / 1000, limits: [{ minutes: 300, used: 27, resets: host.now / 1000 + 600 }],
    } } } : {} };
    const root = view.render(cx);
    // Draw widths from the drawn strings alone: the meters group is the root's flex_shrink_1 child, the buttons the flex_none one.
    const groups = root.calls.filter(([op]) => op === "child").map(([, g]) => g).slice(1); // after the left text, which shrinks away
    const textsOf = (el, out = []) => {
      for (const [op, arg] of el?.calls ?? []) {
        if (op === "child" && typeof arg === "string") out.push(arg);
        else if (op === "child" || op === "children") for (const c of Array.isArray(arg) ? arg : [arg]) textsOf(c, out);
      }
      return out;
    };
    const drawn = groups.map((g) => textsOf(g));
    const all = drawn.flat();
    for (const word of quotaOn ? ["5h 27%", "ctx 83%"] : ["Codex —", "ctx —"]) assert.ok(all.some((x) => x.startsWith(word.split(" ")[0])), word + " in " + all.join(" | "));
    const CHAR = 7.4;
    // Left text shrinks away (flex_1, min_w 0); the meters and the buttons must fit what's left. Each item: its chars, plus a bar (36) in full.
    const buttons = ["◎", "◍", "◐", "▦"];
    const meterTexts = all.filter((x) => !buttons.some((b) => x.startsWith(b)));
    const level = all.includes("◎ focus") ? "full" : all.includes("◎") ? "icons" : "short";
    const need = 16 + meterTexts.reduce((s, x) => s + x.length * CHAR + 6, 0) + buttons.length * (CHAR + 16 + 4);
    assert.equal(level, "icons");
    assert.ok(need <= 300, `meters + buttons need ~${Math.round(need)} px of 300 (${meterTexts.join(" | ")})`);
  });
}

test("at 600 px the footer is at the short level with its meter labels", async () => {
  resetHost();
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree() });
  view.cfg.usage_meter = true;
  view.stripPx = 600;
  view.sceneProblems = []; // no problem line: the left side is "all quiet"
  view.usage = { five: { used: 12, text: "5h 12%" }, week: null, tip: "" };
  view.model = { agents: [{ address: "t1", app: "codex", session: "s1" }, { address: "t2", app: "codex", session: "s2" }] };
  host.focused = { terminal: "t2" };
  host.shared["kit.codexTelemetry"] = { at: host.now, sessions: { t1: { session: "s1", id: "gpt-6.2-sol", ctxLeft: 83, limits: {
    at: host.now / 1000, limits: [{ minutes: 300, used: 27, resets: host.now / 1000 + 600 }],
  } } } };
  const texts = [];
  const walk = (el) => {
    for (const [op, arg] of el?.calls ?? []) {
      if (op === "child" && typeof arg === "string") texts.push(arg);
      else if (op === "child" || op === "children") for (const c of Array.isArray(arg) ? arg : [arg]) walk(c);
    }
  };
  walk(view.render(cx));
  // Short: words kept on focus, glyph alone on share and scene; meters keep their labels.
  for (const text of ["◎ focus", "◍", "◐", "Claude", "Codex", "ctx —"]) assert.ok(texts.includes(text), text + " in " + texts.join(" | "));
  assert.ok(!texts.includes("◍ share"));
});

// The footer's provider icons and the Antigravity weekly meter.
const SAMPLE_AGY = JSON.stringify({ status: "SUCCESS", command: { name: "usage", data: { groups: [{ name: "Gemini Models", buckets: [{ id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.62, reset_time: "2026-12-12T22:46:35Z" }] }] } } });
const AGY_PANE = { address: "t9", pane: "p9", tab: "tab", tab_name: "dev", space: "sp", space_name: "Dev", status: "idle", app: "antigravity", program: { key: "antigravity" } };
const calls = (el, out = []) => {
  for (const [op, arg] of el?.calls ?? []) {
    out.push([op, arg]);
    if (op === "child" || op === "children") for (const c of Array.isArray(arg) ? arg : [arg]) calls(c, out);
  }
  return out;
};
const strings = (el) => calls(el).filter(([op, a]) => op === "child" && typeof a === "string").map(([, a]) => a);
const agyExecs = () => host.execs.filter(([c, a]) => /agy$/.test(c) && a[0] === "usage");
const PROGRAMS = [
  { key: "claude", icon: "icons/claude.svg", tint: true },
  { key: "codex", icon: "icons/codex.svg", tint: false },
  { key: "antigravity", icon: "icons/antigravity.svg", tint: false },
];

async function agyStart({ exec, programs = PROGRAMS } = {}) {
  resetHost();
  host.programs = programs;
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree() });
  view.cfg.usage_meter = true;
  view.sceneProblems = [];
  view.usage = { five: { used: 12, text: "5h 12%" }, week: null, tip: "" };
  host.agents = [AGY_PANE];
  host.execs.length = 0;
  host.exec = exec ?? (async (c, a) => (/agy$/.test(c) ? { code: 0, stdout: SAMPLE_AGY, stderr: "" } : { code: 0, stdout: "", stderr: "" }));
  return { cx, view };
}

test("at the icons level the meters carry Herdr's program icons, Codex's without its white tile, and no words", async () => {
  const { cx, view } = await agyStart();
  await cx.advance(2_000);
  view.stripPx = 300; // a poll sets these from the layout and the status line's file, so after
  view.model = { agents: [{ address: "t1", app: "codex", session: "s1" }] };
  host.shared["kit.codexTelemetry"] = { at: host.now, sessions: { t1: { session: "s1", id: "gpt-6.2-sol", limits: { at: host.now / 1000, limits: [{ minutes: 300, used: 27, resets: host.now / 1000 + 600 }] } } } };
  view.usage = { five: { used: 12, text: "5h 12%" }, week: null, tip: "" };
  const root = view.render(cx);
  const all = calls(root);
  const icon = (op, path) => all.some(([o, a]) => o === op && a === path);
  assert.ok(icon("svg_path", "icons/claude.svg"), "Claude: a tinted glyph");
  assert.ok(icon("image_path", "mods/herdr-signals/codex.svg"), "Codex: the shipped copy, not Herdr's tiled one");
  assert.ok(!all.some(([, a]) => a === "icons/codex.svg"));
  assert.ok(icon("image_path", "icons/antigravity.svg"), "Antigravity: its own colours");
  const words = strings(root);
  for (const w of ["Claude", "Codex", "Antigravity"]) assert.ok(!words.includes(w), w + " is an icon at the icons level: " + words.join(" | "));
  assert.ok(words.includes("wk 38%"), words.join(" | "));
});

test("the words stay at the full and short levels, icons or not", async () => {
  const { cx, view } = await agyStart();
  await cx.advance(2_000);
  view.stripPx = 1400;
  const full = calls(view.render(cx));
  assert.ok(!full.some(([o]) => o === "svg_path" || o === "image_path"));
  assert.ok(strings(view.render(cx)).includes("Antigravity"));
});

test("with no program table the meters keep their words, and Codex still gets its shipped icon", async () => {
  resetHost();
  host.programsFail = true;
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree() });
  view.cfg.usage_meter = true;
  view.sceneProblems = [];
  view.stripPx = 520;
  view.usage = { five: { used: 12, text: "5h 12%" }, week: null, tip: "" };
  view.model = { agents: [{ address: "t1", app: "codex", session: "s1" }] };
  host.shared["kit.codexTelemetry"] = { at: host.now, sessions: { t1: { session: "s1", id: "gpt-6.2-sol", limits: { at: host.now / 1000, limits: [{ minutes: 300, used: 27, resets: host.now / 1000 + 600 }] } } } };
  const root = view.render(cx);
  assert.ok(strings(root).includes("Claude"));
  assert.ok(calls(root).some(([o, a]) => o === "image_path" && a === "mods/herdr-signals/codex.svg"));
  assert.ok(!strings(root).includes("Codex"));
});

test("Antigravity: no exec until a pane exists, then one at once, then one every five minutes", async () => {
  const { cx, view } = await agyStart();
  host.agents = [];
  await cx.advance(60_000);
  assert.equal(agyExecs().length, 0, "no pane, no poll");
  host.agents = [AGY_PANE];
  await cx.advance(2_000);
  assert.equal(agyExecs().length, 1, "the first pane polls at once");
  assert.deepEqual(agyExecs()[0][1], ["usage", "--json"]);
  await cx.advance(4 * 60_000);
  assert.equal(agyExecs().length, 1);
  await cx.advance(60_000);
  assert.equal(agyExecs().length, 2);
  assert.ok(strings(view.render(cx)).includes("wk 38%"));
});

test("Antigravity: shows 'Antigravity —' until the first reading, and the usage_meter switch is respected", async () => {
  let release;
  const { cx, view } = await agyStart({ exec: (c) => (/agy$/.test(c) ? new Promise((r) => { release = r; }) : Promise.resolve({ code: 0, stdout: "", stderr: "" })) });
  await cx.advance(2_000);
  view.stripPx = 1400;
  assert.ok(strings(view.render(cx)).includes("Antigravity —"));
  release({ code: 0, stdout: SAMPLE_AGY, stderr: "" });
  await cx.settle();
  view.stripPx = 1400;
  assert.ok(strings(view.render(cx)).includes("wk 38%"));
  assert.ok(!strings(view.render(cx)).includes("Antigravity —"));
  view.cfg.usage_meter = false;
  host.execs.length = 0;
  await cx.advance(6 * 60_000);
  assert.equal(agyExecs().length, 0, "usage_meter off polls nothing");
  assert.ok(!strings(view.render(cx)).includes("Antigravity"));
});

test("Antigravity: never two runs at a time, even past the poll interval", async () => {
  const { cx } = await agyStart({ exec: (c) => (/agy$/.test(c) ? new Promise(() => {}) : Promise.resolve({ code: 0, stdout: "", stderr: "" })) });
  await cx.advance(20 * 60_000);
  assert.equal(agyExecs().length, 1);
});

test("Antigravity: a failed poll keeps the last reading and the tooltip says so", async () => {
  const { cx, view } = await agyStart();
  await cx.advance(2_000);
  view.stripPx = 1400;
  host.exec = async () => ({ code: 1, stdout: "Error: not signed in", stderr: "" });
  await cx.advance(5 * 60_000);
  view.stripPx = 1400;
  const root = view.render(cx);
  assert.ok(strings(root).includes("wk 38%"), "the last reading stays");
  assert.ok(calls(root).some(([o, a]) => o === "tooltip" && /the latest check failed/.test(a)));
  host.exec = async () => ({ code: 0, stdout: SAMPLE_AGY, stderr: "" });
  await cx.advance(5 * 60_000);
  assert.ok(!calls(view.render(cx)).some(([o, a]) => o === "tooltip" && /latest check failed/.test(a)));
});

test("Antigravity: each reading is kept in antigravity-limits.json, and a failed poll leaves the last one", async () => {
  const path = "/home/test/.cache/herdr-chat/antigravity-limits.json";
  const { cx, view } = await agyStart();
  await cx.advance(2_000);
  const saved = JSON.parse(host.files[path]);
  assert.deepEqual(saved, { limits: [{ minutes: 10080, used: 38, resets: Math.floor(view.agy.reading.resets / 1000) }], at: Math.floor(view.agy.reading.at / 1000) });
  host.exec = async () => ({ code: 1, stdout: "", stderr: "" });
  await cx.advance(5 * 60_000);
  assert.deepEqual(JSON.parse(host.files[path]), saved);
  host.exec = async () => ({ code: 0, stdout: SAMPLE_AGY, stderr: "" });
  await cx.advance(5 * 60_000);
  assert.ok(JSON.parse(host.files[path]).at > saved.at, "the next reading replaces it");
  // A file that can't be written costs the footer nothing.
  host.beforeWrite = (p) => { if (p === path) throw new Error("disk full"); };
  await cx.advance(5 * 60_000);
  assert.deepEqual([view.agy.failed, view.agy.busy], [false, false]);
});

test("Antigravity: agy is looked for on PATH, then in ~/.local/bin, and the one that starts is kept", async () => {
  const tried = [];
  const { cx, view } = await agyStart({ exec: async (c) => {
    if (!/agy$/.test(c)) return { code: 0, stdout: "", stderr: "" };
    tried.push(c);
    if (c === "agy") throw new Error("not found");
    return { code: 0, stdout: SAMPLE_AGY, stderr: "" };
  } });
  await cx.advance(2_000);
  assert.deepEqual(tried, ["agy", "/home/test/.local/bin/agy"]);
  tried.length = 0;
  await cx.advance(5 * 60_000);
  assert.deepEqual(tried, ["/home/test/.local/bin/agy"]);
  assert.equal(view.agy.path, "/home/test/.local/bin/agy");
});

test("Antigravity: no agy anywhere is a failed poll, not a crash, and a timeout isn't retried down the list", async () => {
  const { cx, view } = await agyStart({ exec: async () => { throw new Error("not found"); } });
  await cx.advance(2_000);
  assert.equal(view.agy.failed, true);
  assert.equal(view.agy.busy, false);
  // A rejection that doesn't say "couldn't start" (and never says "time") ends the search: that candidate started.
  const tried = [];
  const odd = await agyStart({ exec: async (c) => { if (/agy$/.test(c)) { tried.push(c); throw new Error("boom"); } return { code: 0, stdout: "", stderr: "" }; } });
  await odd.cx.advance(2_000);
  assert.deepEqual(tried, ["agy"]);
  assert.equal(odd.view.agy.busy, false);
  // A spent deadline ends it too, even for a "not found" rejection: busy stays bounded at about 20 s.
  const late = [];
  const spent = await agyStart({ exec: async (c) => { if (/agy$/.test(c)) { late.push(c); host.now += 20_000; throw new Error("not found"); } return { code: 0, stdout: "", stderr: "" }; } });
  await spent.cx.advance(2_000);
  assert.deepEqual(late, ["agy"]);
});

test("Antigravity and the program table do nothing while checking", async () => {
  resetHost();
  host.checking = true;
  host.programs = PROGRAMS;
  host.agents = [AGY_PANE];
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree() });
  view.cfg.usage_meter = true;
  host.execs.length = 0;
  await cx.advance(10 * 60_000);
  assert.equal(agyExecs().length, 0);
  assert.deepEqual(view.programs, {}, "knownAgents isn't asked");
});

test("a meter dropped for room leaves its reading in the tooltips of those that stay", async () => {
  const { cx, view } = await agyStart();
  await cx.advance(2_000);
  view.stripPx = 230;
  view.usage = { five: { used: 12, text: "5h 12%" }, week: null, tip: "" };
  view.model = { agents: [{ address: "t1", app: "codex", session: "s1" }] };
  host.shared["kit.codexTelemetry"] = { at: host.now, sessions: { t1: { session: "s1", id: "gpt-6.2-sol", limits: { at: host.now / 1000, limits: [{ minutes: 300, used: 27, resets: host.now / 1000 + 600 }] } } } };
  const root = view.render(cx);
  const words = strings(root);
  assert.ok(!words.includes("◍") && !words.includes("▦"), "the buttons went first: " + words.join(" | "));
  const tips = calls(root).filter(([o]) => o === "tooltip").map(([, a]) => a);
  assert.ok(tips.some((t) => /Not shown for room:\nClaude: 5h 12%/.test(t)), tips.join(" || "));
});

test("the icons show on the first draw after the program table loads, without another trigger", async () => {
  resetHost();
  let release;
  host.programs = PROGRAMS;
  host.programsGate = new Promise((r) => { release = r; });
  const { cx, view } = await start(FILE_BLOCK, { tree: coreTree() });
  view.cfg.usage_meter = true;
  view.sceneProblems = [];
  view.stripPx = 300;
  view.usage = { five: { used: 12, text: "5h 12%" }, week: null, tip: "" };
  view.model = { agents: [{ address: "t1", app: "codex", session: "s1" }] };
  host.shared["kit.codexTelemetry"] = { at: host.now, sessions: { t1: { session: "s1", id: "gpt-6.2-sol", limits: { at: host.now / 1000, limits: [{ minutes: 300, used: 27, resets: host.now / 1000 + 600 }] } } } };
  assert.ok(!calls(view.render(cx)).some(([o, a]) => o === "svg_path" && a === "icons/claude.svg"), "no table yet: words");
  const before = cx.notifies;
  release();
  await cx.settle();
  assert.ok(cx.notifies > before, "the load asked for a redraw");
  assert.ok(calls(view.render(cx)).some(([o, a]) => o === "svg_path" && a === "icons/claude.svg"));
});

test("a needs-you count keeps its width when every meter is over its warning at 200px", async () => {
  const { cx, view } = await agyStart();
  await cx.advance(2_000);
  view.stripPx = 200;
  view.usage = { five: { used: 90, text: "⚠ 5h 90%", over: true }, week: null, tip: "" };
  view.model = { agents: [{ address: "b1", status: "blocked", app: "claude-code" }, { address: "b2", status: "blocked", app: "claude-code" }, { address: "t1", app: "codex", session: "s1" }] };
  host.shared["kit.codexTelemetry"] = { at: host.now, sessions: { t1: { session: "s1", id: "gpt-6.2-sol", limits: { at: host.now / 1000, limits: [{ minutes: 300, used: 85, resets: host.now / 1000 + 600 }] } } } };
  const root = view.render(cx);
  const words = strings(root);
  assert.ok(words.includes("✋ 2"), words.join(" | "));
  const leftGroup = root.calls.find(([o]) => o === "child")[1];
  const floor = leftGroup.calls.find(([o]) => o === "min_w")[1];
  assert.ok(floor >= "✋ 2".length * 7.4, "the left group can't shrink below the count: " + floor);
  const count = calls(leftGroup).find(([o, a]) => o === "id" && a === "strip-blocked");
  assert.ok(count, "the count is drawn");
});

test("a reload mid-block keeps the wait's start in the model and the Discord clock", async () => {
  const agent = (since) => ({ address: "t9", status: "blocked", since, focused: false, tab: "tab9", tab_name: "x", space: "s1", space_name: "S", pane: "p9", seq: 1, app: "claude-code", title: "x" });
  const run = async (since) => {
    resetHost();
    host.agents = [agent(since)];
    const { view } = await start(FILE_BLOCK, { tree: coreTree() });
    return [host.shared["herdr-kit"].agents[0].attention.since, view.state.agents.t9.blockedSince];
  };
  const asked = 400_000; // before either copy of the mod started
  assert.deepEqual(await run(asked), [asked, asked]);
  assert.deepEqual(await run(asked), [asked, asked], "the second copy, with no memory of the first");
  const [seen] = await run(null);
  assert.ok(seen >= 1_000_000, "no since: the time this copy saw it");
});

// Herdr's own light/dark setting: the picker's Appearance row asks, herdr-signals edits settings.json.
const SETTINGS = "/app/settings.json";
const BAD_SETTINGS = "herdr-signals: Herdr's settings.json isn't valid JSON: fix it first";
const withSettings = (text, more = {}) => {
  resetHost();
  return start({}, { tree: coreTree(), files: { [SETTINGS]: text, ...more } });
};

test("kit.appearance says whether Herdr follows the system or is set to light or dark", async () => {
  await withSettings('{"appearance":"dark"}');
  assert.equal(host.shared["kit.appearance"], "dark");
  await withSettings('{"zoom":1}');
  assert.equal(host.shared["kit.appearance"], "system");
});

test("a change made in Herdr's own Settings shows on the next config tick", async () => {
  const { cx } = await withSettings('{"appearance":"dark"}');
  host.files[SETTINGS] = "{}";
  await quiet(cx, 11_000);
  assert.equal(host.shared["kit.appearance"], "system");
});

test("an appearance request changes only that key, at once, and is spent", async () => {
  const { cx } = await withSettings('{"zoom":1.1,"appearance":"dark"}');
  host.shared["kit.appearanceWant"] = "system";
  await quiet(cx, 400);
  assert.deepEqual(JSON.parse(host.files[SETTINGS]), { zoom: 1.1 });
  assert.equal(host.shared["kit.appearance"], "system");
  assert.equal(host.shared["kit.appearanceWant"], null);
});

test("Herdr saving at the same moment loses nothing: its change and the request both land", async () => {
  const { cx } = await withSettings('{"zoom":1}');
  let raced = false;
  host.beforeWrite = (p) => {
    if (p !== SETTINGS || raced) return;
    raced = true;
    host.files[SETTINGS] = '{"zoom":1.2}';
  };
  host.shared["kit.appearanceWant"] = "light";
  await quiet(cx, 400);
  assert.ok(raced);
  assert.deepEqual(JSON.parse(host.files[SETTINGS]), { zoom: 1.2, appearance: "light" });
});

test("a write that keeps failing is said on the strip and doesn't repeat", async () => {
  const { cx, view } = await withSettings('{"n":0}');
  let tries = 0;
  host.beforeWrite = (p) => { if (p === SETTINGS) host.files[SETTINGS] = JSON.stringify({ n: ++tries }); };
  host.shared["kit.appearanceWant"] = "light";
  await quiet(cx, 2_000);
  assert.equal(tries, 2, "one try and one retry");
  assert.equal(host.shared["kit.appearanceWant"], null);
  assert.ok(strings(view.render(cx)).includes("herdr-signals: appearance not saved"));
});

test("the not-saved message stays through later reads, until another choice is saved", async () => {
  const NOT_SAVED = "herdr-signals: appearance not saved";
  const { cx, view } = await withSettings('{"n":0}');
  const shown = () => strings(view.render(cx)).includes(NOT_SAVED);
  let n = 0;
  host.beforeWrite = (p) => { if (p === SETTINGS) host.files[SETTINGS] = JSON.stringify({ n: ++n }); };
  host.shared["kit.appearanceWant"] = "light";
  await quiet(cx, 400);
  await quiet(cx, 25_000);
  assert.ok(shown(), "two rereads later");
  host.beforeWrite = null;
  host.shared["kit.appearanceWant"] = "light";
  await quiet(cx, 400);
  assert.equal(host.shared["kit.appearance"], "light");
  assert.ok(!shown());
});

test("the not-saved message goes when the setting is changed in Herdr's own Settings", async () => {
  const { cx, view } = await withSettings('{"n":0}');
  let n = 0;
  host.beforeWrite = (p) => { if (p === SETTINGS) host.files[SETTINGS] = JSON.stringify({ n: ++n }); };
  host.shared["kit.appearanceWant"] = "light";
  await quiet(cx, 400);
  host.files[SETTINGS] = '{"appearance":"light"}';
  await quiet(cx, 11_000);
  assert.ok(!strings(view.render(cx)).includes("herdr-signals: appearance not saved"));
});

test("a read that began before a choice was saved, and ends after, doesn't bring the old one back", async () => {
  const { cx, view } = await withSettings('{"appearance":"dark"}');
  let end;
  host.holdRead = (p) => { if (p !== SETTINGS) return null; host.holdRead = null; return new Promise((r) => { end = r; }); };
  const slow = view.loadAppearance();
  host.shared["kit.appearanceWant"] = "light";
  await quiet(cx, 400);
  assert.equal(host.shared["kit.appearance"], "light");
  end();
  assert.equal(await slow, false);
  assert.equal(host.shared["kit.appearance"], "light");
});

test("a broken settings.json is left alone, and the strip says so", async () => {
  const { cx, view } = await withSettings("{nope");
  host.shared["kit.appearanceWant"] = "light";
  await quiet(cx, 400);
  assert.equal(host.files[SETTINGS], "{nope");
  assert.ok(strings(view.render(cx)).includes(BAD_SETTINGS));
});

test("nothing writes settings.json without a request, or while Herdr is checking the mod", async () => {
  const { cx } = await withSettings('{"appearance":"dark"}');
  await quiet(cx, 30_000);
  assert.ok(!host.writes.includes(SETTINGS));
  host.checking = true;
  host.shared["kit.appearanceWant"] = "light";
  await quiet(cx, 400);
  host.checking = false;
  assert.ok(!host.writes.includes(SETTINGS));
});

test("scene-next and scene-prev step from the request still waiting, so quick presses add up", async () => {
  resetHost();
  const { view, cx } = await start({}, { tree: coreTree() });
  const at = CORE.indexOf("naboo");
  view.command("scene-next");
  view.command("scene-next");
  assert.equal(host.shared["kit.sceneWant"], `${CORE[at + 2]}:auto`);
  view.command("scene-prev");
  assert.equal(host.shared["kit.sceneWant"], `${CORE[at + 1]}:auto`);
  await quiet(cx, 3_000);
  assert.equal(host.shared["kit.scene"], CORE[at + 1]);
});

test("the scene keys do nothing off the kit layout", async () => {
  resetHost();
  const { view } = await start({}, { tree: coreTree(), layoutName: "main" });
  view.command("scene-next");
  view.command("scene-prev");
  assert.equal(host.shared["kit.sceneWant"] ?? null, null);
});

test("an appearance choice clears a kept look", async () => {
  const tree = { ...coreTree(), theme: { light: "naboo-day", dark: "naboo-day" } };
  resetHost();
  const { cx } = await start({}, { tree, files: { [SETTINGS]: '{"appearance":"dark"}' } });
  host.shared["kit.appearanceWant"] = "system";
  await quiet(cx, 3_000);
  assert.deepEqual(sets().at(-1)?.[1].layout.theme, SCENES.naboo.theme);
  assert.deepEqual(JSON.parse(host.files[SETTINGS]), {});
});

// Rotation: the choice and the last change live in rotate.json.
const ROTATE = "/home/test/.config/herdr-kit/rotate.json";
const CONFIG = "/home/test/.config/herdr-kit/config.json";
const HOUR = 3_600_000;
const NEXT = CORE[CORE.indexOf("naboo") + 1];
const rotating = async (ago, { choice = "hourly", files = {}, ...more } = {}) => {
  resetHost();
  return start({}, { tree: coreTree(), files: { [ROTATE]: JSON.stringify({ choice, seen: 0, at: host.now - ago }), ...files }, ...more });
};
const sceneSets = () => host.sets.filter(([k]) => k === "kit.scene").map(([, v]) => v);
const saved = () => JSON.parse(host.files[ROTATE]);

test("a due rotation shows the next core scene once, however long the Mac slept", async () => {
  for (const ago of [HOUR, 10 * HOUR]) {
    const { cx } = await rotating(ago);
    await quiet(cx, 20_000);
    assert.deepEqual(sceneSets().filter((s) => s !== "naboo"), [NEXT]);
    assert.ok(saved().at >= 1_000_000, "the change is recorded");
    assert.deepEqual(host.shared["kit.rotate"], { choice: "hourly", minutes: 0 });
  }
});

test("rotation stays out of an overlay's scenes", async () => {
  const last = CORE.at(-1);
  resetHost();
  setActiveScenes(null);
  const tree = dress(BASE_TREE(), { scene: last });
  await start(FILE_BLOCK, { tree, files: { [SCENE_FILE]: sceneFile(["fixture-scene"]), [ROTATE]: JSON.stringify({ choice: "hourly", seen: 0, at: host.now - HOUR }) } });
  assert.equal(host.shared["kit.scene"], CORE[0]);
  setActiveScenes(null);
});

test("a rotation whose layout write fails waits for the next interval", async () => {
  resetHost();
  host.onRun = (a) => { if (a === "layout.set") throw new Error("no"); };
  const { cx } = await start({}, { tree: coreTree(), files: { [ROTATE]: JSON.stringify({ choice: "hourly", seen: 0, at: host.now - HOUR }) } });
  const tries = () => sets().filter(([, a]) => a.layout.theme.dark === SCENES[NEXT].theme.dark).length;
  assert.equal(tries(), 1);
  await quiet(cx, 30_000);
  assert.equal(tries(), 1);
});

const blockedAgent = { address: "t9", status: "blocked", since: 1, focused: false, tab: "tab9", tab_name: "x", space: "s1", space_name: "S", pane: "p9", seq: 1, app: "claude-code", title: "x" };
for (const [why, hold, free] of [
  ["another layout is shown", () => { host.shared.layout = "main"; }, () => { host.shared.layout = "scruffy"; }],
  ["the picker is open", () => { host.shared["kit.scenesOpen"] = "ov1"; }, () => { host.shared["kit.scenesOpen"] = null; }],
  ["a rail card is open", () => { host.shared["kit.railOpen"] = "t1 5"; }, () => { host.shared["kit.railOpen"] = null; }],
  ["cards are ticked for a reply", () => { host.shared["kit.multi"] = ["t1"]; }, () => { host.shared["kit.multi"] = []; }],
  ["a Claude is flaring", () => { host.agents = [blockedAgent]; }, () => { host.agents = []; }],
]) {
  test(`a due rotation waits while ${why}, then runs`, async () => {
    const { cx } = await rotating(HOUR - 20_000);
    hold();
    await quiet(cx, 40_000);
    assert.deepEqual(sceneSets().filter((s) => s !== "naboo" && s !== null), []);
    free();
    await quiet(cx, 5_000);
    assert.equal(host.shared["kit.scene"], NEXT);
  });
}

test("flags a past session left up don't hold rotation", async () => {
  await rotating(HOUR, { stale: { "kit.scenesOpen": "ov9", "kit.railOpen": "t1 5" } });
  assert.equal(host.shared["kit.scene"], NEXT);
});

test("picking a scene restarts the interval; starting again on the same scene doesn't", async () => {
  const { cx } = await rotating(HOUR - 60_000);
  assert.equal(saved().at, 1_000_000 - HOUR + 60_000, "a start changes nothing");
  host.shared["kit.sceneWant"] = "endor:auto";
  await quiet(cx, 3_000);
  assert.ok(saved().at > 1_000_000);
  await quiet(cx, 90_000);
  assert.equal(host.shared["kit.scene"], "endor");
});

test("a picker choice is kept in rotate.json and spent; config.json is never written", async () => {
  resetHost();
  const { cx } = await start({}, { tree: coreTree() });
  assert.deepEqual(host.shared["kit.rotate"], { choice: "off", minutes: 0 });
  assert.ok(!host.writes.includes(ROTATE), "nothing to keep yet");
  host.shared["kit.rotateWant"] = "daily";
  await quiet(cx, 400);
  assert.equal(saved().choice, "daily");
  assert.deepEqual(host.shared["kit.rotate"], { choice: "daily", minutes: 0 });
  assert.equal(host.shared["kit.rotateWant"], null);
  assert.ok(!host.writes.includes(CONFIG));
});

test("rotate_minutes turns on its own interval when it changes; a bad one is named on the strip", async () => {
  resetHost();
  const { cx, view } = await start({}, { tree: coreTree(), files: { [CONFIG]: '{"rotate_minutes":45}' } });
  assert.deepEqual(host.shared["kit.rotate"], { choice: "custom", minutes: 45 });
  host.shared["kit.rotateWant"] = "off";
  await quiet(cx, 11_000);
  assert.deepEqual(host.shared["kit.rotate"], { choice: "off", minutes: 45 }, "the picker's later choice stands");
  host.files[CONFIG] = '{"rotate_minutes":30}';
  await quiet(cx, 11_000);
  assert.deepEqual(host.shared["kit.rotate"], { choice: "custom", minutes: 30 });
  host.files[CONFIG] = '{"rotate_minutes":2}';
  await quiet(cx, 11_000);
  assert.deepEqual(host.shared["kit.rotate"], { choice: "custom", minutes: 30 });
  const n = said(named(strip(view, cx), "config-note"));
  assert.equal(n.text, "⚠ config: check rotate_minutes");
  assert.match(n.tip, /^rotate_minutes: use 0, or a whole number of minutes from 5\n/);
});

test("kit.scenePin names a kept look for the picker, and clears with it", async () => {
  resetHost();
  const { cx } = await start({}, { tree: { ...coreTree(), theme: { light: "naboo-day", dark: "naboo-day" } } });
  assert.equal(host.shared["kit.scenePin"], "day");
  host.shared["kit.sceneWant"] = "naboo:auto";
  await quiet(cx, 3_000);
  assert.equal(host.shared["kit.scenePin"], null);
});

test("a picker choice left over from a past session changes nothing at start", async () => {
  resetHost();
  await start({}, { tree: coreTree(), files: { [SETTINGS]: '{"appearance":"dark"}' }, stale: { "kit.appearanceWant": "light", "kit.rotateWant": "hourly" } });
  assert.equal(host.files[SETTINGS], '{"appearance":"dark"}');
  assert.equal(host.shared["kit.rotate"].choice, "off");
});

test("a rotate_minutes changed while Herdr was closed is saved, so the next start knows it", async () => {
  for (const [choice, minutes, want] of [["custom", 30, { choice: "custom", seen: 30 }], ["off", 0, { choice: "off", seen: 0 }]]) {
    resetHost();
    await start({}, { tree: coreTree(), files: { [ROTATE]: JSON.stringify({ choice, seen: 45, at: 5 }), [CONFIG]: JSON.stringify({ rotate_minutes: minutes }) } });
    const { at, ...rest } = saved();
    assert.deepEqual(rest, want);
  }
});

test("a keyboard landing that throws doesn't stop the picker's rows", async () => {
  const { cx, view } = await withSettings('{"appearance":"dark"}');
  view.landKeyboard = () => { throw new Error("no"); };
  host.shared["kit.land"] = { address: "t1" };
  host.shared["kit.appearanceWant"] = "system";
  await quiet(cx, 400);
  assert.equal(host.shared["kit.appearance"], "system");
});

test("it listens for commands from the start: Herdr never delivers to a loop begun after init's reads", async () => {
  resetHost();
  host.commandWaits = 0;
  host.shared = { layout: "scruffy" };
  host.layout = coreTree();
  host.props = {};
  const view = new Signals();
  view.loadConfig = () => new Promise(() => {}); // the first read never ends
  view.init({}, fakeCx());
  await new Promise((r) => setImmediate(r));
  assert.equal(host.commandWaits, 1, "listening while the first read is still out");
});

// The update button (update.js): update.sh check at start and every 3 hours, a button while it names a version.
const UPDATE_RECORD = "/home/test/.config/herdr-kit/update-source";
const KIT_CONFIG = "/home/test/.config/herdr-kit/config.json";
const UPDATE_SH = "/kit dir/scripts/update.sh";
const record = (commit = "abc") => `root=/kit dir\nfollow=release\ncommit=${commit}\nscript=${UPDATE_SH}\n`;
const THREE_HOURS = 10_800_000;
const FOUND = { code: 0, stdout: "version=v0.1.59\n", stderr: "" };
const OPEN_UPDATE = { mod: "kit-update", kind: "dialog", width: 513, height: 500, props: { root: "/kit dir", script: UPDATE_SH } };
const opened = () => host.overlays.filter((o) => o.mod === "kit-update");

/** Starts the mod with a record and `answer()` behind update.sh; `checks` collects [command, args, options]. */
async function updateStart({ answer = async () => FOUND, files = { [UPDATE_RECORD]: record() }, props = {}, checking = false } = {}) {
  resetHost();
  host.checking = checking;
  const checks = [];
  host.exec = async (...call) => {
    if (call[0] !== "bash") return { code: 0, stdout: "", stderr: "" };
    checks.push(call);
    return answer();
  };
  const { cx, view } = await start(props, { tree: coreTree(), files });
  const draw = (px = 1400) => { view.stripPx = px; return strings(view.render(cx)); };
  return { cx, view, checks, draw };
}

test("update: a newer version puts a button before the scene button, and keeps its word at icons", async () => {
  const { cx, view, draw } = await updateStart();
  const full = draw();
  const at = full.indexOf("↑ update v0.1.59");
  assert.ok(at > 0, full.join(" | "));
  assert.equal(full[at + 1], "◐ Naboo");
  assert.ok(draw(200).includes("↑ update"), "icons");
  view.stripPx = 200;
  assert.ok(calls(view.render(cx)).some(([op, a]) => op === "id" && a === "strip-update"));
  setActiveScenes(null);
});

test("update: the button sits beside add-on buttons without taking their words or presses", async () => {
  const { cx, view } = await updateStart();
  view.cfg.addons = ["kit-x"];
  host.shared["kit.addon.buttons"] = { at: host.now, items: [{ id: "day", glyph: "◷", label: "day", tip: "Today" }] };
  view.stripPx = 1400;
  const buttons = [];
  const walk = (el) => {
    const own = el?.calls ?? [];
    const id = own.find(([op]) => op === "id")?.[1];
    if (/^(strip-update|addon-|scene-open)/.test(id ?? "")) buttons.push({ id, text: own.find(([op]) => op === "child")[1], click: own.find(([op]) => op === "on_click")[1] });
    for (const [op, arg] of own) if (op === "child" || op === "children") for (const c of Array.isArray(arg) ? arg : [arg]) walk(c);
  };
  walk(view.render(cx));
  assert.deepEqual(buttons.map((b) => [b.id, b.text]), [["strip-update", "↑ update v0.1.59"], ["addon-day", "◷ day"], ["scene-open", "◐ Naboo"]]);
  buttons[0].click(null, cx);
  assert.deepEqual(opened(), [OPEN_UPDATE]);
  assert.equal(host.shared["kit.addon.press"] ?? null, null, "no add-on hears of it");
  buttons[1].click(null, cx);
  assert.equal(host.shared["kit.addon.press"].id, "day");
  setActiveScenes(null);
});

test("an unlisted mod's button is drawn with no add-on listed, pressed like any other, and goes a minute after the mod stops", async () => {
  const { cx, view } = await updateStart();
  view.cfg.addons = [];
  view.stripPx = 1400;
  const guest = () => {
    let hit = null;
    const walk = (el) => {
      const own = el?.calls ?? [];
      if (own.some(([op, a]) => op === "id" && a === "addon-guest")) hit = el;
      for (const [op, arg] of own) if (op === "child" || op === "children") for (const c of Array.isArray(arg) ? arg : [arg]) walk(c);
    };
    walk(view.render(cx));
    return hit;
  };
  assert.equal(guest(), null);
  host.shared["kit.addon.buttons"] = { at: host.now, items: [{ id: "unlisted", glyph: "x", label: "x", tip: "" }] };
  host.shared["kit.addon.guestButtons"] = { at: host.now, items: [{ id: "guest", glyph: "⬆", label: "demo", tip: "Update" }] };
  const button = guest();
  assert.ok(button);
  assert.deepEqual(view.stripButtons(host.now).map((b) => b.id), ["guest"], "the listed add-on's key still needs the list");
  button.calls.find(([op]) => op === "on_click")[1](null, cx);
  assert.equal(host.shared["kit.addon.press"].id, "guest");
  const n = cx.notifies;
  await cx.advance(64_000);
  assert.ok(cx.notifies > n, "the poll asks for the redraw");
  assert.equal(guest(), null);
  setActiveScenes(null);
});

test("an add-on button's alert is drawn in the needs-you colour and its short form at icons", async () => {
  const { cx, view } = await updateStart();
  view.cfg.addons = ["kit-x"];
  host.shared["kit.addon.buttons"] = { at: host.now, items: [{ id: "g", glyph: "⚑", label: "batch 4 · 2 of 6 done", tip: "Open", short: "⚑ 2/6", alert: "✋ 2" }] };
  const find = (el) => {
    const own = el?.calls ?? [];
    if (own.some(([op, a]) => op === "id" && a === "addon-g")) return el;
    for (const [op, arg] of own) if (op === "child" || op === "children") for (const c of Array.isArray(arg) ? arg : [arg]) { const hit = find(c); if (hit) return hit; }
    return null;
  };
  const kids = (w) => { view.stripPx = w; return find(view.render(cx)).calls.filter(([op]) => op === "child").map(([, c]) => c); };
  const full = kids(1800);
  assert.equal(full[0], "⚑ batch 4 · 2 of 6 done");
  assert.ok(full[1].calls.some(([op, a]) => op === "child" && a === "· ✋ 2"));
  assert.ok(full[1].calls.some(([op]) => op === "text_color"));
  assert.equal(kids(200)[0], "⚑ 2/6");
  setActiveScenes(null);
});

// cx.sleep skips the hours: the 150 ms and 2 s timers make three played hours take minutes.
test("update: checks once at start, then within seconds of 3 hours by the wall clock, never two at once", async () => {
  const { cx, checks } = await updateStart();
  assert.deepEqual(checks, [["bash", [UPDATE_SH, "check"], { timeout: 60_000 }]]);
  cx.sleep(THREE_HOURS - 120_000);
  const reads = countReads();
  await cx.advance(60_000);
  assert.ok(reads.n >= 10, `the record is read every few seconds (${reads.n})`);
  assert.equal(checks.length, 1, "which runs no check before it is due");
  cx.sleep(60_000);
  await cx.advance(5_000);
  assert.equal(checks.length, 2);
  await cx.advance(60_000);
  assert.equal(checks.length, 2, "nor after");
  setActiveScenes(null);
});

/** Counts reads of the install record: each tick that isn't waiting on a run makes one. */
const countReads = (hold = () => null) => {
  const reads = { n: 0 };
  host.holdRead = (p) => { if (p === UPDATE_RECORD) { reads.n++; return hold(); } return null; };
  return reads;
};

for (const [how, settle] of [["answer", (p) => p.resolve(FOUND)], ["error", (p) => p.reject(new Error("late"))]]) {
  test(`update: a check that never settles gives way after its deadline, and its late ${how} changes nothing`, async () => {
    const stuck = [];
    const hang = () => new Promise((resolve, reject) => stuck.push({ resolve, reject }));
    let answer = async () => FOUND;
    const { cx, checks, draw } = await updateStart({ answer: () => answer() });
    answer = hang;
    cx.sleep(THREE_HOURS);
    await cx.advance(60_000);
    assert.equal(checks.length, 2, "this one hangs");
    const reads = countReads();
    host.files[UPDATE_RECORD] = record("def");
    await cx.advance(5_000);
    assert.equal(reads.n, 0, "still within its deadline: no tick starts another");
    assert.ok(draw().includes("↑ update v0.1.59"));
    await cx.advance(10_000);
    assert.ok(reads.n > 0, "past it, a tick takes over");
    assert.ok(!draw().some((x) => x.startsWith("↑")), "and can clear a stale button");

    cx.sleep(THREE_HOURS);
    await cx.advance(5_000);
    assert.equal(checks.length, 3, "the next check runs when due; it hangs too");
    const lines = [];
    const log = console.log;
    console.log = (x) => lines.push(String(x));
    try {
      settle(stuck[0]);
      await cx.settle();
      assert.ok(!draw().some((x) => x.startsWith("↑")), "the old run's result is ignored");
      const before = reads.n;
      await cx.advance(60_000);
      assert.equal(reads.n, before, "and it doesn't end the newer run");
    } finally { console.log = log; }
    assert.deepEqual(lines.filter((x) => x.includes("update check")), []);
    stuck[1].resolve({ code: 0, stdout: "version=v0.1.60\n", stderr: "" });
    await cx.settle();
    assert.ok(draw().includes("↑ update v0.1.60"), "the newer run's answer counts");
    setActiveScenes(null);
  });
}

test("update: a record read that never settles gives way too, and its late text is ignored", async () => {
  const { cx, checks, draw } = await updateStart();
  let release;
  const reads = countReads(() => new Promise((r) => { release = r; }));
  cx.sleep(THREE_HOURS);
  await cx.advance(60_000);
  assert.equal(reads.n, 1, "one read, still waiting");
  assert.equal(checks.length, 1);
  host.holdRead = null;
  host.files[UPDATE_RECORD] = record("def");
  await cx.advance(20_000);
  assert.equal(checks.length, 2, "the overdue check runs");
  assert.ok(draw().includes("↑ update v0.1.59"));
  release(); // the old record's text: acted on, it would clear the button
  await cx.settle();
  assert.ok(draw().includes("↑ update v0.1.59"));
  assert.equal(checks.length, 2);
  setActiveScenes(null);
});

test("update: a look that changes nothing on the strip asks for no redraw", async () => {
  const { cx, view } = await updateStart();
  const redraws = async () => { const n = cx.notifies; await view.checkUpdate(cx); return cx.notifies - n; };
  assert.equal(await redraws(), 0, "not due");
  cx.sleep(THREE_HOURS);
  assert.equal(await redraws(), 0, "the same version again");
  host.files[UPDATE_RECORD] = record("def");
  assert.equal(await redraws(), 1, "the button goes");
  cx.sleep(THREE_HOURS);
  assert.equal(await redraws(), 1, "the button comes");
  setActiveScenes(null);
});

test("update: switched off, checking, retired or without a record, nothing runs and no button shows", async () => {
  const cases = {
    off: { files: { [UPDATE_RECORD]: record(), [KIT_CONFIG]: JSON.stringify({ update_check: false }) } },
    checking: { checking: true },
    retired: { props: { layout: "lab" } },
    "no record": { files: {} },
  };
  for (const [why, opts] of Object.entries(cases)) {
    const { cx, view, checks, draw } = await updateStart(opts);
    cx.sleep(THREE_HOURS);
    await quiet(cx, 60_000);
    assert.equal(checks.length, 0, why);
    assert.ok(!draw().some((x) => x.startsWith("↑")), why);
    view.command("update", cx);
    assert.deepEqual(opened(), [], why);
  }
  setActiveScenes(null);
});

test("update: turning update_check off hides the button and stops the checks", async () => {
  const { cx, view, checks, draw } = await updateStart();
  assert.ok(draw().includes("↑ update v0.1.59"));
  host.files[KIT_CONFIG] = JSON.stringify({ update_check: false });
  await cx.advance(11_000);
  assert.ok(!draw().some((x) => x.startsWith("↑")));
  view.command("update", cx);
  assert.deepEqual(opened(), []);
  cx.sleep(THREE_HOURS);
  await cx.advance(60_000);
  assert.equal(checks.length, 1);
  setActiveScenes(null);
});

test("update: a check that can't run clears the button and is logged once", async () => {
  for (const fail of [async () => { throw new Error("no such file"); }, async () => ({ code: 127, stdout: "version=v9\n", stderr: "" })]) {
    let answer = async () => FOUND;
    const { cx, checks, draw } = await updateStart({ answer: () => answer() });
    assert.ok(draw().includes("↑ update v0.1.59"));
    answer = fail;
    const lines = [];
    const log = console.log;
    console.log = (x) => lines.push(String(x));
    try {
      for (let i = 0; i < 2; i++) { cx.sleep(THREE_HOURS); await cx.advance(60_000); }
    } finally { console.log = log; }
    assert.equal(checks.length, 3);
    assert.equal(lines.filter((x) => x.includes("update check")).length, 1, lines.join("\n"));
    assert.ok(!draw().some((x) => x.startsWith("↑")));
  }
  setActiveScenes(null);
});

// Install reloads this mod before it writes the record, so the check at that start still answers for the old commit.
test("update: an answer about a commit that is no longer the installed one is dropped within 5 s, without another check", async () => {
  const { cx, checks, draw } = await updateStart();
  assert.ok(draw().includes("↑ update v0.1.59"));
  host.files[UPDATE_RECORD] = record("def");
  await cx.advance(5_000);
  assert.ok(!draw().some((x) => x.startsWith("↑")));
  assert.equal(checks.length, 1);
  setActiveScenes(null);
});

// Install removes the record for a moment before it writes it again, and a read can fail.
test("update: one empty read of the record keeps the button; two in a row clear it", async () => {
  const { cx, checks, draw } = await updateStart();
  const shown = () => draw().includes("↑ update v0.1.59");
  for (let i = 0; i < 2; i++) {
    delete host.files[UPDATE_RECORD];
    await cx.advance(5_000);
    assert.ok(shown(), "one empty read");
    host.files[UPDATE_RECORD] = record();
    await cx.advance(5_000);
    assert.ok(shown(), "the same record again");
  }
  delete host.files[UPDATE_RECORD];
  await cx.advance(5_000);
  host.files[UPDATE_RECORD] = record("def");
  await cx.advance(5_000);
  assert.ok(!shown(), "a record that changed clears at once, after an empty read too");
  assert.equal(checks.length, 1);

  const gone = await updateStart();
  delete host.files[UPDATE_RECORD];
  await gone.cx.advance(10_000);
  assert.ok(!gone.draw().some((x) => x.startsWith("↑")));
  setActiveScenes(null);
});

test("update: the command opens the dialog in either view, one at a time; with no update it does nothing", async () => {
  const { cx, view } = await updateStart();
  view.command("update", cx);
  assert.deepEqual(opened(), [OPEN_UPDATE]);
  assert.deepEqual(host.closed, []);
  host.shared["kit.view"] = "grid";
  view.command("update", cx);
  assert.deepEqual(opened(), [OPEN_UPDATE, OPEN_UPDATE]);
  assert.deepEqual(host.closed, ["ov1"], "the first one gives way");
  assert.equal(host.shared["kit.viewWant"] ?? null, null, "the grid stays");
  assert.deepEqual(host.runs.filter(([a]) => a === "terminal.open"), []);

  const none = await updateStart({ answer: async () => ({ code: 0, stdout: "", stderr: "" }) });
  none.view.command("update", none.cx);
  assert.deepEqual(opened(), []);
  setActiveScenes(null);
});

// The check key (cmd-alt-u) runs a fresh check and opens the dialog in every case.
const checkKey = async ({ cx, view }) => { view.command("check-update", cx); await cx.settle(); await cx.advance(1_000); };
test("check-update: a fresh check now, the dialog in every case, and the answer published for it", async () => {
  const up = await updateStart({ answer: async () => ({ code: 0, stdout: "", stderr: "" }) });
  const before = up.checks.length;
  await checkKey(up);
  assert.equal(up.checks.length, before + 1, "a fresh check, though one ran at start");
  const o = opened();
  assert.equal(o.length, 1, "opens with no update on offer");
  assert.equal(o[0].props.script, UPDATE_SH);
  assert.equal(typeof o[0].props.check, "number");
  assert.deepEqual(host.shared["kit.updateCheck"], { asked: o[0].props.check, state: "done", offline: false, problem: null });
  setActiveScenes(null);
});

test("check-update: offline, no record, a failed run, and update_check off each still answer", async () => {
  const off = await updateStart({ answer: async () => ({ code: 0, stdout: "version=v0.1.59\nfetch=failed\n", stderr: "" }) });
  await checkKey(off);
  assert.equal(host.shared["kit.updateCheck"].offline, true);
  assert.ok(off.draw().includes("↑ update v0.1.59"), "the last fetch's offer still shows");

  const bare = await updateStart({ files: {} });
  await checkKey(bare);
  assert.equal(opened().length, 1);
  assert.match(host.shared["kit.updateCheck"].problem, /No install record/);
  assert.equal(bare.checks.length, 0);

  const broke = await updateStart();
  host.exec = async () => { throw new Error("no bash"); };
  await checkKey(broke);
  assert.match(host.shared["kit.updateCheck"].problem, /didn't finish/);

  const offCfg = await updateStart({ files: { [UPDATE_RECORD]: record(), [KIT_CONFIG]: JSON.stringify({ update_check: false }) } });
  await checkKey(offCfg);
  assert.equal(offCfg.checks.length, 1, "the key checks though the 3-hour checks are off");
  assert.equal(host.shared["kit.updateCheck"].state, "done");
  setActiveScenes(null);
});

// herdr-signals.restart: the kit's one way to restart Herdr, with scripts/reopen.sh watching first.
const REOPEN = ["env", ["HERDR_APP_HOME=/app", "bash", UPDATE_SH.replace(/[^/]*$/, "reopen.sh")]];
const restarts = () => host.runs.filter(([a]) => a === "app.restart").length;
/** herdr-signals, with the reopen helper held until `watching()`. */
async function restartStart(opts) {
  const u = await updateStart(opts);
  const { exec } = host;
  u.helpers = [];
  host.exec = (cmd, args, ...rest) => (args?.[2]?.endsWith("reopen.sh") ? new Promise((done, fail) => { u.helpers.push({ call: [cmd, args], done: () => done({ code: 0, stdout: "watching\n", stderr: "" }), fail: () => fail(new Error("no bash")) }); }) : exec(cmd, args, ...rest));
  return u;
}

test("restart: the reopen helper is watching before Herdr is asked to quit, and two presses start one restart", async () => {
  const { cx, view, helpers } = await restartStart();
  host.shared["kit.restartWant"] = { at: 5, overlay: "ov9" };
  view.command("restart", cx);
  view.command("restart", cx);
  await cx.settle();
  assert.deepEqual(helpers.map((h) => h.call), [REOPEN]);
  assert.deepEqual([restarts(), host.closed], [0, []], "not before the helper has seen which Herdr this is");
  helpers[0].done();
  await cx.settle();
  assert.deepEqual([restarts(), host.closed, host.shared["kit.restartWant"]], [1, ["ov9"], null]);
  view.command("restart", cx);
  await cx.settle();
  assert.deepEqual([helpers.length, restarts()], [1, 1], "a press while Herdr quits");
  await cx.advance(31_000);
  view.command("restart", cx);
  await cx.settle();
  assert.equal(helpers.length, 2, "Herdr never quit: it can be asked again");
  setActiveScenes(null);
});

test("restart: a helper that fails, or no install record, doesn't stop it; a dialog closed meanwhile does", async () => {
  const a = await restartStart();
  a.view.command("restart", a.cx);
  await a.cx.settle();
  a.helpers[0].fail();
  await a.cx.settle();
  assert.equal(restarts(), 1);

  const bare = await restartStart({ files: {} });
  bare.view.command("restart", bare.cx);
  await bare.cx.settle();
  assert.deepEqual([bare.helpers.length, restarts()], [0, 1]);

  const c = await restartStart();
  host.shared["kit.restartWant"] = { at: 5, overlay: "ov9" };
  c.view.command("restart", c.cx);
  await c.cx.settle();
  host.shared["kit.restartWant"] = null; // Esc in the dialog
  c.helpers[0].done();
  await c.cx.settle();
  assert.equal(restarts(), 0);
  c.view.command("restart", c.cx);
  await c.cx.settle();
  assert.equal(c.helpers.length, 2, "and the next press counts");
  setActiveScenes(null);
});

test("ask-restart: the dialog asks first, one at a time; where it can't open a notice names the command", async () => {
  const { cx, view } = await updateStart();
  view.command("ask-restart", cx);
  view.command("ask-restart", cx);
  const ask = { ...OPEN_UPDATE, height: 310, props: { ask: true } };
  assert.deepEqual([opened(), host.closed, restarts()], [[ask, ask], ["ov1"], 0]);
  host.openOverlay = () => { throw new Error("no mod"); };
  view.command("ask-restart", cx);
  assert.match(host.notes.at(-1).body, /herdr-app do herdr-signals\.restart/);
  assert.equal(restarts(), 0);
  host.openOverlay = null;
  setActiveScenes(null);
});

test("rehearse-update: the update dialog's jump opens with nothing on offer, one at a time, and asks for no update", async () => {
  const { cx, view } = await updateStart();
  const before = host.execs.length;
  view.command("rehearse-update", cx);
  view.command("rehearse-update", cx);
  const play = { ...OPEN_UPDATE, props: { rehearse: true } };
  assert.deepEqual([opened(), host.closed], [[play, play], ["ov1"]]);
  assert.equal(host.execs.length, before);
  setActiveScenes(null);
});

const elements = (el) => [el, ...(el?.calls ?? []).flatMap(([, ...args]) => args.flat()).filter((c) => Array.isArray(c?.calls)).flatMap(elements)];
test("ask-restart: the strip's own restart notes are buttons for it, whole or cut to who needs you", async () => {
  for (const [command, mod] of [["scenes", "kit-scenes"], ["jump", "kit-jump"], ["keys", "kit-keys"]]) {
    for (const strip of ["full", "needs"]) {
      const { cx, view } = await updateStart();
      host.layoutOptions = { strip };
      host.openOverlay = () => { throw new Error("no mod"); };
      view.command(command, cx);
      host.openOverlay = null;
      const note = elements(view.render(cx)).find((e) => e.calls.some(([k, id]) => k === "id" && id === "strip-problem"));
      const said = (k) => note.calls.find(([n]) => n === k)?.[1];
      assert.equal(said("role"), "button", `${command}, ${strip}`);
      assert.match(said("tooltip"), /asks first.*agents keep running/);
      if (strip === "full") assert.match(said("child"), new RegExp(`^↻ .*restart Herdr to load ${mod}$`));
      said("on_click")({}, cx);
      assert.deepEqual(opened().at(-1).props, { ask: true });
    }
  }
  host.layoutOptions = {};
  setActiveScenes(null);
});

test("update: a Herdr that hasn't loaded kit-update yet says to install and restart, until it opens", async () => {
  const { cx, view, draw } = await updateStart();
  const NOTE = "update: run ./install.sh, then herdr-app do herdr-signals.restart";
  host.openOverlay = () => { throw new Error("no mod"); };
  view.command("update", cx);
  assert.ok(draw().includes(NOTE));
  host.openOverlay = null;
  view.command("update", cx);
  assert.ok(!draw().includes(NOTE));
  setActiveScenes(null);
});

// Seen in a real window after install reloaded the mods: the cleared button's redraw was asked for and never came.
test("update: a redraw that never came is asked for again by the next poll, until it does", async () => {
  const { cx, view } = await updateStart();
  let drawn = [];
  let lost = 0;
  const draw = () => { drawn = strings(view.render(cx)); };
  view.stripPx = 1400;
  draw();
  assert.ok(drawn.includes("↑ update v0.1.59"));
  await cx.advance(4_000); // the first polls' own redraws
  cx.notify = () => { cx.notifies++; if (lost++ > 0) draw(); };
  host.files[UPDATE_RECORD] = record("def");
  await view.checkUpdate(cx);
  assert.equal(lost, 1, "asked once");
  assert.ok(drawn.includes("↑ update v0.1.59"), "and lost: the old button is still drawn");
  await cx.advance(2_000);
  assert.ok(!drawn.some((x) => x.startsWith("↑")), "gone within a poll");
  const n = cx.notifies;
  await cx.advance(6_000);
  assert.equal(cx.notifies, n, "then quiet");
  setActiveScenes(null);
});

test("another mod's offer to open Run cards reaches the model with no add-on listed, and goes a minute after it stops", async () => {
  const { cx } = await start({ layout: "scruffy" }, { tree: coreTree(), stale: { "kit.addon.runOpen": { at: 1, label: "old" } } });
  assert.equal(host.shared["herdr-kit"].runOpen, null, "a past session's offer is none");
  host.shared["kit.addon.runOpen"] = { at: host.now, label: "demo" };
  await cx.advance(2_000);
  assert.deepEqual(host.shared["herdr-kit"].runOpen, { label: "demo" });
  await cx.advance(62_000);
  assert.equal(host.shared["herdr-kit"].runOpen, null);
  setActiveScenes(null);
});

test("config run_popout false: an offer never reaches the model", async () => {
  const { cx } = await start({ layout: "scruffy" }, { tree: coreTree(), files: { "/home/test/.config/herdr-kit/config.json": JSON.stringify({ run_popout: false }) } });
  host.shared["kit.addon.runOpen"] = { at: host.now, label: "demo" };
  await cx.advance(2_000);
  assert.equal(host.shared["herdr-kit"].runOpen, null);
  setActiveScenes(null);
});

test("rollups: the cold mark and its countdown follow the session's own cache lifetime", () => {
  const MIN = 60_000;
  const at = (minutes, cache_minutes, cache_cold_minutes = 5) => {
    const { cold, cold_in } = Signals.prototype.rollups.call({ plans: {}, cfg: { cache_cold_minutes } }, { stop_at: 1, cache_minutes }, "idle", 1 + minutes * MIN);
    return [cold, cold_in];
  };
  assert.deepEqual(at(6, 60), [null, null]);
  assert.deepEqual(at(52, 60), [null, 8]);
  assert.deepEqual(at(60, 60), [60, null]);
  assert.deepEqual(at(6, 5), [6, null]);
  assert.deepEqual(at(6, null), [6, null], "no recorded lifetime: config's");
  assert.deepEqual(at(6, null, 30), [null, null]);
  assert.deepEqual(at(90, 60, 0), [null, null], "0 is off");
});

// The rail's order: config rail_order, then the rail's button (kit.railOrderWant), kept in rail-order.json.
const RAIL_ORDER = "/home/test/.config/herdr-kit/rail-order.json";

test("the rail starts in Spaces order; a press of its button is published, kept in rail-order.json and spent", async () => {
  resetHost();
  const { cx } = await start({}, { tree: coreTree() });
  assert.equal(host.shared["kit.railOrder"], "spaces");
  assert.ok(!host.writes.includes(RAIL_ORDER), "nothing to keep yet");
  host.shared["kit.railOrderWant"] = "active";
  await quiet(cx, 400);
  assert.equal(host.shared["kit.railOrder"], "active");
  assert.equal(host.shared["kit.railOrderWant"], null);
  assert.deepEqual(JSON.parse(host.files[RAIL_ORDER]), { order: "active", config: "spaces" });
  assert.ok(!host.writes.includes(CONFIG));
});

test("a permission prompt answered in the terminal leaves the model at once, and isn't there at the next, unrelated prompt", async () => {
  resetHost();
  const path = "/home/test/.config/herdr-kit/names/t1.json";
  const row = (status, since) => [{ address: "t1", tab: "tab1", tab_index: 1, tab_name: "t1", tab_named: false, space: "s1", space_name: "one", pane: "t1", status, since, app: "claude-code", title: "", seq: 1, focused: false }];
  const t0 = host.now;
  const p = { id: "b1", key: "k", at: t0, perm: { tool: "Bash", detail: "touch x" }, ask: { text: "Bash: touch x", at: t0 } };
  host.agents = row("blocked", t0);
  host.exec = async (cmd, args) => ({ code: 0, stdout: cmd === "find" && args[0].endsWith("/names") ? `1.0 10 ${path}\n` : "", stderr: "" });
  const { cx } = await start({}, { tree: coreTree(), files: { [path]: JSON.stringify({ session_id: "s1", name: "work", at: t0, perms: [p], perm: p.perm, ask: p.ask }) } });
  const one = () => { const a = host.shared["herdr-kit"].agents[0]; return [a.perm?.detail ?? null, a.ask]; };
  assert.deepEqual(one(), ["touch x", "Bash: touch x"]);
  host.agents = row("working", host.now);
  await quiet(cx, 2500);
  assert.deepEqual(one(), [null, null]);
  host.agents = row("blocked", host.now);
  await quiet(cx, 2500);
  assert.deepEqual(one(), [null, null], "the hook's file still lists it: its tool hasn't ended");
});

test("the next-agent keys follow the rail: its list in Active first, the open card's hold in it, and Herdr's order in Spaces order", async () => {
  resetHost();
  const row = (address, status, more = {}) => ({ address, tab: `tab-${address}`, tab_index: 1, tab_name: address, tab_named: false, space: "s1", space_name: "one", pane: address, status, since: null, app: "claude-code", title: "", seq: 1, focused: false, ...more });
  const agents = [row("a1", "idle"), row("a2", "working"), row("a3", "idle"), row("a4", "working")];
  const keysNow = () => host.agentOrders.at(-1);
  host.agents = agents;
  const { cx } = await start({}, { tree: coreTree() });
  assert.deepEqual(keysNow(), ["a1", "a2", "a3", "a4"]);
  host.shared["kit.railOrderWant"] = "active";
  await quiet(cx, 400);
  assert.deepEqual(keysNow(), ["a2", "a4", "a1", "a3"], "at the press, not the next poll");
  assert.deepEqual(host.shared["kit.railList"], keysNow(), "the list the rail draws");
  // a3's card is open while it starts working: the rail holds its row, so the keys do too.
  host.shared["kit.railOpen"] = "a3 5";
  await quiet(cx, 400);
  host.agents = agents.map((a) => (a.address === "a3" ? { ...a, status: "working", seq: 2 } : a));
  await quiet(cx, 5000);
  assert.deepEqual(keysNow(), ["a2", "a4", "a1", "a3"]);
  host.shared["kit.railOpen"] = null;
  await quiet(cx, 400);
  assert.deepEqual(keysNow(), ["a2", "a3", "a4", "a1"]);
  host.shared["kit.railOrderWant"] = "spaces";
  await quiet(cx, 400);
  assert.deepEqual(keysNow(), ["a1", "a2", "a3", "a4"]);
});

test("a rail order press that moves no card leaves its reason for the rail, and takes it away again", async () => {
  resetHost();
  const row = (address, status) => ({ address, tab: `tab-${address}`, tab_index: 1, tab_name: address, tab_named: false, space: "s1", space_name: "one", pane: address, status, since: null, app: "claude-code", title: "", seq: 1, focused: false });
  host.agents = [row("a1", "working"), row("a2", "idle")];
  const { cx } = await start({}, { tree: coreTree() });
  const note = () => host.shared["kit.railOrderNote"] ?? null;
  const press = async (want) => { host.shared["kit.railOrderWant"] = want; await quiet(cx, 400); };
  await press("active");
  assert.deepEqual([note().why, note().address], ["top", "a1"]);
  await quiet(cx, 7000);
  assert.equal(note(), null, "it goes by itself");
  const saved = host.writes.filter((p) => p === RAIL_ORDER).length;
  await press("active");
  assert.equal(note().why, "top", "the one in use: the same reason");
  assert.equal(host.writes.filter((p) => p === RAIL_ORDER).length, saved, "and nothing to keep");
  // A press that moves a card says nothing, and takes the last reason away.
  host.agents = [row("a1", "idle"), row("a2", "working")];
  await quiet(cx, 2500);
  await press("spaces");
  assert.equal(note(), null);
  assert.deepEqual(host.shared["kit.railList"], ["a1", "a2"]);
});

test("a saved press holds across a restart until config rail_order is edited; a bad one is named on the strip", async () => {
  resetHost();
  const { cx, view } = await start({}, { tree: coreTree(), files: { [RAIL_ORDER]: JSON.stringify({ order: "active", config: "spaces" }) } });
  assert.equal(host.shared["kit.railOrder"], "active");
  host.files[CONFIG] = '{"rail_order":"spaces"}';
  await quiet(cx, 11_000);
  assert.equal(host.shared["kit.railOrder"], "active", "the same config value: the press stands");
  host.files[CONFIG] = '{"rail_order":"active"}';
  await quiet(cx, 11_000);
  host.shared["kit.railOrderWant"] = "spaces";
  await quiet(cx, 400);
  assert.equal(host.shared["kit.railOrder"], "spaces");
  host.files[CONFIG] = '{"rail_order":"spaces"}';
  await quiet(cx, 11_000);
  assert.equal(host.shared["kit.railOrder"], "spaces", "an edit to the config wins");
  host.files[CONFIG] = '{"rail_order":"urgent"}';
  await quiet(cx, 11_000);
  const n = said(named(strip(view, cx), "config-note"));
  assert.equal(n.text, "⚠ config: check rail_order");
  assert.match(n.tip, /^rail_order: "urgent" isn't spaces or active\n/);
});

test("a rail order press left over from a past session changes nothing at start", async () => {
  resetHost();
  await start({}, { tree: coreTree(), stale: { "kit.railOrderWant": "active" } });
  assert.equal(host.shared["kit.railOrder"], "spaces");
  assert.equal(host.shared["kit.railOrderWant"], null);
});

// config.json's mistakes on the strip (config.js configNote).
const named = (el, id) => { let hit = null; const walk = (e) => { if (!Array.isArray(e?.calls)) return; if (e.calls.some(([k, v]) => k === "id" && v === id)) hit = e; for (const [k, a] of e.calls) if (k === "child" || k === "children") for (const c of Array.isArray(a) ? a : [a]) walk(c); }; walk(el); return hit; };
const said = (el) => ({ text: el.calls.filter(([k]) => k === "child").at(-1)[1], tip: el.calls.find(([k]) => k === "tooltip")[1], ink: el.calls.find(([k]) => k === "text_color")[1] });
const strip = (view, cx, px = 1600) => { view.stripPx = px; return view.render(cx); };
/** exec() that answers the search for the add-ons' lists of keys with `paths`. */
const lists = (...paths) => async (cmd, args) => ({ code: 0, stdout: cmd === "find" && args.includes("config-keys.json") ? paths.map((p) => p + "\n").join("") : "", stderr: "" });

test("a misspelt key is named on the strip, in the foreground colour, with the real key and the file's path", async () => {
  resetHost();
  const { cx, view } = await start({}, { tree: coreTree(), files: { [CONFIG]: '{"rail_ordr":"active","look":{"glas":0.5}}' } });
  const n = said(named(strip(view, cx), "config-note"));
  assert.equal(n.text, "⚠ config: rail_ordr? Try rail_order (+1 more)");
  assert.match(n.tip, /^rail_ordr isn't a setting, so it does nothing\. Did you mean rail_order\?\nlook\.glas isn't .* look\.glass\?\n~\/\.config\/herdr-kit\/config\.json$/);
  assert.equal(n.ink, JSON.parse(host.themeJson).colors?.foreground ?? JSON.parse(host.themeJson).foreground);
  assert.equal(said(named(strip(view, cx, 300), "config-note")).text, "⚠ config", "the narrowest strip");
  assert.equal(said(named(strip(view, cx, 540), "config-note")).text, "⚠ config: rail_ordr? Try rail_order (+1 more)", "glyph buttons, and room for the words");
  host.files[CONFIG] = '{"rail_order":"active"}';
  await quiet(cx, 11_000);
  assert.equal(named(strip(view, cx), "config-note"), null, "fixed: it goes");
});

test("a config.json broken by an edit keeps the last settings and says so; broken from the start it says the defaults", async () => {
  resetHost();
  const { cx, view } = await start({}, { tree: coreTree(), files: { [CONFIG]: '{"rail_order":"active"}' } });
  assert.equal(named(strip(view, cx), "config-note"), null);
  host.files[CONFIG] = '{"rail_order":"active"';
  await quiet(cx, 11_000);
  const n = said(named(strip(view, cx), "config-note"));
  assert.equal(n.text, "⚠ config.json broken, last settings kept");
  assert.match(n.tip, /your last settings are kept[\s\S]*config\.json$/);
  assert.equal(view.cfg.rail_order, "active");
  // A key named before the file broke isn't counted: the words would no longer fit, and nothing about it can be known now.
  host.files[CONFIG] = '{"rail_ordr":"active"}';
  await quiet(cx, 21_000);
  assert.equal(said(named(strip(view, cx), "config-note")).text, "⚠ config: rail_ordr? Try rail_order");
  host.files[CONFIG] = '{"rail_ordr":"active"';
  await quiet(cx, 11_000);
  assert.equal(said(named(strip(view, cx), "config-note")).text, "⚠ config.json broken, last settings kept");
  resetHost();
  const b = await start({}, { tree: coreTree(), files: { [CONFIG]: "{" } });
  assert.equal(said(named(strip(b.view, b.cx), "config-note")).text, "⚠ config.json broken, defaults used");
  host.files[CONFIG] = "{{";
  await quiet(b.cx, 11_000);
  assert.equal(said(named(strip(b.view, b.cx), "config-note")).text, "⚠ config.json broken, defaults used", "there are no last settings to keep");
});

test("a key an add-on or an overlay reads isn't unknown, also when its list is linked after the strip started", async () => {
  resetHost();
  const LIST = "/app/mods/my-addon/config-keys.json";
  // An install puts the mod's link back within one look: nothing is named.
  let looks = 0;
  host.exec = async (cmd, args) => { const r = await lists(...(looks ? [LIST] : []))(cmd, args); if (args?.includes?.("config-keys.json")) looks++; return r; };
  const calm = await start({}, { tree: coreTree(), files: { [CONFIG]: '{"my_folder":"/x"}', [LIST]: '["my_folder"]' } });
  assert.equal(looks, 2);
  assert.deepEqual(calm.view.unknown, []);
  resetHost();
  const { cx, view } = await start({}, { tree: coreTree(), files: { [CONFIG]: '{"my_folder":"/x"}' } });
  assert.match(said(named(strip(view, cx), "config-note")).text, /no setting my_folder/);
  host.files[LIST] = '["my_folder"]';
  host.exec = lists(LIST);
  await quiet(cx, 11_000);
  assert.equal(named(strip(view, cx), "config-note"), null);
  host.files[CONFIG] = '{"my_folder":"/x","my_foldr":"/y"}';
  await quiet(cx, 21_000);
  assert.match(said(named(strip(view, cx), "config-note")).tip, /my_foldr isn't a setting.*Did you mean my_folder\?/);
  host.files[LIST] = "[";
  host.files[CONFIG] = '{"my_folder":"/x"}';
  await quiet(cx, 21_000);
  assert.equal(named(strip(view, cx), "config-note"), null, "a list that can't be read: nothing is called unknown");
});

// The missing-hooks card (hooks-note.js; kit-rail draws it from kit.hooks).
const AWAY_FILE = "/home/test/.config/herdr-kit/hooks-away.json";
const CLAUDE_SETTINGS = "/home/test/.claude/settings.json";
const oldClaude = { address: "t9", status: "idle", since: 1, focused: false, tab: "tab9", tab_name: "x", space: "s1", space_name: "S", pane: "p9", seq: 1, app: "claude-code", title: "x" };
/** Time passes with no timer firing, then a few polls: two minutes of ticks would be thousands. */
const later = async (cx, ms) => { cx.sleep(ms - 6_000); await quiet(cx, 6_000); };
const hooked = async (files = {}, agent = oldClaude, stale = {}) => {
  resetHost();
  host.agents = [agent];
  return start({}, { tree: coreTree(), files, stale });
};

test("missing hooks: nothing in the first two minutes, whatever a past session left, then the strip and the rail say so", async () => {
  const { cx, view } = await hooked({ "/home/test/.config/herdr-kit/update-source": "root=/home/test/code/kit\nscript=/home/test/code/kit/scripts/update.sh\n" }, oldClaude, { "kit.hooks": { folder: "~/old" } });
  assert.equal(host.shared["kit.hooks"], null, "a past session's answer is dropped at the start");
  await later(cx, 100_000);
  assert.equal(host.shared["kit.hooks"], null);
  assert.equal(named(strip(view, cx), "hooks-note"), null);
  await later(cx, 20_000);
  assert.deepEqual(host.shared["kit.hooks"], { folder: "~/code/kit" });
  assert.equal(said(named(strip(view, cx), "hooks-note")).text, "⚠ hooks off");
});

test("missing hooks: the card names the install folder with update checks off too", async () => {
  const { cx } = await hooked({ [CONFIG]: '{"update_check":false}', "/home/test/.config/herdr-kit/update-source": "root=/home/test/code/kit\nscript=/home/test/code/kit/scripts/update.sh\n" });
  await later(cx, 130_000);
  assert.deepEqual(host.shared["kit.hooks"], { folder: "~/code/kit" });
});

test("missing hooks: Not now takes both away, and they stay away after a restart", async () => {
  const { cx, view } = await hooked();
  await later(cx, 130_000);
  assert.ok(host.shared["kit.hooks"]);
  host.shared["kit.hooksAway"] = true; // the card's Not now
  assert.equal(named(strip(view, cx), "hooks-note"), null);
  await quiet(cx, 1_000);
  assert.ok(host.files[AWAY_FILE]);
  const again = await hooked({ [AWAY_FILE]: host.files[AWAY_FILE] });
  await later(again.cx, 130_000);
  assert.equal(host.shared["kit.hooksAway"], true);
  assert.equal(named(strip(again.view, again.cx), "hooks-note"), null);
});

test("missing hooks: no card once they are installed, for another machine's agents, or for another program", async () => {
  const { cx, view } = await hooked({ [CLAUDE_SETTINGS]: '{"hooks":{"Stop":[{"hooks":[{"command":"node /x/claude/name-hook.mjs"}]}]}}' });
  await later(cx, 130_000);
  assert.equal(host.shared["kit.hooks"], null);
  assert.equal(said(named(strip(view, cx), "hooks-note")).text, "⚠ hooks not run yet");
  for (const agent of [{ ...oldClaude, address: "studio/t9" }, { ...oldClaude, app: "codex", program: { key: "codex" } }]) {
    const other = await hooked({}, agent);
    await later(other.cx, 130_000);
    assert.equal(host.shared["kit.hooks"], null);
    assert.equal(named(strip(other.view, other.cx), "hooks-note"), null);
  }
});
