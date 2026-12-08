import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { railRows } = await import("../herdr/mods/kit-rail/here.js");
const { trayLook, withAlpha, TRAY_RADIUS } = await import("../herdr/mods/kit-rail/tray.js");
const { modelChip: drawChip } = await import("../herdr/mods/kit-rail/look.js");
const { modelChip } = await import("../herdr/mods/herdr-signals/models.js");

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
const draw = (a) => { const e = rail().quiet(a, NIGHT, false); e.address = a.address; return e; };

test("one tray per space holds exactly that space's Claudes, in order", () => {
  const r = rail();
  const plan = railRows(agents);
  const trays = plan.rows.map((row) => r.tray(row, agents, "s2", NIGHT, (a) => ({ calls: [["id", `row-${a.address}`]] })));
  assert.equal(trays.length, 2);
  const ids = (t) => calls(t, "children").flat().map((x) => last(x, "id"));
  assert.deepEqual(ids(trays[0]), ["row-a", "row-b"]);
  assert.deepEqual(ids(trays[1]), ["row-c"]);
  assert.equal(last(trays[0], "rounded"), TRAY_RADIUS);
});

test("the current space's tray is marked by the dot and a stronger edge, fill and width", () => {
  const r = rail();
  const [one, two] = railRows(agents).rows.map((row) => r.tray(row, agents, "s2", NIGHT, () => ({ calls: [] })));
  assert.ok(!text(one).includes("●"), "another space has no marker");
  assert.ok(text(two).includes("●"), "the current one keeps its dot, so it never rests on colour");
  assert.ok(last(two, "border") > last(one, "border"));
  assert.equal(last(one, "border_color"), withAlpha(NIGHT.accent, 0.3));
  assert.equal(last(two, "border_color"), withAlpha(NIGHT.accent, 0.8));
  assert.equal(last(one, "bg"), withAlpha(NIGHT.accent, 0.06));
  assert.equal(last(two, "bg"), withAlpha(NIGHT.accent, 0.11));
  // The padding gives the thicker edge back, so rows don't move when the current space changes.
  assert.equal(last(one, "border") + last(one, "p"), last(two, "border") + last(two, "p"));
});

test("tray colours come from the theme's accent: two scenes differ, a day theme uses its light accent", () => {
  assert.notEqual(trayLook(NIGHT, false).edge, trayLook(NIGHT2, false).edge);
  assert.equal(trayLook(NIGHT2, true).accent, "#a98bff");
  assert.equal(trayLook(DAY, false).accent, "#2f6f1d");
  assert.equal(trayLook(DAY, false).edge, "#2f6f1d4d");
  assert.equal(trayLook({ ...NIGHT, accent: undefined }, false).accent, NIGHT.foreground, "no accent falls back to the foreground");
  const r = rail();
  const [row] = railRows(agents).rows;
  const head = (t) => byId(r.tray(row, agents, "s2", t, () => ({ calls: [] })), "space-s1");
  assert.equal(last(head(NIGHT2), "text_color"), "#a98bff");
  assert.equal(last(head(DAY), "text_color"), "#2f6f1d");
});

test("the heading clicks to its space unless it is the current one, with its tooltip and count", () => {
  const r = rail();
  const [one, two] = railRows(agents).rows.map((row) => r.tray(row, agents, "s2", NIGHT, () => ({ calls: [] })));
  const h1 = byId(one, "space-s1");
  const h2 = byId(two, "space-s2");
  assert.equal(last(h1, "tooltip"), "Show S1");
  assert.equal(calls(h1, "on_click").length, 1);
  host.runs.length = 0;
  last(h1, "on_click")();
  assert.deepEqual(host.runs.at(-1), ["space.select", { id: "s1" }]);
  assert.equal(calls(h2, "on_click").length, 0, "the current space doesn't click");
  assert.ok(text(h1).includes("2") || walk(h1).some((x) => calls(x, "child").includes("2")), "the count");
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
  assert.deepEqual(ids, ["tray-s1", "tray-s2"]);
});
