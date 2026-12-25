import { test } from "node:test";
import "./support/gpui-stub.js";
import assert from "node:assert/strict";
import { ICON_PX, METER_TEXT, METRICS, identOf, meterCandidates, tighterReading, buttonTexts, leftPx, metersPx, signalsWidth, spareRoom, stripFit, stripPlan, usagePx } from "../herdr/mods/herdr-signals/strip-fit.js";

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
  assert.equal(buttonTexts("short", "Hoth", true).view, "▣ leave grid");
  assert.deepEqual(buttonTexts("icons", "Hoth", true), { focus: "◎", share: "◍", addons: [], scene: "◐", view: "▣ leave grid" });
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
  assert.deepEqual(leftTexts({ config: "⚠ c", note: "n", counts: ["✋ 1"] }), ["✋ 1", "⚠ c", "n"]);
  assert.deepEqual(leftTexts({ config: "⚠ c" }), ["⚠ c"]);
});

test("strip fit: at 300px with only 'all quiet' and no meter it is icons", () => {
  assert.equal(stripFit(300, leftPx(leftTexts({})), "Small Moon", false), "icons");
});

test("the dialog size herdr-signals opens equals the picker's content size", () => {
  assert.deepEqual(SCENES_DIALOG, dialogSize());
  assert.deepEqual(dialogSize(), { width: 834, height: 500 });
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
const { SCENES } = await import("../herdr/mods/herdr-signals/scenes.js");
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
CASES["Claude ahead of the week's pace"] = { usage: { five: { text: "5h 10%", used: 10 }, week: { text: "⚠ wk 72%", used: 72, over: true, even: 67, note: "5 ahead, out Sat 11a", short: "⚠ wk 72%, out Sat 11a" }, out: null, tip: "" }, codex: { present: false, focused: false, ctxLeft: null }, quota: null };
CASES["Claude on the week's pace + Codex"] = { usage: { five: { text: "5h 10%", used: 10 }, week: { text: "wk 64%", used: 64, over: false, even: 67, note: null, short: null }, out: null, tip: "" }, codex: { present: true, focused: false, ctxLeft: null }, quota };
const ICON = { path: "icons/x.svg", tint: true };
const agyView = { five: null, week: { text: "wk 47%", used: 47, over: false }, out: null, tip: "" };
CASES["Claude + Antigravity"] = { usage: claude, codex: { present: false, focused: false, ctxLeft: null }, quota: null, agy: agyView, agyPresent: true };
CASES["Antigravity placeholder"] = { usage: claude, codex: { present: false, focused: false, ctxLeft: null }, quota: null, agy: null, agyPresent: true };
CASES["three providers + ctx"] = { usage: BOTH_CLAUDE, codex: { present: true, focused: true, ctxLeft: 83 }, quota: BOTH_CODEX, agy: agyView, agyPresent: true };
CASES["Codex and Antigravity placeholders + ctx —"] = { usage: claude, codex: { present: true, focused: true, ctxLeft: null }, quota: null, usageMeter: true, agy: null, agyPresent: true };
// What strip.js draws for the meters, as main.js asks for it.
function drawnMeters(level, c, icons, drop = []) {
  const compact = level !== "full";
  const others = Boolean(c.codex.present || c.agyPresent);
  const known = { claude: icons, codex: icons, agy: icons };
  const meter = (key, view) => {
    if (!view || drop.includes(key)) return null;
    const id = identOf(level, key, { others, icons: known });
    return usageItem(T, view, compact, key === "claude" ? (others ? METER_TEXT.claude : null) : METER_TEXT[key], Boolean(id.label), level === "icons", { icon: id.icon ? ICON : null });
  };
  return [
    meter("claude", c.usage),
    c.quota ? meter("codex", c.quota) : c.codex.present && c.usageMeter && !drop.includes("codex") ? METER_TEXT.codexWaiting : null,
    c.agy ? meter("agy", c.agy) : c.agyPresent && !drop.includes("agy") ? METER_TEXT.agyWaiting : null,
    c.codex.focused ? codexContextItem(T, c.codex.ctxLeft, compact) : null,
  ].filter(Boolean);
}
for (const level of ["full", "short", "icons"]) {
  for (const icons of level === "icons" ? [false, true] : [false]) {
    for (const [name, c] of Object.entries(CASES)) {
      test(`metersPx at ${level}${icons ? " with icons" : ""}, ${name}: covers what is drawn, within 1.25x`, () => {
        const compact = level !== "full";
        const items = drawnMeters(level, c, icons);
        const drawn = items.reduce((s, i) => s + drawnPx(i), 0) + (compact ? 6 : 12) * (items.length - 1);
        const budget = metersPx(level, { usage: c.usage, quota: c.quota, codex: c.codex, usageMeter: Boolean(c.usageMeter), agy: c.agy ?? null, agyPresent: Boolean(c.agyPresent), icons: { claude: icons, codex: icons, agy: icons } });
        assert.ok(budget >= drawn, `budget ${budget} < drawn ${drawn}`);
        assert.ok(budget <= drawn * 1.25, `budget ${budget} > 1.25 x drawn ${drawn}`);
      });
    }
  }
}

test("a provider icon is ICON_PX wide, takes the word's place at icons only, and a missing icon keeps the word", () => {
  const icon = usageItem(T, claude, true, "Claude", false, true, { icon: ICON });
  assert.equal(drawnPx(icon), ICON_PX + 4 + "5h 12%".length * METRICS.CHAR_PX);
  assert.deepEqual(identOf("icons", "claude", { icons: { claude: true } }), { icon: true, label: null });
  assert.deepEqual(identOf("icons", "claude", {}), { icon: false, label: "Claude" });
  assert.deepEqual(identOf("short", "codex", { icons: { codex: true } }), { icon: false, label: "Codex" });
  assert.deepEqual(identOf("full", "agy", { icons: { agy: true } }), { icon: false, label: "Antigravity" });
  assert.deepEqual(identOf("icons", "claude", { others: false }), { icon: false, label: null });
});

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

// The narrow plan at the icons level: buttons first, then the quietest meter, never one past its warning.
const rd = (five, week, over5 = false, overWk = false) => ({ five: { text: `${over5 ? "⚠ " : ""}5h ${five}%`, used: five, over: over5 }, week: { text: `${overWk ? "⚠ " : ""}wk ${week}%`, used: week, over: overWk }, out: null, tip: "t" });
const gone = { five: null, week: { text: "wk 47%", used: 47, over: false }, out: null, tip: "" };
const planFor = (width, { usage: u, quota: q, agy: a, ctx = 83, blocked = 2, share = false, noCounts = false, grid = false }) => {
  const s = { blocked, done: 0, ready: 0, held: 0, oldest_since: null };
  const args = { usage: u ?? null, quota: q ?? null, agy: a ?? null, agyPresent: Boolean(a), codex: { present: Boolean(q), focused: ctx !== null, ctxLeft: ctx }, icons: { claude: true, codex: true, agy: true } };
  const textsAt = (lvl) => leftTexts({ counts: noCounts ? [] : countLabels(s, 0, 0, lvl === "icons"), short: lvl === "icons" });
  const left = (lvl, o) => leftPx(textsAt(lvl), metersPx(lvl, { ...args, drop: o?.drop ?? [] }));
  return stripPlan(width, left, "Small Moon", grid, [], share, meterCandidates(args), blocked > 0);
};
const THREE = { usage: rd(12, 20), quota: rd(27, 31), agy: gone };

test("a 300px strip: Claude, Codex, ctx and no counts lose the share and grid buttons first, and keep every meter", () => {
  const p = planFor(300, { usage: rd(12, 20), quota: rd(27, 31), noCounts: true });
  assert.equal(p.level, "icons");
  assert.deepEqual(p.hide, { share: true, view: true });
  assert.deepEqual(p.drop, []);
  assert.deepEqual(planFor(400, { usage: rd(12, 20), quota: rd(27, 31), noCounts: true }), { level: "icons", hide: {}, drop: [] });
});

test("three providers, ctx and 2 waiting fit whole once the strip has the room, with every button", () => {
  assert.deepEqual(planFor(520, THREE), { level: "icons", hide: {}, drop: [] });
  // The widest strip that needs the buttons gone: 'fit whole' at 300 is not possible for three meters.
  let w = 520;
  while (planFor(w - 1, THREE).hide.share === undefined) w -= 1;
  assert.ok(w > 300, `all of it fits at ${w}px`);
});

test("at 300px with three providers the quietest meter goes after the buttons, its reading kept for the tooltips", () => {
  const p = planFor(300, THREE);
  assert.deepEqual(p.hide, { share: true, view: true });
  assert.equal(p.drop[0], "claude", "Claude reads 20%, the quietest of 20, 31 and 47");
  assert.ok(!p.drop.includes("agy"));
  const lines = meterCandidates({ usage: THREE.usage, quota: THREE.quota, codex: { present: true }, agy: THREE.agy, agyPresent: true }).filter((m) => p.drop.includes(m.key)).map((m) => m.line);
  assert.ok(lines.includes("Claude: 5h 12% · wk 20%"), lines.join(" | "));
});

test("a meter past its warning is never dropped, even when it reads lower than one that isn't", () => {
  // Claude's 5h is over its 80% warning at 82%; Codex's week reads 85%, under its 90% one.
  const args = { usage: rd(82, 10, true), quota: rd(5, 85), agy: gone };
  const p = planFor(300, args);
  assert.ok(!p.drop.includes("claude"), JSON.stringify(p));
  assert.equal(p.drop[0], "agy", "the quietest meter that isn't over goes first");
  // Every meter over: nothing to drop, and the buttons are already gone.
  const hot = planFor(200, { blocked: 0, usage: rd(90, 10, true), quota: rd(95, 10, true), agy: { five: null, week: { text: "⚠ wk 95%", used: 95, over: true }, out: null, tip: "" } });
  assert.deepEqual(hot.drop, []);
  assert.deepEqual(hot.hide, { share: true, view: true });
});

test("the last meter is never dropped, and a lone meter keeps the strip as it is", () => {
  const p = planFor(100, THREE);
  assert.equal(p.drop.length, 2, "one of three stays");
  assert.equal(planFor(100, { usage: rd(12, 20) }).drop.length, 0);
});

test("a share button that is on stays when the buttons go", () => {
  assert.equal(buttonTexts("icons", "Hoth", false, null, [], true, { share: true, view: true }).share, "◍ sharing");
  assert.equal(buttonTexts("icons", "Hoth", false, null, [], true, { share: true, view: true }).view, null);
  assert.equal(buttonTexts("icons", "Hoth", false, null, [], false, { share: true }).share, null);
});

test("only the icons level plans: wider strips keep every button and meter", () => {
  assert.deepEqual(stripPlan(1600, 0, "Hoth", false), { level: "full", hide: {}, drop: [] });
  assert.deepEqual(stripPlan(null, 0, "Hoth", false), { level: "short", hide: {}, drop: [] });
});

test("the grid button stays while the grid is open, and goes with the share button otherwise", () => {
  assert.deepEqual(planFor(300, { ...THREE, grid: true }).hide, { share: true, view: false });
  assert.deepEqual(planFor(300, { ...THREE }).hide, { share: true, view: true });
  assert.equal(buttonTexts("icons", "Hoth", true, null, [], false, { share: true, view: true }).view, "▣ leave grid");
});

test("a needs-you count never loses its room: with every meter over its warning, all but the tightest go", () => {
  const hot = { usage: rd(90, 10, true), quota: rd(85, 10, true), agy: { five: null, week: { text: "⚠ wk 95%", used: 95, over: true }, out: null, tip: "" } };
  const p = planFor(200, hot);
  assert.deepEqual(p.hide, { share: true, view: true });
  assert.equal(p.drop.length, 2);
  assert.ok(!p.drop.includes("agy"), "Antigravity reads 95%, the tightest, and stays: " + JSON.stringify(p));
  // Without a count to protect, over-warning meters all stay.
  assert.deepEqual(planFor(200, { ...hot, blocked: 0 }).drop, []);
});

test("asks on a fireflies scene: the tooltip is one string", () => {
  const sceneKey = Object.keys(SCENES).find((k) => SCENES[k].asks === "fireflies");
  assert.ok(sceneKey, "a scene draws the fireflies");
  const els = stripCounts({ ...T, foreground: "#f", done: "#d", hover: "#h" }, { blocked: 0, done: 0, ready: 0, held: 0 }, () => {}, 3, Date.now(), undefined, sceneKey, undefined, true);
  assert.equal(els.length, 1);
  const tips = els[0].calls.filter(([op]) => op === "tooltip").map(([, a]) => a);
  assert.equal(tips.length, 1);
  assert.match(tips[0], /^3 agents have an ask for you: /);
});

test("in the grid no two strip buttons share a word, and the way out keeps its words on the narrowest strip", () => {
  for (const level of ["full", "short", "icons"]) {
    const b = buttonTexts(level, "Hoth", true, null, [{ id: "day", glyph: "◷", label: "day" }]);
    const words = [b.focus, b.share, ...b.addons, b.scene, b.view].flatMap((t) => t.match(/\p{L}+/gu) ?? []);
    assert.equal(new Set(words).size, words.length, `${level}: ${words}`);
  }
  // A 300 px strip with a needs-you count and one meter still holds it: the others give way.
  const left = (_l, o) => leftPx(["✋ 2"], metersPx("icons", { usage: claude, drop: o?.drop ?? [] }));
  const plan = stripPlan(300, left, "Hoth", true, [], false, meterCandidates({ usage: claude }), true);
  assert.equal(plan.level, "icons");
  assert.ok(spareRoom(300, left, "Hoth", true, [], false, plan) >= 0);
  assert.equal(buttonTexts("icons", "Hoth", true, null, [], false, plan.hide).view, "▣ leave grid");
});

const { sceneLook, sceneTip } = await import("../herdr/mods/herdr-signals/strip-fit.js");

test("the scene button shows a kept look, else the light or dark Herdr is set to, else that it follows the Mac", () => {
  assert.equal(sceneLook(null, "system"), null);
  assert.equal(sceneLook(null, "light"), "day");
  assert.equal(sceneLook(null, "dark"), "night");
  assert.equal(sceneLook("day", "dark"), "day", "what is on screen wins");
  assert.equal(sceneLook(null, null), null);
  assert.equal(sceneTip("Hoth", null, "system"), "Scene: Hoth, follows the Mac. Pick another.");
  assert.equal(sceneTip("Hoth", null, "light"), "Scene: Hoth, always light. Pick another.");
  assert.equal(sceneTip("Hoth", null, "dark"), "Scene: Hoth, always dark. Pick another.");
  assert.equal(sceneTip("Hoth", "day", "dark"), "Scene: Hoth, day look kept. Pick another.");
  assert.equal(sceneTip(null, null, "system"), "Pick a scene");
});

test("buttonTexts: an add-on's short form stands in at icons, and its alert is kept at every level", () => {
  const b = { id: "g", glyph: "⚑", label: "batch 4 · 2 of 6 done", tip: "", short: "⚑ 2/6", alert: "✋ 2" };
  const at = (level, x = b) => buttonTexts(level, "Hoth", false, null, [x]).addons[0];
  assert.equal(at("full"), "⚑ batch 4 · 2 of 6 done · ✋ 2");
  assert.equal(at("short"), "⚑ batch 4 · 2 of 6 done · ✋ 2");
  assert.equal(at("icons"), "⚑ 2/6 · ✋ 2");
  assert.equal(at("icons", { ...b, short: undefined }), "⚑ · ✋ 2");
});
