import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { contextLeft, readRollout } from "../codex/rollout.mjs";

const row = (type, payload, timestamp) => JSON.stringify({ type, payload, timestamp }) + "\n";
const meta = (id, fields = {}) => row("session_meta", { id, model_provider: "openai", ...fields });
const turn = (model, effort, at = 2_000) => row("turn_context", { model, effort }, new Date(at).toISOString());
const usage = (total) => row("event_msg", { type: "token_count", info: {
  last_token_usage: { total_tokens: total }, total_token_usage: { total_tokens: 900_000 }, model_context_window: 112_000,
} });
const temp = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "codex-telemetry-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  return dir;
};

test("rollout cursor advances over complete records, rereads a split line and resets after rotation", (t) => {
  const path = join(temp(t), "rollout.jsonl");
  writeFileSync(path, meta("s1", { base_instructions: { text: "x".repeat(100_000) } }) + turn("gpt-6.2-sol", "high"));
  const first = readRollout(path, "s1");
  assert.equal(first.id, "gpt-6.2-sol");
  assert.equal(first.effort, "high");
  assert.equal(first.provider, "openai");
  assert.equal(readRollout(path, "s1", first), first);

  const line = usage(32_000);
  appendFileSync(path, line.slice(0, -9));
  const partial = readRollout(path, "s1", first);
  assert.equal(partial.offset, first.offset);
  assert.equal(partial.ctxLeft, null);
  appendFileSync(path, line.slice(-9));
  const full = readRollout(path, "s1", partial);
  assert.ok(full.offset > partial.offset);
  assert.equal(full.ctxLeft, 80);

  appendFileSync(path, turn("gpt-6.2-astra", "low", 3_000));
  const switched = readRollout(path, "s1", full);
  assert.equal(switched.effort, "low");
  assert.equal(switched.ctxLeft, null);
  renameSync(path, `${path}.old`);
  writeFileSync(path, meta("s2") + turn("gpt-6.2-astra", "medium"));
  assert.equal(readRollout(path, "s1", switched), null);
  assert.equal(readRollout(path, "s2", switched).effort, "medium");
});

const applied = (model, extra = {}, at = 4_000) => row("event_msg", {
  type: "thread_settings_applied", thread_settings: { model, model_provider_id: "openai", ...extra },
}, new Date(at).toISOString());

test("a thread_settings_applied model switch wins over the earlier turn, and a later turn wins over it", (t) => {
  const path = join(temp(t), "rollout.jsonl");
  writeFileSync(path, meta("s1") + turn("gpt-6.2-astra", "low") + usage(32_000));
  const before = readRollout(path, "s1");
  assert.equal(before.id, "gpt-6.2-astra");
  assert.equal(before.ctxLeft, 80);

  appendFileSync(path, applied("gpt-6-luna", { reasoning_effort: "medium" }));
  const switched = readRollout(path, "s1", before);
  assert.equal(switched.id, "gpt-6-luna");
  assert.equal(switched.effort, "medium");
  assert.equal(switched.ctxLeft, null);
  assert.equal(switched.turnProvider, "openai");

  // Same model again keeps the context reading; no effort keeps the old one.
  appendFileSync(path, usage(32_000) + applied("gpt-6-luna"));
  const same = readRollout(path, "s1", switched);
  assert.equal(same.ctxLeft, 80);
  assert.equal(same.effort, "medium");

  appendFileSync(path, turn("gpt-6.2-sol", "high", 5_000));
  assert.equal(readRollout(path, "s1", same).id, "gpt-6.2-sol");

  // The whole file at once gives the same answer.
  assert.equal(readRollout(path, "s1").id, "gpt-6.2-sol");
});

test("settings records with no model, bad JSON or a split tail are ignored", (t) => {
  const path = join(temp(t), "rollout.jsonl");
  const bad = '{"type":"event_msg","payload":{"type":"thread_settings_applied","thread_settings":{"model":"gpt-bad"\n';
  writeFileSync(path, meta("s1") + turn("gpt-6.2-astra", "low") + bad +
    applied(null) + applied("") + row("event_msg", { type: "thread_settings_applied" }));
  const first = readRollout(path, "s1");
  assert.equal(first.id, "gpt-6.2-astra");
  const line = applied("gpt-6-luna");
  appendFileSync(path, line.slice(0, -12));
  const partial = readRollout(path, "s1", first);
  assert.equal(partial.id, "gpt-6.2-astra");
  appendFileSync(path, line.slice(-12));
  assert.equal(readRollout(path, "s1", partial).id, "gpt-6-luna");
});

test("context uses active tokens and matches the Codex reserve and rounding", () => {
  const info = (used, limit) => ({ last_token_usage: { total_tokens: used }, model_context_window: limit });
  assert.equal(contextLeft(info(12_000, 112_000)), 100);
  assert.equal(contextLeft(info(52_501, 112_000)), 59);
  assert.equal(contextLeft(info(112_001, 112_000)), 0);
  assert.equal(contextLeft(info(5_000, 12_000)), 0);
  assert.equal(contextLeft(info(null, 112_000)), null);
  assert.equal(contextLeft(info(64_000, null)), null);
});

test("a large append keeps the known model and reads a record at the exact tail boundary", (t) => {
  const path = join(temp(t), "rollout.jsonl");
  writeFileSync(path, meta("s1") + turn("gpt-6.2-sol", "low") + usage(32_000));
  const before = readRollout(path, "s1");
  const suffix = usage(62_000);
  const limit = 4 * 1024 * 1024;
  appendFileSync(path, `{}\n${suffix}${" ".repeat(limit - suffix.length - 1)}\n`);
  const after = readRollout(path, "s1", before);
  assert.equal(after.id, "gpt-6.2-sol");
  assert.equal(after.effort, "low");
  assert.equal(after.ctxLeft, 50);
});

test("quota keeps the last Codex five-hour and weekly windows across unrelated readings", (t) => {
  const path = join(temp(t), "rollout.jsonl");
  const at = "2026-12-04T12:00:00.000Z";
  const primary = { used_percent: 16, window_minutes: 300, resets_at: 1796396400 };
  const secondary = { used_percent: 97, window_minutes: 10080, resets_at: 1796893200 };
  const reading = (rate_limits) => row("event_msg", { type: "token_count", rate_limits }, at);
  writeFileSync(path, meta("s1") + turn("gpt-6.2-sol", "low") +
    reading({ limit_id: "codex", primary, secondary }) +
    reading({ limit_id: "other", primary: { ...primary, used_percent: 90 } }) + reading(null));
  assert.deepEqual(readRollout(path, "s1").limits, { at: Date.parse(at) / 1000, limits: [
    { minutes: 300, used: 16, resets: primary.resets_at },
    { minutes: 10080, used: 97, resets: secondary.resets_at },
  ] });
});

test("a switch with no effort in its record drops the old model's effort; the same model keeps it", (t) => {
  const path = join(temp(t), "rollout.jsonl");
  writeFileSync(path, meta("s1") + turn("gpt-6.2-astra", "low"));
  const before = readRollout(path, "s1");
  assert.equal(before.effort, "low");
  appendFileSync(path, applied("gpt-6.2-astra"));
  const same = readRollout(path, "s1", before);
  assert.equal(same.effort, "low");
  appendFileSync(path, applied("gpt-6-luna"));
  const switched = readRollout(path, "s1", same);
  assert.equal(switched.id, "gpt-6-luna");
  assert.equal(switched.effort, null);
});
