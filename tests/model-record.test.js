import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { modelRecord, writeModel, writeModelRecord } from "../claude/model.js";

const input = (id = "claude-opus-5-5") => ({ session_id: "s1", model: { id, display_name: "Opus 5.5" } });

test("modelRecord: the record for a status line input", () => {
  assert.deepEqual(modelRecord(input(), {}), { app: "claude-code", session: "s1", id: "claude-opus-5-5", name: "Opus 5.5", provider: "anthropic" });
});

test("modelRecord: provider from env flags, then from the id", () => {
  assert.equal(modelRecord(input(), { CLAUDE_CODE_USE_BEDROCK: "1" }).provider, "bedrock");
  assert.equal(modelRecord(input(), { CLAUDE_CODE_USE_VERTEX: "1" }).provider, "vertex");
  assert.equal(modelRecord(input(), { CLAUDE_CODE_USE_FOUNDRY: "1" }).provider, "foundry");
  assert.equal(modelRecord(input("us.anthropic.claude-opus-5-5"), {}).provider, "bedrock");
  assert.equal(modelRecord(input("anthropic.claude-opus-5-5"), {}).provider, "bedrock");
  assert.equal(modelRecord(input("claude-opus-5-5@20260101"), {}).provider, "vertex");
});

test("modelRecord: an env flag that is empty, 0 or false (any case) is unset", () => {
  for (const v of ["", "0", "false", "FALSE", "False"]) {
    assert.equal(modelRecord(input(), { CLAUDE_CODE_USE_BEDROCK: v, CLAUDE_CODE_USE_VERTEX: v, CLAUDE_CODE_USE_FOUNDRY: v }).provider, "anthropic", v);
  }
  assert.equal(modelRecord(input("claude-opus-5-5@1"), { CLAUDE_CODE_USE_BEDROCK: "0" }).provider, "vertex");
  assert.equal(modelRecord(input(), { CLAUDE_CODE_USE_BEDROCK: "true" }).provider, "bedrock");
});

test("modelRecord: null without a model id", () => {
  assert.equal(modelRecord({ session_id: "s1" }, {}), null);
  assert.equal(modelRecord({ model: { id: 5 } }, {}), null);
  assert.equal(modelRecord(null, {}), null);
});

test("writeModel writes model/<terminal> and skips an unchanged record", () => {
  const home = mkdtempSync(join(tmpdir(), "model-rec-"));
  const file = join(home, ".config/herdr-kit/model/t7");
  writeModel(input(), "t7", home, {});
  const rec = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(rec.id, "claude-opus-5-5");
  assert.equal(typeof rec.at, "number");
  utimesSync(file, 1000, 1000);
  writeModel(input(), "t7", home, {});
  assert.equal(statSync(file).mtimeMs, 1000000);
  writeModel(input("claude-sonnet-5-5"), "t7", home, {});
  assert.equal(JSON.parse(readFileSync(file, "utf8")).id, "claude-sonnet-5-5");
});

test("writeModel writes nothing without a terminal, on a bad one, or without a model", () => {
  const home = mkdtempSync(join(tmpdir(), "model-rec-"));
  const was = process.env.HC_TERMINAL_ID;
  delete process.env.HC_TERMINAL_ID;
  try {
    writeModel(input(), undefined, home, {});
  } finally {
    if (was !== undefined) process.env.HC_TERMINAL_ID = was;
  }
  writeModel(input(), "", home, {});
  writeModel(input(), "../x", home, {});
  writeModel({ session_id: "s1" }, "t7", home, {});
  assert.equal(existsSync(join(home, ".config/herdr-kit/model")), false);
});

test("writeModelRecord round-trips another app's record and skips an unchanged one", () => {
  const home = mkdtempSync(join(tmpdir(), "model-rec-"));
  const file = join(home, ".config/herdr-kit/model/t9");
  const record = { app: "codex", session: "c1", id: "gpt-5", name: null, provider: "openai" };
  writeModelRecord(record, "t9", home);
  const { at, ...rest } = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(rest, record);
  assert.equal(typeof at, "number");
  utimesSync(file, 1000, 1000);
  writeModelRecord(record, "t9", home);
  assert.equal(statSync(file).mtimeMs, 1000000);
  writeModelRecord(record, "../x", home);
  assert.equal(existsSync(join(home, ".config/herdr-kit/model/../x")), false);
});
