// Codex's usage limits on disk: what rollout.mjs reads of a limit-reached turn, and
// codex/limits.mjs's file. Every record here is invented.
process.env.TZ = "America/Chicago";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readRollout } from "../codex/rollout.mjs";
import { mergeCodexLimits, writeCodexLimits } from "../codex/limits.mjs";

const row = (type, payload, at) => JSON.stringify({ type, payload, timestamp: new Date(at * 1000).toISOString() }) + "\n";
const T = Date.UTC(2027, 0, 15, 18, 0) / 1000; // noon in Chicago
const R5 = T + 9600; // 2:40 PM
const R7 = T + 400_000;
const win = (minutes, used, resets) => ({ used_percent: used, window_minutes: minutes, resets_at: resets });
const reading = (at, rate_limits) => row("event_msg", { type: "token_count", info: null, rate_limits }, at);
const codex = (at, five, week = 40, more = {}) => reading(at, { limit_id: "codex", primary: win(300, five, R5), secondary: win(10080, week, R7), ...more });
const failed = (at, message, info = "usage_limit_exceeded", type = "task_complete") =>
  row("event_msg", { type, turn_id: "x", last_agent_message: null, error: { message, codex_error_info: info } }, at);
const temp = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "codex-limits-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  return dir;
};
const read = (t, ...rows) => {
  const path = join(temp(t), "rollout.jsonl");
  writeFileSync(path, row("session_meta", { id: "s1", model_provider: "openai" }, T) + rows.join(""));
  return { path, state: readRollout(path, "s1") };
};

test("a turn the usage limit ended is remembered with the time its message gives", (t) => {
  const hit = (message, ...more) => read(t, failed(T, message, ...more)).state.hit;
  // The message has no seconds, so the whole minute counts: never too early, and it still reads 2:40.
  assert.deepEqual(hit("You’ve hit your usage limit. Try again at 2:40 PM."), { at: T, until: T + 9659 });
  assert.deepEqual(hit("You’ve hit your usage limit. Upgrade to Pro or try again at Jan 20th, 2027 9:05 AM."), { at: T, until: Date.UTC(2027, 0, 20, 15, 5, 59) / 1000 });
  assert.deepEqual(hit("You’ve hit your usage limit. Try again at 12:10 PM.", "usage_limit_exceeded", "turn_aborted"), { at: T, until: T + 659 });
  // One model's own limit leaves the others their room, and another failure is no limit.
  assert.equal(hit("You’ve hit your usage limit for Tiny Model. Switch to another model now, or try again at 2:40 PM.") ?? null, null);
  assert.equal(hit("The server said: try again at 2:40 PM.", "server_overloaded") ?? null, null);
});

test("without a time in words, the full window's reset counts; with neither, nothing is guessed", (t) => {
  const later = "You’ve hit your usage limit. Try again later.";
  assert.deepEqual(read(t, codex(T - 5, 100), failed(T, later)).state.hit, { at: T, until: R5 });
  assert.equal(read(t, codex(T - 5, 60), failed(T, later)).state.hit.until, null);
  assert.deepEqual(read(t, codex(T, 100, 40, { rate_limit_reached_type: "rate_limit_reached" })).state.hit, { at: T, until: R5 });
  // A time in words is the window's own reset when they are the same minute.
  assert.equal(read(t, codex(T - 5, 100), failed(T, "You’ve hit your usage limit. Try again at 2:40 PM.")).state.hit.until, R5);
});

test("an empty reading for another limit keeps the numbers and the hit; room again ends the hit", (t) => {
  const { path, state } = read(t, codex(T - 60, 92), failed(T, "You’ve hit your usage limit. Try again at 2:40 PM."),
    reading(T + 1, { limit_id: "premium", primary: null, secondary: null }));
  assert.equal(state.limits.limits[0].used, 92);
  assert.equal(state.hit.until, R5);
  appendFileSync(path, codex(T + 100, 3));
  assert.equal(readRollout(path, "s1", JSON.parse(JSON.stringify(state))).hit, null);
});

const five = (used, resets = R5) => ({ minutes: 300, used, resets });
const week = (used) => ({ minutes: 10080, used, resets: R7 });
const nums = (at, ...limits) => ({ limits: { at, limits } });

test("the merge: the newest numbers win, whoever read them, and a missing window is kept", () => {
  assert.deepEqual(mergeCodexLimits(null, [nums(T, five(20), week(40))], T), { limits: [five(20), week(40)], at: T });
  assert.deepEqual(mergeCodexLimits(null, [nums(T, five(30)), nums(T - 50, five(20), week(40))], T), { limits: [week(40), five(30)].sort((a, b) => a.minutes - b.minutes), at: T });
  const stored = { limits: [five(50), week(41)], at: T };
  assert.deepEqual(mergeCodexLimits(stored, [nums(T - 50, five(20), week(40))], T), stored);
  assert.deepEqual(mergeCodexLimits(stored, [{}, null, nums(T + 1)], T), stored);
  for (const bad of [null, [], "x", { limits: "x", at: "y" }, { limits: [null, { minutes: 300 }] }]) assert.equal(mergeCodexLimits(bad, [], T), null);
});

test("the merge: a hit stays until its reset or until a later reading has room", () => {
  const hit = { hit: { at: T, until: R5 } };
  const held = mergeCodexLimits({ limits: [five(92)], at: T - 60 }, [hit], T + 5);
  assert.deepEqual(held, { limits: [five(92)], at: T, hit_until: R5 });
  assert.deepEqual(mergeCodexLimits(null, [hit], T), { limits: [], at: T, hit_until: R5 });
  assert.equal(mergeCodexLimits(held, [nums(T - 30, five(91))], T + 5).hit_until, R5, "a reading from before the hit");
  assert.equal(mergeCodexLimits(held, [nums(T + 9, five(100))], T + 9).hit_until, R5, "still full");
  const full = { limits: [week(100)], at: T, hit_until: R7 };
  assert.equal(mergeCodexLimits(full, [nums(T + 9, five(2))], T + 9).hit_until, R7, "the week is still full");
  const room = mergeCodexLimits(held, [nums(T + 9, five(2))], T + 9);
  assert.equal("hit_until" in room, false);
  assert.equal("hit_until" in mergeCodexLimits(room, [hit], T + 20), false, "the old hit, read again from its session");
  assert.equal("hit_until" in mergeCodexLimits(held, [], R5), false, "its reset has passed");
  // A hit with no numbers takes numbers from before it, and stays.
  assert.deepEqual(mergeCodexLimits({ limits: [], hit_until: R5, at: T }, [nums(T - 60, five(92))], T), { limits: [five(92)], at: T, hit_until: R5 });
});

test("the file: only with usage_meter on, whole, and left alone when nothing changed", (t) => {
  const home = temp(t);
  const kit = join(home, ".config", "herdr-kit");
  const dir = join(home, ".cache", "herdr-chat");
  const file = join(dir, "codex-limits.json");
  mkdirSync(kit, { recursive: true });
  writeCodexLimits([nums(T, five(20))], home, T);
  assert.equal(existsSync(file), false);
  writeFileSync(join(kit, "config.json"), '{"usage_meter":true}');
  writeCodexLimits([{}], home, T);
  assert.equal(existsSync(file), false, "nothing known, no file");
  writeCodexLimits([nums(T, five(20))], home, T);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { limits: [five(20)], at: T });
  const { ino } = statSync(file);
  writeCodexLimits([nums(T, five(20))], home, T + 5);
  assert.equal(statSync(file).ino, ino, "not written again");
  writeFileSync(file, "{torn");
  writeCodexLimits([nums(T, five(21))], home, T + 5);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).limits[0].used, 21);
  assert.deepEqual(readdirSync(dir), ["codex-limits.json"], "no temporary file left");
});
