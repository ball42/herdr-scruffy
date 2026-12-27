// Everything the pointer can press on the strip, the tab bar and the status bar, in the jump picker, the scene picker
// and the spaces list has a role and a spoken name that says its state. A new one without them fails here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { pressables, unspoken } from "./support/spoken.js";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const { default: Jump } = await import("../herdr/mods/kit-jump/main.js");
const { default: Spaces } = await import("../herdr/mods/kit-spaces/main.js");
const { default: Tabs } = await import("../herdr/mods/kit-tabs/main.js");
const { default: Scenes } = await import("../herdr/mods/kit-scenes/main.js");
const { SCENES, sceneList } = await import("../herdr/mods/herdr-signals/scenes.js");
const { withLook } = await import("../herdr/mods/herdr-signals/preview-look.js");
globalThis.localStorage ??= { getItem: () => null, setItem() {} };

const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", working: "#aaaa00", accent: "#88aaff", chrome: "#181818", blocked: "#ff8800", done: "#58a6ff" });
const spokenIn = (el, where) => {
  const list = pressables(el);
  assert.ok(list.length > 0, `${where}: something can be pressed`);
  assert.deepEqual(unspoken(list), [], `${where}: no role or no spoken name`);
  return Object.fromEntries(list.map((p) => [p.id, p]));
};

function strip() {
  resetHost();
  host.layout = { id: "root", children: [] };
  host.themeJson = THEME;
  host.props = {};
  const v = new Signals();
  const log = console.log;
  console.log = () => {};
  try { v.init({}, fakeCx()); } finally { console.log = log; }
  return v;
}
const agent = (address, kind, o = {}) => ({ address, name: address, status: kind ?? "working", app: "claude", attention: { kind, since: Date.now() - 9e5, pulse: false }, runs: [], asks: [], ...o });
const BUSY = [agent("t1", "blocked", { ask: "Go?", card: "decide" }), agent("t2", "done", { ask_text: "Ship?", card: "ask" }), agent("t3", "done", { pr: { state: "OPEN", review: "APPROVED", checks: "pass" } }), agent("t4", null)];

test("the strip: each count, line and button says what it is and its state, at every width", () => {
  const v = strip();
  for (const px of [2400, 700, 300]) for (const on of [true, false]) {
    Object.assign(host.shared, { "kit.view": on ? "grid" : "focus", "kit.share": on, "kit.focus": on ? { since: Date.now() - 6e5 } : null });
    Object.assign(v, { stripPx: px, model: { agents: on ? BUSY : [] }, digest: on ? { count: 2, minutes: "23m", until: Date.now() + 1e6 } : null });
    v.updates.found = on ? { version: "v9.9.9" } : null;
    v.stripButtons = () => [{ id: "x", glyph: "◔", label: "Rounds", tip: "Rounds", ...(on ? { alert: "✋ 2" } : {}) }, { id: "y", glyph: "✦", label: "Notes", tip: "Notes", ...(on ? { alert: "3 late" } : {}) }];
    const at = `${px}px, ${on ? "busy" : "quiet"}`;
    const got = spokenIn(v.render(fakeCx()), at);
    const says = (id, name) => assert.equal(got[id]?.name, name, `${at}: ${id}`);
    if (on) {
      says("strip-blocked", "1 agent needs you, waiting for 15m");
      says("strip-asks", "2 agents have an ask for you");
      says("strip-done", "1 agent finished");
      says("strip-ready", "1 agent ready to merge");
      says("focus-digest", "2 agents finished while you focused, 23m");
      says("strip-update", "Update v9.9.9, a newer version is ready");
      says("view-switch", "Leave the grid for the focus view");
    } else if (got["view-switch"]) says("view-switch", "Show the grid");
    says("focus-toggle", on ? "Focus mode, on for 10m" : "Focus mode, off");
    if (on || got["share-toggle"]) says("share-toggle", on ? "Share mode, on: names are hidden" : "Share mode, off");
    says("addon-x", on ? "Rounds, 2 need you" : "Rounds");
    says("addon-y", on ? "Notes, 3 late" : "Notes");
    assert.match(got["scene-open"].name, /^(Scene: |Pick a scene)/);
  }
});

const cxOf = () => Object.assign(fakeCx(), { stop_propagation() {} });
const row = (address, name, status, extra = {}) => ({ address, name, space: "s1", space_name: "Site", status, settled: false, ...extra });
const root = (el, name) => el.calls.find(([k]) => k === name)?.[1];
const drawn = (el, id) => { for (const [, ...a] of el.calls) for (const x of a.flat()) if (Array.isArray(x?.calls)) { if (root(x, "id") === id) return x; const hit = drawn(x, id); if (hit) return hit; } return null; };

test("the jump picker: a named list whose rows say name, state and space, and which one is selected", async () => {
  resetHost();
  host.themeJson = THEME;
  const id = (n) => `00000000-0000-4000-8000-00000000000${n}`;
  host.props = { overlay: "ov1", past: { past_sessions_command: ["tool", "recent"], past_page_command: ["tool", "page", "{id}"] } };
  host.shared["herdr-kit"] = { agents: [row("t1", "alpha", "blocked"), row("t2", "bravo", "working"), row("t3", "carol", "done", { settled: true })] };
  const session = (n, title, extra) => ({ title, project: "site", project_path: "/code/site", session_id: id(n), resume: `cd /code/site && claude --resume ${id(n)}`, turns: 41, last_at: "2026-01-01T15:00:01Z", fleet: false, transcript: true, ...extra });
  host.exec = async () => ({ code: 0, stdout: JSON.stringify({ sessions: [session(1, "Login page"), session(2, "Old login", { transcript: false })] }), stderr: "" });
  const cx = cxOf();
  const v = new Jump();
  v.init({}, cx);
  cx.settle();
  for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r));
  const total = v.shown().rows.length;
  assert.equal(total, 5);
  for (let n = 0; n < total; n++) {
    const el = v.render(cx);
    const got = Object.values(spokenIn(el, `row ${n}`));
    assert.deepEqual([root(el, "role"), root(el, "accessibility_label")], ["dialog", "Jump to an agent"]);
    const list = drawn(el, "kit-jump-scroll");
    assert.deepEqual([root(list, "role"), root(list, "accessibility_label")], ["list_box", "Agents and past sessions"]);
    assert.ok(got.every((p) => p.role === "list_box_option"));
    assert.deepEqual(got.map((p) => p.selected), got.map((_, i) => i === n), "one row is selected");
    assert.deepEqual(got.map((p) => p.active), got.map((_, i) => i === n), "and it is the one read out");
    if (n === 0) assert.deepEqual(got.slice(0, 3).map((p) => p.name), ["alpha, waiting, Site", "bravo, working, Site", "carol, settled, Site"]);
    if (n === 3) assert.match(got[3].name, /^Login page, past session, resume, site, .+, 41 turns, enter reopens it in the right folder$/);
    if (n === 4) assert.match(got[4].name, /^Old login, past session, saved, site, .+, too old to resume, enter opens the transcript$/);
    v.key({ keystroke: "down" }, cx);
  }
});

test("the jump picker without past sessions names its list for what it holds", () => {
  resetHost();
  host.themeJson = THEME;
  host.props = {};
  host.shared["herdr-kit"] = { agents: [row("t1", "alpha", "idle")] };
  const cx = cxOf();
  const v = new Jump();
  v.init({}, cx);
  assert.equal(root(drawn(v.render(cx), "kit-jump-scroll"), "accessibility_label"), "Agents");
});

test("the jump picker says what is typed, and that nothing matches, which is then what is read out", () => {
  const typed = (v, cx, text) => { for (const c of text) v.key({ keystroke: c, key_char: c }, cx); return v.render(cx); };
  const says = (el, id) => { const x = drawn(el, id); return x && [root(x, "role"), root(x, "accessibility_label"), x.calls.some(([k]) => k === "aria_active_descendant")]; };
  const open = (agents, past) => {
    resetHost();
    host.themeJson = THEME;
    host.props = past ? { overlay: "ov1", past } : {};
    host.shared["herdr-kit"] = { agents };
    const cx = cxOf();
    const v = new Jump();
    v.init({}, cx);
    return [v, cx];
  };
  const [v, cx] = open([row("t1", "alpha", "idle")]);
  let el = v.render(cx);
  assert.deepEqual(says(el, "jump-query"), ["search_input", "Nothing typed: start typing a name", false]);
  assert.equal(says(el, "jump-note"), null);
  el = typed(v, cx, "al");
  assert.deepEqual(says(el, "jump-query"), ["search_input", "Typed: al", false]);
  assert.equal(says(el, "jump-note"), null);
  el = typed(v, cx, "zz");
  assert.deepEqual(says(el, "jump-query"), ["search_input", "Typed: alzz", false]);
  assert.deepEqual(says(el, "jump-note"), ["status", "no agent matches", true]);
  const [none, ncx] = open([]);
  assert.deepEqual(says(none.render(ncx), "jump-note"), ["status", "no agents yet", true]);
  const [past, pcx] = open([row("t1", "alpha", "idle")], { past_sessions_command: ["tool", "recent"] });
  past.listing = null;
  assert.deepEqual(says(past.render(pcx), "jump-query"), ["search_input", "Nothing typed: start typing a name, open or past", false]);
  assert.deepEqual(says(past.render(pcx), "jump-note"), ["status", "no past sessions", false], "a row is still there to read");
  assert.deepEqual(says(typed(past, pcx, "zz"), "jump-note"), ["status", "no past session matches", true]);
});

const tab = (id, o = {}) => ({ id, name: id, active: false, status: null, ...o });
function tabBar({ share = false, shown = null, platform = "macos", tabs, kit = {}, agents = [] } = {}) {
  resetHost();
  host.themeJson = THEME;
  host.props = {};
  host.window = { platform, titlebar: "none", fullscreen: false, buttons: platform !== "macos", maximized: false };
  host.layout = { id: "root", children: [{ id: "panel", hidden: shown === null, children: [{ id: "panel-body", active: shown ?? "files", children: [] }] }] };
  host.spaces = [{ id: "s1", active: true, name: "Site", tabs }];
  Object.assign(host.shared, { "kit.share": share, "herdr-kit": { agents, tabs: kit } });
  const v = new Tabs();
  const cx = cxOf();
  v.init({}, cx);
  return { v, cx, draw: () => v.render(cx) };
}
const claude = (address, on, o = {}) => ({ address, name: address, tab: on, space: "s1", space_name: "Site", ...o });
const SIX = {
  tabs: [tab("a", { active: true, status: "blocked" }), tab("b", { status: "done" }), tab("c", { status: "working", zoomed: true }), tab("d", { status: "done" }), tab("e", { status: "working" }), tab("f")],
  kit: { a: { name: "zqalpha", kind: "blocked" }, b: { name: "zqbravo", kind: "done" }, c: { name: "zqcarol", kind: null }, d: { name: "zqdelta", kind: "done", snoozed: true }, e: { name: "zqecho", kind: "blocked", away: true } },
  agents: [claude("zqalpha", "a"), claude("zqbravo", "b"), claude("zqcarol", "c"), claude("zqdelta", "d"), claude("zqecho", "e")],
};

test("the tab bar: each tab says its name and state, its ✕ and each button what it does", () => {
  const u = tabBar(SIX);
  const el = u.draw();
  const got = spokenIn(el, "names shown");
  const list = drawn(el, "tab-scroll");
  assert.deepEqual([root(list, "role"), root(list, "accessibility_label")], ["tab_list", "Tabs"]);
  const tabs = "abcdef".split("").map((id) => got[`tab-${id}`]);
  assert.deepEqual(tabs.map((p) => p.name), ["zqalpha, needs you, current tab", "zqbravo, done", "zqcarol, working, zoomed", "zqdelta, done, snoozed", "zqecho, offline", "f"]);
  assert.ok(tabs.every((p) => p.role === "tab"));
  assert.deepEqual(tabs.map((p) => p.selected), [true, false, false, false, false, false]);
  assert.deepEqual(tabs.map((p) => p.el.calls.find(([k]) => k === "set_position")?.slice(1)), [1, 2, 3, 4, 5, 6].map((n) => [n, 6]));
  assert.ok(tabs.every((p) => !p.el.calls.some(([k]) => k === "tab_index")), "a Tab stop would take the keyboard from the terminal");
  assert.deepEqual(["close-a", "tab-new", "panel-files", "panel-changes"].map((id) => [got[id].role, got[id].name]), [
    ["button", "Close zqalpha"], ["button", "New tab, agent or space"], ["button", "Files panel, closed"], ["button", "Changes panel, closed"],
  ]);
  assert.equal(spokenIn(tabBar({ ...SIX, shown: "files" }).draw(), "Files open")["panel-files"].name, "Files panel, open");
});

test("the tab bar while sharing: a spoken name is the placeholder on screen", () => {
  const got = spokenIn(tabBar({ ...SIX, share: true }).draw(), "sharing");
  assert.deepEqual(Object.values(got).filter((p) => /zq/.test(p.name)).map((p) => p.id), []);
  assert.equal(got["tab-a"].name, "Agent 1, needs you, current tab");
  assert.equal(got["tab-f"].name, "Tab 6");
  assert.equal(got["close-a"].name, "Close Agent 1");
  assert.equal(got["panel-files"].name, "Files panel, closed while you share");
});

test("the tab bar's window buttons, where Herdr draws them", () => {
  const u = tabBar({ ...SIX, platform: "windows" });
  const names = () => { const g = spokenIn(u.draw(), "windows"); return ["minimize", "maximize", "close-window"].map((id) => g[id].name); };
  assert.deepEqual(names(), ["Minimize the window", "Maximize the window", "Close the window"]);
  host.window.maximized = true;
  assert.equal(names()[1], "Restore the window");
});

test("the status bar's commands button says what it opens", () => {
  const u = tabBar(SIX);
  host.props = { status: true };
  assert.deepEqual(Object.values(spokenIn(u.draw(), "status bar")).map((p) => [p.id, p.name]), [["palette", "Commands: open the command palette"]]);
});

test("the scene picker: each scene, look and setting, with one scene selected and read out", () => {
  resetHost();
  host.themeJson = THEME;
  host.props = { overlay: "ov1" };
  Object.assign(host.shared, { "kit.scenes": withLook(sceneList(SCENES), {}), "kit.scene": "endor", "kit.appearance": "system", "kit.rotate": { choice: "off", minutes: 0 } });
  const cx = cxOf();
  const v = new Scenes();
  v.init({}, cx);
  const got = spokenIn(v.render(cx), "on the shown scene");
  assert.equal(got["scene-endor"].name, "Endor, shown now, night pictures");
  assert.deepEqual([got["look-night"].name, got["look-day"].name], ["Night pictures, selected", "Day pictures"]);
  v.key({ keystroke: "down" }, cx);
  v.look(true, cx);
  const moved = Object.values(spokenIn(v.render(cx), "moved, by day"));
  assert.deepEqual(moved.filter((p) => p.active).map((p) => [p.name, p.selected]), [["Hoth, day pictures", true]]);
  v.find("zzz", cx);
  const el = v.render(cx);
  spokenIn(el, "nothing found");
  const none = drawn(el, "scene-none");
  assert.deepEqual([root(none, "role"), root(none, "accessibility_label"), none.calls.some(([k]) => k === "aria_active_descendant")], ["status", "No scene matches “zzz”", true]);
  assert.deepEqual(host.sets.filter(([k]) => /Want$/.test(k)), [], "nothing was applied");
});

function sidebar(width, remote = true) {
  resetHost();
  host.themeJson = THEME;
  host.props = {};
  host.layout = { id: "root", children: [{ id: "sidebar", size: { px: width } }] };
  const space = (id, name, o = {}) => ({ id, name, status: null, active: false, tabs: [], folder: `/w/${id}`, ...o });
  host.spaces = [space("a", "alpha", { active: true, status: "blocked" }), space("b", "bravo", { status: "idle" }), space("n", "none"), ...(remote ? [space("f", "fox", { machine: "studio", status: "done" }), space("g", "golf", { machine: "far", status: "working" })] : [])];
  const v = new Spaces();
  v.init({}, cxOf());
  for (const s of host.spaces) v.git[JSON.stringify([s.machine ?? null, s.folder])] = null;
  if (!remote) return v;
  v.machines = [
    { name: "studio", state: "connected", keeps_running_after_logout: false }, { name: "attic", state: "asleep" }, { name: "cloud", state: "needs_login" },
    { name: "rebuilt", state: "unreachable", why: 'a different core answers there ("x")' }, { name: "empty", state: "connected" }, { name: "far", state: "unreachable" },
  ];
  host.shared["kit.machinesDown"] = [{ machine: "far", when: "3:40p", why: "no route" }];
  v.folded.add("empty");
  return v;
}

test("the spaces list: every space, machine and button says what it is and its state, wide and narrow", () => {
  for (const width of [420, 60]) {
    const v = sidebar(width);
    const got = spokenIn(v.render(cxOf()), `${width}px`);
    const says = (id, name) => assert.equal(got[id]?.name, name, `${width}px: ${id}`);
    says("space-a", "alpha, needs you, current space");
    says("space-b", "bravo, idle");
    says("space-n", "none, no agents");
    says("space-f", "fox, done, on studio");
    says("space-g", "golf, can't reach far");
    says("space-new", "New space");
    says("machine-local", "This computer, connected, list open");
    says("machine-studio", "studio, connected, list open");
    says("machine-attic", "attic, asleep, list open");
    says("machine-empty", "empty, connected, list folded");
    says("machine-far", "far, can't reach it since 3:40p, list open");
    says("machine-cloud", `cloud, needs a login, ${width === 60 ? "opens the machine settings" : "list open"}`);
    says("machine-logout-studio", "Agents on studio stop when you disconnect: see the fix");
    says("machine-new-attic", "New space on attic");
    if (width === 60) continue;
    says("machine-add-studio", "New space on studio");
    says("machine-connect-rebuilt", "Connect to the new rebuilt");
    says("machine-login-copy-cloud", "Copy the login command for cloud");
    v.copiedLogin = "hc machine login cloud";
    v.reconnecting = { rebuilt: { machine: { name: "rebuilt", state: "unreachable" }, busy: true } };
    const later = spokenIn(v.render(cxOf()), "after a copy");
    assert.equal(later["machine-login-copy-cloud"].name, "Copied the login command for cloud");
    assert.equal(later["machine-connect-rebuilt"].name, "Connecting to the new rebuilt");
  }
});

test("a space's row answers a press that isn't the pointer's, and a pointer's once", () => {
  const v = sidebar(420, false);
  const { el } = pressables(v.render(cxOf())).find((p) => p.id === "space-b");
  const on = (name, button) => el.calls.find(([k, a]) => k === name && (button === undefined || a === button))?.at(-1);
  on("on_click")({}, cxOf());
  assert.deepEqual(host.runs, [["space.select", { id: "b" }]]);
  host.runs.length = 0;
  on("on_mouse_down", "left")({}, cxOf());
  on("on_mouse_move")({}, cxOf());
  on("on_mouse_up", "left")({}, cxOf());
  on("on_click")({}, cxOf());
  assert.deepEqual(host.runs, [["space.select", { id: "b" }]]);
});
