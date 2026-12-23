// How wide a text is drawn: a mod can't measure one. kit-pane's copy is the source; kit-rail has a copy
// (tests/look.test.js). Pure.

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

/** A character not in WIDTHS, at 12 px: the widest, so an estimate is never what lets a button clip. */
export const UNKNOWN = 12;

/** How wide `s` is drawn at `px` text, from WIDTHS. */
export function textPx(s, px) {
  return [...String(s ?? "")].reduce((w, c) => w + (WIDTH.get(c) ?? UNKNOWN), 0) * px / 12;
}

/** A pill's text size, and its px(6) both sides with its border (look.js `pill`). */
export const PILL_TEXT = 11;
export const PILL_SIDES = 14;
export const pillPx = (s) => textPx(s, PILL_TEXT) + PILL_SIDES;
