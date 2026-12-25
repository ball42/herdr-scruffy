// Fitting a title bar: a grid tile's, or a pane's (a split one is as narrow). A tile in a 3- or 4-column grid is narrow, and
// every item in its header but the folder keeps its width, so a blocked agent
// with a Run card could push the "▶ N terminals · Open" button (the way to the
// terminals the grid hides) off the right edge. When the tile is short of room
// the header gives things up, in order, before Open is clipped: the repeats,
// the extra Run buttons, then shorter words. Pure: kit-pane/main.js measures
// the tile (on_size_change) and draws what the plan keeps.
import { PILL_SIDES, pillPx as fullPill, textPx } from "./text-px.js";

export { textPx };

/**
 * The header's fixed sizes in px, and its three text sizes. The same window (2026-12-22) drew these
 * strings this wide: "alpha-repo-worker" 103 as a name; "▶ Run" 46.5, "Copy" 40.5, "▶ 2 terminals · Open"
 * 118 and "▶ 2 · Open" 68 as buttons; "Opus 5.5" 53.5 and "O" 18 as chips; "Needs you" 51.
 */
export const METRICS = {
  TEXT: 12, // the name, the hint, the card's glyph
  SMALL: 11, // the Run card's words, the ask, a button
  TINY: 10.5, // "Needs you", how long, the model chip
  GAP: 8, // the header's gap(8)
  PAD: 20, // its px(10) both sides
  GAP_SMALL: 4, // and in the narrowest tile
  PAD_SMALL: 12,
  PILL: PILL_SIDES,
  CHIP: 10, // a model chip's px(5) both sides
  ICON: 14, // the program's icon
  MARK: 16, // the state's glyph: 14 or 16 by scene
  SPINNER: 12,
  MENU: 20, // the ⋯ at its right end, which is always there
  MENU_TIGHT: 16, // and in the narrowest tile, where a button's px(6) sides are px(3)
  PILL_TIGHT: 3,
  GAP_TIGHT: 3,
};

/** The longest the name and the Run card's label may be (main.js's max_w), and how short a plan cuts them. */
export const NAME_MAX = 260;
export const NAME_SHORT = 90;
export const NAME_SHORTEST = 40;
export const LABEL_MAX = 200;
export const LABEL_SHORT = 80;
const HINT_MAX = 220;
const ASK_MAX = 320;

/** The least px of the folder's last part worth drawing. */
export const FOLDER_LEAST = 40;

/**
 * What a title bar with `room` px left for it says of the folder `path` ("~/code/kit"): all of it, else its last parts
 * after a "…", else its last part alone, which the bar cuts at its end. Null when not even FOLDER_LEAST px of that
 * would show: a lone "…" reads as a cut name.
 */
export function folderText(path, room) {
  if (!path) return null;
  const fits = (s) => textPx(s, METRICS.TEXT) <= room;
  if (fits(path)) return path;
  const parts = path.split("/").filter(Boolean);
  for (let i = 1; i < parts.length; i++) {
    const s = `…/${parts.slice(i).join("/")}`;
    if (fits(s)) return s;
  }
  const own = parts.at(-1) ?? path;
  return fits(own) || room >= FOLDER_LEAST ? own : null;
}

const text = (s, px, max = Infinity) => Math.min(textPx(s, px), max);

/**
 * The order a short tile gives things up. Each step drops a part (its key) or
 * shortens one: `model:short`, `model:letter`, `go:short` (what a button waiting for the focus view says), `label:short`, `name:short`,
 * `name:shortest`, `card` (the card's glyph: the Run button says there is one), `word:short` (the stopped state's long words),
 * `note:short` (a run's note keeps a glyph and a word: "▶ running", "⚠ step 1"), `behind:short` (Open keeps its
 * glyph, count and word), `folder` (it has no width left by then, only a gap) and `icon` (the program's).
 * Under about 300 px: `note` (how the last run went goes to the tooltip of ▶ Retry, which stays), `gap:small` (the
 * header's own gaps), `behind:count` (Open is a glyph and a count: "▶ 2"), `go:least` (a Run that waits for the focus view: "◌ Run"), `logwait` (a log
 * that waits for it, to the Run button's tooltip), `pin` (its mark, to the ⋯'s tooltip), `tight` (the gaps again and the buttons' own sides, the ⋯'s too) and, last of all, `name` (to the
 * tooltip of the state's word). The way to the terminals, the Run button and the ⋯ are never dropped, and every state
 * keeps a glyph and a word.
 */
export const STEPS = [
  "more", "hint", "ask", "waited", "log", "all", "copy",
  "model:short", "model:letter", "go:short", "label:short", "name:short", "word:short", "note:short",
  "x", "label", "card", "model", "name:shortest", "behind:short", "folder", "icon",
  "note", "gap:small", "behind:count", "go:least", "logwait", "pin", "tight", "name",
];

/**
 * The px the header needs, from `parts` (what main.js would draw, see tilePlan) under `plan`.
 * Everything up to and including Open counts, and the ⋯: what comes between those two can only clip itself.
 */
export function tileNeed(parts, plan) {
  const M = METRICS;
  const has = (k) => !plan.drop.has(k);
  const items = [];
  const pillPx = (s) => fullPill(s) - (plan.tight ? 2 * (6 - M.PILL_TIGHT) : 0);
  if (parts.icon && has("icon")) items.push(M.ICON);
  if (parts.pin && has("pin")) items.push(textPx("⚲", M.TEXT));
  if (has("name")) items.push(text(parts.name, M.TEXT, plan.nameMax));
  if (parts.hint && has("hint")) items.push(text(parts.hint, M.TEXT, HINT_MAX));
  if (parts.folder && has("folder")) items.push(0); // flex_1: it shrinks to nothing, but keeps its gap (tilePlan `folder` says what it draws)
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
    for (const n of r.notes ?? []) if (!n.onGo || has("note")) items.push(textPx(noteText(n, plan), M.SMALL));
    if (r.go) items.push(pillPx(goText(r, plan)));
    if (r.all && has("all")) items.push(pillPx(r.all));
    if (r.logShort) { if (has("logwait")) items.push(pillPx(plan.go === "full" ? r.log : r.logShort)); } else if (r.log && has("log")) items.push(pillPx("log"));
    if (r.copy && has("copy")) items.push(pillPx(r.copy));
    if (r.x && has("x")) items.push(pillPx("✕"));
    if (r.more && has("more")) items.push(textPx(r.more, M.SMALL));
  }
  if (parts.behind) items.push(pillPx(parts.behind[plan.behind]));
  items.push(plan.tight ? M.MENU_TIGHT : M.MENU);
  const [pad, gap] = plan.small ? [M.PAD_SMALL, plan.tight ? M.GAP_TIGHT : M.GAP_SMALL] : [M.PAD, M.GAP];
  return Math.ceil(pad + items.reduce((s, x) => s + x, 0) + gap * Math.max(0, items.length - 1));
}

/** What the Run button says under `plan`, or the text that waits in its place. */
export const goText = (r, plan) => (plan?.go === "least" && r.goLeast) || (plan && plan.go !== "full" && r.goShort) || r.go;

/** What a run's note says under `plan`. */
export const noteText = (n, plan) => (plan?.note === "short" && n.short) || n.full;

/**
 * What a tile's header draws at `width` px: `{drop, model, nameMax, labelMax, word, note, go, behind, small, need}`,
 * `drop` the set of parts left out (STEPS' keys), `model` the chip's size ("full", "short", "letter"),
 * `word` the blocked state's words ("full" or "short"), `note` the run's notes' ("full" or "short"),
 * `behind` Open's ("full", "short" or "count"), `small` whether the header's gaps are the small ones, `tight` whether its buttons' sides are, `folder` the words for the folder (folderText), null for none.
 * Null while the width is unknown: the header is drawn as it always was.
 * @param parts {icon, pin, name, hint, folder: its path, after: the px of each part after Open, which only the folder gives way to, model: {full, short, letter}|null, spinner,
 *   blocked: {card, word, short, waited, ask}|null,
 *   run: {label, notes: [{full, short, onGo}] (onGo: it can move to the Run button's tooltip), go, goShort, goLeast, all, log, logShort, copy, x, more}|null (the shorts: a button that waits), behind: {full, short, count}|null}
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
  // still fits, the last given up first. Not the folder: folderText says whether it has room.
  const putBack = () => {
    for (const step of [...given].reverse().filter((s) => s !== "folder")) {
      const less = given.filter((s) => s !== step);
      const back = planOf(less, parts);
      if (back.need > width) continue;
      given.splice(given.indexOf(step), 1);
      plan = back;
    }
  };
  putBack();
  if (parts.folder && !plan.drop.has("folder")) {
    const gap = !plan.small ? METRICS.GAP : plan.tight ? METRICS.GAP_TIGHT : METRICS.GAP_SMALL;
    const words = folderText(parts.folder, width - plan.need - (parts.after ?? []).reduce((s, px) => s + px + gap, 0));
    if (words === null) {
      given.push("folder"); // its gap goes too, which may be the room another part needs
      plan = planOf(given, parts);
      putBack();
    } else plan.folder = words;
  }
  // A step that saved nothing (the part wasn't there) needn't show: keep only drops of parts that exist.
  for (const k of [...plan.drop]) if (!present(parts, k)) plan.drop.delete(k);
  return plan;
}

/** The plan with the `given` steps (in STEPS' order) taken, and the px it needs. */
function planOf(given, parts) {
  const plan = { drop: new Set(), model: "full", nameMax: NAME_MAX, labelMax: LABEL_MAX, word: "full", note: "full", go: "full", behind: "full", small: false, tight: false, folder: null, need: 0 };
  for (const step of given) {
    const [key, how] = step.split(":");
    if (step === "tight") plan.tight = true;
    else if (!how) plan.drop.add(key);
    else if (key === "model") plan.model = how;
    else if (key === "label") plan.labelMax = LABEL_SHORT;
    else if (key === "name") plan.nameMax = how === "short" ? NAME_SHORT : NAME_SHORTEST;
    else if (key === "word") plan.word = "short";
    else if (key === "note") plan.note = "short";
    else if (key === "gap") plan.small = true;
    else if (key === "go") plan.go = how;
    else if (key === "behind") plan.behind = how;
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
    case "logwait": return Boolean(r.logShort);
    case "all": return Boolean(r.all);
    case "copy": return Boolean(r.copy);
    case "card": return Boolean(b.card);
    case "x": return Boolean(r.x);
    case "note": return (r.notes ?? []).some((n) => n.onGo);
    case "label": return Boolean(r.label);
    case "model": return Boolean(parts.model);
    case "pin": return Boolean(parts.pin);
    case "folder": return Boolean(parts.folder);
    case "icon": return Boolean(parts.icon);
    default: return true;
  }
}
