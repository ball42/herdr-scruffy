// How many copies of herdr-signals poll. Only a copy itself knows that it does,
// and a Herdr opened from the Dock keeps no log, so each copy that polls leaves
// a mark of its own, ~/.config/herdr-kit/polling/<copy id>.json: {app, from, at},
// Herdr's home, when this stretch of polling began and its latest poll written
// down. ./install.sh --check counts them (scripts/copies.mjs). Two copies poll
// beside each other when their stretches overlap: one that stopped as the next
// began left a mark too, which stays fresh for a while and must not count. Pure.

export const MARK_MS = 15_000; // a polling copy renews its mark this often
export const GAP_MS = 45_000; // no poll for this long (a sleep, a closed window) ends a stretch
export const FRESH_MS = 60_000; // an older mark is of a copy that has stopped
export const SETTLE_MS = 45_000; // one copy is sure to be alone only once seen polling this long: any other's next mark is in by then

/** The mark to write at a poll, or null while the last one, `mark`, is recent enough. */
export function markStep(mark, now) {
  if (!mark || now < mark.at || now - mark.at > GAP_MS) return { from: now, at: now };
  return now - mark.at >= MARK_MS ? { from: mark.from, at: now } : null;
}

/**
 * {state, copies, ago}: how many copies poll, and how long ago the latest was seen. All times are epoch ms.
 * `since` is when an install first brought the marks, `started` when Herdr last started, each null when not
 * known: a copy loaded before the marks leaves none, and only a restart is sure to end it. `bad` counts fresh
 * marks that couldn't be read. Two or more are "counted" whatever else isn't known; one is only when nothing
 * could hide another. Otherwise the state says why it can't be told: "none", "unread", "older" or "young".
 */
export function countCopies({ marks, now, since, started, bad = 0 }) {
  // A mark from before this Herdr started is of a copy that ended with the last one.
  const fresh = marks.filter((m) => Math.abs(now - m.at) <= FRESH_MS && (started === null || m.at >= started));
  const live = fresh.filter((m) => !fresh.some((n) => n !== m && n.from > m.at));
  const copies = live.length;
  const ago = copies ? Math.max(0, now - Math.max(...live.map((m) => m.at))) : null;
  const is = (state) => ({ state, copies, ago });
  if (copies > 1) return is("counted");
  if (bad) return is("unread");
  if (!copies) return is("none");
  // Whole seconds, as install writes `since`: a start in that same second may have been before it.
  if (since === null || started === null || Math.floor(started / 1000) <= Math.floor(since / 1000)) return is("older");
  return is(live[0].at - live[0].from < SETTLE_MS ? "young" : "counted");
}
