import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { chipSize } = await import("../herdr/mods/kit-rail/fit.js");
const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");

test("chipSize: full on a wide rail, short in the middle, letter at the narrowest, never null", () => {
  assert.equal(chipSize(368, 12), "full");
  assert.equal(chipSize(250, 14), "short");
  assert.equal(chipSize(220, 14), "letter");
  assert.equal(chipSize(120, 30), "letter");
  assert.equal(chipSize(220, 4), "full");
  for (const w of [undefined, null, 0, NaN, -5]) assert.equal(chipSize(w, 10), "full", "no width yet");
  for (const w of [1, 100, 200, 300, 500, 2000]) for (const n of [0, 5, 14, 99]) assert.ok(["full", "short", "letter"].includes(chipSize(w, n)));
  assert.equal(chipSize(300, undefined), "full");
});

test("chipSize: a cold countdown takes its room from the chip, not the name", () => {
  assert.equal(chipSize(300, 14), "full");
  assert.equal(chipSize(300, 14, { coldIn: true }), "short");
  assert.equal(chipSize(250, 14, { coldIn: true }), "letter");
});

/** Every string and number in an element's builder calls, in order, children included. */
function words(el, out = []) {
  const calls = el?.calls;
  if (!Array.isArray(calls)) { if (typeof el === "string") out.push(el); return out; }
  for (const [, ...args] of calls) for (const a of args) if (a && typeof a === "object" && !Array.isArray(a) && Array.isArray(a.calls)) words(a, out); else if (typeof a === "string") out.push(a); else if (Array.isArray(a)) a.forEach((x) => words(x, out));
  return out;
}

function agent(over = {}) {
  return {
    address: "t1", name: "alpha-repo", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
    attention: { kind: null }, card: null, ask: null, ask_text: null, hint: null, pr: null, runs: [], snoozed: null,
    model: { family: "haiku", label: "Haiku 5.5", short: "Haiku", letter: "H", provider: "anthropic", known: true },
    ...over,
  };
}

function rail() {
  resetHost();
  host.themeJson = JSON.stringify({ colors: {} });
  const r = new Rail();
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {} }) };
  r.init({}, cx);
  const t = { foreground: "#fff", muted: "#aaa", dim: "#888", chrome: "#111", raised: "#222", hover: "#333", border: "#444", selected: "#555", background: "#000" };
  return { r, t };
}

test("card and quiet put the chip after the name and before the ctx figure", () => {
  const { r, t } = rail();
  for (const draw of [(a) => r.card(a, t, false), (a) => r.quiet(a, t, false)]) {
    const w = words(draw(agent({ ctx_left: 8 })));
    const name = w.indexOf("alpha-repo");
    const chip = w.indexOf("Haiku 5.5");
    const ctx = w.findIndex((x) => /8%|\b8\b/.test(x));
    assert.ok(name >= 0 && chip > name, "chip after the name");
    assert.ok(ctx > chip, "ctx figure after the chip: " + JSON.stringify(w));
  }
});

test("card and quiet show the chip; no record or an unknown family shows model ?", () => {
  const { r, t } = rail();
  for (const draw of [(a) => r.card(a, t, false), (a) => r.quiet(a, t, false)]) {
    assert.ok(words(draw(agent())).includes("Haiku 5.5"));
    assert.ok(words(draw(agent({ model: null }))).includes("model ?"), "no record");
    assert.ok(words(draw(agent({ model: { family: "unknown", label: "model ?", short: "?", letter: "?", known: false } }))).includes("model ?"), "unknown family");
  }
});

test("the rail's width picks the word; before a width it is the full label", () => {
  const { r, t } = rail();
  assert.ok(words(r.quiet(agent(), t, false)).includes("Haiku 5.5"));
  r.width = 220;
  assert.ok(words(r.quiet(agent({ name: "a-long-repo-name" }), t, false)).includes("H"));
  r.width = 250;
  assert.ok(words(r.quiet(agent({ name: "a-long-repo-name" }), t, false)).includes("Haiku"));
});

test("the compact cell carries the letter", () => {
  const { r, t } = rail();
  assert.ok(words(r.chip(agent(), t, false)).includes("H"));
  assert.ok(words(r.chip(agent({ model: null }), t, false)).includes("?"));
});

/** The first element in a tree with a direct string child. */
function holding(el, text) {
  for (const [k, ...args] of el?.calls ?? []) {
    if (k === "child" && args[0] === text) return el;
    for (const a of args) for (const x of Array.isArray(a) ? a : [a]) if (x && Array.isArray(x.calls)) { const f = holding(x, text); if (f) return f; }
  }
  return null;
}
const called = (el) => (el?.calls ?? []).map((c) => c[0]);

test("quiet: a long name shrinks and truncates, so the chip and ctx figure stay in the row", () => {
  const { r, t } = rail();
  const long = "a-very-long-repository-name-that-overflows";
  for (const over of [{}, { status: "working", tool: "Bash" }]) {
    const el = r.quiet(agent({ name: long, ...over }), t, false);
    const name = called(holding(el, long));
    assert.ok(!name.includes("flex_none"), "the name is not flex_none: " + name);
    assert.ok(name.includes("min_w") && name.includes("truncate"));
    assert.ok(name.includes("flex_1") || name.includes("flex_shrink_1"));
    assert.ok(!name.includes("max_w_full"));
  }
  assert.ok(called(holding(r.quiet(agent({ name: long }), t, false), long)).includes("flex_1"), "no tool: the name takes the spare room");
});

test("the expanded Antigravity question shows choices and clears a selection when the menu changes", () => {
  const { r, t } = rail();
  const a = agent({ app: "antigravity", status: "blocked", attention: { kind: "blocked" } });
  host.shared["herdr-kit"] = { agents: [a] };
  const shown = { app: "antigravity", state: "blocked", kind: "question", msg: "Which fruit?" };
  r.answer.open = { address: a.address, shown, tail: [], agyQuestion: null, agyPick: null };
  const stdout = "Question 1/1: Which\nfruit?\n> 1. Apple\n2. Pear\n3. Write-in...\n↑/↓ Navigate · enter Select · esc Skip";
  assert.equal(r.answer.takeScreen(r.answer.open, { code: 0, stdout }), true);
  const card = r.expanded(a, t);
  const labels = words(card);
  assert.ok(labels.includes("Apple"));
  assert.ok(labels.includes("Pear"));
  assert.ok(labels.includes("Submit ⏎"));
  assert.equal(labels.includes("Write-in..."), false);
  r.answer.key({ keystroke: "2" }, { ...fakeCx(), stop_propagation() {} });
  assert.equal(r.answer.open.agyPick, 1);
  assert.equal(r.answer.takeScreen(r.answer.open, { code: 0, stdout: stdout.replace("Pear", "Plum") }), true);
  assert.equal(r.answer.open.agyPick, null);
});

test("card and quiet count down to cold, then say cold, and say nothing before", () => {
  const { r, t } = rail();
  for (const draw of [(a) => r.card(a, t, false), (a) => r.quiet(a, t, false)]) {
    assert.ok(words(draw(agent({ cold: null, cold_in: 8 }))).includes("cold in 8m"));
    assert.ok(words(draw(agent({ cold: null, cold_in: 0 }))).includes("cold in <1m"));
    const gone = words(draw(agent({ cold: 72, cold_in: null })));
    assert.ok(gone.includes("cold") && !gone.some((w) => w.startsWith("cold in")));
    assert.ok(!words(draw(agent({ cold: null, cold_in: null }))).some((w) => w.startsWith("cold")));
  }
});
