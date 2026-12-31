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
  agy: "Antigravity",
  codexWaiting: "Codex —", // a Codex pane exists but no quota reading yet
  agyWaiting: "Antigravity —", // an Antigravity pane exists but no weekly reading yet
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

/** Width of a provider icon on a meter, in px (strip.js providerIcon draws it this wide). */
export const ICON_PX = 13;

/**
 * How a meter names its provider at a level: `{icon: true}` (Herdr's program icon, the words dropped; icons
 * level only, and only when `icons[key]` says the icon is known), `{label}` (the word: full and short, or
 * icons with no icon known), or neither (Claude alone has no one to be told from).
 * `others` is whether another provider's meter is drawn.
 */
export function identOf(level, key, { others = true, icons = {} } = {}) {
  if (level === "icons" && icons[key]) return { icon: true, label: null };
  if (key === "claude" && !others) return { icon: false, label: null };
  return { icon: false, label: METER_TEXT[key] };
}

/**
 * The look the scene button shows: "day" or "night" while one is held, by a
 * pinned theme pair (`pin`, what is on screen) or by Herdr's appearance being
 * set to light or dark (`mode`, kit.appearance); null while it follows the Mac.
 */
export function sceneLook(pin, mode) {
  return pin ?? (mode === "light" ? "day" : mode === "dark" ? "night" : null);
}

/** The scene button's tooltip: the scene, and what decides its look, in words. */
export function sceneTip(name, pin, mode) {
  if (!name) return "Pick a scene";
  const why = pin ? `${pin} look kept` : mode === "light" || mode === "dark" ? `always ${mode}` : "follows the Mac";
  return `Scene: ${name}, ${why}. Pick another.`;
}

/** Between an add-on button's words and its alert; main.js draws the alert apart, in the needs-you colour. */
export const ALERT_SEP = " · ";

/**
 * The buttons' texts at a level: full words, the scene button without its name, or glyphs only.
 * The scene glyph is ◐ while Herdr follows the Mac, ☀ or ☾ while one look is held (`pin`, from sceneLook).
 * `addons` are add-on strip buttons ({glyph, label, short?, alert?}, addons.js): "✦ notes", or at icons its
 * `short`, else the glyph alone. An `alert` ("✋ 2") follows at every level.
 */
export function buttonTexts(level, scene, grid, pin = null, addons = [], share = false, hide = {}) {
  const view = grid ? ["▣", "leave grid"] : ["▦", "grid"];
  const look = pin === "day" ? "☀" : pin === "night" ? "☾" : "◐";
  const extra = addons.map((b) => [level === "icons" ? b.short ?? b.glyph : `${b.glyph} ${b.label}`, b.alert].filter(Boolean).join(ALERT_SEP));
  // Share mode shows its word at every level while on, as focus does.
  const sh = share ? "◍ sharing" : null;
  // `hide` ({share, view}) drops those two buttons (null text): both have keys. A share button that is on stays.
  // The grid button stays while the grid is open (it is how you leave it), as share does while on,
  // and says "leave grid" at every width there: a glyph alone doesn't say it is the way out, and "focus" is focus mode's.
  const shown = (text, name) => (hide[name] && !(name === "share" && share) && !(name === "view" && grid) ? null : text);
  if (level === "icons") return { focus: "◎", share: shown(sh ?? "◍", "share"), addons: extra, scene: look, view: shown(grid ? view.join(" ") : view[0], "view") };
  return {
    focus: "◎ focus",
    share: shown(sh ?? (level === "short" ? "◍" : "◍ share"), "share"),
    addons: extra,
    scene: level === "short" || !scene ? look : `${look} ${scene}`,
    view: shown(view.join(" "), "view"),
  };
}

/** Every button's text in strip order, flat; a hidden button has none. */
const allTexts = (b) => [b.focus, b.share, ...b.addons, b.scene, b.view].filter((t) => t !== null);

/** The scene picker dialog's size in px. kit-scenes/picker.js dialogSize() is the source (a test checks they agree); herdr-signals can't import it. */
export const SCENES_DIALOG = { width: 834, height: 500 };

/** The key sheet's dialog (kit-keys/keys.js `dialogSize` is the same, a test keeps them equal). */
export const KEYS_DIALOG = { width: 660, height: 502 };

/** The jump picker's dialog (kit-jump/jump.js `dialogSize` is the same, a test keeps them equal). */
export const JUMP_DIALOG = { width: 560, height: 432 };
/** The same with past sessions listed too (config `past_sessions_command`). */
export const JUMP_PAST_DIALOG = { width: 620, height: 576 };

/** The update dialog (kit-update/update.js `dialogSize` is the same, a test keeps them equal). */
export const UPDATE_DIALOG = { width: 513, height: 500 };
/** The same dialog when it only asks for a restart: the picture, one line and the buttons. */
export const RESTART_DIALOG = { width: UPDATE_DIALOG.width, height: 310 };

/**
 * The strings drawn left of the buttons: a problem line, the counts, the
 * focus digest, config.json's problem and the layout note, or "all quiet" when none of the first
 * four shows (main.js draws it then). `short` (icons) draws no "all quiet":
 * the counts there are the short forms (strip.js countLabels), never clipped.
 */
export function leftTexts({ problem = null, config = null, note = null, counts = [], digest = null, short = false } = {}) {
  const shown = [problem, ...counts, digest, config].filter(Boolean);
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
 * bar, "out ~", the dot and the week text (with its pace bar and words), with the item's gap between them
 * (4, or 6 in full) and its px(4) in full. `compact` is any level but full: no
 * bar, no "out ~" text, no dot. `tight` (icons) counts only the tighter reading.
 */
export function usagePx(view, { compact = false, label = null, tight = false, icon = false } = {}) {
  if (!view) return 0;
  if (tight) view = { ...view, ...tighterReading(view), out: null };
  const parts = [];
  if (icon) parts.push(ICON_PX);
  else if (label) parts.push(label.length * METRICS.CHAR_PX);
  if (view.five) {
    parts.push(view.five.text.length * METRICS.CHAR_PX);
    if (!compact && view.five.used !== null) parts.push(METRICS.BAR_W);
  }
  if (view.out && !compact) parts.push(view.out.length * METRICS.CHAR_PX);
  if (view.five && view.week && !compact) parts.push(METRICS.CHAR_PX);
  if (view.week) {
    // The week's pace (usage.js withPace): compact draws `short` in place of the figure; full adds the bar and `note`.
    const w = view.week;
    parts.push((compact && w.short ? w.short : w.text).length * METRICS.CHAR_PX);
    if (!compact && w.used !== null && w.used !== undefined && Number.isFinite(w.even)) parts.push(METRICS.BAR_W);
    if (!compact && w.note) parts.push(w.note.length * METRICS.CHAR_PX);
  }
  if (parts.length === 0) return 0;
  return parts.reduce((s, x) => s + x, 0) + (compact ? 4 : 6) * (parts.length - 1) + (compact ? 0 : 8) + ITEM_SLACK;
}

/**
 * Approximate px for every footer meter at a level: the Claude, Codex and
 * Antigravity usage items with their labels or icons (identOf), the "Codex —"
 * and "Antigravity —" placeholders while a pane has no reading yet, and the
 * focused Codex pane's context item or its "ctx —" placeholder, with the gap
 * the meters row puts between items. `codex` is models.js footerCodex's
 * result; `agy` is the Antigravity weekly view (antigravity.js agyView) and
 * `agyPresent` whether its meter is wanted (a pane exists, usage_meter on);
 * `icons` says which providers' icons are known; `drop` lists meters not
 * drawn ("claude", "codex", "agy": stripPlan).
 */
export function metersPx(level, { usage = null, quota = null, codex = {}, usageMeter = false, agy = null, agyPresent = false, icons = {}, drop = [] } = {}) {
  const compact = level !== "full";
  const tight = metersTight(level);
  const others = Boolean(codex.present || agyPresent);
  const item = (key, view) => {
    if (drop.includes(key)) return 0;
    const id = identOf(level, key, { others, icons });
    return usagePx(view, { compact, tight, label: id.label, icon: id.icon });
  };
  const waiting = (key, text, on) => (on && !drop.includes(key) ? text.length * METRICS.CHAR_PX + ITEM_SLACK : 0);
  const items = [
    item("claude", usage),
    item("codex", quota),
    waiting("codex", METER_TEXT.codexWaiting, !quota && codex.present && usageMeter),
    item("agy", agy),
    waiting("agy", METER_TEXT.agyWaiting, !agy && agyPresent),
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
 * The px the strip needs at the icons level, from what main.js draws there: the row's px(8) each side, a gap of 8
 * before the meters and before the buttons, and the buttons at their own paddings (focus and share px(8), the rest
 * px(5)) with a gap of 4. The wider levels keep needPx's looser estimate: only the icons plan drops anything.
 */
function iconsNeedPx(b, left) {
  const items = [[b.focus, 16], [b.share, 16], ...b.addons.map((t) => [t, 10]), [b.scene, 10], [b.view, 10]].filter(([t]) => t !== null);
  const buttons = items.reduce((s, [t, pad]) => s + t.length * METRICS.CHAR_PX + pad, 0) + 4 * (items.length - 1);
  return 16 + 16 + left + buttons;
}

/** The px a strip needs at a level, the buttons' texts, `hide` (buttonTexts) and `drop` (metersPx) as given. */
function needPx(level, left, scene, grid, addons, share, hide = {}, drop = []) {
  const bt = buttonTexts(level, scene, grid, null, addons, share, hide);
  const l = typeof left === "function" ? left(level, { drop }) : left;
  if (level === "icons") return iconsNeedPx(bt, l);
  const b = allTexts(bt);
  return METRICS.MARGIN + l + b.reduce((s, t) => s + t.length * METRICS.CHAR_PX + METRICS.BTN_PAD, 0) + METRICS.GAP * b.length;
}

/**
 * The most words that fit: "full", "short" or "icons". `width` is the strip's
 * width in px (null or not a number when unknown, which gives "short": the
 * scene name is the first to go); `left` is leftPx(...) of what sits before
 * the buttons, or a function of the level (and, second, `{drop}`) for what's
 * drawn differently per level (the meters). Icons is the floor, whether or not it fits.
 */
export function stripFit(width, left, scene, grid, addons = [], share = false) {
  if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) return "short";
  for (const level of LEVELS) if (needPx(level, left, scene, grid, addons, share) <= width) return level;
  return "icons";
}

/** The px a strip has over once `plan` (stripPlan) is drawn, below 0 when it doesn't fit. Same args as stripFit; 0 for a width not known. */
export function spareRoom(width, left, scene, grid, addons, share, plan) {
  if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) return 0;
  return width - needPx(plan.level, left, scene, grid, addons, share, plan.hide, plan.drop);
}

/**
 * One footer meter as stripPlan sees it, or null for a view with nothing: `used` is the % of the reading
 * the icons level shows (tighterReading; -1 for a placeholder), `over` whether either window is past its
 * warning, `line` the text a dropped meter leaves in the others' tooltips ("Codex: 5h 27% · wk 12%").
 */
export function meterCandidate(key, view, label) {
  if (!view) return { key, used: -1, over: false, line: null };
  const both = [view.five, view.week].filter(Boolean);
  const shown = tighterReading(view);
  const used = shown.five?.used ?? shown.week?.used ?? -1;
  return { key, used, over: both.some((w) => w.over), line: `${label}: ${both.map((w) => w.text).join(" · ")}` };
}

/**
 * Which meters are shown, in the order stripPlan drops ties: Antigravity, Codex, Claude. A pane's
 * placeholder is a meter with nothing to lose. Same args as metersPx.
 */
export function meterCandidates({ usage = null, quota = null, codex = {}, usageMeter = false, agy = null, agyPresent = false } = {}) {
  const out = [];
  if (agy) out.push(meterCandidate("agy", agy, METER_TEXT.agy));
  else if (agyPresent) out.push(meterCandidate("agy", null));
  if (quota) out.push(meterCandidate("codex", quota, METER_TEXT.codex));
  else if (codex.present && usageMeter) out.push(meterCandidate("codex", null));
  if (usage) out.push(meterCandidate("claude", usage, METER_TEXT.claude));
  return out;
}

/**
 * What the strip draws: `{level, hide, drop}`. The level is stripFit's. At icons, once the meters and
 * icons still don't fit, first the share (while off) and grid buttons go (`hide`, both have keys); then,
 * while it still doesn't fit, the meter with the lowest % (`meters`: meterCandidates), never one past its
 * warning and never the last one, goes (`drop`, metersPx's names), its reading left to the tooltips.
 * While `blocked` (a needs-you count shows) and it still doesn't fit, the over-warning meters other than the tightest go too.
 * The grid button stays while `grid` is open.
 * `left` is stripFit's, called as left(level, {drop}). A tie drops the earlier meter in `meters`.
 */
export function stripPlan(width, left, scene, grid, addons = [], share = false, meters = [], blocked = false) {
  const level = stripFit(width, left, scene, grid, addons, share);
  const plan = { level, hide: {}, drop: [] };
  if (level !== "icons" || typeof width !== "number" || !Number.isFinite(width) || width <= 0) return plan;
  const fits = () => needPx(level, left, scene, grid, addons, share, plan.hide, plan.drop) <= width;
  if (fits()) return plan;
  plan.hide = { share: true, view: !grid };
  const live = [...meters];
  while (!fits() && live.length > 1) {
    const candidates = live.filter((m) => !m.over);
    if (candidates.length === 0) break;
    const quietest = candidates.reduce((a, m) => (m.used < a.used ? m : a));
    live.splice(live.indexOf(quietest), 1);
    plan.drop.push(quietest.key);
  }
  // A needs-you count never gives way: if only over-warning meters are left and it still doesn't fit,
  // all but the tightest (highest %) may go too.
  while (blocked && !fits() && live.length > 1) {
    const tightest = live.reduce((a, m) => (m.used > a.used ? m : a));
    const rest = live.filter((m) => m !== tightest);
    const quietest = rest.reduce((a, m) => (m.used < a.used ? m : a));
    live.splice(live.indexOf(quietest), 1);
    plan.drop.push(quietest.key);
  }
  return plan;
}
