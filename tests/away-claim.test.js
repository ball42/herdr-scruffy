import { test } from "node:test";
import assert from "node:assert/strict";
import { cardHold, renewDue, RENEW_MS, STALE_MS } from "../herdr/mods/herdr-signals/away-claim.js";

const NOW = 10_000_000;
const claim = (owner, age) => ({ owner, at: NOW - age });

test("cardHold: mine, another live copy's, a dead copy's, or nobody's", () => {
  assert.equal(cardHold(claim("me", STALE_MS * 9), "me", NOW), "mine");
  assert.equal(cardHold(claim("you", 0), "me", NOW), "other");
  assert.equal(cardHold(claim("you", STALE_MS - 1), "me", NOW), "other");
  assert.equal(cardHold(claim("you", STALE_MS), "me", NOW), "stale");
  assert.equal(cardHold(claim("you", -STALE_MS), "me", NOW), "stale", "a clock set back can't hold the card forever");
  for (const none of [null, undefined, "x", {}, { closed: 5 }]) assert.equal(cardHold(none, "me", NOW), "none");
  assert.equal(cardHold({ owner: "you" }, "me", NOW), "stale", "no time on it");
});

test("a live holder renews well before its claim goes stale", () => {
  assert.ok(RENEW_MS * 2 < STALE_MS);
  assert.equal(renewDue(claim("me", RENEW_MS - 1), NOW), false);
  assert.equal(renewDue(claim("me", RENEW_MS), NOW), true);
});
