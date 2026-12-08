import { test } from "node:test";
import "./support/gpui-stub.js";
import assert from "node:assert/strict";
import { METER_TEXT, METRICS, tighterReading, buttonTexts, leftPx, metersLabelled, metersPx, signalsWidth, stripFit, usagePx } from "../herdr/mods/herdr-signals/strip-fit.js";

const usage = { five: { text: "5h 14%", used: 14 }, week: { text: "wk 50%" }, out: "⚠ out ~3:40p" };

test("strip fit: a wide strip keeps every word", () => {
  assert.equal(stripFit(1600, leftPx(["✋ 2 NEEDS YOU · 14m", "✓ 1 DONE"], usagePx(usage)), "Small Moon", false), "full");
});

test("strip fit: tighter first drops the scene's name, then every word", () => {
  const left = leftPx(["✋ 2 NEEDS YOU · 14m", "☀☀ 3 asks", "✓ 1 DONE"], usagePx(usage));
  const full = stripFit(2000, left, "Small Moon", false);
  assert.equal(full, "full");
  let level = "full";
  const seen = [];
  for (let w = 2000; w > 0; w -= 20) {
    const l = stripFit(w, left, "Small Moon", false);
    if (l !== level) { seen.push(l); level = l; }
  }
  assert.deepEqual(seen, ["short", "icons"]);
});

test("strip fit: icons are the floor, and an unknown width is short", () => {
  assert.equal(stripFit(50, 5000, "Hoth", true), "icons");
  assert.equal(stripFit(null, 0, "Hoth", true), "short");
  assert.equal(stripFit(NaN, 0, "Hoth", true), "short");
  assert.equal(stripFit(-3, 0, "Hoth", true), "short");
});

test("strip fit: the buttons' texts per level", () => {
  assert.deepEqual(buttonTexts("full", "Hoth", false), { focus: "◎ focus", share: "◍ share", addons: [], scene: "◐ Hoth", view: "▦ grid" });
  assert.equal(buttonTexts("short", "Hoth", true).scene, "◐");
  assert.equal(buttonTexts("short", "Hoth", true).view, "▣ focus");
  assert.deepEqual(buttonTexts("icons", "Hoth", true), { focus: "◎", share: "◍", addons: [], scene: "◐", view: "▣" });
  assert.equal(buttonTexts("full", null, false).scene, "◐");
});

test("strip fit: add-on buttons show glyph and label, the glyph alone at icons, and take room", () => {
  const day = { id: "day", glyph: "◷", label: "day", tip: "Day view" };
  assert.deepEqual(buttonTexts("full", "Hoth", false, null, [day]).addons, ["◷ day"]);
  assert.deepEqual(buttonTexts("short", "Hoth", false, null, [day]).addons, ["◷ day"]);
  assert.deepEqual(buttonTexts("icons", "Hoth", false, null, [day]).addons, ["◷"]);
  // The widest width where the add-on button doesn't fit in full, but would without it.
  let w = 2000;
  while (stripFit(w, 0, "Hoth", false, [day]) === "full") w -= 1;
  assert.equal(stripFit(w, 0, "Hoth", false), "full");
});

test("strip fit: usagePx copes with no meter and a reset window", () => {
  assert.equal(usagePx(null), 0);
  assert.ok(usagePx({ five: { text: "5h —", used: null }, week: null, out: null }) > 0);
});

const tree = (size) => ({ id: "root", type: "column", children: [{ id: "body", type: "row", children: [{ id: "signals", type: "block", ...(size ? { size } : {}) }] }] });

test("signalsWidth: the signals node's px, else 540", () => {
  assert.equal(signalsWidth(tree({ px: 300 })), 300);
  assert.equal(signalsWidth(tree({ px: 420 })), 420);
  assert.equal(signalsWidth(tree({ weight: 2 })), 540);
  assert.equal(signalsWidth(tree(null)), 540);
  assert.equal(signalsWidth(tree({ px: -5 })), 540);
  assert.equal(signalsWidth({ id: "root" }), 540);
  assert.equal(signalsWidth(null), 540);
});

test("strip fit: at 300px with counts and the usage meter showing it is compact, never full", () => {
  const left = leftPx(["✋ 2 NEEDS YOU · 14m", "✓ 1 DONE"], usagePx(usage));
  assert.notEqual(stripFit(signalsWidth(tree({ px: 300 })), left, "Small Moon", false), "full");
  // Even a lone count and no meter leaves no room for every word at 300px.
  assert.notEqual(stripFit(300, leftPx(["✋ 1 NEEDS YOU"]), "Small Moon", false), "full");
});

test("strip fit: the metrics are one object that retunes the estimate", () => {
  const before = stripFit(800, 0, "Hoth", false);
  const old = METRICS.CHAR_PX;
  METRICS.CHAR_PX = 40;
  try { assert.notEqual(stripFit(800, 0, "Hoth", false), before === "icons" ? "x" : before); } finally { METRICS.CHAR_PX = old; }
});

import { SCENES_DIALOG, leftTexts } from "../herdr/mods/herdr-signals/strip-fit.js";
import { dialogSize } from "../herdr/mods/kit-scenes/picker.js";

test("leftTexts: 'all quiet' counts when nothing else shows", () => {
  assert.deepEqual(leftTexts({}), ["all quiet"]);
  assert.deepEqual(leftTexts({ counts: [null, "✓ 1 DONE"] }), ["✓ 1 DONE"]);
  assert.deepEqual(leftTexts({ note: "n" }), ["all quiet", "n"]);
  assert.deepEqual(leftTexts({ problem: "p", digest: "d" }), ["p", "d"]);
});

test("strip fit: at 300px with only 'all quiet' and no meter it is icons", () => {
  assert.equal(stripFit(300, leftPx(leftTexts({})), "Small Moon", false), "icons");
});

test("the dialog size herdr-signals opens equals the picker's content size", () => {
  assert.deepEqual(SCENES_DIALOG, dialogSize());
  assert.deepEqual(dialogSize(), { width: 834, height: 436 });
});

test("buttonTexts: a pinned look shows on the scene button as ☀ or ☾", () => {
  assert.equal(buttonTexts("full", "Hoth", false, "day").scene, "☀ Hoth");
  assert.equal(buttonTexts("short", "Hoth", false, "night").scene, "☾");
  assert.equal(buttonTexts("icons", "Hoth", false, "day").scene, "☀");
  assert.equal(buttonTexts("full", "Hoth", false, null).scene, "◐ Hoth", "following the appearance");
});

// metersPx against the width of what strip.js draws at each level. The estimate walks the rendered
// elements (chars, explicit widths, paddings and gaps), never metersPx.
const { usageItem, codexContextItem, stripCounts, countLabels } = await import("../herdr/mods/herdr-signals/strip.js");
const { usageView } = await import("../herdr/mods/herdr-signals/usage.js");
const T = { muted: "#m", blocked: "#o" };
const arg = (el, name) => el.calls.find((c) => c[0] === name)?.[1];
function drawnPx(el) {
  if (typeof el === "string") return el.length * METRICS.CHAR_PX;
  const w = arg(el, "w");
  if (typeof w === "number") return w;
  const kids = el.calls.filter(([op]) => op === "child").map(([, c]) => c);
  if (kids.length === 0) return 0;
  const gap = arg(el, "gap") ?? 0;
  return kids.reduce((s, c) => s + drawnPx(c), 0) + gap * (kids.length - 1) + 2 * (arg(el, "px") ?? 0);
}
const quota = { five: { text: "5h 27%", used: 27 }, week: null, out: null, tip: "" };
const claude = { five: { text: "5h 12%", used: 12 }, week: null, out: null, tip: "" };
const BOTH_CLAUDE = { five: { text: "5h 12%", used: 12 }, week: { text: "wk 40%", used: 40 }, out: null, tip: "" };
const BOTH_CODEX = { five: { text: "5h 27%", used: 27 }, week: { text: "wk 81%", used: 81 }, out: null, tip: "" };
const CASES = {
  "Claude only": { usage: claude, codex: { present: false, focused: false, ctxLeft: null }, quota: null },
  "Claude + Codex quota": { usage: claude, codex: { present: true, focused: false, ctxLeft: null }, quota },
  "Claude + Codex placeholder": { usage: claude, codex: { present: true, focused: false, ctxLeft: null }, quota: null, usageMeter: true },
  "quota + ctx 83%": { usage: claude, codex: { present: true, focused: true, ctxLeft: 83 }, quota },
  "placeholder + ctx —": { usage: claude, codex: { present: true, focused: true, ctxLeft: null }, quota: null, usageMeter: true },
  "Claude 5h + wk, week higher": { usage: { five: { text: "5h 12%", used: 12 }, week: { text: "wk 81%", used: 81 }, out: null, tip: "" }, codex: { present: false, focused: false, ctxLeft: null }, quota: null },
  "Claude + Codex 5h + wk + ctx": { usage: BOTH_CLAUDE, codex: { present: true, focused: true, ctxLeft: 83 }, quota: BOTH_CODEX },
  "Claude with out and week": { usage: { five: { text: "5h 12%", used: 12 }, week: { text: "wk 40%" }, out: "out ~3:40p", tip: "" }, codex: { present: false, focused: false, ctxLeft: null }, quota: null },
};
for (const level of ["full", "short", "icons"]) {
  for (const [name, c] of Object.entries(CASES)) {
    test(`metersPx at ${level}, ${name}: covers what is drawn, within 1.25x`, () => {
      const compact = level !== "full";
      const labelled = metersLabelled(level);
      const items = [
        usageItem(T, c.usage, compact, c.codex.present ? METER_TEXT.claude : null, labelled, level === "icons"),
        c.quota ? usageItem(T, c.quota, compact, METER_TEXT.codex, labelled, level === "icons") : c.codex.present && c.usageMeter ? METER_TEXT.codexWaiting : null,
        c.codex.focused ? codexContextItem(T, c.codex.ctxLeft, compact) : null,
      ].filter(Boolean);
      const drawn = items.reduce((s, i) => s + drawnPx(i), 0) + (compact ? 6 : 12) * (items.length - 1);
      const budget = metersPx(level, { usage: c.usage, quota: c.quota, codex: c.codex, usageMeter: Boolean(c.usageMeter) });
      assert.ok(budget >= drawn, `budget ${budget} < drawn ${drawn}`);
      assert.ok(budget <= drawn * 1.25, `budget ${budget} > 1.25 x drawn ${drawn}`);
    });
  }
}

// At icons each meter shows only the tighter of 5h and wk.
const text = (el) => {
  if (typeof el === "string") return [el];
  return el.calls.filter(([op]) => op === "child").flatMap(([, c]) => text(c));
};
const view = (five, week) => ({ five: { text: `5h ${five}%`, used: five, over: false }, week: { text: `wk ${week}%`, used: week, over: false }, out: null, tip: "both" });

test("tighter reading: the higher % shows, wk when it is higher", () => {
  assert.deepEqual(text(usageItem(T, view(40, 81), true, "Codex", false, true)), ["wk 81%"]);
  assert.deepEqual(text(usageItem(T, view(90, 20), true, "Codex", false, true)), ["5h 90%"]);
});

test("tighter reading: a tie goes to 5h", () => {
  assert.deepEqual(text(usageItem(T, view(55, 55), true, null, false, true)), ["5h 55%"]);
});

test("tighter reading: the label stays, the tooltip keeps both, and other levels draw both", () => {
  const v = view(40, 81);
  const tight = usageItem(T, v, true, "Claude", true, true);
  assert.deepEqual(text(tight), ["Claude", "wk 81%"]);
  assert.equal(arg(tight, "tooltip"), "Claude usage\nboth");
  assert.deepEqual(text(usageItem(T, v, true, null, false, false)), ["5h 40%", "wk 81%"]);
});

test("tighter reading: a reset window loses to a reading, and the over glyph rides along", () => {
  const reset = { five: { text: "5h —", used: null, over: false }, week: { text: "wk 3%", used: 3, over: false }, out: null, tip: "" };
  assert.deepEqual(text(usageItem(T, reset, true, null, false, true)), ["wk 3%"]);
  const hot = { five: { text: "5h 10%", used: 10, over: false }, week: { text: "⚠ wk 92%", used: 92, over: true }, out: null, tip: "" };
  const el = usageItem(T, hot, true, null, false, true);
  assert.deepEqual(text(el), ["⚠ wk 92%"]);
  assert.equal(arg(el.calls.find(([op]) => op === "child")[1], "text_color"), "#o");
});

test("tighter reading: a window over its own warning beats one that isn't, whatever the %", () => {
  const over5 = { five: { text: "⚠ 5h 82%", used: 82, over: true }, week: { text: "wk 85%", used: 85, over: false }, out: null, tip: "" };
  assert.deepEqual(text(usageItem(T, over5, true, null, false, true)), ["⚠ 5h 82%"]);
  const overWk = { five: { text: "5h 79%", used: 79, over: false }, week: { text: "⚠ wk 91%", used: 91, over: true }, out: null, tip: "" };
  assert.deepEqual(text(usageItem(T, overWk, true, null, false, true)), ["⚠ wk 91%"]);
  // Both over: the higher wins, a tie goes to 5h.
  const both = { five: { text: "⚠ 5h 85%", used: 85, over: true }, week: { text: "⚠ wk 95%", used: 95, over: true }, out: null, tip: "" };
  assert.deepEqual(text(usageItem(T, both, true, null, false, true)), ["⚠ wk 95%"]);
  assert.deepEqual(tighterReading({ five: { used: 90, over: true }, week: { used: 90, over: true } }).five?.used, 90);
  // usage.js decides "over": the real thresholds feed it.
  const real = usageView({ five: { used: 82, resets: 9e9 }, week: { used: 85, resets: 9e9 }, at: 1 }, null, 2000);
  assert.deepEqual(text(usageItem(T, real, true, null, false, true)), ["⚠ 5h 82%"]);
});

test("a 300px strip fits Claude 5h + wk, Codex 5h + wk, ctx and 2 Claudes needing you", () => {
  const c = CASES["Claude + Codex 5h + wk + ctx"];
  const s = { blocked: 2, done: 0, ready: 0, held: 0, oldest_since: Date.now() - 14 * 60_000 };
  const TT = { ...T, foreground: "#f", done: "#d", hover: "#h" };
  const textsAt = (lvl) => leftTexts({ counts: countLabels(s, Date.now(), 0, lvl === "icons"), short: lvl === "icons" });
  const left = (lvl) => leftPx(textsAt(lvl), metersPx(lvl, { usage: c.usage, quota: c.quota, codex: c.codex }));
  const level = stripFit(300, left, "Small Moon", false);
  assert.equal(level, "icons");
  const short = level === "icons";
  const counts = stripCounts(TT, s, () => {}, 0, Date.now(), undefined, null, undefined, short);
  const shown = counts.flatMap(text);
  assert.ok(shown.includes("✋ 2"), `the count draws whole, got ${JSON.stringify(shown)}`);
  const meters = [
    usageItem(T, c.usage, true, METER_TEXT.claude, metersLabelled(level), short),
    usageItem(T, c.quota, true, METER_TEXT.codex, metersLabelled(level), short),
    codexContextItem(T, c.codex.ctxLeft, true),
  ];
  const metersDrawn = meters.reduce((s2, i) => s2 + drawnPx(i), 0) + 6 * (meters.length - 1);
  const b = buttonTexts(level, "Small Moon", false);
  const buttons = [b.focus, b.share, b.scene, b.view].reduce((s2, x) => s2 + x.length * METRICS.CHAR_PX + 10, 0) + 4 * 3; // px(5) each side, gap 4
  const leftDrawn = counts.reduce((s2, i) => s2 + drawnPx(i), 0) + 16 * Math.max(0, counts.length - 1);
  // The row: px(8) each side, a gap of 8 before the meters and before the buttons. Nothing may clip.
  const content = 16 + 16 + leftDrawn + metersDrawn + buttons;
  assert.ok(content <= 300, `strip content needs ${content}px of a 300px strip`);
  assert.ok(leftPx(textsAt(level)) >= leftDrawn, "the budget covers the left group");
});
