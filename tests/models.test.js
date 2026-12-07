import test from "node:test";
import assert from "node:assert/strict";
import { footerCodex, FAMILIES, modelFamily, pickRecord, modelChip, indexRecords, recordFor, codexTelemetry } from "../herdr/mods/herdr-signals/models.js";

const cc = (id, provider = "anthropic", extra = {}) => modelChip({ app: "claude-code", id, provider, ...extra }, "claude-code");

test("families", () => {
  assert.deepEqual(FAMILIES, ["opus", "sonnet", "haiku", "fable", "codex", "other"]);
  assert.equal(modelFamily("claude-code", "claude-sonnet-5"), "sonnet");
  assert.equal(modelFamily("codex", "gpt-6.2-sol"), "codex");
  assert.equal(modelFamily("claude-code", "claude-zephyr-6"), "other");
  assert.equal(modelFamily("claude-code", null), "unknown");
  assert.equal(modelFamily("claude-code", "gpt-6.2-sol"), "codex");
  assert.equal(modelFamily("pi", "o3-mini"), "codex");
  assert.equal(modelFamily("claude-code", "claude-opus-5-5"), "opus");
});

test("claude labels", () => {
  assert.deepEqual(cc("claude-opus-5-5"), { family: "opus", label: "Opus 5.5", short: "Opus", letter: "O", provider: null, known: true });
  assert.deepEqual(cc("us.anthropic.claude-opus-5-5-v1:0", "bedrock"), { family: "opus", label: "Opus 5.5 · Bedrock", short: "Opus", letter: "O", provider: "bedrock", known: true });
  assert.equal(cc("claude-opus-5-5@20261101", "vertex").label, "Opus 5.5 · Vertex");
  assert.equal(cc("claude-opus-5-20261101").label, "Opus 5");
  assert.equal(cc("claude-fable-5-2").label, "Fable 5.2");
  assert.equal(cc("claude-fable-5-2").letter, "F");
  assert.equal(cc("claude-haiku-5-5").label, "Haiku 5.5");
  assert.equal(cc("claude-sonnet").label, "Sonnet");
  assert.equal(cc("claude-sonnet-5-5", "foundry").label, "Sonnet 5.5 · Foundry");
});

test("codex labels", () => {
  const chip = modelChip({ app: "codex", id: "gpt-6.2-sol", provider: "openai" }, "codex");
  assert.deepEqual(chip, { family: "codex", label: "Codex gpt-6.2-sol", short: "Codex", letter: "C", provider: null, known: true });
  assert.equal(modelChip({ app: "codex", id: "gpt-6.2-sol", provider: "azure" }, "codex").label, "Codex gpt-6.2-sol · Azure");
});

test("other family uses the display name", () => {
  const chip = cc("claude-zephyr-6", "anthropic", { name: "Zephyr 6" });
  assert.equal(chip.family, "other");
  assert.equal(chip.label, "Zephyr 6");
  assert.equal(chip.known, true);
});

test("no record gives the unknown chip", () => {
  assert.deepEqual(modelChip(null, "claude-code"), { family: "unknown", label: "model ?", short: "?", letter: "?", provider: null, known: false });
  assert.deepEqual(modelChip(null, "codex"), { family: "unknown", label: "model ?", short: "?", letter: "?", provider: null, known: false });
  const pi = modelChip(null, "pi");
  assert.equal(pi.label, "pi");
  assert.equal(pi.family, "unknown");
  assert.equal(pi.known, false);
});

test("pickRecord matches app and session", () => {
  const r = { app: "claude-code", session: "s1", id: "x" };
  assert.equal(pickRecord(r, "claude-code", "s1"), r);
  assert.equal(pickRecord(r, "codex", "s1"), null);
  assert.equal(pickRecord(r, "claude-code", "s2"), null);
  assert.equal(pickRecord(r, "claude-code", null), null);
  assert.equal(pickRecord(null, "claude-code", "s1"), null);
  assert.equal(pickRecord({ app: null, session: null }, null, null), null);
});

test("recordFor finds a record by app and session, newest first, else the address's own", () => {
  const a = { app: "claude-code", session: "s1", id: "a", at: 1 };
  const b = { app: "claude-code", session: "s1", id: "b", at: 2 };
  const c = { app: "claude-code", session: "s2", id: "c", at: 1 };
  const models = { t1: a, t5: b, t2: c };
  const idx = indexRecords(models);
  assert.equal(recordFor(idx, models, "t9", "claude-code", "s2"), c);
  assert.equal(recordFor(idx, models, "t9", "claude-code", "s1"), b);
  assert.equal(recordFor(idx, models, "t1", "claude-code", null), null);
  assert.equal(recordFor(idx, models, "t1", "codex", "s1"), null);
  assert.equal(recordFor(idx, models, "t1", "claude-code", "s7"), null);
  assert.deepEqual([...indexRecords({ x: { app: "a" }, y: null }).keys()], []);
});

test("live Codex telemetry joins only to its current names-file session", () => {
  const feed = { at: 1_000, sessions: { t7: { session: "s1", id: "gpt-6.2-sol", effort: "low", ctxLeft: 88 } } };
  const reading = codexTelemetry(feed, "t7", "codex", "s1", 2_000);
  assert.equal(reading.ctxLeft, 88);
  assert.equal(modelChip(reading.record, "codex").effort, "low");
  assert.equal(codexTelemetry(feed, "t7", "codex", "s2", 2_000), null);
  assert.equal(codexTelemetry(feed, "t7", "claude-code", "s1", 2_000), null);
  assert.equal(codexTelemetry(feed, "t7", "codex", "s1", 17_000), null);
});

test("footer keeps account usage when the focused Codex pane cannot report context", () => {
  const panes = [
    { address: "t1", app: "codex", session: "s1" },
    { address: "t2", app: "codex", session: "s2" },
    { address: "t3", app: "claude-code", session: "s3" },
  ];
  const limits = { at: 1, limits: [] };
  const feed = { at: 1_000, sessions: {
    t1: { session: "s1", id: "gpt-6.2-sol", ctxLeft: 88, limits },
    t2: { session: "other", id: "gpt-6.2-sol", ctxLeft: 52, limits: { at: 2 } },
  } };
  assert.deepEqual(footerCodex(feed, panes, "t2", 2_000), { present: true, focused: true, ctxLeft: null, limits });
  assert.deepEqual(footerCodex(feed, panes, "t3", 2_000), { present: true, focused: false, ctxLeft: null, limits });
  assert.deepEqual(footerCodex(feed, panes, "t1", 2_000), { present: true, focused: true, ctxLeft: 88, limits });
});
