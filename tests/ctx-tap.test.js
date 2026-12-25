import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ctxLeft } from "../claude/ctx.js";

const TAP = join(dirname(fileURLToPath(import.meta.url)), "..", "claude", "ctx-tap.mjs");
const tap = (home, input, terminal = "t7", env = {}) => spawnSync(process.execPath, [TAP], {
  input: typeof input === "string" ? input : JSON.stringify(input),
  env: { ...process.env, CLAUDE_CODE_SESSION_KIND: "", CLAUDE_JOB_DIR: "", HOME: home, HC_TERMINAL_ID: terminal ?? "", ...env },
  encoding: "utf8",
});

test("ctxLeft: percent left, clamped, null without a reading", () => {
  assert.equal(ctxLeft({ context_window: { used_percentage: 72.4 } }), 28);
  assert.equal(ctxLeft({ context_window: { used_percentage: 0 } }), 100);
  assert.equal(ctxLeft({ context_window: { used_percentage: 130 } }), 0);
  assert.equal(ctxLeft({ context_window: {} }), null);
  assert.equal(ctxLeft({}), null);
  assert.equal(ctxLeft(null), null);
});

test("ctx tap writes ctx/<terminal>, prints nothing, exits 0", () => {
  const home = mkdtempSync(join(tmpdir(), "ctx-tap-"));
  const r = tap(home, { context_window: { used_percentage: 81 } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
  assert.equal(readFileSync(join(home, ".config/herdr-kit/ctx/t7"), "utf8"), "19\n");
  tap(home, { context_window: { used_percentage: 90 } });
  assert.equal(readFileSync(join(home, ".config/herdr-kit/ctx/t7"), "utf8"), "10\n");
});

test("ctx tap writes model/<terminal> beside ctx, and junk input still exits 0 silently", () => {
  const home = mkdtempSync(join(tmpdir(), "ctx-tap-"));
  const r = tap(home, { model: { id: "claude-opus-5-5", display_name: "Opus 5.5" }, context_window: { used_percentage: 5 } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
  assert.equal(JSON.parse(readFileSync(join(home, ".config/herdr-kit/model/t7"), "utf8")).id, "claude-opus-5-5");
  const junk = tap(home, "not json");
  assert.equal(junk.status, 0);
  assert.equal(junk.stdout, "");
});

test("ctx tap does nothing outside Herdr, on junk, or on a bad terminal id, and still exits 0", () => {
  const home = mkdtempSync(join(tmpdir(), "ctx-tap-"));
  for (const [input, term] of [[{ context_window: { used_percentage: 5 } }, ""], ["not json", "t1"], [{ context_window: { used_percentage: 5 } }, "../evil"]]) {
    const r = tap(home, input, term);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, "");
  }
  assert.equal(existsSync(join(home, ".config/herdr-kit/ctx")), false);
  assert.equal(existsSync(join(home, ".config/herdr-kit/model")), false);
});

// Its worker kept the HC_TERMINAL_ID of the terminal it was started from, which has a Claude of its own.
test("a background session's readings go under its own key, never the terminal it was started from", () => {
  const input = (session_id) => ({ session_id, model: { id: "claude-opus-5-5" }, context_window: { used_percentage: 81 } });
  const kit = (home, d) => { const p = join(home, ".config/herdr-kit", d); return existsSync(p) ? readdirSync(p).sort() : []; };
  for (const env of [{ CLAUDE_CODE_SESSION_KIND: "bg" }, { CLAUDE_JOB_DIR: "/jobs/9" }]) {
    const home = mkdtempSync(join(tmpdir(), "ctx-tap-"));
    assert.equal(tap(home, input("8852b980-cd24"), "t7", env).status, 0);
    assert.deepEqual([kit(home, "ctx"), kit(home, "model")], [["bg-8852b980-cd24"], ["bg-8852b980-cd24"]]);
    assert.equal(readFileSync(join(home, ".config/herdr-kit/ctx/bg-8852b980-cd24"), "utf8"), "19\n");
    tap(home, input("ab-12"), "t7");
    assert.deepEqual(kit(home, "ctx"), ["bg-8852b980-cd24", "t7"], "a normal session keeps its terminal's file");
  }
  const odd = mkdtempSync(join(tmpdir(), "ctx-tap-"));
  tap(odd, input("../evil"), "t7", { CLAUDE_CODE_SESSION_KIND: "bg" });
  assert.deepEqual([kit(odd, "ctx"), kit(odd, "model")], [[], []], "an odd session id writes nothing");
});
