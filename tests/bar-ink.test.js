// Every word on the tab bar, the sidebar's spaces list and the status bar reads 4.5:1 on what is behind it, in
// every scene, night and day, plain and with the pointer on it. Those bars are a see-through tint over the
// scene's picture (herdr-signals/glass.js), and a picture can be any colour, so it is drawn as black and as white.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { last, over, words } from "./support/ink.js";
import { contrast } from "../herdr/mods/herdr-signals/colour.js";
import { GLASS, glassTint } from "../herdr/mods/herdr-signals/glass.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";
import { usageView } from "../herdr/mods/herdr-signals/usage.js";
import { barTheme, tintOf } from "../herdr/mods/herdr-signals/bars.js";

const { default: Tabs } = await import("../herdr/mods/kit-tabs/main.js");
const { default: Spaces } = await import("../herdr/mods/kit-spaces/main.js");
const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const looks = await Promise.all(["kit-tabs", "kit-spaces"].map((m) => import(`../herdr/mods/${m}/look.js`)));

const PANELS = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));
globalThis.localStorage ??= { getItem: () => null, setItem() {} };

/** The scene's theme as theme() gives it: the panels, with the colours its file names. */
function themeOf(scene, file) {
  const { ansi, colors } = JSON.parse(readFileSync(new URL(`../herdr/themes/${SCENES[scene].theme[file === "day" ? "light" : "dark"]}.json`, import.meta.url), "utf8"));
  return { border: "#808080", ...Object.fromEntries(ansi.map((c, i) => [`ansi${i}`, c])), ...colors, ...PANELS[`${scene}-${file}`] };
}

/** Calls fn(theme, scene, name, layout, behind) per scene and mode: solid bars, then the default glass over a black and a white picture. `behind` gives what is behind a bar. */
function eachBar(fn) {
  let n = 0;
  for (const scene of Object.keys(SCENES)) for (const file of ["night", "day"]) {
    const t = themeOf(scene, file);
    const nodes = (tint) => ({ id: "root", children: [{ id: "sidebar", size: { px: 260 }, background: tint("sidebar") }, { id: "work", children: [{ id: "tabs", background: tint("tabs") }, { id: "status", background: tint("status") }] }] });
    fn(t, scene, `${scene}-${file}, solid`, nodes(() => "chrome"), () => t.chrome);
    const tint = (id) => glassTint(scene, file === "day", GLASS, id);
    for (const picture of ["#000000", "#ffffff"]) fn({ ...t, chrome: "#00000000" }, scene, `${scene}-${file} over ${picture}`, nodes(tint), (id) => over(tint(id), picture));
    n++;
  }
  assert.equal(n, 36);
}

const cxOf = () => ({ ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }) });
/** A mark alone (✋, ✓, ■): no letter or digit, in the scene's own state colour. */
const isMark = (w) => looks.some((l) => [l.ORANGE, l.BLUE].includes(w.ink)) && !/[\p{L}\p{N}]/u.test(w.text);
const unread = (drawn) => drawn.filter((w) => !isMark(w) && w.ratio < 4.5).map((w) => `"${w.text}" ${w.shown} on ${w.bg} ${w.ratio.toFixed(2)}:1`);
/** Every word of `el` reads on `bg`, and `want` are all among them. */
function reads(el, bg, t, where, want) {
  const under = { bg, ink: t.foreground, opacity: 1 };
  const drawn = words(el, under);
  for (const w of want) assert.ok(drawn.some((d) => d.text.includes(w)), `${where}: "${w}" is drawn, in ${drawn.map((d) => d.text).join(" | ")}`);
  assert.deepEqual([...unread(drawn), ...unread(words(el, { ...under, hovered: true }))], [], where);
}
function stage(t, scene, layout) {
  resetHost();
  host.themeJson = JSON.stringify(t);
  host.shared["kit.scene"] = scene;
  host.layout = layout;
  host.props = {};
}

test("the tab bar: every tab, its zz and the panel buttons", () => {
  eachBar((t, scene, where, layout, behind) => {
    stage(t, scene, layout);
    const tab = (id, name, o = {}) => ({ id, name, status: null, active: false, ...o });
    host.spaces = [{ id: "s", active: true, tabs: [tab("a", "alpha", { active: true }), tab("b", "bravo"), tab("c", "carol", { status: "blocked" }), tab("d", "delta", { status: "done" }), tab("e", "echo", { status: "blocked" })] }];
    host.shared["herdr-kit"] = { tabs: { e: { snoozed: true, kind: "blocked" } }, agents: [] };
    const v = new Tabs();
    v.init({}, cxOf());
    v.flares.lit.c = true; // carol's tab at its flare's strongest
    reads(v.render(cxOf()), behind("tabs"), t, where, ["alpha", "bravo", "carol", "delta", "zz", "+", "Files", "Changes"]);
  });
});

test("the counts of tabs out of view, and their list", () => {
  eachBar((t, scene, where, layout, behind) => {
    stage(t, scene, layout);
    const tab = (id, name, o = {}) => ({ id, name, status: null, active: false, ...o });
    host.spaces = [{ id: "s", active: true, tabs: [tab("a", "alpha", { status: "blocked" }), tab("b", "bravo", { active: true }), tab("c", "carol"), tab("d", "delta", { status: "done" }), tab("e", "echo", { status: "blocked" })] }];
    host.shared["herdr-kit"] = { tabs: { e: { snoozed: true, kind: "blocked" } }, agents: [] };
    const v = new Tabs();
    v.init({}, cxOf());
    v.off = { left: ["a"], right: ["c", "d", "e"] };
    reads(v.render(cxOf()), behind("tabs"), t, where, ["‹ 1", "1 needs you", "3 ›"]);
    host.props = { overlay: "ov1", hidden: ["a", "d", "e"] };
    const list = new Tabs();
    list.init({}, cxOf());
    reads(list.render(cxOf()), t.popover ?? t.background, t, `${where}, the list`, ["alpha", "needs you", "✓", "done", "zz", "snoozed"]);
  });
});

test("the status bar at the bottom left, sharing or not", () => {
  eachBar((t, scene, where, layout, behind) => {
    for (const share of [false, true]) {
      stage(t, scene, layout);
      host.props = { status: true };
      host.shared["kit.share"] = share;
      host.spaces = [{ id: "s", active: true, machine: "studio", branch: "feat/long", tabs: [] }];
      host.agents = [{ status: "blocked" }, { status: "done" }];
      const v = new Tabs();
      v.init({}, cxOf());
      reads(v.render(cxOf()), behind("status"), t, where, [share ? "Another computer" : "studio", share ? "branch hidden" : "feat/long", "2 agents", "1 needs you", "commands"]);
    }
  });
});

const GIT = { name: "repo", branch: "feat/long", ahead: 3, behind: 2, repo: "r", linked: false, top: "/w", common: "/w/.git" };
function sidebar(t, scene, layout, width) {
  stage(t, scene, layout);
  layout.children[0].size.px = width;
  const space = (id, name, o = {}) => ({ id, name, status: null, active: false, tabs: [], folder: `/w/${id}`, ...o });
  host.spaces = [
    space("a", "alpha", { active: true }), space("b", "bravo", { status: "idle" }), space("c", "carol", { status: "blocked" }), space("d", "delta", { status: "done" }),
    space("e", "echo", { status: "working" }), space("f", "fox", { machine: "studio" }), space("g", "golf", { status: "idle" }),
  ];
  host.shared["space.colors"] = Object.fromEntries(host.spaces.map((s, i) => [s.id, `ansi${(i % 6) + 1}`]));
  host.shared["kit.strain"] = [{ text: "swap 98% full" }, { machine: "studio", text: "load 40" }];
  const v = new Spaces();
  v.init({}, cxOf());
  for (const s of host.spaces) v.git[JSON.stringify([s.machine ?? null, s.folder])] = { ...GIT, repo: s.id };
  v.turns = { "-w-c": [Date.now() / 1000] };
  v.machines = [
    { name: "studio", state: "connected", keeps_running_after_logout: false }, { name: "attic", state: "asleep" }, { name: "cloud", state: "needs_login" },
    { name: "rebuilt", state: "unreachable", why: 'a different core answers there ("x")' }, { name: "empty", state: "connected" },
  ];
  v.reconnecting = { broken: { machine: { name: "broken", state: "asleep" }, error: "Couldn't connect." } };
  host.machines = [{ name: "empty", layout: "loading" }];
  return v;
}

test("the sidebar's spaces list: names, branches, counts, headers and notes", () => {
  eachBar((t, scene, where, layout, behind) => {
    const v = sidebar(t, scene, layout, 420);
    reads(v.render(cxOf()), behind("sidebar"), t, where, ["Spaces", "alpha", "bravo", "feat/long", "↑3", "↓2", "quiet today", "This computer", "studio", "asleep", "needs a login", "hc machine login", "Copy", "Connect", "Couldn't connect.", "Loading…", "New space there", "⚠ swap 98% full"]);
  });
});

test("the sidebar's top row and foot on the newer layout, sharing or not, and Search over its list", () => {
  eachBar((t, scene, where, layout, behind) => {
    for (const share of [false, true]) for (const [part, platform] of [["top", "linux"], ["foot", "macos"], ["spaces", "macos"]]) {
      stage(t, scene, layout);
      layout.children[0].size.px = 260;
      host.props = { part };
      host.window = { platform };
      host.keys = [{ section: "global", keys: "cmd-shift-p", action: "app.palette" }];
      host.shared["kit.share"] = share;
      host.spaces = [{ id: "a", name: "alpha", active: true, machine: "studio", tabs: [], folder: "/w/a" }];
      host.updates = { app: { ready: "0.1.22" }, mode: "auto" };
      const v = new Spaces();
      v.init({}, cxOf());
      const want = { top: ["Search or run"], foot: [share ? "Another computer" : "studio"], spaces: ["Search or run", "⇧⌘P", "Spaces"] };
      reads(v.render(cxOf()), behind("sidebar"), t, `${where}, ${part}`, want[part]);
    }
  });
});

test("a sidebar row while it is dragged: an outline marks it, and its words read as they did", () => {
  const find = (el, id) => { for (const [, ...a] of el?.calls ?? []) for (const x of a.flat()) if (Array.isArray(x?.calls)) { if (last(x, "id") === id) return x; const hit = find(x, id); if (hit) return hit; } return null; };
  eachBar((t, scene, where, layout, behind) => {
    // The current row, a quiet one, and one of each state; the pointer is over another row.
    for (const id of ["a", "b", "c", "d", "e"]) {
      const v = sidebar(t, scene, layout, 420);
      const still = find(v.render(cxOf()), `space-${id}`);
      assert.equal(find(still, "space-dragged"), null, `${where}: ${id} at rest has no outline`);
      v.pressed = id;
      v.over = id === "a" ? "b" : "a";
      const el = v.render(cxOf());
      reads(el, behind("sidebar"), t, `${where}, ${id} dragged`, ["alpha", "bravo"]);
      const row = find(el, `space-${id}`);
      const mark = find(row, "space-dragged");
      assert.ok(mark, `${where}: ${id} is marked`);
      assert.ok(mark.calls.some(([k]) => k === "border_dashed"), "a dashed line, not a colour alone");
      assert.ok(contrast(last(mark, "border_color"), behind("sidebar")) >= 4.5, where);
      assert.equal(last(row, "opacity"), undefined);
    }
  });
});

test("the narrow sidebar: every space's letter reads, a quiet one's too", () => {
  eachBar((t, scene, where, layout, behind) => {
    const v = sidebar(t, scene, layout, 60);
    reads(v.render(cxOf()), behind("sidebar"), t, where, ["A", "B", "C", "D", "E", "F", "G"]);
  });
});

async function strip() {
  resetHost();
  host.layout = { id: "root", children: [] };
  host.themeJson = JSON.stringify(themeOf("naboo", "night"));
  const v = new Signals();
  const log = console.log;
  console.log = () => {};
  try { v.init({}, cxOf()); } finally { console.log = log; }
  return v;
}

test("the status bar: every count, note, meter and button, at each width", async () => {
  const v = await strip();
  const now = Date.now();
  const at = now / 1000;
  const agent = (address, kind, o = {}) => ({ address, name: address, status: kind ?? "working", app: "claude", attention: { kind, since: now - 9e5, pulse: false }, runs: [], asks: [], ...o });
  const agents = [agent("t1", "blocked", { ask: "Go?", card: "decide" }), agent("t2", "done", { ask_text: "Ship?", card: "ask" }), agent("t3", "done", { pr: { state: "OPEN", ready: true } }), agent("t4", null, { app: "codex", session: "s4" })];
  const limits = (used, old = 0) => usageView({ at: at - old, five: { used, resets: at + 9000 }, week: { used: used + 1, resets: at + 90000 } }, null, now);
  eachBar((t, scene, where, layout, behind) => {
    const tones = SCENES[scene].needs;
    for (const [px, used, old] of [[2400, 96, 0], [1600, 96, 0], [1600, 12, 1200], [700, 40, 0], [300, 96, 0]]) for (const on of [true, false]) {
      stage(t, scene, layout);
      host.focused = { terminal: "t4" };
      host.shared["kit.tones"] = { scene, dark: { orange: tones.dark, blue: "#58a6ff" }, light: { orange: tones.light, blue: "#0969da" } };
      host.shared["kit.share"] = on;
      host.shared["kit.focus"] = on ? { since: now - 6e5 } : null;
      host.shared["kit.codexTelemetry"] = { at: now, sessions: { t4: { session: "s4", id: "gpt-6.2-sol", ctxLeft: on ? 9 : 83, limits: { at, limits: [{ minutes: 300, used, resets: at + 600 }] } } } };
      Object.assign(v, { stripPx: px, cfg: { ...v.cfg, usage_meter: true }, usage: limits(used, old), model: { agents: on ? agents : [] }, digest: on ? { count: 2, minutes: "23m", until: now + 1e6 } : null, hooks: "off", unknown: [{ key: "rail_ordr", near: "rail_order" }], layoutNote: on ? "layout out of date" : null, problem: on ? "herdr-signals: layout failed" : null });
      v.agy = { ...v.agy, present: true, reading: null, failed: false };
      v.stripButtons = () => [{ id: "x", glyph: "◔", label: "Rounds", tip: "Rounds", alert: "2 late" }];
      reads(v.render(cxOf()), behind("status"), t, `${where} at ${px}px, ${on ? "busy" : "quiet"}`, on ? ["✋ 1"] : px === 1600 ? ["◎ focus", "⚠ config: rail_ordr? Try rail_order", "⚠ hooks off", "Claude", "Rounds", "Antigravity"] : []);
    }
  });
});

test("the update button is a filled chip while an update waits: it reads 4.5:1, and its shape stands out from the bar", async () => {
  const v = await strip();
  const find = (el, id) => (Array.isArray(el) ? el.map((x) => find(x, id)).find(Boolean) : !Array.isArray(el?.calls) ? null : last(el, "id") === id ? el : el.calls.flatMap(([, ...x]) => x).map((x) => find(x, id)).find(Boolean)) ?? null;
  eachBar((t, scene, where, layout, behind) => {
    for (const [px, text] of [[2400, "↑ update v0.1.115"], [300, "↑ update"]]) {
      stage(t, scene, layout);
      Object.assign(v, { stripPx: px, usage: null, model: { agents: [] }, digest: null, hooks: null, unknown: [], layoutNote: null, problem: null });
      v.stripButtons = () => [{ id: "x", glyph: "◔", label: "Rounds", tip: "Rounds" }];
      v.updates.found = { version: "v0.1.115", count: 2 };
      const drawn = v.render(cxOf());
      const chip = find(drawn, "strip-update");
      for (const hovered of [false, true]) {
        const [w] = words(chip, { bg: behind("status"), ink: t.foreground, opacity: 1, hovered });
        assert.equal(w.text, text);
        assert.equal(w.bg, t.accent, `${where}: filled in the theme's accent`);
        assert.ok(w.ratio >= 4.5, `${where}: ${w.shown} on ${w.bg} is ${w.ratio.toFixed(2)}:1`);
      }
      // More than a colour: a shape none of the strip's other words has, seen on the bar, in heavier letters.
      assert.ok(chip.calls.some(([k]) => k === "font_semibold"), where);
      assert.equal(last(find(drawn, "addon-x"), "bg"), undefined);
      const edge = contrast(t.accent, behind("status"));
      assert.ok(edge >= 2.8, `${where}: the chip is ${edge.toFixed(2)}:1 on the bar`);
      v.updates.found = null;
      const none = v.render(cxOf());
      assert.equal(find(none, "strip-update"), null, "no update waiting: no chip");
      assert.ok(!words(none, { bg: behind("status"), ink: t.foreground, opacity: 1 }).some((w) => w.bg === t.accent), `${where}: nothing else is filled`);
    }
  });
});

test("the bars keep their glass: a picture still shows through, and quiet words stay quieter than names", () => {
  eachBar((t, scene, where, layout, behind) => {
    if (t.chrome !== "#00000000") return;
    for (const id of ["sidebar", "tabs", "status"]) {
      const tint = tintOf(layout, id);
      const alpha = parseInt(tint.slice(7), 16) / 255;
      assert.ok(alpha <= 0.9, `${where}: ${id} is ${alpha.toFixed(2)} solid`);
      const inked = barTheme(t, tint);
      for (const k of ["muted", "dim"]) assert.ok(contrast(inked[k], behind(id)) < contrast(t.foreground, behind(id)), `${where}: ${id} ${k} ${inked[k]}`);
      const kit = barTheme(t, tint, { needs: where.includes("day") ? "#0969da" : "#58a6ff" }).needsInk;
      assert.ok(parseInt(kit.slice(5), 16) - parseInt(kit.slice(1, 3), 16) > 20, `${where}: done keeps its blue, ${kit}`);
    }
  });
});

test("a thinner glass of your own: words go as far as the text colour, never past it; one that reads already is left alone", () => {
  const t = { ...themeOf("endor", "night"), chrome: "#00000000" };
  assert.equal(barTheme(t, glassTint("endor", false, 0.3, "tabs")).muted, t.foreground);
  assert.equal(barTheme({ ...t, chrome: "#101010", muted: "#a0a0a0" }, "chrome").muted, "#a0a0a0");
  assert.equal(tintOf(null, "tabs"), null);
  assert.equal(barTheme({}, null).muted, undefined);
});
