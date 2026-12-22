import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { railRows, scrollStep } = await import("../herdr/mods/kit-rail/here.js");
const { arrowAction } = await import("../herdr/mods/kit-rail/arrow.js");
const { chipSize, ICON_ROOM } = await import("../herdr/mods/kit-rail/fit.js");
const { trayLook, withAlpha, headingInk, contrastOf, over, toward, LOOSE_HEAD_AFTER_TRAY, LOOSE_HEAD_PT, ROW_GAP, TRAY_GAP, TRAY_H_PAD, TRAY_RADIUS } = await import("../herdr/mods/kit-rail/tray.js");
const { modelChip: drawChip } = await import("../herdr/mods/kit-rail/look.js");
const { modelChip } = await import("../herdr/mods/herdr-signals/models.js");
const { railList } = await import("../herdr/mods/herdr-signals/rail-order.js");

const NIGHT = { foreground: "#e6edf3", muted: "#aaa", dim: "#888", chrome: "#111", raised: "#222", hover: "#333", border: "#444", selected: "#555", background: "#000", accent: "#8fbf6a" };
const NIGHT2 = { ...NIGHT, accent: "#a98bff" };
const DAY = { ...NIGHT, background: "#ffffff", foreground: "#1f2328", accent: "#2f6f1d" };

const agent = (address, space, name = address) => ({
  address, name, space, space_name: space.toUpperCase(), status: "idle", tool: null, ctx_left: 80,
  attention: { kind: null }, card: null, ask: null, ask_text: null, hint: null, pr: null, runs: [], snoozed: null, model: null,
});

function rail() {
  resetHost();
  host.themeJson = JSON.stringify({ colors: {} });
  const r = new Rail();
  r.init({}, { ...fakeCx(), focus_handle: () => ({ focus() {} }) });
  return r;
}

const calls = (el, k) => el.calls.filter((c) => c[0] === k).map((c) => c[1]);
const last = (el, k) => calls(el, k).at(-1);
/** Every element reachable through child and children calls, in order. */
function walk(el, out = []) {
  out.push(el);
  for (const [k, ...a] of el.calls ?? []) {
    if (k === "child") { if (a[0]?.calls) walk(a[0], out); }
    else if (k === "children" && Array.isArray(a[0])) a[0].forEach((x) => x?.calls && walk(x, out));
  }
  return out;
}
const text = (el) => walk(el).flatMap((x) => calls(x, "child").filter((c) => typeof c === "string"));
const byId = (el, id) => walk(el).find((x) => last(x, "id") === id);

const agents = [agent("a", "s1"), agent("b", "s1"), agent("c", "s2")];
const mark = (a) => ({ calls: [["id", `row-${a.address}`]] });
const rowsOf = (r, list, cur, t, draw = mark) => railRows(list).rows.map((row) => r.trayRow(row, list, cur, t, draw));
const chromeOf = (el, address) => byId(el, `tray-${address}`);

test("one tray per space holds exactly that space's Claudes, in order, each its own row", () => {
  const r = rail();
  const plan = railRows(agents);
  assert.deepEqual(plan.rows.map((x) => x.tray.pos), ["first", "last", "only"]);
  assert.deepEqual(plan.rowOf, { a: 0, b: 1, c: 2 });
  const rows = rowsOf(r, agents, "s2", NIGHT);
  const inner = (el, addr) => calls(chromeOf(el, addr), "child").filter((c) => last(c, "id")?.startsWith("row-")).map((c) => last(c, "id"));
  assert.deepEqual(inner(rows[0], "a"), ["row-a"]);
  assert.deepEqual(inner(rows[1], "b"), ["row-b"]);
  assert.deepEqual(inner(rows[2], "c"), ["row-c"]);
  const heads = rows.map((el, i) => byId(el, `space-${agents[i].space}`));
  assert.ok(heads[0] && !heads[1] && heads[2], "the heading rides on a tray's first row only");
});

test("a tray reads as one box: side edges on every row, top and bottom only at its ends, no gap inside", () => {
  const r = rail();
  const six = Array.from({ length: 6 }, (_, i) => agent(`t${i + 1}`, "s1"));
  const rows = rowsOf(r, six, "s1", NIGHT);
  const chrome = rows.map((el, i) => chromeOf(el, `t${i + 1}`));
  chrome.forEach((c) => { assert.ok(last(c, "border_l") > 0 && last(c, "border_r") > 0); assert.equal(last(c, "bg"), over("#000000", NIGHT.accent, 0.11), "solid, so no picture shows through"); });
  assert.ok(last(chrome[0], "border_t") > 0 && last(chrome[0], "rounded_t") === TRAY_RADIUS);
  assert.ok(last(chrome[5], "border_b") > 0 && last(chrome[5], "rounded_b") === TRAY_RADIUS);
  for (const c of chrome.slice(1, 5)) assert.ok(!calls(c, "border_t").length && !calls(c, "border_b").length && !calls(c, "rounded_t").length && !calls(c, "rounded_b").length);
  assert.ok(!calls(chrome[0], "border_b").length && !calls(chrome[5], "border_t").length);
  // Only the last row's spacer opens the gap to the next tray; the others touch.
  assert.equal(last(rows[5], "pb"), TRAY_GAP);
  for (const el of rows.slice(0, 5)) assert.ok(!calls(el, "pb").length && !calls(el, "mb").length);
});

test("rowOf gives each Claude its own row, and focusing the 5th of a 6-Claude tray scrolls to the 5th", () => {
  const six = Array.from({ length: 6 }, (_, i) => agent(`t${i + 1}`, "s1"));
  const { rowOf, rows } = railRows(six, { bar: true });
  assert.deepEqual(Object.values(rowOf), [1, 2, 3, 4, 5, 6]);
  assert.equal(rows.length, 7);
  assert.deepEqual(scrollStep("t4", "t5", rowOf.t5), { index: 5, prev: "t5" });
  assert.equal(rowOf.t5 - rowOf.t4, 1, "moving inside the tray moves the scroll target");
  assert.equal(arrowAction("scroll-switch", rowOf.t5).scroll, 5);
});

test("the current space's tray is marked by the dot and a stronger edge, fill and width", () => {
  const r = rail();
  const rows = rowsOf(r, agents, "s2", NIGHT);
  const one = chromeOf(rows[0], "a");
  const two = chromeOf(rows[2], "c");
  assert.ok(!text(one).includes("●") && !walk(one).some((x) => calls(x, "child").includes("●")), "another space has no marker");
  assert.ok(walk(two).some((x) => calls(x, "child").includes("●")), "the current one keeps its dot, so it never rests on colour");
  assert.ok(last(two, "border_l") > last(one, "border_l"));
  assert.equal(last(one, "border_color"), withAlpha(NIGHT.accent, 0.3));
  assert.equal(last(two, "border_color"), withAlpha(NIGHT.accent, 0.8));
  assert.equal(last(one, "bg"), over("#000000", NIGHT.accent, 0.06));
  assert.equal(last(two, "bg"), over("#000000", NIGHT.accent, 0.11));
  // The padding gives the thicker edge back, so rows don't move when the current space changes.
  assert.equal(last(one, "border_l") + last(one, "px"), last(two, "border_l") + last(two, "px"));
});

test("tray colours come from the theme's accent: two scenes differ, a day theme uses its light accent", () => {
  assert.notEqual(trayLook(NIGHT, false).edge, trayLook(NIGHT2, false).edge);
  assert.equal(trayLook(NIGHT2, true).accent, "#a98bff");
  assert.equal(trayLook(DAY, false).accent, "#2f6f1d");
  assert.equal(trayLook(DAY, false).edge, "#2f6f1d4d");
  assert.equal(trayLook({ ...NIGHT, accent: undefined }, false).accent, NIGHT.foreground, "no accent falls back to the foreground");
  const r = rail();
  const head = (t) => byId(rowsOf(r, agents, "s2", t)[0], "space-s1");
  assert.equal(last(head(NIGHT2), "text_color"), headingInk(NIGHT2, false));
  assert.equal(last(head(DAY), "text_color"), headingInk(DAY, false));
  assert.equal(headingInk(NIGHT2, false), "#a98bff", "an accent that already reads is kept");
});

test("headingInk keeps at least 4.5:1 on its own fill in every theme, at both fills", () => {
  const dir = new URL("../herdr/themes/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  assert.ok(files.length >= 30);
  let nudged = 0;
  for (const f of files) {
    const j = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    // The rail paints t.chrome: the theme's own when it has one, and a stand-in a little toward the foreground (a worse case) too.
    const base = { background: j.background, foreground: j.foreground, accent: j.colors.accent };
    const odd = { ...base, chrome: toward(j.background, j.foreground, 0.06) };
    for (const t of [{ ...base, ...(j.chrome ? { chrome: j.chrome } : {}) }, odd]) {
      for (const [current, p] of [[false, 0.06], [true, 0.11]]) {
        const ink = headingInk(t, current);
        const fill = over(t.chrome ?? t.background, t.accent, p);
        assert.ok(contrastOf(ink, fill) >= 4.5, `${f} ${current ? "current" : "other"}: ${contrastOf(ink, fill).toFixed(2)}`);
        if (ink !== t.accent) nudged++;
      }
    }
  }
  assert.ok(nudged > 0, "some accents needed the nudge");
  for (const f of ["endor-day", "github-light-colorblind", "hoth-day", "kessel-day", "naboo-day", "scarif-day"]) {
    const j = JSON.parse(readFileSync(new URL(`${f}.json`, dir), "utf8"));
    const t = { background: j.background, foreground: j.foreground, accent: j.colors.accent };
    assert.ok(headingInk(t, false) !== t.accent || headingInk(t, true) !== t.accent, `${f} is nudged at one of its fills`);
  }
});

test("tray.js's contrast agrees with colour.js", async () => {
  const { contrast } = await import("../herdr/mods/herdr-signals/colour.js");
  const { mix } = await import("../herdr/mods/herdr-signals/colour.js");
  for (const [x, y] of [["#2f6f1d", "#ffffff"], ["#8fbf6a", "#0d1117"], ["#a98bff", "#1b1030"]]) assert.ok(Math.abs(contrast(x, y) - contrastOf(x, y)) < 0.01);
  for (const [x, y, k] of [["#2f6f1d", "#ffffff", 0.3], ["#8fbf6a", "#0d1117", 0.05], ["#a98bff", "#1b1030", 1], ["#123456", "#fedcba", 0.5]]) assert.equal(toward(x, y, k), mix(x, y, k), `mix ${x} ${y} ${k}`);
  assert.equal(headingInk({ background: "#ffffff", chrome: "#000000", foreground: "#ffffff", accent: "#2f6f1d" }, false), headingInk({ background: "#000000", foreground: "#ffffff", accent: "#2f6f1d" }, false), "chrome wins over background");
  assert.equal(headingInk({ background: "#ffffff", chrome: "nope", foreground: "#1f2328", accent: "#2f6f1d" }, false), headingInk({ background: "#ffffff", foreground: "#1f2328", accent: "#2f6f1d" }, false), "a bad chrome falls back to the background");
});

test("the heading clicks to its space unless it is the current one, with its tooltip and count", () => {
  const r = rail();
  const rows = rowsOf(r, agents, "s2", NIGHT);
  const h1 = byId(rows[0], "space-s1");
  const h2 = byId(rows[2], "space-s2");
  assert.equal(last(h1, "tooltip"), "Show S1");
  assert.equal(calls(h1, "on_click").length, 1);
  host.runs.length = 0;
  last(h1, "on_click")();
  assert.deepEqual(host.runs.at(-1), ["space.select", { id: "s1" }]);
  assert.equal(calls(h2, "on_click").length, 0, "the current space doesn't click");
  assert.ok(walk(h1).some((x) => calls(x, "child").includes("2")), "the count");
});

test("the loose-rows heading sits 19 px below whatever is above it", () => {
  assert.equal(LOOSE_HEAD_PT + ROW_GAP, 19, "after the bar or the empty line, which end in a 5 px gap");
  assert.equal(LOOSE_HEAD_AFTER_TRAY + TRAY_GAP, 19, "after a tray, whose last row ends in the 14 px spacer");
  const r = rail();
  host.themeJson = JSON.stringify({ colors: NIGHT });
  const pt = (list) => {
    host.shared["herdr-kit"] = { agents: list, current_space: "s2", rows: [{ id: "x", text: "loose" }] };
    const root = r.render({ ...fakeCx(), focus_handle: () => ({ focus() {} }) });
    return walk(root).filter((x) => calls(x, "pt").length && text(x).includes("No agent on these")).at(-1);
  };
  assert.equal(last(pt(agents), "pt"), LOOSE_HEAD_AFTER_TRAY);
  assert.equal(last(pt([]), "pt"), LOOSE_HEAD_PT);
});

test("chipSize counts the tray's padding and the icon, at each threshold", () => {
  // name 10 chars: 70 px; FIXED 80. Full needs 75 of room, short 48.
  assert.equal(chipSize(225, 10), "full");
  assert.equal(chipSize(224, 10), "short");
  assert.equal(chipSize(225 + TRAY_H_PAD, 10, { pad: TRAY_H_PAD }), "full");
  assert.equal(chipSize(224 + TRAY_H_PAD, 10, { pad: TRAY_H_PAD }), "short");
  assert.equal(chipSize(225 + ICON_ROOM, 10, { icon: true }), "full");
  assert.equal(chipSize(224 + ICON_ROOM, 10, { icon: true }), "short");
  assert.equal(chipSize(198, 10), "short");
  assert.equal(chipSize(197, 10), "letter");
  assert.equal(chipSize(198 + TRAY_H_PAD + ICON_ROOM, 10, { pad: TRAY_H_PAD, icon: true }), "short");
  assert.equal(chipSize(197 + TRAY_H_PAD + ICON_ROOM, 10, { pad: TRAY_H_PAD, icon: true }), "letter");
  assert.equal(TRAY_H_PAD, 14);
  assert.equal(chipSize(0, 10, { pad: 14, icon: true }), "full", "no width yet");
});

test("an Antigravity pane's chip carries its program icon, and its model when known", () => {
  const prog = { key: "antigravity", icon: "icons/antigravity.png", tint: false };
  const none = modelChip(null, "antigravity", prog);
  assert.equal(none.label, "Antigravity");
  assert.deepEqual(none.icon, { path: "icons/antigravity.png", tint: false });
  const known = modelChip({ app: "antigravity", id: "gemini-3-pro", name: "Gemini 3 Pro" }, "antigravity", prog);
  assert.equal(known.label, "Gemini 3 Pro");
  assert.ok(known.icon);
  assert.equal(modelChip(null, "claude-code", { key: "claude", icon: "icons/c.svg", tint: true }).icon, undefined, "other programs are unchanged");
  const t = NIGHT;
  const draws = (m, size) => drawChip(m, t, size);
  const el = draws(none, "full");
  const pics = (e) => walk(e).filter((x) => x !== e && calls(x, "flex_none").length && (calls(x, "size").length || calls(x, "w").length));
  assert.ok(pics(el).some((x) => last(x, "w") === 11 && last(x, "h") === 11), "the untinted icon is an image, 11 px");
  assert.ok(walk(el).some((x) => calls(x, "child").includes("Antigravity")));
  const tinted = draws(modelChip(null, "antigravity", { ...prog, tint: true }), "short");
  assert.ok(pics(tinted).some((x) => last(x, "size") === 11 && last(x, "text_color")), "a tinted icon is an svg in the chip's ink");
  assert.ok(!walk(draws(none, "letter")).some((x) => calls(x, "child").includes("A")), "the narrowest size is the icon alone");
  assert.ok(pics(draws(none, "letter")).length, "and it still shows the icon");
});

test("render draws one tray per space around the Claudes, with the loose rows outside", () => {
  const r = rail();
  host.themeJson = JSON.stringify({ colors: NIGHT });
  host.shared["herdr-kit"] = { agents, current_space: "s2", rows: [{ id: "x", text: "loose" }] };
  const root = r.render({ ...fakeCx(), focus_handle: () => ({ focus() {} }) });
  const ids = walk(root).map((x) => last(x, "id")).filter((i) => typeof i === "string" && i.startsWith("tray-"));
  assert.deepEqual(ids, ["tray-a", "tray-b", "tray-c"]);
  const heads = walk(root).map((x) => last(x, "id")).filter((i) => typeof i === "string" && i.startsWith("space-"));
  assert.deepEqual(heads, ["space-s1", "space-s2"], "one heading per space");
});

test("kit.railOpen is up while a card is open, for herdr-signals to hold a rotation", async () => {
  const r = rail();
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {} }) };
  assert.equal(host.shared["kit.railOpen"] ?? null, null);
  r.answer.expand(agents[0], cx);
  assert.ok(host.shared["kit.railOpen"]);
  r.answer.collapse(cx, false);
  assert.equal(host.shared["kit.railOpen"], null);
  r.answer.expand(agents[0], cx);
  await r.close();
  assert.equal(host.shared["kit.railOpen"], null, "the rail went away with a card open");
  host.shared["kit.railOpen"] = "stale";
  r.init({}, cx);
  assert.equal(host.shared["kit.railOpen"], null);
});

test("a strip or chip-row copy of the rail leaves an open card's flag alone", () => {
  const r = rail();
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {} }) };
  r.answer.expand(agents[0], cx);
  const flag = host.shared["kit.railOpen"];
  assert.ok(flag);
  for (const p of [{ strip: true }, { compact: true }]) {
    host.props = p;
    new Rail().init({}, cx);
    assert.equal(host.shared["kit.railOpen"], flag, JSON.stringify(p));
  }
  host.props = {};
});

test("share mode closing an open card doesn't write a shared key while drawing", async () => {
  const r = rail();
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {} }) };
  host.shared["herdr-kit"] = { agents, current_space: "s1" };
  r.answer.expand(agents[0], cx);
  host.shared["kit.share"] = true;
  const n = host.sets.length;
  r.render(cx);
  assert.equal(r.answer.open, null);
  assert.deepEqual(host.sets.slice(n).filter(([k]) => k === "kit.railOpen"), []);
  await cx.advance(1);
  assert.equal(host.shared["kit.railOpen"], null);
});

test("an add-on's top row is a button above the trays that presses its id; grouped Claudes are off the rail", () => {
  const r = rail();
  host.themeJson = JSON.stringify({ colors: NIGHT });
  const grouped = { ...agent("g", "s1"), status: "working", group: "batch-4" };
  const waiting = { ...agent("w", "s1"), status: "blocked", group: "batch-4", attention: { kind: "blocked", since: 1 } };
  const top = { id: "batch", text: "Batch 4 · 2 of 6 done", sub: "3 working", side: "1h 5m", press: "batch:4", top: true };
  host.shared["herdr-kit"] = { agents: [...agents, grouped, waiting], current_space: "s2", rows: [{ id: "x", text: "loose" }, top] };
  host.shared["kit.railList"] = railList([...agents, grouped, waiting], "spaces", null, null).list; // as herdr-signals does
  const draw = () => r.render({ ...fakeCx(), focus_handle: () => ({ focus() {} }) });
  const root = draw();
  const ids = walk(root).map((x) => last(x, "id")).filter((i) => /^(top|tray|loose)-/.test(i ?? ""));
  assert.deepEqual(ids, ["top-batch", "top-head-batch", "tray-a", "tray-b", "tray-c", "tray-w", "loose-x"]);
  const el = byId(root, "top-batch");
  for (const w of ["Batch 4 · 2 of 6 done", "3 working", "1h 5m"]) assert.ok(text(el).includes(w), w);
  const button = byId(el, "top-head-batch");
  assert.equal(last(button, "role"), "button");
  assert.equal(last(button, "accessibility_label"), "Batch 4 · 2 of 6 done, 3 working, 1h 5m");
  assert.equal(last(button, "tab_index"), 0);
  last(button, "on_click")(null, {});
  assert.equal(host.shared["kit.addon.press"].id, "batch:4");
  // Every Claude grouped and none waiting: the rail doesn't claim there are none.
  host.shared["herdr-kit"] = { agents: [grouped], current_space: "s2", rows: [top] };
  host.shared["kit.railList"] = [];
  assert.ok(text(draw()).includes("No other agents"));
});

test("a loose row with a press presses it, and never opens a link", () => {
  const r = rail();
  const el = r.looseRow({ id: "x", text: "t", press: "go:x", url: "https://example.com" }, NIGHT);
  const opened = [];
  last(el, "on_click")(null, { open_url: (u) => opened.push(u) });
  assert.equal(host.shared["kit.addon.press"].id, "go:x");
  assert.deepEqual(opened, []);
});
