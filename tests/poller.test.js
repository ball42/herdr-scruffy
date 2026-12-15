import { test } from "node:test";
import assert from "node:assert/strict";
import { pollerStep, pollerOwner, RENEW_MS, STALE_MS, STILL_CHECKS, CHECK_GAP_MS, SLEEP_GAP_MS } from "../herdr/mods/herdr-signals/poller.js";

const T = 10_000_000;

test("an unheld poller is taken; the holder renews only when due", () => {
  assert.deepEqual(pollerStep(null, "a", T).claim, { owner: "a", at: T });
  const held = { owner: "a", at: T };
  assert.equal(pollerStep(held, "a", T + RENEW_MS - 1).claim, null);
  assert.deepEqual(pollerStep(held, "a", T + RENEW_MS).claim, { owner: "a", at: T + RENEW_MS });
  assert.equal(pollerStep(held, "a", T + RENEW_MS).down, false);
});

test("a fresh claim of another copy stands this one down", () => {
  const s = pollerStep({ owner: "b", at: T }, "a", T + STALE_MS - 1);
  assert.equal(s.down, true);
  assert.equal(s.claim, null);
});

test("an unrenewed claim is taken after STILL_CHECKS spaced sightings, within a bound", () => {
  const claim = { owner: "b", at: T };
  let seen = null;
  let now = T + STALE_MS;
  let s;
  for (let i = 1; i < STILL_CHECKS; i++) {
    s = pollerStep(claim, "a", now, seen);
    assert.equal(s.down, true, "sighting " + i);
    seen = s.seen;
    // checks closer than CHECK_GAP_MS count once
    s = pollerStep(claim, "a", now + 10, seen);
    assert.equal(s.seen.checks, i);
    seen = s.seen;
    now += CHECK_GAP_MS;
  }
  s = pollerStep(claim, "a", now, seen);
  assert.equal(s.down, false);
  assert.deepEqual(s.claim, { owner: "a", at: now });
  assert.ok(now - T <= STALE_MS + STILL_CHECKS * CHECK_GAP_MS);
});

test("a sleep between sightings starts the count again, so a waking holder renews first", () => {
  const claim = { owner: "b", at: T };
  let s = pollerStep(claim, "a", T + STALE_MS);
  s = pollerStep(claim, "a", T + STALE_MS + CHECK_GAP_MS, s.seen);
  assert.equal(s.seen.checks, 2);
  s = pollerStep(claim, "a", T + STALE_MS + CHECK_GAP_MS + SLEEP_GAP_MS + 1, s.seen);
  assert.equal(s.down, true);
  assert.equal(s.seen.checks, 1);
  // the holder renewed: a new claim, counted afresh (and fresh, so simply down)
  assert.equal(pollerStep({ owner: "b", at: T + 3 * STALE_MS }, "a", T + 3 * STALE_MS + 5, s.seen).down, true);
});

test("an older copy's bare-string claim names its owner and is taken like an old one", () => {
  assert.equal(pollerOwner("b"), "b");
  assert.equal(pollerOwner({ owner: "b", at: 1 }), "b");
  assert.equal(pollerOwner(null), null);
  let s = null;
  for (let i = 0; i < STILL_CHECKS; i++) s = pollerStep("b", "a", T + i * CHECK_GAP_MS, s?.seen);
  assert.equal(s.down, false);
  assert.equal(pollerStep("a", "a", T).claim.owner, "a", "its own old claim is rewritten in the new shape");
});
