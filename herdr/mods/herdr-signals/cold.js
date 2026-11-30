// Whether a Claude's prompt cache has gone cold: it sits at a prompt (done or
// idle) and its last turn ended longer ago than the cache lives. Pure.

/**
 * @param stopAt epoch ms when the last turn ended (the hook's Stop stamp), or null
 * @param status the agent's status; only done and idle can be cold
 * @param now epoch ms
 * @param minutes config cache_cold_minutes; 0, negative or not a number turns it off
 * @returns {boolean}
 */
export function isCold(stopAt, status, now, minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return false;
  if (status !== "done" && status !== "idle") return false;
  if (typeof stopAt !== "number" || !Number.isFinite(stopAt) || stopAt <= 0) return false;
  return now - stopAt >= minutes * 60_000;
}
