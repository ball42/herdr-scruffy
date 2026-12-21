// A Run card's or a log's terminal is named after its card (kit-rail/look.js
// splitNamed). When Herdr hadn't listed the new pane at the split, the wait is
// kept in kit.paneNames and named here, on a later poll. Pure: no herdr
// globals, no I/O.

/** How long a split may take to be listed before it is left unnamed (look.js PANE_NAME_FOR). */
export const PANE_NAME_FOR = 10_000;

/** The terminal panes in `tab` that `before` (pane ids) didn't have (look.js newPanes). */
export function newPanes(before, panes, tab) {
  return (panes ?? []).filter((p) => p.tab === tab && p.terminal && !before.includes(p.pane)).map((p) => p.pane);
}

/** kit.paneNames with `wait` added (look.js queueName). */
export function queueName(waits, wait, now) {
  const kept = (Array.isArray(waits) ? waits : []).filter((w) => w && w.tab !== wait.tab && now - w.at >= 0 && now - w.at < PANE_NAME_FOR);
  return [...kept, wait];
}

/**
 * One poll over kit.paneNames: {renames: [{pane, name}], left: the waits still
 * waiting}. A wait whose tab now has one new terminal names it; with more than
 * one it goes unnamed, never a guess; past PANE_NAME_FOR it goes too.
 */
export function nameStep(waits, panes, now) {
  const renames = [], left = [];
  for (const w of Array.isArray(waits) ? waits : []) {
    if (!w || !Array.isArray(w.before) || !(now - w.at >= 0 && now - w.at < PANE_NAME_FOR)) continue;
    const fresh = newPanes(w.before, panes, w.tab);
    if (fresh.length === 1) renames.push({ pane: fresh[0], name: w.name });
    else if (fresh.length === 0) left.push(w);
  }
  return { renames, left };
}
