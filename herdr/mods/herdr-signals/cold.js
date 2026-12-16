// Whether an agent's prompt cache has gone cold, or is about to: it sits at a
// prompt (done or idle) and its last turn ended longer ago than the cache lives.
// The clock runs from the end of the turn, a little after the cache's own start
// (its last request), so minutes left are rounded down. Pure.

const MIN = 60_000;
/** The countdown starts this many minutes before the cache expires, or at a fifth of a short lifetime. */
const WARN_MINUTES = 10;

/** How long this session's cache lives, in minutes: what its transcript recorded, else config. 0 is off. */
export function cacheMinutes(recorded, configured) {
  if (!Number.isFinite(configured) || configured <= 0) return 0;
  return Number.isFinite(recorded) && recorded > 0 ? recorded : configured;
}

/** Ms until the cache expires (0 or less once it has), or null when there is nothing to time. */
function leftMs(stopAt, status, now, minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  if (status !== "done" && status !== "idle") return null;
  if (typeof stopAt !== "number" || !Number.isFinite(stopAt) || stopAt <= 0) return null;
  return stopAt + minutes * MIN - now;
}

/**
 * @param stopAt epoch ms when the last turn ended (the hook's Stop stamp), or null
 * @param status the agent's status; only done and idle can be cold
 * @param now epoch ms
 * @param minutes the cache's lifetime (cacheMinutes); 0, negative or not a number turns it off
 * @returns {boolean}
 */
export function isCold(stopAt, status, now, minutes) {
  const left = leftMs(stopAt, status, now, minutes);
  return left !== null && left <= 0;
}

/** Whole minutes until the cache expires (0 in its last minute) once that is near, else null. */
export function coldIn(stopAt, status, now, minutes) {
  const left = leftMs(stopAt, status, now, minutes);
  if (left === null || left <= 0 || left > Math.min(WARN_MINUTES, minutes / 5) * MIN) return null;
  return Math.floor(left / MIN);
}
