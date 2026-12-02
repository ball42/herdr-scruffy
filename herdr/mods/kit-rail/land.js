// Where the keyboard goes after the rail opens a Claude. A click on a rail
// card or chip leaves the keyboard on the rail (its root tracks focus), so
// typing would go nowhere. After the jump the rail hands the keyboard to that
// Claude's terminal with pane.focus {terminal} (Herdr's focused() notes: it
// prefers the visible layout terminal block). Pure: main.js does the calls.

/** How long after the jump the rail asks for the terminal, so the click's own focus handling is done first. */
export const LAND_AFTER_MS = 60;

/** A pending landing older than this is dropped (the grid switch it was for never happened). */
export const LAND_TTL_MS = 5000;

/**
 * What to do once cardClick's `act` ({focus}, {grid} or {spotlight}) has run.
 * `g` is {view, spotlight} from shared state. Returns {terminal, via}:
 *   "now"     the terminal is already on screen: ask for it after LAND_AFTER_MS;
 *   "signals" the layout has to change first (the grid is built, or a new spotlight
 *             applied): leave a request in shared "kit.land" for herdr-signals,
 *             which asks once the tile is in place (grid.js landPick).
 * null when there is nothing to land on.
 */
export function keyboardLanding(act, g) {
  if (act?.focus) return { terminal: act.focus, via: "now" };
  if (act?.grid) return { terminal: act.grid, via: "signals" };
  if (act?.spotlight) return { terminal: act.spotlight, via: g?.spotlight === act.spotlight ? "now" : "signals" };
  return null;
}
