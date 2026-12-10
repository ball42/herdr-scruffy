// The rail's "you are here": the bar and fill on the focused terminal's
// card, and when to scroll that card into view. Colours come from
// kit.here, which herdr-signals works out per theme (colour.js).
import { div } from "gpui-kit";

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
 * The Claudes the rail lists: all but the ones an add-on shows as a group
 * (`group`, docs/addons.md), keeping a grouped one that waits on the user, so
 * its question can be answered from the rail like any other. `open` is the
 * Claude whose card is open: it stays until the card closes, whatever its state.
 */
export function railAgents(agents, open = null) {
  return (agents ?? []).filter((a) => !a.group || a.status === "blocked" || a.address === open);
}

/**
 * The rail list's rows in order, as plain records the render draws: the
 * multi-select bar, the add-on rows marked `top`, each Claude (its `tray` says which space's tray it is
 * drawn in and where: the first row carries the heading and the top edge, the
 * last the bottom edge, every row the side edges), the "no Claudes" line, then
 * the loose rows under their heading. `rowOf` is each Claude's own row index,
 * for ScrollHandle.scroll_to_item.
 * @param agents the rail's Claudes, grouped by space in order
 * @param opts {bar: whether the multi bar shows, loose: the add-on rows}
 */
export function railRows(agents, { bar = false, loose = [] } = {}) {
  const rows = [];
  const rowOf = {};
  if (bar) rows.push({ kind: "bar" });
  for (const r of loose) if (r.top) rows.push({ kind: "top", r });
  const under = loose.filter((r) => !r.top);
  let prev = null;
  // A tray's last row closes it: "last", or "only" when it is also the first.
  const close = () => { if (prev) prev.tray.pos = prev.tray.pos === "first" ? "only" : "last"; };
  for (const a of agents) {
    const fresh = !prev || a.space !== prev.a.space;
    if (fresh) close();
    const row = { kind: "claude", a, tray: { a: fresh ? a : prev.tray.a, pos: fresh ? "first" : "mid" } };
    rowOf[a.address] = rows.length;
    rows.push(row);
    prev = row;
  }
  close();
  if (!agents.length && !bar) rows.push({ kind: "empty" });
  if (under.length) {
    rows.push({ kind: "looseHead" });
    for (const r of under) rows.push({ kind: "loose", r });
  }
  return { rows, rowOf };
}
