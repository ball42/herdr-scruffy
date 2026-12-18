import { test } from "node:test";
import assert from "node:assert/strict";
import { AGY_POLL_MS, agyCandidates, agyDue, agyLimits, agyView, isAntigravity, parseAgyUsage } from "../herdr/mods/herdr-signals/antigravity.js";

const envelope = (groups) => JSON.stringify({ status: "SUCCESS", command: { name: "usage", data: { groups } } });
const weekly = (rf, extra = {}) => ({ id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: rf, reset_time: "2026-12-12T22:46:35Z", ...extra });
const SAMPLE = envelope([{ name: "Gemini Models", buckets: [weekly(0.0047)] }]);

test("agy usage: the sample is 100% used, resetting at its reset_time", () => {
  assert.deepEqual(parseAgyUsage(SAMPLE), { used: 100, resets: Date.parse("2026-12-12T22:46:35Z"), name: "Gemini Models" });
});

test("agy usage: used is the rounded share not remaining", () => {
  assert.equal(parseAgyUsage(envelope([{ name: "g", buckets: [weekly(0.62)] }])).used, 38);
  assert.equal(parseAgyUsage(envelope([{ name: "g", buckets: [weekly(1)] }])).used, 0);
  assert.equal(parseAgyUsage(envelope([{ name: "g", buckets: [weekly(0.125)] }])).used, 88);
  assert.equal(parseAgyUsage(envelope([{ name: "g", buckets: [weekly(1.4)] }])).used, 0, "clamped");
  assert.equal(parseAgyUsage(envelope([{ name: "g", buckets: [weekly(-1)] }])).used, 100, "clamped");
});

test("agy usage: a 5h window is not the weekly one", () => {
  assert.equal(parseAgyUsage(envelope([{ name: "g", buckets: [{ id: "gemini-5h", window: "5h", remaining_fraction: 0.2, reset_time: "2026-12-12T22:46:35Z" }] }])), null);
  // The weekly bucket beside it is the one taken.
  const both = envelope([{ name: "g", buckets: [{ id: "gemini-5h", window: "5h", remaining_fraction: 0.01 }, weekly(0.7)] }]);
  assert.equal(parseAgyUsage(both).used, 30);
});

test("agy usage: with several groups the tightest weekly reading wins", () => {
  const two = envelope([
    { name: "Gemini Models", buckets: [weekly(0.6)] },
    { name: "Claude Models", buckets: [weekly(0.1, { reset_time: "2026-12-10T00:00:00Z" })] },
  ]);
  assert.deepEqual(parseAgyUsage(two), { used: 90, resets: Date.parse("2026-12-10T00:00:00Z"), name: "Claude Models" });
});

test("agy usage: missing or odd fields give no reading, never a throw", () => {
  assert.equal(parseAgyUsage(envelope([{ name: "g", buckets: [{ window: "weekly" }] }])), null, "no remaining_fraction");
  assert.equal(parseAgyUsage(envelope([{ name: "g", buckets: [weekly("0.5")] }])), null, "a string fraction");
  assert.equal(parseAgyUsage(envelope([{ name: "g" }])), null, "no buckets");
  assert.equal(parseAgyUsage(envelope([null, 3, { buckets: [null, 7, weekly(0.5)] }])).used, 50);
  assert.equal(parseAgyUsage(envelope([])), null);
  assert.equal(parseAgyUsage(JSON.stringify({ status: "SUCCESS" })), null);
  assert.equal(parseAgyUsage(JSON.stringify({ status: "ERROR", command: { data: { groups: [{ buckets: [weekly(0.5)] }] } } })), null);
  assert.equal(parseAgyUsage(JSON.stringify([1, 2])), null);
  assert.equal(parseAgyUsage(JSON.stringify(null)), null);
  assert.equal(parseAgyUsage(envelope([{ name: "g", buckets: [weekly(0.5, { reset_time: "soon" })] }])).resets, null, "a reset that isn't a date");
});

test("agy usage: bad JSON gives no reading, and a banner before the JSON is skipped", () => {
  for (const bad of ["", "not json", "{", undefined, null, "Error: not signed in"]) assert.equal(parseAgyUsage(bad), null);
  assert.equal(parseAgyUsage("agy 1.2.3\n" + SAMPLE + "\n").used, 100);
});

test("agy view: wk N%, the warning glyph at 90%, the reset and read time in the tooltip", () => {
  // Half a day before the reset, so every reading here is under the week's even line.
  const now = Date.parse("2026-12-12T12:00:00Z");
  const r = (used, resets = Date.parse("2026-12-12T22:46:35Z")) => ({ used, resets, at: now - 60_000 });
  const v = agyView(r(47), now);
  assert.equal(v.five, null);
  assert.equal(v.week.text, "wk 47%");
  assert.equal(v.week.over, false);
  assert.equal(v.stale, false);
  assert.match(v.tip, /^week: 47% used, resets \w{3} \d+(:\d\d)?[ap]\nweek: an even pace is 94% by now\nread \d+(:\d\d)?[ap]$/);
  assert.equal(agyView(r(89), now).week.over, false);
  const hot = agyView(r(90), now);
  assert.equal(hot.week.text, "⚠ wk 90%");
  assert.equal(hot.week.over, true);
  assert.equal(agyView(null, now), null);
});

test("agy view: a failed poll keeps the reading and says so, an old one dims, a passed reset reads wk —", () => {
  const now = Date.parse("2026-12-08T12:00:00Z");
  const old = { used: 40, resets: Date.parse("2026-12-12T00:00:00Z"), at: now - 11 * 60_000 };
  const v = agyView(old, now, true);
  assert.equal(v.week.text, "wk 40%");
  assert.equal(v.stale, true);
  assert.match(v.tip, /the latest check failed/);
  const reset = agyView({ ...old, resets: now - 1 }, now);
  assert.equal(reset.week.text, "wk —");
  assert.equal(reset.week.used, null);
  assert.equal(agyView({ ...old, resets: null }, now).tip.split("\n")[0], "week: 40% used");
});

test("agy poll: due at once for the first pane, then every five minutes, one at a time, never without a pane", () => {
  const st = { busy: false, last: 0, was: false };
  assert.equal(agyDue(st, false, 1000), false);
  assert.equal(agyDue(st, true, 1000), true, "the first pane appears");
  const run = { busy: false, last: 1000, was: true };
  assert.equal(agyDue(run, true, 1000 + AGY_POLL_MS - 1), false);
  assert.equal(agyDue(run, true, 1000 + AGY_POLL_MS), true);
  assert.equal(agyDue({ ...run, busy: true }, true, 1000 + 10 * AGY_POLL_MS), false, "one at a time");
  assert.equal(agyDue({ ...run, was: false }, true, 2000), true, "a pane back after none polls at once");
  assert.equal(agyDue(run, false, 1000 + 10 * AGY_POLL_MS), false);
});

test("agy: where to look besides PATH, and what is an Antigravity pane", () => {
  assert.deepEqual(agyCandidates("/home/u"), ["/home/u/.local/bin/agy", "/opt/homebrew/bin/agy", "/usr/local/bin/agy"]);
  assert.equal(isAntigravity({ app: "antigravity" }), true);
  assert.equal(isAntigravity({ app: null, program: { key: "antigravity" } }), true);
  assert.equal(isAntigravity({ app: "codex", program: { key: "codex" } }), false);
  assert.equal(isAntigravity(null), false);
});

test("agy usage: a reading as a limits file, in the shape of claude-limits.json", () => {
  assert.deepEqual(agyLimits({ used: 38, resets: 1_800_000_000_500, name: "g", at: 1_799_000_000_900 }), { limits: [{ minutes: 10080, used: 38, resets: 1_800_000_000 }], at: 1_799_000_000 });
  assert.equal(agyLimits({ used: 38, resets: null, at: 1_799_000_000_000 }).limits[0].resets, null);
});

test("agy view: the week's even line and pace words, as Claude's", () => {
  const reset = new Date(2026, 11, 19, 23, 0).getTime();
  const now = reset - 0.33 * 7 * 86_400_000;
  const v = agyView({ used: 72, resets: reset, at: now }, now);
  assert.equal(Math.round(v.week.even), 67);
  assert.equal(v.week.text, "⚠ wk 72%");
  assert.equal(v.week.over, true);
  assert.equal(v.week.note, "5 ahead, out Sat 11a");
  assert.match(v.tip, /5 ahead of an even week/);
  const calm = agyView({ used: 60, resets: reset, at: now }, now);
  assert.equal(calm.week.note, null);
  assert.equal(calm.week.over, false);
  // No reset time: no line to mark.
  const none = agyView({ used: 72, resets: null, at: now }, now);
  assert.equal(none.week.even, null);
  assert.equal(none.week.note, null);
  assert.equal(none.week.text, "wk 72%");
});
