// Fitting the bottom strip. The right-hand buttons (focus, any add-on
// buttons, scene, view) must stay visible next to the counts and the usage meter, so when the width
// is short they lose words before anything is clipped. Pure.

/** Pixel estimates, one object so they can be retuned against a live strip. */
export const METRICS = {
  CHAR_PX: 7.4, // a 12px glyph, a little generous
  BTN_PAD: 16, // px(8) both sides
  GAP: 16, // the strip's gap between parts
  MARGIN: 24, // px(12) both sides
  BAR_W: 36, // strip.js BAR_W
};

/** The strip block's width when the layout doesn't say (make-layout.js SIGNALS). */
export const DEFAULT_STRIP_PX = 540;

/** The strip's own width in px: the `signals` node's `size.px` in a layout tree, else the default (a weight or no node). */
export function signalsWidth(tree) {
  const find = (n) => {
    if (!n || typeof n !== "object") return null;
    if (n.id === "signals") return n;
    for (const c of Array.isArray(n.children) ? n.children : []) { const f = find(c); if (f) return f; }
    return null;
  };
  const px = find(tree)?.size?.px;
  return typeof px === "number" && Number.isFinite(px) && px > 0 ? px : DEFAULT_STRIP_PX;
}

export const LEVELS = ["full", "short", "icons"];

/** The words the footer meters draw (strip.js draws these same strings, so the budget counts what is drawn). */
export const METER_TEXT = {
  claude: "Claude",
  codex: "Codex",
  codexWaiting: "Codex —", // a Codex pane exists but no quota reading yet
  ctxWaiting: "ctx —", // the focused Codex pane has no context reading yet
  ctx: (left) => `ctx ${left}%`,
};

/** Whether the meters show one reading each (the tighter of 5h and wk). Only icons, the narrowest level, does. */
export const metersTight = (level) => level === "icons";

/**
 * The one reading a tight meter shows, so the figure closest to running out is never
 * hidden: a window over its own warning (usage.js sets `over` from WARN_5H and
 * WARN_WEEK) beats one that isn't; with both or neither over, the higher % used wins;
 * a tie goes to 5h. A reset window (no % yet) loses to one with a reading.
 * Returns {five, week} with at most one set.
 */
export function tighterReading(view) {
  const five = view?.five ?? null;
  const week = view?.week ?? null;
  if (!five || !week) return { five, week };
  const f = five.used ?? -1;
  const w = week.used ?? -1;
  const weekWins = Boolean(week.over) !== Boolean(five.over) ? Boolean(week.over) : w > f;
  return weekWins ? { five: null, week } : { five, week: null };
}

/** Whether the meters carry their "Claude"/"Codex" labels. Icons drops them (the tooltips keep them) to buy room. */
export const metersLabelled = (level) => level !== "icons";

/**
 * The buttons' texts at a level: full words, the scene button without its name, or glyphs only.
 * The scene glyph is ◐ while the scene follows the appearance, ☀ or ☾ while its day or night look is pinned.
 * `addons` are add-on strip buttons ({glyph, label}, addons.js): "✦ notes", or the glyph alone at icons.
 */
export function buttonTexts(level, scene, grid, pin = null, addons = [], share = false) {
  const view = grid ? ["▣", "focus"] : ["▦", "grid"];
  const look = pin === "day" ? "☀" : pin === "night" ? "☾" : "◐";
  const extra = addons.map((b) => (level === "icons" ? b.glyph : `${b.glyph} ${b.label}`));
  // Share mode shows its word at every level while on, as focus does.
  const sh = share ? "◍ sharing" : null;
  if (level === "icons") return { focus: "◎", share: sh ?? "◍", addons: extra, scene: look, view: view[0] };
  return {
    focus: "◎ focus",
    share: sh ?? (level === "short" ? "◍" : "◍ share"),
    addons: extra,
    scene: level === "short" || !scene ? look : `${look} ${scene}`,
    view: view.join(" "),
  };
}

/** Every button's text in strip order, flat. */
const allTexts = (b) => [b.focus, b.share, ...b.addons, b.scene, b.view];

/** The scene picker dialog's size in px. kit-scenes/picker.js dialogSize() is the source (a test checks they agree); herdr-signals can't import it. */
export const SCENES_DIALOG = { width: 834, height: 436 };

/** The key sheet's dialog (kit-keys/keys.js `dialogSize` is the same, a test keeps them equal). */
export const KEYS_DIALOG = { width: 660, height: 502 };

/** The jump picker's dialog (kit-jump/jump.js `dialogSize` is the same, a test keeps them equal). */
export const JUMP_DIALOG = { width: 560, height: 432 };

/**
 * The strings drawn left of the buttons: a problem line, the counts, the
 * focus digest and the layout note, or "all quiet" when none of the first
 * three shows (main.js draws it then). `short` (icons) draws no "all quiet":
 * the counts there are the short forms (strip.js countLabels), never clipped.
 */
export function leftTexts({ problem = null, note = null, counts = [], digest = null, short = false } = {}) {
  const shown = [problem, ...counts, digest].filter(Boolean);
  return [...(shown.length ? shown : short ? [] : ["all quiet"]), ...(note ? [note] : [])];
}

/** Approximate px for the left side: `texts` are the visible count and note strings. */
export function leftPx(texts, usagePx = 0) {
  return texts.reduce((sum, t) => sum + (String(t).length * METRICS.CHAR_PX + 8 + METRICS.GAP), 0) + usagePx;
}

/** Spare px counted on each meter item, so the estimate errs wide. */
const ITEM_SLACK = 6;

/**
 * Approximate px for the usage item (null view gives 0), from the children
 * strip.js usageItem draws: the provider `label` (or null), the 5h text and its
 * bar, "out ~", the dot and the week text, with the item's gap between them
 * (4, or 6 in full) and its px(4) in full. `compact` is any level but full: no
 * bar, no "out ~" text, no dot. `tight` (icons) counts only the tighter reading.
 */
export function usagePx(view, { compact = false, label = null, tight = false } = {}) {
  if (!view) return 0;
  if (tight) view = { ...view, ...tighterReading(view), out: null };
  const parts = [];
  if (label) parts.push(label.length * METRICS.CHAR_PX);
  if (view.five) {
    parts.push(view.five.text.length * METRICS.CHAR_PX);
    if (!compact && view.five.used !== null) parts.push(METRICS.BAR_W);
  }
  if (view.out && !compact) parts.push(view.out.length * METRICS.CHAR_PX);
  if (view.five && view.week && !compact) parts.push(METRICS.CHAR_PX);
  if (view.week) parts.push(view.week.text.length * METRICS.CHAR_PX);
  if (parts.length === 0) return 0;
  return parts.reduce((s, x) => s + x, 0) + (compact ? 4 : 6) * (parts.length - 1) + (compact ? 0 : 8) + ITEM_SLACK;
}

/**
 * Approximate px for every footer meter at a level: the Claude and Codex
 * usage items with their labels, the "Codex —" placeholder while a Codex pane
 * has no quota yet, and the focused Codex pane's context item or its
 * "ctx —" placeholder, with the gap the meters row puts between items.
 * `codex` is models.js footerCodex's result.
 */
export function metersPx(level, { usage = null, quota = null, codex = {}, usageMeter = false } = {}) {
  const compact = level !== "full";
  const labelled = metersLabelled(level);
  const tight = metersTight(level);
  const items = [
    usagePx(usage, { compact, tight, label: labelled && codex.present ? METER_TEXT.claude : null }),
    usagePx(quota, { compact, tight, label: labelled ? METER_TEXT.codex : null }),
    !quota && codex.present && usageMeter ? METER_TEXT.codexWaiting.length * METRICS.CHAR_PX + ITEM_SLACK : 0,
  ];
  if (codex.focused) {
    const left = codex.ctxLeft;
    if (left === null || left === undefined) items.push(METER_TEXT.ctxWaiting.length * METRICS.CHAR_PX + ITEM_SLACK);
    else if (Number.isInteger(left) && left >= 0 && left <= 100) {
      items.push(METER_TEXT.ctx(left).length * METRICS.CHAR_PX + (compact ? 0 : 6 + METRICS.BAR_W) + ITEM_SLACK);
    }
  }
  const shown = items.filter((x) => x > 0);
  return shown.reduce((s, x) => s + x, 0) + (compact ? 6 : 12) * Math.max(0, shown.length - 1);
}

/**
 * The most words that fit: "full", "short" or "icons". `width` is the strip's
 * width in px (null or not a number when unknown, which gives "short": the
 * scene name is the first to go); `left` is leftPx(...) of what sits before
 * the buttons, or a function of the level for what's drawn differently per
 * level (the meters). Icons is the floor, whether or not it fits.
 */
export function stripFit(width, left, scene, grid, addons = [], share = false) {
  if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) return "short";
  for (const level of LEVELS) {
    const b = allTexts(buttonTexts(level, scene, grid, null, addons, share));
    const need = METRICS.MARGIN + (typeof left === "function" ? left(level) : left) + b.reduce((s, t) => s + t.length * METRICS.CHAR_PX + METRICS.BTN_PAD, 0) + METRICS.GAP * b.length;
    if (need <= width) return level;
  }
  return "icons";
}
