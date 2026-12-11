// Which copy of herdr-signals sends the Discord away card. Two live copies once
// posted every card twice (seen 2026-12-10), so the one that posts first puts
// its claim in shared `kit.awayCard` and the others stay quiet. The claim holds
// what another copy needs to go on with the same card: {owner, at, since,
// messageId, waited, done}; once the user is back it is {closed: ms}. Pure.

export const RENEW_MS = 15_000; // the holder says it is alive this often
export const STALE_MS = 45_000; // a claim older than this belongs to a copy that is gone (a reload, a quit)

/** Whose card it is: "mine", "other" (a live copy's), "stale" (a dead copy's, free to take) or "none" (no open card). */
export function cardHold(claim, me, now) {
  if (typeof claim?.owner !== "string") return "none";
  if (claim.owner === me) return "mine";
  return Math.abs(now - claim.at) < STALE_MS ? "other" : "stale";
}

/** Whether the holder should renew its claim. */
export const renewDue = (claim, now) => !(Math.abs(now - claim.at) < RENEW_MS);
