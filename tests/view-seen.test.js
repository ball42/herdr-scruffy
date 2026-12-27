// scripts/view-seen.mjs: install and wallpaper.sh rebuild the layout in the focus view, and a window that was in the grid
// is asked back to it once herdr-signals has seen the new layout. A request it gets before that is lost.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasSeen, waitSeen } from "../scripts/view-seen.mjs";

const state = (layout, view) => JSON.stringify({ layout, "kit.view": view });

test("seen: the window is on the layout and herdr-signals calls it the focus view", () => {
  assert.equal(hasSeen(state("scruffy", "focus"), "scruffy"), true);
  assert.equal(hasSeen(state("scruffy", "grid"), "scruffy"), false, "still what it said before the rebuild");
  assert.equal(hasSeen(state("scruffy", null), "scruffy"), false);
  assert.equal(hasSeen(state("main", "focus"), "scruffy"), false);
});

test("not seen: no file, or one caught half-written", () => {
  for (const text of [null, "", "{\"layout\":\"scru", "null", "[]"]) assert.equal(hasSeen(text, "scruffy"), false);
});

/** A clock that moves only when waitSeen sleeps; `at` is when herdr-signals sees the switch. */
function played(at) {
  let now = 0;
  return { now: () => now, sleep: async (ms) => { now += ms; }, read: () => state("scruffy", now >= at ? "focus" : "grid") };
}

test("it goes on as soon as the switch is seen", async () => {
  const clock = played(300);
  assert.equal(await waitSeen({ ...clock, name: "scruffy" }), "seen");
  assert.ok(clock.now() >= 300 && clock.now() < 350, `went on at ${clock.now()} ms`);
  const there = played(0);
  assert.equal(await waitSeen({ ...there, name: "scruffy" }), "seen");
  assert.equal(there.now(), 0);
});

test("it waits a second at most", async () => {
  const clock = played(Infinity);
  assert.equal(await waitSeen({ ...clock, name: "scruffy" }), "late");
  assert.equal(clock.now(), 1000);
});
