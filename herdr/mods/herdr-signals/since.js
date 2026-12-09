// When an agent's state began, by Herdr's own record. Pure: no herdr globals, no I/O.

/**
 * `AgentInfo.since` (epoch ms of the last reported state change, Herdr 0.1.19
 * and later), or null when there is none to trust: an older Herdr, a remote
 * agent on an older core, or a time ahead of this Mac's clock. Herdr keeps it
 * through a mod reload and its own restart, so a clock that starts from it
 * doesn't start over. On null the caller uses the time it saw the change itself.
 */
export function herdrSince(since, now) {
  return typeof since === "number" && since > 0 && since <= now ? since : null;
}
