// The rail's "you are here": the bar and fill on the focused terminal's
// card, and when to scroll that card into view. Colours come from
// kit.here, which herdr-signals works out per theme (colour.js).
import { div } from "gpui-kit";
import { BLUE, cardFills, flat, headerFills, quietInk } from "./look.js";

/**
 * The 5-px bar on the left edge of the focused Claude's card, the card's
 * full height inside its border, so it sits inside a needs-you outline too.
 * Draw it inside the card's own bordered element.
 */
export function hereBar(tones, t) {
  return div().absolute().left(1).top(2).bottom(2).w(5).rounded_full().bg(tones?.here ?? t.foreground);
}

/** The focused card's border width, a half pixel over the usual 1. */
export const HERE_BORDER = 1.5;

/**
 * The focused, unblocked card's border in kit.here's colour (a blocked one
 * keeps its needs-you outline). The border is 0.5 px thicker than the usual
 * 1, so the padding (`pad`: the card's own l, r and optional y) gives it back
 * and the card's size and text don't move when focus arrives.
 */
export function hereBorder(el, tones, t, pad) {
  el = el.border(HERE_BORDER).border_color(tones?.here ?? t.foreground).pl(pad.l - 0.5).pr(pad.r - 0.5);
  return pad.y === undefined ? el : el.py(pad.y - 0.5);
}

/**
 * The border for a focused card, or the card unchanged: a state outline
 * (blocked, done: whatever outline() in look.js draws in colour) always
 * wins, and a card that isn't focused has none.
 */
export function hereOutline(el, current, kind, tones, t, pad) {
  if (!current || kind === "blocked" || kind === "done") return el;
  return hereBorder(el, tones, t, pad);
}

/**
 * The left padding every card keeps, focused or not, so its text doesn't
 * move when the bar arrives: the bar's 6 px plus the card's usual gap.
 */
export const HERE_PAD = { card: 16, chip: 14, open: 17 };

/**
 * Each card's padding, shared by the card's own element and its here border
 * so the two can't drift: l is the bar's room, r and y the usual right and
 * vertical padding (y unset for the compact cell, which has a fixed height).
 */
export const CARD_PAD = { l: HERE_PAD.card, r: 10, y: 6 };
export const QUIET_PAD = { l: HERE_PAD.card, r: 10, y: 3 };
export const CHIP_PAD = { l: HERE_PAD.chip, r: 8 };
export const OPEN_PAD = { l: HERE_PAD.open, r: 11, y: 10 };

/** The focused Claude's card fill. */
export function hereFill(tones, t) {
  return tones?.hereFill ?? t.selected;
}

/**
 * The theme to draw the focused card, or an open one, with: `t` with its muted and
 * dim taken toward the foreground just as far as they need to read 4.5:1 on
 * every fill there. The theme's own are meant for the rail's darker one. The fills:
 * the card's, a hovered or picked row on it, and the boxes in it.
 */
export function cardTheme(t, tones, current) {
  const cards = cardFills(t, current ? { hereFill: flat(hereFill(tones, t), t.raised) } : null);
  const fills = [...cards, ...cards.map((c) => flat(`${BLUE}14`, c)), ...headerFills(t)].filter(Boolean);
  return { ...t, muted: quietInk(t, fills), dim: quietInk({ ...t, muted: t.dim }, fills) };
}

/**
 * Whether to scroll this render: only when the focused terminal changed since
 * the last scroll (never on the first render), and only to a Claude on the rail.
 * @param prev the terminal last scrolled to or first seen (undefined before the first render)
 * @param focus the focused terminal now, or null
 * @param index that terminal's row index this render, or -1
 * @returns {{index: number|null, prev: string|null}}
 */
export function scrollStep(prev, focus, index) {
  if (prev === undefined || focus === null) return { index: null, prev: focus };
  if (focus === prev) return { index: null, prev };
  // Focus moved to a terminal with no card yet (a Claude just starting, or a
  // shell): keep the move pending, so the card is scrolled to once it appears.
  if (index < 0) return { index: null, prev };
  return { index, prev: focus };
}

/**
 * The rail list's rows in order, as plain records the render draws: the
 * multi-select bar, the add-on rows marked `top`, each Claude (its `tray` says which space's tray it is
 * drawn in and where: the first row carries the heading and the top edge, the
 * last the bottom edge, every row the side edges), each ended agent that can be
 * resumed at the foot of its space's tray (kind "resume"; a space with no agent
 * left gets a tray for it), the "no Claudes" line, then the loose rows under their heading. `rowOf` is each Claude's own row index,
 * for ScrollHandle.scroll_to_item.
 * @param agents the rail's Claudes in the rail's order (order.js): grouped by space, or Active first, where a space can come twice
 * @param opts {bar: whether the multi bar shows, loose: the add-on rows, resume: the model's resume rows}
 */
export function railRows(agents, { bar = false, loose = [], resume = [] } = {}) {
  const rows = [];
  const rowOf = {};
  if (bar) rows.push({ kind: "bar" });
  for (const r of loose) if (r.top) rows.push({ kind: "top", r });
  const under = loose.filter((r) => !r.top);
  let prev = null;
  // A tray's last row closes it: "last", or "only" when it is also the first.
  const close = () => { if (prev) prev.tray.pos = prev.tray.pos === "first" ? "only" : "last"; };
  const add = (kind, a) => {
    const fresh = !prev || a.space !== prev.a.space;
    if (fresh) close();
    const row = { kind, a, tray: { a: fresh ? a : prev.tray.a, pos: fresh ? "first" : "mid" } };
    if (kind === "claude") rowOf[a.address] = rows.length;
    rows.push(row);
    prev = row;
  };
  const ended = [...resume];
  const endedIn = (space) => { for (let i = 0; i < ended.length;) { if (ended[i].space === space) add("resume", ended.splice(i, 1)[0]); else i++; } };
  agents.forEach((a, i) => {
    add("claude", a);
    // After the space's last row: Active first can split a space into two trays.
    if (!agents.slice(i + 1).some((b) => b.space === a.space)) endedIn(a.space);
  });
  while (ended.length) endedIn(ended[0].space);
  close();
  if (!agents.length && !resume.length && !bar) rows.push({ kind: "empty" });
  if (under.length) {
    rows.push({ kind: "looseHead" });
    for (const r of under) rows.push({ kind: "loose", r });
  }
  return { rows, rowOf };
}
