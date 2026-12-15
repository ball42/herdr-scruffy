// Which copy of herdr-signals polls. Each install reloads
// the mods, and the old copy's timers were seen running beside the new copy's,
// so the newest copy claims shared `kit.poller` at init and the others stand
// down. The claim is {owner, at}: the holder renews it, so a copy that ended
// without close() (Herdr's close is best effort) is taken over. A claim found
// old is taken only once the same unrenewed claim has been seen on
// STILL_CHECKS of this copy's own checks, CHECK_GAP_MS or more apart with no
// sleep-sized gap between: after a Mac sleep every claim looks old, and the
// holder renews on its first tick awake, before another copy can take it. Pure.

import { RENEW_MS, STALE_MS } from "./away-claim.js";

export { RENEW_MS, STALE_MS };
export const STILL_CHECKS = 3; // sightings of one unrenewed claim before it is taken
export const CHECK_GAP_MS = 1_000; // sightings closer together than this count once
export const SLEEP_GAP_MS = 30_000; // a longer gap between sightings is a sleep: counting starts again

/** The claim's holder, or null. A bare string is an older copy's claim (v0.1.71 to v0.1.73), never renewed. */
export function pollerOwner(claim) {
  if (typeof claim === "string") return claim;
  return typeof claim?.owner === "string" ? claim.owner : null;
}

const claimAt = (claim) => (typeof claim?.at === "number" ? claim.at : -Infinity);

/**
 * One check by copy `me`: {down, claim, seen}. `claim` is what to set in
 * kit.poller when it differs from the one read (a take or a renewal); `seen`
 * is this copy's count of sightings of an old claim, kept between checks.
 */
export function pollerStep(claim, me, now, seen = null) {
  const owner = pollerOwner(claim);
  if (owner === null) return { down: false, claim: { owner: me, at: now }, seen: null };
  if (owner === me) {
    const renew = !(Math.abs(now - claimAt(claim)) < RENEW_MS);
    return { down: false, claim: renew ? { owner: me, at: now } : null, seen: null };
  }
  if (Math.abs(now - claimAt(claim)) < STALE_MS) return { down: true, claim: null, seen: null };
  const key = `${owner}@${claimAt(claim)}`;
  let next;
  if (seen?.key !== key || now - seen.at > SLEEP_GAP_MS || now < seen.at) next = { key, checks: 1, at: now };
  else if (now - seen.at >= CHECK_GAP_MS) next = { key, checks: seen.checks + 1, at: now };
  else next = seen;
  if (next.checks >= STILL_CHECKS) return { down: false, claim: { owner: me, at: now }, seen: null };
  return { down: true, claim: null, seen: next };
}
