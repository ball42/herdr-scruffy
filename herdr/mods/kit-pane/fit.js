// Fitting a grid tile's header. A tile in a 3- or 4-column grid is narrow, and
// every item in its header but the folder keeps its width, so a blocked agent
// with a Run card could push the "▶ N terminals · Open" button (the way to the
// terminals the grid hides) off the right edge. When the tile is short of room
// the header gives things up, in order, before Open is clipped: the repeats,
// the extra Run buttons, then shorter words. Pure: kit-pane/main.js measures
// the tile (on_size_change) and draws what the plan keeps.

/**
 * How wide Herdr draws each character of its UI font, in px at 12 px text, rounded up to the half px.
 * Measured on 2026-12-22 in a Herdr 0.1.23 window: every character six times over in 12 px regular and
 * medium, at zoom 2, read off the picture (day and night draw alike). A row is [px, characters].
 */
const WIDTHS = [
  [2.5, "',.·’"], [3, " !`i"], [3.5, "()Ijl|"], [4, ":;ft•"], [4.5, "\"1[\\]r“”"], [5, "/{}"], [5.5, "*-^"], [6, "#s"],
  [6.5, "7=cvyz~"], [7, "+<>?FJLTZ_aehknoux■✗…éüñ"], [7.5, "&234689EKXYbdgpq"], [8, "$5PSV"], [8.5, "0ABCDGHRU⚲"], [9, "NOQ◆"],
  [9.5, "✓✕"], [10, "%w"], [10.5, "Mm▶"], [11, "@—"], [11.5, "W"], [12, "⚠"],
];
const WIDTH = new Map(WIDTHS.flatMap(([px, chars]) => [...chars].map((c) => [c, px])));

/**
 * The header's fixed sizes in px, and its three text sizes. The same window (2026-12-22) drew these
 * strings this wide: "alpha-repo-worker" 103 as a name; "▶ Run" 46.5, "Copy" 40.5, "▶ 2 terminals · Open"
 * 118 and "▶ 2 · Open" 68 as buttons; "Opus 5.5" 53.5 and "O" 18 as chips; "Needs you" 51.
 */
export const METRICS = {
  TEXT: 12, // the name, the hint, the card's glyph
  SMALL: 11, // the Run card's words, the ask, a button
  TINY: 10.5, // "Needs you", how long, the model chip
  UNKNOWN: 12, // a character not in WIDTHS, at 12 px: the widest, so Open is never what clips
  GAP: 8, // the header's gap(8)
  PAD: 20, // its px(10) both sides
  PILL: 14, // a pill's px(6) both sides and its border
  CHIP: 10, // a model chip's px(5) both sides
  ICON: 14, // the program's icon
  MARK: 16, // the state's glyph: 14 or 16 by scene
  SPINNER: 12,
};

/** How wide `s` is drawn at `px` text, from WIDTHS. */
export function textPx(s, px) {
  return [...String(s ?? "")].reduce((w, c) => w + (WIDTH.get(c) ?? METRICS.UNKNOWN), 0) * px / 12;
}

/** The longest the name and the Run card's label may be (main.js's max_w), and how short a plan cuts them. */
export const NAME_MAX = 260;
export const NAME_SHORT = 90;
export const NAME_SHORTEST = 40;
export const LABEL_MAX = 200;
export const LABEL_SHORT = 80;
const HINT_MAX = 220;
const ASK_MAX = 320;

const text = (s, px, max = Infinity) => Math.min(textPx(s, px), max);
const pill = (s) => textPx(s, METRICS.SMALL) + METRICS.PILL;

/**
 * The order a short tile gives things up. Each step drops a part (its key) or
 * shortens one: `model:short`, `model:letter`, `go:short` (what a button waiting for the focus view says), `label:short`, `name:short`,
 * `name:shortest`, `card` (the card's glyph: the Run button says there is one), `word:short` (the stopped state's long words),
 * `behind:short` (Open keeps its glyph, count and word) and, last of all, `folder` (it has no width left by
 * then, only a gap) and `icon` (the program's). Open itself, the Run button and
 * the name are never dropped, and every state keeps a glyph and a word.
 */
export const STEPS = [
  "more", "hint", "ask", "waited", "log", "all", "copy",
  "model:short", "model:letter", "go:short", "label:short", "name:short", "word:short",
  "x", "label", "card", "model", "name:shortest", "behind:short", "folder", "icon",
];

/**
 * The px the header needs, from `parts` (what main.js would draw, see tilePlan) under `plan`.
 * Everything up to and including Open counts: what comes after it can only clip itself.
 */
export function tileNeed(parts, plan) {
  const M = METRICS;
  const has = (k) => !plan.drop.has(k);
  const items = [];
  if (parts.icon && has("icon")) items.push(M.ICON);
  if (parts.pin) items.push(textPx("⚲", M.TEXT));
  items.push(text(parts.name, M.TEXT, plan.nameMax));
  if (parts.hint && has("hint")) items.push(text(parts.hint, M.TEXT, HINT_MAX));
  if (parts.folder && has("folder")) items.push(0); // flex_1: it shrinks to nothing, but keeps its gap
  if (parts.model && has("model")) items.push(textPx(parts.model[plan.model], M.TINY) + M.CHIP);
  if (parts.spinner) items.push(M.SPINNER);
  const b = parts.blocked;
  if (b) {
    items.push(M.MARK);
    if (b.card && has("card")) items.push(textPx("▶", M.TEXT)); // the widest of the card glyphs
    items.push(textPx(plan.word === "short" ? b.short : b.word, M.TINY));
    if (b.waited && has("waited")) items.push(textPx(b.waited, M.TINY));
    if (b.ask && has("ask")) items.push(text(b.ask, M.SMALL, ASK_MAX));
  }
  const r = parts.run;
  if (r) {
    if (has("label")) items.push(text(r.label, M.SMALL, plan.labelMax));
    for (const n of r.notes ?? []) items.push(textPx(n, M.SMALL));
    if (r.go) items.push(pill(plan.go === "short" ? r.goShort ?? r.go : r.go));
    if (r.all && has("all")) items.push(pill(r.all));
    if (r.logShort) items.push(pill(plan.go === "short" ? r.logShort : r.log));
    else if (r.log && has("log")) items.push(pill("log"));
    if (r.copy && has("copy")) items.push(pill(r.copy));
    if (r.x && has("x")) items.push(pill("✕"));
    if (r.more && has("more")) items.push(textPx(r.more, M.SMALL));
  }
  if (parts.behind) items.push(pill(parts.behind[plan.behind]));
  return Math.ceil(M.PAD + items.reduce((s, x) => s + x, 0) + M.GAP * Math.max(0, items.length - 1));
}

/**
 * What a tile's header draws at `width` px: `{drop, model, nameMax, labelMax, word, go, behind, need}`,
 * `drop` the set of parts left out (STEPS' keys), `model` the chip's size ("full", "short", "letter"),
 * `word` the blocked state's words ("full" or "short"), `behind` Open's words ("full" or "short").
 * Null while the width is unknown: the header is drawn as it always was.
 * @param parts {icon, pin, name, hint, folder, model: {full, short, letter}|null, spinner,
 *   blocked: {card, word, short, waited, ask}|null,
 *   run: {label, notes, go, goShort, all, log, logShort, copy, x, more}|null (the shorts: a button that waits), behind: {full, short}|null}
 */
export function tilePlan(width, parts) {
  if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) return null;
  const given = [];
  let plan = planOf(given, parts);
  for (const step of STEPS) {
    if (plan.need <= width) break;
    given.push(step);
    plan = planOf(given, parts);
  }
  // A big part given up late can leave room for a smaller one that went before it: put back what
  // still fits, the last given up first. Not the folder: it would come back as an empty gap.
  for (const step of [...given].reverse().filter((s) => s !== "folder")) {
    const less = given.filter((s) => s !== step);
    const back = planOf(less, parts);
    if (back.need > width) continue;
    given.splice(given.indexOf(step), 1);
    plan = back;
  }
  // A step that saved nothing (the part wasn't there) needn't show: keep only drops of parts that exist.
  for (const k of [...plan.drop]) if (!present(parts, k)) plan.drop.delete(k);
  return plan;
}

/** The plan with the `given` steps (in STEPS' order) taken, and the px it needs. */
function planOf(given, parts) {
  const plan = { drop: new Set(), model: "full", nameMax: NAME_MAX, labelMax: LABEL_MAX, word: "full", go: "full", behind: "full", need: 0 };
  for (const step of given) {
    const [key, how] = step.split(":");
    if (!how) plan.drop.add(key);
    else if (key === "model") plan.model = how;
    else if (key === "label") plan.labelMax = LABEL_SHORT;
    else if (key === "name") plan.nameMax = how === "short" ? NAME_SHORT : NAME_SHORTEST;
    else if (key === "word") plan.word = "short";
    else if (key === "go") plan.go = "short";
    else if (key === "behind") plan.behind = "short";
  }
  plan.need = tileNeed(parts, plan);
  return plan;
}

function present(parts, key) {
  const r = parts.run ?? {};
  const b = parts.blocked ?? {};
  switch (key) {
    case "more": return Boolean(r.more);
    case "hint": return Boolean(parts.hint);
    case "ask": return Boolean(b.ask);
    case "waited": return Boolean(b.waited);
    case "log": return Boolean(r.log);
    case "all": return Boolean(r.all);
    case "copy": return Boolean(r.copy);
    case "card": return Boolean(b.card);
    case "x": return Boolean(r.x);
    case "label": return Boolean(r.label);
    case "model": return Boolean(parts.model);
    case "folder": return Boolean(parts.folder);
    case "icon": return Boolean(parts.icon);
    default: return true;
  }
}
