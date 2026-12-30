// Scruffy's choices in Herdr's Settings, Look: what the layout declares, that every default is today's look, that a
// rebuild and both views keep them, and the ways back when the rail or the strip is put away.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NEEDS_ONLY_PX, RAIL_BUTTON, layoutChoices, railShown, withOptions } from "../herdr/mods/herdr-signals/options.js";
import { applyPlan, dress } from "../herdr/mods/herdr-signals/dress.js";
import { gridLayout } from "../herdr/mods/herdr-signals/grid.js";
import { setLayoutOption } from "../herdr/mods/herdr-signals/appearance.js";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MAIN = join(ROOT, "tests/fixtures/herdr-0.1.15-main.json");
const shipped = () => JSON.parse(readFileSync(join(ROOT, "herdr/layouts/scruffy.json"), "utf8"));
const node = (t, id) => (t.id === id ? t : (t.children ?? []).map((c) => node(c, id)).find(Boolean) ?? null);
const spec = { cols: 1, tiles: [{ address: "t1", attention: {} }], chips: [], cards: [], light: false, scene: "hoth" };

test("the layout declares pane gaps, pane corners, the rail and the strip, each choice with a word", () => {
  const o = shipped().options;
  assert.deepEqual(Object.keys(o), ["pane_gaps", "pane_corners", "rail", "strip"]);
  for (const [key, c] of Object.entries(o)) {
    assert.match(key, /^[a-z_][a-z0-9_]*$/);
    assert.equal(c.kind, "choice", "Herdr draws a switch as a colour and a side: a choice says its state in words");
    assert.ok(c.label && c.description);
    assert.ok(c.choices.length >= 2 && c.choices.length <= 6);
    assert.ok(c.choices.every((x) => x.value && x.label));
    assert.ok(c.choices.some((x) => x.value === c.default));
  }
});

test("a default changes nothing, and its value is what the layout already has", () => {
  const t = shipped();
  for (const c of Object.values(t.options)) assert.equal(c.set?.[c.default], undefined);
  const pane = node(t, "main").content.pane;
  assert.equal(String(pane.gap), t.options.pane_gaps.default);
  assert.equal(pane.radius, 10);
  assert.ok(!node(t, "rail").hidden);
});

test("each other choice patches fields of nodes the tree has", () => {
  const t = shipped();
  const o = t.options;
  assert.deepEqual(o.pane_gaps.set, Object.fromEntries([["off", 0], ["4", 4], ["12", 12]].map(([v, gap]) => [v, { main: { content: { pane: { gap } } } }])));
  assert.deepEqual(o.pane_corners.set, { slight: { main: { content: { pane: { radius: 4 } } } }, square: { main: { content: { pane: { radius: 0 } } } } });
  assert.deepEqual(o.rail.set, { hide: { rail: { hidden: true } } });
  // Never hidden: a hidden block doesn't start its mod, and the strip's runs the rest of the kit.
  assert.deepEqual(o.strip.set, { needs: { signals: { size: { px: NEEDS_ONLY_PX } } } });
  for (const c of Object.values(o)) for (const patch of Object.values(c.set)) for (const id of Object.keys(patch)) assert.ok(node(t, id), id);
});

test("the grid lists the same choices and patches no node it lacks", () => {
  const grid = dress(gridLayout(shipped(), spec), { scene: "hoth" });
  assert.equal(node(grid, "main"), null);
  assert.deepEqual(Object.keys(grid.options), Object.keys(shipped().options));
  assert.equal(grid.options.pane_gaps.set, undefined);
  assert.equal(grid.options.pane_corners.set, undefined);
  assert.deepEqual(grid.options.rail.set, shipped().options.rail.set);
  assert.deepEqual(dress(shipped(), { scene: "hoth" }).options, shipped().options, "and focus has them all back");
});

test("a tab block with no pane look of its own gets no patch", () => {
  const o = withOptions({ id: "root", type: "row", children: [{ id: "main", type: "block", content: { tab: "active" } }] }).options;
  assert.equal(o.pane_gaps.set, undefined);
  assert.equal(o.pane_corners.set, undefined);
});

test("a choice for a node the tree has in no view isn't listed", () => {
  assert.deepEqual(Object.keys(withOptions({ id: "root", type: "row", children: [{ id: "signals", type: "block" }] }).options), ["pane_gaps", "pane_corners", "strip"]);
});

test("a layout that lacks the choices is written once, and the way Herdr hands them back is no change", () => {
  const want = dress(shipped(), { scene: "hoth" });
  const old = JSON.parse(JSON.stringify(want));
  delete old.options;
  assert.equal(applyPlan(old, want), want);
  const back = JSON.parse(JSON.stringify(want));
  for (const c of Object.values(back.options)) c.set = null;
  assert.equal(applyPlan(back, want), null);
});

test("a rebuild declares them again and writes nothing where Herdr keeps what was chosen", () => {
  const dir = mkdtempSync(join(tmpdir(), "options-"));
  try {
    const settings = '{"layouts":{"scruffy":{"pane_gaps":"12"}}}';
    writeFileSync(join(dir, "settings.json"), settings);
    const build = () => { execFileSync(process.execPath, [join(ROOT, "scripts/make-layout.js"), MAIN, dir], { stdio: "pipe" }); return JSON.parse(readFileSync(join(dir, "scruffy.json"), "utf8")); };
    const first = build();
    assert.deepEqual(first.options, shipped().options);
    assert.deepEqual(build(), first);
    assert.equal(readFileSync(join(dir, "settings.json"), "utf8"), settings);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("setLayoutOption changes one choice of one layout and nothing else", () => {
  const set = (text, value = "hide") => setLayoutOption(text, "scruffy", "rail", value);
  assert.deepEqual(JSON.parse(set(null).text), { layouts: { scruffy: { rail: "hide" } } });
  const had = { zoom: 1.2, layouts: { main: { pane_gaps: "4" }, scruffy: { pane_gaps: "12", rail: "show" } } };
  assert.deepEqual(JSON.parse(set(JSON.stringify(had)).text), { ...had, layouts: { ...had.layouts, scruffy: { pane_gaps: "12", rail: "hide" } } });
  assert.equal(set('{"layouts":{"scruffy":{"rail":"hide"}}}').text, null, "already so");
  for (const bad of ["{nope", '{"layouts":[]}', '{"layouts":{"scruffy":3}}']) {
    const r = set(bad);
    assert.equal(r.text, null, bad);
    assert.ok(r.problem, bad);
  }
});

test("the rail is shown unless the choice or Herdr's own click hides it", () => {
  const t = shipped();
  assert.equal(railShown(t, {}), true);
  assert.equal(railShown(t, { rail: "hide" }), false);
  node(t, "rail").hidden = true;
  assert.equal(railShown(t, { rail: "show" }), false);
  assert.equal(railShown({ id: "root" }, {}), true, "no rail to miss");
  assert.deepEqual(layoutChoices(null), { panes: "cards", rail: "show", strip: "full" });
});

// The running strip.
const SETTINGS = "/app/settings.json";
const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });
const agent = (address, status, extra = {}) => ({ address, status, since: 1, focused: false, tab: "tab-" + address, tab_name: "x", space: "s1", space_name: "S", pane: "p-" + address, seq: 1, app: "claude-code", title: address, ...extra });
const walk = (n, f) => { if (Array.isArray(n)) n.forEach((x) => walk(x, f)); else if (Array.isArray(n?.calls)) { f(n); n.calls.forEach(([, ...a]) => walk(a, f)); } };
const by = (root, id) => { let hit = null; walk(root, (n) => { if (n.calls.some(([o, a]) => o === "id" && a === id)) hit ??= n; }); return hit; };
const words = (root) => { const out = []; walk(root, (n) => n.calls.forEach(([, a]) => { if (typeof a === "string") out.push(a); })); return out; };
const call = (n, name) => n.calls.find(([o]) => o === name)?.[1];

async function start({ chosen = {}, agents = [], files = {} } = {}) {
  resetHost();
  host.themeJson = readFileSync(join(ROOT, "herdr/themes/hoth-night.json"), "utf8");
  host.agents = agents;
  host.layout = shipped();
  host.layouts = ["scruffy"];
  host.shared.layout = "scruffy";
  host.layoutOptions = chosen;
  host.files = { [SETTINGS]: JSON.stringify({ layouts: { scruffy: chosen } }), "/app/layouts/scruffy.json": JSON.stringify(host.layout), ...files };
  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  const view = new Signals();
  const log = console.log;
  console.log = () => {};
  try { view.init({}, cx); await cx.settle(); await cx.advance(3_000); } finally { console.log = log; }
  const press = async (id) => { by(view.render(cx), id).calls.find(([o]) => o === "on_click")[1]({}, cx); await cx.settle(); };
  const saved = () => JSON.parse(host.files[SETTINGS]).layouts?.scruffy;
  return { cx, view, press, saved };
}

test("the rail key hides it and brings it back, keeping every other choice", async () => {
  const { cx, view, saved } = await start({ chosen: { pane_gaps: "12" } });
  view.command("rail", cx); await cx.settle();
  assert.deepEqual(saved(), { pane_gaps: "12", rail: "hide" });
  host.layoutOptions = saved();
  view.command("rail", cx); await cx.settle();
  assert.deepEqual(saved(), { pane_gaps: "12", rail: "show" });
});

test("a rail hidden by Herdr's own command comes back on the key too", async () => {
  const { cx, view, saved } = await start();
  node(host.layout, "rail").hidden = true;
  view.command("rail", cx); await cx.settle();
  assert.equal(saved().rail, "show");
  assert.ok(host.runs.some(([a, args]) => a === "layout.show" && args.id === "rail"));
});

test("cmd-shift-r with the rail shown goes to the rail as before, and saves nothing", async () => {
  const { cx, view, saved } = await start();
  view.command("reach", cx); await cx.settle();
  await cx.advance(1_000);
  assert.ok(host.runs.some(([a]) => a === "kit-rail.reach"));
  assert.deepEqual(saved(), {});
  assert.equal(host.shared["kit.railReach"] ?? null, null);
});

test("cmd-shift-r with the rail hidden shows it, and asks it to take the keyboard only once it is on screen", async () => {
  const { cx, view, saved } = await start({ chosen: { rail: "hide" } });
  view.command("reach", cx); await cx.settle();
  assert.equal(saved().rail, "show");
  await cx.advance(400);
  assert.equal(host.shared["kit.railReach"] ?? null, null, "Herdr hasn't shown it yet");
  host.layoutOptions = saved();
  await cx.advance(400);
  assert.equal(typeof host.shared["kit.railReach"]?.at, "number");
  assert.ok(!host.runs.some(([a]) => a === "kit-rail.reach"), "a rail that starts now can't hear a command");
});

test("cmd-shift-r brings back a rail hidden by a choice and by Herdr's own command at once, in one press", async () => {
  const { cx, view, saved } = await start({ chosen: { rail: "hide" } });
  node(host.layout, "rail").hidden = true;
  host.onRun = (a) => { if (a !== "layout.show") return; if (host.layoutOptions.rail === "hide") throw new Error("a choice holds it"); node(host.layout, "rail").hidden = false; };
  view.command("reach", cx); await cx.settle();
  host.layoutOptions = saved();
  await cx.advance(600);
  assert.equal(node(host.layout, "rail").hidden, false);
  assert.equal(typeof host.shared["kit.railReach"]?.at, "number");
});

test("a rail that never comes isn't given the keyboard later, when it is shown some other way", async () => {
  const { cx, view } = await start({ chosen: { rail: "hide" } });
  view.command("reach", cx); await cx.settle();
  await cx.advance(10_000);
  host.layoutOptions = {};
  await cx.advance(1_000);
  assert.equal(host.shared["kit.railReach"] ?? null, null);
});

test("while the rail is hidden the strip has a button for it and still counts who needs you", async () => {
  const shown = await start({ agents: [agent("t1", "blocked")] });
  assert.equal(by(shown.view.render(shown.cx), "show-rail"), null);
  const { cx, view, press, saved } = await start({ chosen: { rail: "hide" }, agents: [agent("t1", "blocked")] });
  const root = view.render(cx);
  assert.ok(by(root, "strip-blocked"));
  const b = by(root, "show-rail");
  assert.equal(call(b, "role"), "button");
  assert.equal(call(b, "accessibility_label"), "Show the agent rail");
  assert.ok(words(b).some((w) => w.includes(RAIL_BUTTON.label) || w === RAIL_BUTTON.short));
  await press("show-rail");
  assert.equal(saved().rail, "show");
});

test("the strip cut to needs-you draws the count and its way back, and nothing else", async () => {
  const { cx, view, press, saved } = await start({ chosen: { strip: "needs" }, agents: [agent("t1", "blocked"), agent("t2", "done")] });
  const root = view.render(cx);
  assert.ok(words(by(root, "strip-blocked")).includes("✋ 1"));
  for (const id of ["strip-done", "scene-open", "view-switch", "focus-toggle", "share-toggle"]) assert.equal(by(root, id), null, id);
  assert.equal(call(by(root, "strip-full"), "accessibility_label"), "Show the whole status strip");
  await press("strip-full");
  assert.equal(saved().strip, "full");
});

test("with the rail and the strip both put away, a waiting agent is still counted and a problem still marked", async () => {
  const { cx, view } = await start({ chosen: { strip: "needs", rail: "hide" }, agents: [agent("t1", "blocked")] });
  view.problem = "herdr-signals: layout failed (boom)";
  const root = view.render(cx);
  assert.ok(by(root, "strip-blocked"));
  const mark = by(root, "strip-problem");
  assert.ok(words(mark).includes("⚠"));
  assert.match(call(mark, "tooltip"), /boom/);
});

test("the cut strip counts a waiting agent an add-on groups, and a click goes to it before a finished one", async () => {
  const { cx, view, press } = await start({
    chosen: { strip: "needs", rail: "hide" }, agents: [agent("t1", "done"), agent("t2", "blocked")],
    files: { "/home/test/.config/herdr-kit/config.json": '{"addons":["my-addon"]}' },
  });
  host.shared["kit.addon.grouped"] = { at: host.now + 60_000, items: { t2: "batch-4" } };
  await cx.advance(3_000);
  assert.equal(host.shared["herdr-kit"].agents.find((a) => a.address === "t2").group, "batch-4");
  assert.ok(words(by(view.render(cx), "strip-blocked")).includes("✋ 1"));
  await press("strip-blocked");
  assert.deepEqual(host.runs.at(-1), ["agent.focus", { terminal: "t2" }]);
});

test("the cut strip fits its block: two-digit count, warning and button", () => {
  const px = 16 + (Math.ceil("✋ 12".length * 7.4) + 8) + (Math.ceil(7.4) + 8) + (Math.ceil(7.4) + 10) + 2 * 6;
  assert.ok(px <= NEEDS_ONLY_PX, String(px));
});

test("a choice that can't be saved is said on the strip", async () => {
  const { cx, view } = await start({ files: { [SETTINGS]: "{nope" } });
  view.command("rail", cx); await cx.settle();
  assert.equal(host.files[SETTINGS], "{nope");
  assert.ok(words(view.render(cx)).some((w) => /settings\.json isn't valid JSON|not saved/.test(w)));
});

test("a rail put away with a card open lets the card's hold go", async () => {
  const { cx } = await start({ chosen: { rail: "hide" } });
  host.shared["kit.railOpen"] = "t1 5";
  await cx.advance(400);
  assert.equal(host.shared["kit.railOpen"], null);
});
