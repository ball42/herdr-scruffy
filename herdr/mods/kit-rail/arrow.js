// The rail's alert arrows: when a Claude flares (blocked and unseen) and its card is scrolled out of view, or
// cut by the edge, an arrow at that edge points at it, flaring on the card's own beat: the top edge for one
// above (◀ in a row), the bottom for one below (▶). Never at a card in view. The spotlight's strip has cards of
// one width; the rail's rows and the chips have no set size, so main.js keeps the size Herdr tells of each and
// adds them up. A card whose place isn't known yet gets no arrow.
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

const NONE = { before: null, after: null };

/** Which way `span` ({from, to}) is out of a list scrolled to `left` with `view` px on screen, or null when it is wholly in view, or fills it. */
function outOf(span, left, view) {
  const seen = Math.min(span.to, left + view) - Math.max(span.from, left);
  if (seen >= Math.min(span.to - span.from, view) - 1) return null;
  return span.from < left ? "before" : "after";
}

/**
 * The arrows of a list that scrolls: each end's target among the flaring `agents` out of view that way (never
 * `here`). `spans` is where each one's card is, {from, to} in px from the list's start, or null while that isn't
 * known. `at` is `{left, view, full, total}`: how far it is scrolled, the px on screen, what that would be with no
 * arrow beside the list, and the px of all of it. An arrow takes room itself, so the cards are looked at without
 * one first: when they are all in view then, an arrow that is up goes. None until Herdr has laid the list out (`at` null).
 */
export function listArrows(agents, spans, here, at) {
  if (!at || !(at.view > 0)) return NONE;
  const waits = agents.map((a, i) => ({ a, span: spans[i] })).filter(({ a, span }) => span && a.address !== here && flaring(a));
  const full = Math.max(at.view, at.full ?? 0);
  const left = Number.isFinite(at.total) ? Math.min(at.left, Math.max(0, at.total - full)) : at.left;
  if (waits.every(({ span }) => outOf(span, left, full) === null)) return NONE;
  const out = (side) => waits.filter(({ span }) => outOf(span, at.left, at.view) === side).map(({ a }) => a);
  return { before: target(out("before").reverse()), after: target(out("after")) };
}

/** `sizes` one after another with `gap` between, from `start`: {spans, total}. Past a size that isn't known (undefined) no place is known (null), nor `total` (NaN). */
export function spansOf(sizes, gap = 0, start = 0) {
  let at = start;
  const spans = sizes.map((s) => {
    const from = at;
    at += (Number.isFinite(s) ? s : NaN) + gap;
    return Number.isFinite(at) ? { from, to: from + s } : null;
  });
  return { spans, total: sizes.length ? at - gap : start };
}

/** A strip card's width and the gap between two, in px. */
export const CELL = 220;
export const CELL_GAP = 6;

/** The strip's arrows (listArrows): `at` is `{left, view, full}`, or null. */
export function stripArrows(cards, here, at) {
  const { spans, total } = spansOf(cards.map(() => CELL), CELL_GAP);
  return listArrows(cards, spans, here, at && { ...at, total });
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
