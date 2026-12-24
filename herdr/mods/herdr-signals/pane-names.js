// A Run card's or a log's terminal is named after its card (kit-rail/look.js
// splitNamed). When Herdr hadn't listed the new pane at the split, the wait is
// kept in kit.paneNames and named here, on a later poll, by the command it
// runs: a pane split by hand meanwhile isn't the run's. Pure: no herdr
// globals, no I/O.

/** How long a split may take to be listed before it is left unnamed (look.js PANE_NAME_FOR). */
export const PANE_NAME_FOR = 10_000;

/** The terminal panes in `tab` that `before` (pane ids) didn't have (look.js newPanes). */
export function newPanes(before, panes, tab) {
  return (panes ?? []).filter((p) => p.tab === tab && p.terminal && !before.includes(p.pane)).map((p) => p.pane);
}

/** kit.paneNames before a split in `tab`: {busy, rest} (look.js claimTab). */
export function claimTab(waits, tab, now) {
  const live = (Array.isArray(waits) ? waits : []).filter((w) => w && now - w.at >= 0 && now - w.at < PANE_NAME_FOR);
  return { busy: live.some((w) => w.tab === tab), rest: live.filter((w) => w.tab !== tab) };
}

/** Whether a terminal started with `have` runs the split's `argv`: Herdr may put its own login shell in front. */
function runs(have, argv) {
  if (!Array.isArray(have) || !Array.isArray(argv) || !argv.length || have.length < argv.length) return false;
  return argv.every((x, i) => x === have[have.length - argv.length + i]);
}

/**
 * One poll over kit.paneNames: {renames: [{pane, name}], left: the waits still
 * waiting}. A wait names the new terminal in its tab that runs its own command
 * (`terminals`, Herdr's list, has each one's argv); one that can't be told is
 * never named. With two it goes unnamed, never a guess; past PANE_NAME_FOR it
 * goes too. A tab holds one wait at most (claimTab).
 */
export function nameStep(waits, panes, terminals, now) {
  const renames = [], left = [];
  for (const w of Array.isArray(waits) ? waits : []) {
    if (!w || !Array.isArray(w.before) || !(now - w.at >= 0 && now - w.at < PANE_NAME_FOR)) continue;
    const own = new Set((terminals ?? []).filter((t) => runs(t?.argv, w.argv)).map((t) => t.address));
    const fresh = newPanes(w.before, (panes ?? []).filter((p) => own.has(p.terminal)), w.tab);
    if (fresh.length === 1) renames.push({ pane: fresh[0], name: w.name });
    else if (fresh.length === 0) left.push(w);
  }
  return { renames, left };
}
