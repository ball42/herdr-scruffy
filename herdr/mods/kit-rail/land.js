// Where the keyboard goes after the rail opens a Claude. A click on a rail
// card or chip leaves the keyboard on the rail (its root tracks focus), so
// typing would go nowhere. The rail hands the keyboard to that Claude's
// terminal with pane.focus {terminal} right after the jump (Herdr's focused()
// notes: it prefers the visible layout terminal block). Pure: main.js does the calls.
//
// That first call can miss: a jump to another space reloads the rail (any timer
// it set is stranded), and the grid's re-tile of the new space can move the
// cursor onto the model pane behind it. So the rail also leaves a request in
// shared "kit.land" for herdr-signals, which checks it every LAND_CHECK_MS and
// sends pane.focus again until Herdr reports the keyboard there
// (herdr-signals/grid.js landPick).

/**
 * What to do once cardClick's `act` ({focus}, {grid} or {spotlight}) has run
 * for a Claude in `space`. Returns {terminal, request}: the terminal to focus
 * now, and the "kit.land" value (without its `at`) to leave for herdr-signals;
 * null when there is nothing to land on.
 */
export function keyboardLanding(act, space = null) {
  const terminal = act?.focus ?? act?.grid ?? act?.spotlight ?? null;
  if (!terminal) return null;
  return { terminal, request: { address: terminal, space, grid: Boolean(act.grid) } };
}

/**
 * What a double-click on a rail card (or its ↗ open) does: always the
 * spotlight, whatever tiles are up. `g` is cardClick's {view, space}. A Claude
 * of the grid's space swaps in at once ({spotlight}); from the focus view or
 * another space the grid opens on it ({grid, spot}), and herdr-signals
 * spotlights it once its space is shown (gridLanding).
 */
export function spotClick(address, space, g) {
  return g?.view === "grid" && space === g.space ? { spotlight: address } : { grid: address, spot: true };
}
