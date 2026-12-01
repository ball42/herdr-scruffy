// Settle: "I've seen this, put it away". A done or idle Claude you have read
// stops counting as DONE on the strip and stops drawing for attention: the
// rail dims its card where it is (rail order never changes).
//
// `kit.settle` maps a terminal address to `{at: epochMs}`. Like `kit.snooze`
// it is a shared key, so it persists across a Herdr reload. A settle ends on
// its own when the Claude starts another turn (working or blocked), and a
// blocked Claude is never settled. A turn that starts and ends between two
// polls is never seen working, so a Stop the name hook recorded after the
// settle (`stop_at` in the Claude's names file) wakes it too. Pure: main.js
// keeps `missing` between polls.
import { PIN_GRACE_MS } from "./pins.js";

/** Statuses a Claude can be settled in. Blocked and working never are. */
export const SETTLEABLE = new Set(["done", "idle"]);

/** Whether a `kit.settle` entry holds a Claude in `status` (blocked and working never count). */
export function settledNow(entry, status) {
  return entry !== null && typeof entry === "object" && typeof entry.at === "number" && SETTLEABLE.has(status);
}

/**
 * `kit.settle` after a settle (or an unsettle, when `address` is already
 * settled) at `now`. A Claude that isn't done or idle can't be settled; it
 * can still be unsettled.
 */
export function settleToggle(settle, address, status, now) {
  const next = { ...(settle && typeof settle === "object" && !Array.isArray(settle) ? settle : {}) };
  if (next[address]) delete next[address];
  else if (SETTLEABLE.has(status)) next[address] = { at: now };
  return next;
}

/**
 * Drop settles that ended: the Claude is working or blocked again (its next
 * turn), the entry is malformed, or its terminal has been gone for
 * PIN_GRACE_MS (a Claude can vanish for a moment when Herdr restarts).
 * @param settle kit.settle
 * @param agents [{address, status}] the Claudes Herdr lists now
 * @param files {[address]: names file data} as main.js reads them; a `stop_at`
 *   (epoch ms) later than the entry's `at` is a turn that ended after the
 *   settle, so the entry is dropped. Missing data keeps the entry.
 * @param missing {[address]: firstMissedMs} from the last call
 * @returns {{settle: object, missing: object, changed: boolean}}
 */
export function pruneSettle(settle, agents, missing, now, files = null) {
  const status = new Map(agents.map((a) => [a.address, a.status]));
  const next = {};
  const nextMissing = {};
  let changed = false;
  for (const [addr, entry] of Object.entries(settle ?? {})) {
    if (!status.has(addr)) {
      const since = missing?.[addr] ?? now;
      if (now - since < PIN_GRACE_MS && settledNow(entry, "done")) { next[addr] = entry; nextMissing[addr] = since; } else changed = true;
      continue;
    }
    const stop = files?.[addr]?.stop_at;
    const turnedSince = typeof stop === "number" && typeof entry?.at === "number" && stop > entry.at;
    if (!turnedSince && settledNow(entry, status.get(addr))) next[addr] = entry;
    else changed = true;
  }
  return { settle: next, missing: nextMissing, changed };
}
