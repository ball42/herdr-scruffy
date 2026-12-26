// The slim lines a top row carries, one per agent the add-on groups: what the contract keeps, and what the rail draws and opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { MAX_LINES, MAX_ROWS, readAddon } from "../herdr/mods/herdr-signals/addons.js";
import { railList } from "../herdr/mods/herdr-signals/rail-order.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { ageText, linesFor, tabClick } = await import("../herdr/mods/kit-rail/lines.js");
const { maskModel } = await import("../herdr/mods/kit-rail/look.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const MIN = 60_000;
const T = 1_000_000_000;
const R = (rows) => readAddon({ rows: { at: 1, items: rows } }).rows;
const line = (address, more = {}) => ({ address, text: `Name ${address}`, sub: "site", since: T - 41 * MIN, ...more });
const top = (lines) => ({ id: "batch", text: "Batch 4 · 2 of 6 done", sub: "3 working", side: "1h 5m", press: "batch:4", top: true, ...(lines ? { lines } : {}) });
const agent = (address, over = {}) => ({
  address, name: `real-${address}`, space: "s1", space_name: "S", status: "working", tool: null, ctx_left: 80,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], snoozed: null, model: null, group: "b", ...over,
});

/** Every element under `el`, itself first. */
function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const call = (el, name) => el?.calls.filter(([k]) => k === name).at(-1)?.[1];
const words = (el) => walk(el).flatMap((e) => e.calls.filter(([k, v]) => k === "child" && typeof v === "string").map(([, v]) => v));
const byId = (el, id) => walk(el).find((e) => call(e, "id") === id);
const idsOf = (el, re) => walk(el).map((e) => call(e, "id")).filter((i) => re.test(i ?? ""));

function rail(model, more = {}) {
  resetHost();
  host.now = T;
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", chrome: "#101010", raised: "#202020", border: "#303030", muted: "#a0a0a0", dim: "#808080", hover: "#404040", selected: "#505050", accent: "#58a6ff" });
  // As herdr-signals publishes them: the rail's list beside the model.
  Object.assign(host.shared, { "kit.railList": railList(model.agents, "spaces", null, null).list, "herdr-kit": { current_space: "s1", agents: [], rows: [], ...model }, ...more });
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {} }) };
  const r = new Rail();
  r.init({}, cx);
  return { cx, draw: () => r.render(cx) };
}

test("a top row keeps its good lines; a bad one goes alone, and only a top row has any", () => {
  const good = line("t1");
  const bare = { address: "t2", text: "B" };
  const bad = [null, {}, { text: "no address" }, { address: "t3" }, line("t4", { sub: 4 }), line("t5", { since: "x" }), line("t6", { since: 0 }), line("t7", { since: Infinity })];
  assert.deepEqual(R([top([good, ...bad, line("t1", { text: "again" }), { ...bare, junk: 1 }])]), [top([good, bare])]);
  assert.deepEqual(R([top(bad)]), [top()], "none left, no lines");
  assert.deepEqual(R([{ ...top([good]), top: false }]), [{ id: "batch", text: "Batch 4 · 2 of 6 done", sub: "3 working", side: "1h 5m", press: "batch:4" }]);
  assert.deepEqual(R([top("t1"), top({ t1: good })]), [], "lines that aren't a list drop the row, as any wrong type does");
});

test("lines have a limit of their own and take no row's place", () => {
  const many = (p) => Array.from({ length: 12 }, (_, i) => line(`${p}${i}`));
  const rows = [top(many("a")), { ...top(many("b")), id: "batch2" }, ...Array.from({ length: 18 }, (_, i) => ({ id: `r${i}`, text: "x" }))];
  const out = R(rows);
  assert.equal(out.length, MAX_ROWS);
  assert.deepEqual(out.slice(0, 2).map((r) => r.lines.length), [12, 12]);
  assert.equal(R([top(Array.from({ length: 30 }, (_, i) => line(`t${i}`)))])[0].lines.length, MAX_LINES);
});

test("each grouped agent is one line under its row: mark, name, where and how long", () => {
  const { draw } = rail({ agents: [agent("t1"), agent("t2", { status: "idle" })], rows: [top([line("t1"), line("t2", { since: undefined })])] });
  const root = draw();
  assert.deepEqual(idsOf(root, /^top-line-/), ["top-line-t1", "top-line-t2"]);
  const one = byId(root, "top-line-t1");
  assert.deepEqual(words(one), ["Name t1", "· site", "41m"]);
  assert.ok(walk(one).some((e) => call(e, "svg_path")?.includes("spinner")), "working has the rail's own mark");
  assert.equal(call(one, "accessibility_label"), "Name t1, site, working, 41m");
  assert.deepEqual(words(byId(root, "top-line-t2")), ["·", "Name t2", "· site · quiet"], "a word beside the mark, and no made-up time");
  assert.ok(byId(root, "top-batch") && byId(root, "top-head-batch"));
  assert.ok(!words(root).includes("real-t1"), "no card of its own");
});

test("an agent with a card of its own isn't listed twice, and one that is gone isn't listed", () => {
  const asks = agent("t2", { status: "blocked", attention: { kind: "blocked", since: T - MIN, pulse: true } });
  const stuck = agent("t3", { status: "done", attention: { kind: "blocked", since: T - MIN, pulse: true }, stopped: { since: T - MIN, words: "Next?" } });
  const loose = agent("t4", { group: undefined });
  const { draw } = rail({ agents: [agent("t1"), asks, stuck, loose], rows: [top(["t1", "t2", "t3", "t4", "t5"].map((a) => line(a)))] });
  const root = draw();
  assert.deepEqual(idsOf(root, /^top-line-/), ["top-line-t1"]);
  assert.deepEqual(idsOf(root, /^tray-/), ["tray-t2", "tray-t3", "tray-t4"]);
});

test("a click opens that agent's tab with the keyboard in it, and leaves the row's own press alone", () => {
  const { cx, draw } = rail({ agents: [agent("t1")], rows: [top([line("t1")])] });
  const root = draw();
  const el = byId(root, "top-line-t1");
  assert.equal(call(el, "role"), "button");
  assert.equal(call(el, "tab_index"), 0, "Tab reaches it, and Enter or Space is its click");
  assert.equal(typeof call(el, "focus"), "function", "and it shows where the keyboard is");
  call(el, "on_click")({}, cx);
  assert.deepEqual(host.runs, [["agent.focus", { terminal: "t1" }], ["pane.focus", { terminal: "t1" }]]);
  assert.equal(host.shared["kit.land"].address, "t1");
  assert.equal(host.shared["kit.addon.press"], undefined);
  assert.equal(call(byId(root, "top-batch"), "on_click"), undefined, "a button never sits inside a button");
  call(byId(root, "top-head-batch"), "on_click")({}, cx);
  assert.equal(host.shared["kit.addon.press"].id, "batch:4");
});

test("in the grid a line does what a chip does", () => {
  assert.deepEqual(tabClick("t1", "s1", { view: "focus" }), { focus: "t1" });
  assert.deepEqual(tabClick("t1", "s1", undefined), { focus: "t1" });
  assert.deepEqual(tabClick("t1", "s1", { view: "grid", space: "s1", tiles: ["t1"] }), { focus: "t1" });
  assert.deepEqual(tabClick("t1", "s1", { view: "grid", space: "s1", tiles: [] }), { spotlight: "t1" });
});

test("share mode hides the names and where they work", () => {
  const model = { agents: [agent("t1"), agent("t2")], rows: [top([line("t2"), line("gone")])] };
  const { draw } = rail(model, { "kit.share": true });
  const root = draw();
  assert.deepEqual(words(byId(root, "top-line-t2")), ["Agent 2", "41m"]);
  for (const hidden of ["Name", "site", "real-"]) assert.ok(!JSON.stringify(maskModel(model, true)).includes(hidden), hidden);
  for (const el of walk(root)) for (const k of ["tooltip", "accessibility_label"]) assert.doesNotMatch(String(call(el, k) ?? ""), /Name|site|real-/);
});

test("the age in words, and only lines whose agent is up", () => {
  assert.deepEqual([0, 59_999, MIN, 65 * MIN, 120 * MIN].map((ms) => ageText(T - ms, T)), ["<1m", "<1m", "1m", "1h 5m", "2h"]);
  assert.equal(ageText(T + MIN, T), "<1m", "a clock that is a little ahead");
  assert.equal(ageText(undefined, T), null);
  assert.deepEqual(linesFor({ id: "x" }, [agent("t1")], []), []);
});
