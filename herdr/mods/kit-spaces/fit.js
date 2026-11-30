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
 * A compact rail cell: the space's coloured letter (or emoji) avatar, as its
 * full row shows it, with its status glyph in the avatar's corner.
 *   { avatar, fill, glyph, glyphColor, label }
 */
export function railCell({ name, status, color, active }, t) {
  return {
    avatar: spaceAvatar(name),
    fill: fillOf(color, t),
    glyph: glyph(status),
    glyphColor: tone(t, status),
    label: name,
    active: Boolean(active),
  };
}
