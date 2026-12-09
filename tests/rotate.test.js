// Scene rotation's rules: which choice holds, when a change is due, what makes it wait.
import { test } from "node:test";
import assert from "node:assert/strict";
import { choose, readRotate, rotateDue, rotateHeld, rotateMinutes, withConfig } from "../herdr/mods/herdr-signals/rotate.js";

const MIN = 60_000;
const T = new Date(2026, 11, 9, 15, 0).getTime();

test("rotate_minutes: 0 or a whole number from 5; anything else is named", () => {
  assert.deepEqual(rotateMinutes(undefined), { minutes: 0, problem: null });
  assert.deepEqual(rotateMinutes(0), { minutes: 0, problem: null });
  assert.deepEqual(rotateMinutes(5), { minutes: 5, problem: null });
  assert.deepEqual(rotateMinutes(45), { minutes: 45, problem: null });
  for (const bad of [4, -1, 7.5, "45", null, NaN]) assert.deepEqual(rotateMinutes(bad), { minutes: null, problem: "rotate_minutes: use 0, or a whole number of minutes from 5" }, String(bad));
});

test("readRotate: no file or a bad one is no choice, so the config decides", () => {
  assert.deepEqual(readRotate(null, 0, T), { choice: "off", seen: 0, at: T });
  assert.deepEqual(readRotate(null, null, T), { choice: "off", seen: 0, at: T });
  for (const bad of ["{", "[]", "null", '{"choice":"weekly","seen":0,"at":1}', '{"choice":"daily","seen":0}']) assert.deepEqual(readRotate(bad, 45, T), { choice: "custom", seen: 45, at: T }, bad);
  const kept = { choice: "daily", seen: 45, at: T - MIN };
  assert.deepEqual(readRotate(JSON.stringify(kept), 45, T), kept);
  assert.equal(readRotate(JSON.stringify({ ...kept, at: T + 9 * MIN }), 45, T).at, T, "a time still to come (the clock went back) counts as now");
  assert.equal(readRotate('{"choice":"custom","seen":0,"at":1}', 0, T).choice, "off", "custom needs its minutes");
});

test("withConfig: the latest edit wins, the picker's or the config's", () => {
  const off = { choice: "off", seen: 45, at: T };
  assert.equal(withConfig(off, 45, T + 1), off, "a picker choice stands while the config is unchanged");
  assert.deepEqual(withConfig(off, 30, T + 1), { choice: "custom", seen: 30, at: T + 1 });
  const custom = { choice: "custom", seen: 45, at: T };
  assert.deepEqual(withConfig(custom, 0, T + 1), { choice: "off", seen: 0, at: T });
  assert.equal(withConfig(custom, null, T + 1), custom, "an invalid value is ignored");
  assert.deepEqual(withConfig({ choice: "daily", seen: 45, at: T }, 0, T + 1), { choice: "daily", seen: 0, at: T });
});

test("choose: starts the interval afresh; custom needs minutes, and an unknown choice changes nothing", () => {
  const s = { choice: "off", seen: 0, at: T };
  assert.deepEqual(choose(s, "hourly", T + 5), { choice: "hourly", seen: 0, at: T + 5 });
  assert.equal(choose(s, "custom", T + 5), s);
  assert.equal(choose({ ...s, seen: 45 }, "custom", T + 5).choice, "custom");
  assert.equal(choose(s, "weekly", T + 5), s);
});

test("rotateDue: each interval from the last change; daily at 5:00 local", () => {
  const due = (choice, at, now, seen = 0) => rotateDue({ choice, seen, at }, now);
  assert.equal(due("off", 0, T), false);
  assert.equal(due("hourly", T, T + 60 * MIN - 1), false);
  assert.equal(due("hourly", T, T + 60 * MIN), true);
  assert.equal(due("4h", T, T + 240 * MIN - 1), false);
  assert.equal(due("4h", T, T + 240 * MIN), true);
  assert.equal(due("custom", T, T + 45 * MIN - 1, 45), false);
  assert.equal(due("custom", T, T + 45 * MIN, 45), true);
  assert.equal(due("daily", T, new Date(2026, 11, 10, 4, 59).getTime()), false);
  assert.equal(due("daily", T, new Date(2026, 11, 10, 5, 0).getTime()), true);
  assert.equal(due("daily", new Date(2026, 11, 10, 2, 0).getTime(), new Date(2026, 11, 10, 5, 0).getTime()), true, "a late-night change still turns over in the morning");
  assert.equal(due("daily", new Date(2026, 11, 10, 5, 0).getTime(), new Date(2026, 11, 10, 23, 0).getTime()), false);
});

test("rotateHeld: off the kit layout, under the picker, an open card or ticked cards, or while a Claude flares", () => {
  const free = { onKit: true, scenesOpen: null, railOpen: null, ticked: [], agents: [] };
  const a = (attention, snoozed = null) => [{ attention, snoozed }];
  assert.equal(rotateHeld(free), false);
  assert.equal(rotateHeld({ ...free, onKit: false }), true);
  assert.equal(rotateHeld({ ...free, scenesOpen: "ov1" }), true);
  assert.equal(rotateHeld({ ...free, railOpen: "t1 5" }), true);
  assert.equal(rotateHeld({ ...free, ticked: ["t1"] }), true);
  assert.equal(rotateHeld({ ...free, agents: a({ kind: "blocked", pulse: true }) }), true);
  assert.equal(rotateHeld({ ...free, agents: a({ kind: "blocked", pulse: false }) }), false, "seen already");
  assert.equal(rotateHeld({ ...free, agents: a({ kind: "blocked", pulse: true }, "till done") }), false);
});
