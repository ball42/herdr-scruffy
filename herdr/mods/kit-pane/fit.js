// Fitting a grid tile's header. A tile in a 3- or 4-column grid is narrow, and
// every item in its header but the folder keeps its width, so a blocked agent
// with a Run card could push the "▶ N terminals · Open" button (the way to the
// terminals the grid hides) off the right edge. When the tile is short of room
// the header gives things up, in order, before Open is clipped: the repeats,
// the extra Run buttons, then shorter words. Pure: kit-pane/main.js measures
// the tile (on_size_change) and draws what the plan keeps.

/** Pixel estimates, one object so they can be retuned against a live tile. A little generous. */
export const METRICS = {
  CHAR: 6.6, // a 12px glyph (the name, the hint)
  SMALL: 6.2, // an 11px glyph (the Run card's words, the ask)
  TINY: 6.0, // a 10.5px glyph ("Needs you", the model chip)
  GAP: 8, // the header's gap(8)
  PAD: 20, // its px(10) both sides
  PILL: 14, // a pill's px(6) both sides and its border
  CHIP: 10, // a model chip's px(5) both sides
  GLYPH: 14, // the program icon, a state mark, a card mark
  SPINNER: 12,
};

/** The longest the name and the Run card's label may be (main.js's max_w), and how short a plan cuts them. */
export const NAME_MAX = 260;
export const NAME_SHORT = 90;
export const NAME_SHORTEST = 40;
export const LABEL_MAX = 200;
export const LABEL_SHORT = 80;
const HINT_MAX = 220;
const ASK_MAX = 320;

const len = (s) => [...String(s ?? "")].length;
const text = (s, ch, max = Infinity) => Math.min(len(s) * ch, max);
const pill = (s) => len(s) * METRICS.SMALL + METRICS.PILL;

/**
 * The order a short tile gives things up. Each step drops a part (its key) or
 * shortens one: `model:short`, `model:letter`, `label:short`, `name:short`,
 * `name:shortest`, `card` (the card's glyph: the Run button says there is one), `word:short` (the stopped state's long words),
 * `behind:short` (Open keeps its glyph, count and word) and, last of all, `folder` (it has no width left by
 * then, only a gap) and `icon` (the program's). Open itself, the Run button and
 * the name are never dropped, and every state keeps a glyph and a word.
 */
export const STEPS = [
  "more", "hint", "ask", "waited", "log", "all", "copy",
  "model:short", "model:letter", "label:short", "name:short", "word:short",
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
  if (parts.icon && has("icon")) items.push(M.GLYPH);
  if (parts.pin) items.push(M.CHAR);
  items.push(text(parts.name, M.CHAR, plan.nameMax));
  if (parts.hint && has("hint")) items.push(text(parts.hint, M.CHAR, HINT_MAX));
  if (parts.folder && has("folder")) items.push(0); // flex_1: it shrinks to nothing, but keeps its gap
  if (parts.model && has("model")) items.push(len(parts.model[plan.model]) * M.TINY + M.CHIP);
  if (parts.spinner) items.push(M.SPINNER);
  const b = parts.blocked;
  if (b) {
    items.push(M.GLYPH);
    if (b.card && has("card")) items.push(M.GLYPH);
    items.push(len(plan.word === "short" ? b.short : b.word) * M.TINY);
    if (b.waited && has("waited")) items.push(len(b.waited) * M.TINY);
    if (b.ask && has("ask")) items.push(text(b.ask, M.SMALL, ASK_MAX));
  }
  const r = parts.run;
  if (r) {
    if (has("label")) items.push(text(r.label, M.SMALL, plan.labelMax));
    for (const n of r.notes ?? []) items.push(len(n) * M.SMALL);
    if (r.go) items.push(pill(r.go));
    if (r.all && has("all")) items.push(pill(r.all));
    if (r.log && has("log")) items.push(pill("log"));
    if (r.copy && has("copy")) items.push(pill(r.copy));
    if (r.x && has("x")) items.push(pill("✕"));
    if (r.more && has("more")) items.push(len(r.more) * M.SMALL);
  }
  if (parts.behind) items.push(pill(parts.behind[plan.behind]));
  return Math.ceil(M.PAD + items.reduce((s, x) => s + x, 0) + M.GAP * Math.max(0, items.length - 1));
}

/**
 * What a tile's header draws at `width` px: `{drop, model, nameMax, labelMax, word, behind, need}`,
 * `drop` the set of parts left out (STEPS' keys), `model` the chip's size ("full", "short", "letter"),
 * `word` the blocked state's words ("full" or "short"), `behind` Open's words ("full" or "short").
 * Null while the width is unknown: the header is drawn as it always was.
 * @param parts {icon, pin, name, hint, folder, model: {full, short, letter}|null, spinner,
 *   blocked: {card, word, short, waited, ask}|null,
 *   run: {label, notes, go, all, log, copy, x, more}|null, behind: {full, short}|null}
 */
export function tilePlan(width, parts) {
  if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) return null;
  const plan = { drop: new Set(), model: "full", nameMax: NAME_MAX, labelMax: LABEL_MAX, word: "full", behind: "full", need: 0 };
  plan.need = tileNeed(parts, plan);
  for (const step of STEPS) {
    if (plan.need <= width) break;
    const [key, how] = step.split(":");
    if (!how) plan.drop.add(key);
    else if (key === "model") plan.model = how;
    else if (key === "label") plan.labelMax = LABEL_SHORT;
    else if (key === "name") plan.nameMax = how === "short" ? NAME_SHORT : NAME_SHORTEST;
    else if (key === "word") plan.word = "short";
    else if (key === "behind") plan.behind = "short";
    plan.need = tileNeed(parts, plan);
  }
  // A step that saved nothing (the part wasn't there) needn't show: keep only drops of parts that exist.
  for (const k of [...plan.drop]) if (!present(parts, k)) plan.drop.delete(k);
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
