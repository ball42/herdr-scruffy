// The rail's alert arrows: when a Claude flares (blocked and unseen), an arrow
// at the rail's edge points at it, flaring on the card's own beat. The edge
// comes from the rail's order relative to the Claude you're in (the "here"
// card): earlier in the order is the top edge (◀ in a row), later the bottom
// (▶). The rail's rows and the chips have no set size, so the order decides there, not
// the scroll position. The spotlight's strip has cards of one width, so its arrows
// go by where it is scrolled: only a card out of view gets one (stripArrows).
import { div } from "gpui-kit";
import { hoverFill, restTheme } from "./here.js";
import { ORANGE } from "./look.js";
import { ground } from "./tray.js";
import { stop } from "./stops.js";

/** What clicking the arrow does (config `alert_arrow`, published as kit.alertArrow). */
export const ARROW_MODES = ["scroll-switch", "scroll", "switch"];

/** A Claude whose card is flaring: blocked, unseen, not snoozed. */
export function flaring(a) {
  return a?.attention?.kind === "blocked" && Boolean(a.attention.pulse) && !a.snoozed;
}

/**
 * One side's target: the Claude that blocked last (latest attention.since: the
 * one behind Herdr's latest sound), the nearest on a tie, with how many more
 * flaring Claudes lie that way. `list` is in nearest-first order.
 */
function target(list) {
  if (!list.length) return null;
  const last = list.reduce((best, a) => ((a.attention.since ?? 0) > (best.attention.since ?? 0) ? a : best));
  return { address: last.address, name: last.name, more: list.length - 1 };
}

/**
 * Each edge's target among the flaring Claudes before `here` in the rail's
 * order, and after it. With `here` not on the rail (or null), every flaring
 * Claude is before.
 */
export function alertArrows(agents, here) {
  const at = agents.findIndex((a) => a.address === here);
  const before = [];
  const after = [];
  agents.forEach((a, i) => {
    if (a.address === here || !flaring(a)) return;
    if (at < 0 || i < at) before.push(a);
    else after.push(a);
  });
  return { before: target(at < 0 ? before : before.reverse()), after: target(after) };
}

/** A strip card's width and the gap between two, in px. */
export const CELL = 220;
export const CELL_GAP = 6;
const STEP = CELL + CELL_GAP;

/** Which way card `i` is out of a strip scrolled to `left` with `view` px on screen, or null when it is wholly in view. */
function outOf(i, left, view) {
  const start = i * STEP;
  const seen = Math.min(start + CELL, left + view) - Math.max(start, left);
  if (seen >= Math.min(CELL, view) - 1) return null;
  return start < left ? "before" : "after";
}

/**
 * The strip's arrows: each end's target among the flaring `cards` out of view that way (never `here`).
 * `at` is `{left, view, full}`: how far it is scrolled, the px of cards on screen, and what that would be with no
 * arrow beside them. An arrow takes room itself, so the cards are looked at without one first: when they are all
 * in view then, an arrow that is up goes. None until Herdr has laid the strip out (`at` null).
 */
export function stripArrows(cards, here, at) {
  const none = { before: null, after: null };
  if (!at || !(at.view > 0)) return none;
  const waits = cards.map((a, i) => ({ a, i })).filter(({ a }) => a.address !== here && flaring(a));
  const full = Math.max(at.view, at.full ?? 0);
  const left = Math.min(at.left, Math.max(0, cards.length * STEP - CELL_GAP - full));
  if (waits.every(({ i }) => outOf(i, left, full) === null)) return none;
  const out = (side) => waits.filter(({ i }) => outOf(i, at.left, at.view) === side).map(({ a }) => a);
  return { before: target(out("before").reverse()), after: target(out("after")) };
}

/**
 * What one click does in `mode` for the card at rail row `row` (-1: gone):
 * the row to scroll to, whether to flare the card, and whether to switch to
 * its Claude. An unknown mode acts as "scroll-switch".
 */
export function arrowAction(mode, row) {
  const m = ARROW_MODES.includes(mode) ? mode : "scroll-switch";
  if (row < 0) return { scroll: null, flash: false, switch: false };
  const scroll = m !== "switch";
  return { scroll: scroll ? row : null, flash: scroll, switch: m !== "scroll" };
}

/**
 * How the arrow's switch reaches its Claude in `view` (shared kit.view): in the
 * grid, as a card click does (it swaps the spotlight); elsewhere by focusing its
 * terminal, since a card click in the focus view opens the grid.
 */
export function switchVia(view) {
  return view === "grid" ? "card" : "focus";
}

const GLYPH = { up: "▲", down: "▼", left: "◀", right: "▶" };

/**
 * One edge's arrow, a named button: the direction, ✋, the Claude's name and
 * "+N" for the others that way, in the needs-you colour. `lit` is the card's
 * own flare state (Flares.lit), so the arrow flares on the card's beat with the
 * same rise and fade as Flares.overlay.
 */
export function arrowButton({ dir, target, lit, t, onClick }) {
  const fill = ground(t); // solid: it stands on the bar itself, where a picture may show through
  const word = (text, size = 12, ink = ORANGE) => div().flex_none().text_size(size).text_color(ink).child(text);
  // A Tab stop: GPUI counts Enter or Space on it as a click; the ring is a shape, not a colour.
  let el = stop(div().id(`alert-arrow-${dir}`), `alert-arrow-${dir}`, `Needs you: ${target.name}`).relative().flex().flex_none().items_center().gap(5)
    .px(8).py(4).rounded(6).border(1).border_color(ORANGE).bg(fill).cursor_pointer()
    .hover((st) => st.bg(hoverFill(t, fill))).focus((st) => st.border_2().border_color(t.foreground))
    .tooltip(`Needs you: ${target.name}`)
    .on_click((e, cx) => onClick(e, cx))
    .child(word(GLYPH[dir] ?? "▲", 10))
    .child(word("✋"))
    // Capped, so a long name can't squeeze the chip row's list to nothing.
    .child(div().min_w(0).max_w(140).truncate().text_size(12).text_color(t.foreground).child(target.name));
  if (target.more > 0) el = el.child(word(`+${target.more}`, 11, restTheme(t, "rail").needsInk));
  return el.child(div().id(`alert-arrow-${dir}-flare`).absolute().inset_0().rounded(6).bg(ORANGE)
      .opacity(lit ? 0.7 : 0)
      .transition("opacity", lit ? { duration: 120, easing: "ease-out" } : { duration: 1200, easing: "ease-in" }));
}
