// kit-spaces' pure half: what a space row keeps as the sidebar narrows, and what
// a compact rail cell shows. main.js draws from these; tests/kit-spaces.test.js
// runs them under Node.
//
// MARK, EMOJI, spaceAvatar, glyph and tone are Herdr's shipped spaces mod's own
// (Apache License 2.0, LICENSE beside this file), moved here unchanged.

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.
export const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

// Keep the whole leading emoji in the avatar (same rule in spaces and picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
export const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;
export function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}

// A space speaks up only when something in it needs you.
export function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

export function tone(t, status) {
  return t[status] ?? t.unknown;
}

/** The avatar's fill for a stored color: a `#rrggbb` as is, a palette name through MARK, else the theme's. */
export function fillOf(color, t) {
  const c = color ?? "ansi6";
  return c.startsWith("#") ? c : (MARK[c] ?? t[c]);
}

// Below this sidebar width the list is the compact rail (the shipped mod's threshold).
export const RAIL_BELOW = 160;
// Below this one, rows trade some padding for the name (the kit's sidebar is 200).
export const SNUG_BELOW = 200;
export const RAIL_CELL = 32;
export const AVATAR = 18;
// A repo·branch tail, once shown, keeps at least this much (the shipped mod's SIDE_MIN).
export const SIDE_MIN = 48;
// The sizes rows draw their text at.
export const NAME_SIZE = 13;
export const TAIL_SIZE = 11.5;
// Gap between the tail's pieces (repo·branch, ↑N, ↓N).
export const TAIL_GAP = 5;
// The list's scrollbar track, kept free in case it takes layout width rather than overlaying.
export const SCROLLBAR = 8;
// A worktree row's branch icon, after its indent.
const BRANCH_ICON = 13;

/** The sidebar's width, or null when the layout doesn't give one in px. */
export function sidebarWidth(tree) {
  const find = (n) => {
    if (n?.id === "sidebar") return n;
    for (const c of n?.children ?? []) {
      const hit = find(c);
      if (hit) return hit;
    }
    return null;
  };
  const px = find(tree)?.size?.px;
  return typeof px === "number" && Number.isFinite(px) ? px : null;
}

/** The compact rail: the sidebar's own width says so (dragging its edge narrows it too). */
export const isRail = (width) => width !== null && width < RAIL_BELOW;

/**
 * Paddings at `width`: the list's side padding, each row's, the gap after the
 * avatar, and a worktree row's indent before its branch icon.
 */
export function spacing(width) {
  return width !== null && width < SNUG_BELOW ? { list: 2, row: 4, gap: 7, indent: 10 } : { list: 8, row: 8, gap: 9, indent: 22 };
}

// One character's advance in ems, on the generous side for the system UI font,
// so a row drops a piece slightly early rather than clipping it.
function charEm(ch) {
  const cp = ch.codePointAt(0);
  if (cp >= 0x2e80 || (cp >= 0x1f000 && cp <= 0x1ffff)) return 1.15; // CJK, emoji
  if (/[il.,:;'|!jtfI\[\]()\/]/.test(ch)) return 0.32;
  if (ch === " ") return 0.3;
  if (/[mwMW@%]/.test(ch)) return 0.88;
  if (/[A-Z]/.test(ch)) return 0.7;
  if (/[0-9]/.test(ch)) return 0.62;
  return 0.58;
}

/** Estimated width in px of `text` drawn at `size`. */
export function textWidth(text, size) {
  let em = 0;
  for (const ch of String(text ?? "")) em += charEm(ch);
  return Math.ceil(em * size);
}

/** The px a row has for its name and tail at sidebar `width` (null: unknown, taken as Herdr's 268). */
export function nameRoom(width, tree = false) {
  const w = width ?? 268;
  const s = spacing(width);
  const lead = (tree ? s.indent + BRANCH_ICON : AVATAR) + s.gap;
  return Math.max(0, w - 2 * s.list - 2 * s.row - lead - SCROLLBAR);
}

/**
 * The repo·branch text after a space's name, only what's unusual: the repo or
 * branch goes when the name already says it (a worktree is named after its
 * branch), and master/main go, since nearly every space is on one. Herdr's rule.
 */
export function tailText(g, tree, name) {
  const raw = g.branch ?? "detached";
  const fullName = name.toLowerCase();
  const emoji = EMOJI.exec(name)?.[0];
  const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
  const same = (a) => {
    const text = a.toLowerCase();
    return text === fullName || text === label;
  };
  const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
  const repo = tree || same(g.name) ? "" : g.name;
  return [repo, branch].filter(Boolean).join(" · ");
}

/** The ↑N and ↓N labels a repo's ahead/behind give, in drawing order. */
export function countLabels(g) {
  return [
    ...(g?.ahead > 0 ? [`↑${g.ahead}`] : []),
    ...(g?.behind > 0 ? [`↓${g.behind}`] : []),
  ];
}

/**
 * What a row keeps at sidebar `width`. Detail goes in a fixed order as the row
 * narrows: the ↑N/↓N counts first, then the repo·branch text; the name is cut
 * only once both are gone. The counts stay while the whole name, the text at
 * least SIDE_MIN (or its own width, if less) and the counts fit; the text stays
 * while the whole name and that much of it fit.
 *   { where: "" | text, counts: [labels] }
 */
export function rowFit({ width, name, git, tree = false }) {
  if (!git) return { where: "", counts: [] };
  const where = tailText(git, tree, name);
  const labels = countLabels(git);
  const s = spacing(width);
  const room = nameRoom(width, tree);
  const nameW = textWidth(name, NAME_SIZE);
  const whereW = where ? Math.min(textWidth(where, TAIL_SIZE), SIDE_MIN) : 0;
  const countsW = labels.reduce((sum, l) => sum + textWidth(l, TAIL_SIZE), 0) + TAIL_GAP * Math.max(0, labels.length - 1);
  const keepWhere = Boolean(where) && nameW + s.gap + whereW <= room;
  const before = keepWhere ? nameW + s.gap + whereW + TAIL_GAP : nameW + s.gap;
  const keepCounts = labels.length > 0 && (keepWhere || !where) && before + countsW <= room;
  return { where: keepWhere ? where : "", counts: keepCounts ? labels : [] };
}

/**
 * A compact rail cell: the space's letter (or emoji) avatar on its tile, as its
 * full row shows it, in its state's ring (`tones`: look.js's ORANGE, BLUE and
 * INK), named on hover with the state's word.
 *   { avatar, fill, ring, label, active }
 */
export function railCell({ name, status, color, active }, t, tones) {
  const ring = ringFor(status, t, tones);
  return {
    avatar: spaceAvatar(name),
    fill: tileFill(color, t),
    ring,
    label: ring.word ? `${name} \u00b7 ${ring.word}` : name,
    active: Boolean(active),
  };
}

// ---- The avatar's state ring ----

// Most urgent first: Herdr's own order (herdr.d.ts, SpaceInfo.status).
const URGENCY = ["blocked", "done", "working", "idle"];

/** The most urgent of a space's agent statuses (blocked > done > working > idle), or null for none. */
export function mostUrgent(statuses) {
  let best = null;
  for (const s of statuses ?? []) {
    const i = URGENCY.indexOf(s);
    if (i >= 0 && (best === null || i < URGENCY.indexOf(best))) best = s;
  }
  return best;
}

// The ring sits off the tile by a surface gap, so a ring never touches a tile of a near colour.
export const RING_GAP = 2;
export const RING_WIDTH = 2;
// The corner badge: a disc holding the state's glyph.
export const BADGE = 11;

/**
 * How a space's tile shows `status`, in the scene's tones (`tones`: look.js's
 * ORANGE, BLUE and INK after useTheme). Every state but idle has a glyph or a
 * dashed ring, never colour alone; idle dims the tile; no agent shows nothing.
 *   { ring: colour | null, dashed, glyph, badge: colour | null, badgeInk, dim, word }
 */
export function ringFor(status, t, tones) {
  if (status === "blocked") return { ring: tones.orange, dashed: false, glyph: "✋", badge: tones.orange, badgeInk: tones.ink, dim: false, word: "needs you" };
  if (status === "done") return { ring: tones.blue, dashed: false, glyph: "✓", badge: tones.blue, badgeInk: bestInk(tones.blue), dim: false, word: "done" };
  if (status === "working") return { ring: t.muted ?? t.dim ?? t.foreground, dashed: true, glyph: "", badge: null, badgeInk: null, dim: false, word: "working" };
  if (status === "idle") return { ring: null, dashed: false, glyph: "", badge: null, badgeInk: null, dim: true, word: "idle" };
  return { ring: null, dashed: false, glyph: "", badge: null, badgeInk: null, dim: false, word: "" };
}

// ---- Scene colours ----

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const rgb = (hex) => HEX.exec(hex ?? "")?.slice(1).map((h) => parseInt(h, 16)) ?? null;
const hex2 = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");

/** `a` moved `by` (0..1) toward `b`, as `#rrggbb`; `a` unchanged when either isn't `#rrggbb`. */
export function mix(a, b, by) {
  const x = rgb(a), y = rgb(b);
  if (!x || !y) return a;
  return "#" + x.map((v, i) => hex2(v + (y[i] - v) * by)).join("");
}

/** WCAG relative luminance of a `#rrggbb`. */
export function luminance(hex) {
  const c = rgb(hex);
  if (!c) return 0;
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two `#rrggbb` colours. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

// Ink for a letter on a tile: white unless black reads better (the better of the two clears 4.5:1 on any fill).
const LIGHT_INK = "#ffffff";
const DARK_INK = "#000000";
/** The ink, white or near-black, that reads best on `fill`. */
export function bestInk(fill) {
  return contrast(fill, LIGHT_INK) >= contrast(fill, DARK_INK) ? LIGHT_INK : DARK_INK;
}

// How far a tile's own hue moves toward the scene's accent.
export const TILE_BLEND = 0.3;

/** A tile's fill in this scene: its stored colour blended toward the theme's accent. */
export function tileFill(color, t) {
  return mix(fillOf(color, t), t.accent, TILE_BLEND);
}

/**
 * Text for a quiet or idle row: the theme's dim colour, moved toward its
 * foreground until it clears 4.5:1 on the theme's background, the glass's own
 * colour. main.js passes a theme whose dim already reads on the glass over any
 * picture (bars.js), which this then keeps.
 */
export function quietInk(t) {
  const from = t.dim ?? t.muted ?? t.foreground;
  if (!rgb(from) || !rgb(t.background) || !rgb(t.foreground)) return t.foreground ?? from;
  for (let by = 0; by <= 1.0001; by += 0.05) {
    const c = mix(from, t.foreground, by);
    if (contrast(c, t.background) >= 4.5) return c;
  }
  return t.foreground;
}

// ---- The 24-hour activity line ----

export const HOURS = 24;
export const BAR_W = 3;
export const BAR_GAP = 1;
export const SPARK_H = 10;
// The line's width: 24 bars and the gaps between them.
export const SPARK_W = HOURS * BAR_W + (HOURS - 1) * BAR_GAP;
// Below this sidebar width no row draws the line.
export const SPARK_BELOW = 176;
// A row with counts keeps its line only while the counts would still fit this much narrower.
export const SPARK_SLACK = 16;

const HOUR = 3600;

/** The start of the local hour holding `nowMs`, in epoch seconds. */
function hourStart(nowMs) {
  const d = new Date(nowMs);
  d.setMinutes(0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

/**
 * Turns per hour for the last 24 hours from epoch-second `times`: 24 counts,
 * oldest first, the last the hour `nowMs` is in.
 */
export function hourBars(times, nowMs) {
  const bars = new Array(HOURS).fill(0);
  const last = hourStart(nowMs);
  const first = last - (HOURS - 1) * HOUR;
  for (const s of times ?? []) {
    if (!Number.isFinite(s) || s < first || s >= last + HOUR) continue;
    bars[Math.floor((s - first) / HOUR)] += 1;
  }
  return bars;
}

/** Turns since local midnight. */
export function turnsToday(times, nowMs) {
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  const from = d.getTime() / 1000;
  return (times ?? []).filter((s) => Number.isFinite(s) && s >= from && s <= nowMs / 1000 + HOUR).length;
}

const clock = (h) => ({ n: h % 12 === 0 ? 12 : h % 12, half: h < 12 ? "am" : "pm" });
/** A bar's tooltip: the hour it covers and its turns, "2 – 3 pm · 14 turns". `hour`: 0..23, local. */
export function barLabel(hour, turns) {
  const a = clock(hour), b = clock((hour + 1) % 24);
  const span = a.half === b.half ? `${a.n} – ${b.n} ${b.half}` : `${a.n} ${a.half} – ${b.n} ${b.half}`;
  return `${span} · ${turns} turn${turns === 1 ? "" : "s"}`;
}

/** The local hour (0..23) bar `i` of hourBars covers. */
export function barHour(i, nowMs) {
  return new Date((hourStart(nowMs) - (HOURS - 1 - i) * HOUR) * 1000).getHours();
}

/** Claude Code's project folder name for a path: each character outside [A-Za-z0-9] becomes "-". */
export function slugOf(path) {
  return String(path ?? "").replace(/\/+$/, "").replace(/[^A-Za-z0-9]/g, "-");
}

/**
 * Whether a row draws its activity line at sidebar `width`. The line is the
 * first detail to go as the sidebar narrows: it needs SPARK_BELOW, room for its
 * 24 bars under the name, and, on a row with ↑N/↓N counts, room for those
 * counts with SPARK_SLACK to spare, so it is gone before they are.
 */
export function sparkFits({ width, name, git, tree = false }) {
  if (width !== null && width < SPARK_BELOW) return false;
  if (nameRoom(width, tree) < SPARK_W) return false;
  if (!countLabels(git).length) return true;
  const narrower = width === null ? null : width - SPARK_SLACK;
  return rowFit({ width: narrower ?? 268 - SPARK_SLACK, name, git, tree }).counts.length > 0;
}

/** Each bar's height in px: SPARK_H for the busiest hour on screen (`max`), 2 for any turn at all, 1 for none. */
export function barHeight(turns, max) {
  if (!turns) return 1;
  return Math.max(2, Math.round((turns / Math.max(1, max)) * SPARK_H));
}

// ---- The project's own icon ----

export const FAVICON_NAMES = ["favicon.svg", "favicon.png", "favicon.ico", "icon.svg", "apple-touch-icon.png"];
export const FAVICON_DIRS = ["public", "static", "app", "src/app", "web", ""];

/** Where to look for a repo's icon, in order: each name in each folder, the first hit wins. */
export function faviconCandidates(top) {
  const root = String(top).replace(/\/+$/, "");
  return FAVICON_NAMES.flatMap((n) => FAVICON_DIRS.map((d) => (d ? `${root}/${d}/${n}` : `${root}/${n}`)));
}

// Any tracked file can be the icon when the folders above hold none. Best first; a tie goes to the shallower path.
const DEEP_NAMES = [
  ...FAVICON_NAMES.map((n) => new RegExp(`^${n.replace(/\./g, "\\.")}$`)),
  /^icon\.png$/,
  /^(apple-touch-icon|icon)-\d+(x\d+)?\.png$/,
];
const APP_ICON = /(^|\/)appicon\.appiconset\/[^/]+\.png$/;
// Folders whose icons belong to something other than the project itself.
const NOT_OURS = /(^|\/)(node_modules|vendor|vendored|third_party|tests?|__tests__|fixtures|templates|examples?|docs?|dist|build)\//;

/** The git pathspecs that list every file deepIcons could pick. */
export const ICON_PATHSPECS = ["favicon.*", "icon.*", "icon-*.png", "apple-touch-icon*.png", "AppIcon.appiconset/*.png"].map((p) => `:(glob,icase)**/${p}`);

/** A repo's tracked files (paths from its top) that look like its own icon, best first. */
export function deepIcons(files) {
  const ranked = [];
  for (const file of files) {
    const path = String(file).toLowerCase();
    if (!path || NOT_OURS.test(path)) continue;
    const name = path.split("/").pop();
    let rank = DEEP_NAMES.findIndex((re) => re.test(name));
    if (APP_ICON.test(path)) rank = DEEP_NAMES.length + (/dark|tinted/.test(name) ? 1 : 0);
    if (rank >= 0) ranked.push({ file, rank, depth: path.split("/").length });
  }
  return ranked.sort((a, b) => a.rank - b.rank || a.depth - b.depth || (a.file < b.file ? -1 : 1)).map((r) => r.file);
}

const trimmed = (path) => String(path).replace(/(.)\/+$/, "$1");
const underHome = (path, home) => (path === "~" || path.startsWith("~/") ? home + path.slice(1) : path);

/**
 * Config `space_icons`' file, read: {repo folder: icon file}. Either may start with `~/`; an icon
 * file may also be relative to the map's own folder. {} when the text isn't a JSON object.
 */
export function parseIconMap(text, mapPath, home) {
  let raw;
  try { raw = JSON.parse(text); } catch { return {}; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const dir = underHome(String(mapPath), home).replace(/\/[^/]*$/, "");
  const icons = {};
  for (const [repo, icon] of Object.entries(raw)) {
    if (!repo || typeof icon !== "string" || !icon) continue;
    const file = underHome(icon, home);
    icons[trimmed(underHome(repo, home))] = file.startsWith("/") ? file : `${dir}/${file}`;
  }
  return icons;
}

/** Config `space_icons` as an absolute path, or null when it's empty or not a path from `/` or `~/`. */
export function iconMapPath(value, home) {
  const path = typeof value === "string" ? underHome(value.trim(), home) : "";
  return path.startsWith("/") ? path : null;
}

/** The mapped icon for a checkout: by its own folder, else (a worktree) by its main checkout's, which holds `common`, the .git folder. */
export function mappedIcon(icons, top, common) {
  const main = /\/(\.git|\.bare)$/.test(common ?? "") ? common.replace(/\/[^/]+$/, "") : null;
  for (const at of [trimmed(top), main]) if (at && Object.hasOwn(icons, at)) return icons[at];
  return null;
}

/** A short stable hash of a string (FNV-1a, 32 bits), as 8 hex digits. */
export function fnv(text) {
  let h = 0x811c9dc5;
  for (const ch of String(text)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** The cached copy's path under Herdr's home, keyed by the icon's path and mtime: an SVG stays one, the rest become PNG. */
export function faviconFile(path, mtime) {
  const ext = /\.svg$/i.test(path) ? "svg" : "png";
  return `favicons/${fnv(path)}-${mtime}.${ext}`;
}

const ICON_COPY = /^[0-9a-f]{8}-\d+\.(?:png|svg)$/;

/** The files of `dir` (Herdr's favicons folder) among `paths` that are named as faviconFile names a copy, and that none of `used` (its names) is. */
export function staleIcons(paths, dir, used) {
  const kept = new Set(used);
  return paths.filter((p) => {
    const name = p.startsWith(`${dir}/`) ? p.slice(dir.length + 1) : "";
    return ICON_COPY.test(name) && !kept.has(`favicons/${name}`);
  });
}

/** The activity command's output for one day: each project folder's turn times (epoch s). Anything malformed is skipped. */
export function turnsBySlug(day) {
  const out = {};
  for (const p of Array.isArray(day?.projects) ? day.projects : []) {
    if (typeof p?.slug !== "string" || !Array.isArray(p.turn_times)) continue;
    out[p.slug] = [...(out[p.slug] ?? []), ...p.turn_times.filter(Number.isFinite)];
  }
  return out;
}

/** Config `activity_command` as kit.activity carries it: a non-empty list of strings, else null (no line). */
export function activityCommand(v) {
  return Array.isArray(v) && v.length > 0 && v.every((a) => typeof a === "string" && a !== "") ? v : null;
}

/**
 * herdr-signals' kit.strain line for a machine (null: this computer), or null: the reason a
 * machine is strained, in words ("disk 96% full"). Anything odd in the feed is no line.
 */
export function strainFor(feed, machine) {
  if (!Array.isArray(feed)) return null;
  const e = feed.find((x) => x && typeof x === "object" && (x.machine ?? null) === (machine ?? null) && typeof x.text === "string" && x.text.trim());
  return e ? e.text : null;
}

/** The strain line's words: under a machine's header "⚠ disk 96% full"; with no headers it names the machine too. */
export const strainLabel = (text, machine, headed) => (headed ? `⚠ ${text}` : `⚠ ${strainTip(text, machine)}`);

/** "mini: disk 96% full", the tooltip and the narrow rail's words. */
export const strainTip = (text, machine) => `${machine ?? "This computer"}: ${text}`;
