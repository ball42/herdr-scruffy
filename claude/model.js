// The model behind a terminal's agent, from Claude Code's status line JSON.
// modelRecord is pure; writeModelRecord is the one writer of
// ~/.config/herdr-kit/model/<terminal> (JSON plus `at`), shared by ctx-tap.mjs
// and statusline.mjs, and by other agents' hooks. Plain node only (never
// loaded by a Herdr mod).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { namesKey } from "./cards.js";

// A flag is on unless it is unset, empty, "0" or "false" (any case).
const flag = (v) => typeof v === "string" && !["", "0", "false"].includes(v.trim().toLowerCase());

function providerOf(id, env) {
  if (flag(env?.CLAUDE_CODE_USE_BEDROCK)) return "bedrock";
  if (flag(env?.CLAUDE_CODE_USE_VERTEX)) return "vertex";
  if (flag(env?.CLAUDE_CODE_USE_FOUNDRY)) return "foundry";
  if (id.startsWith("us.anthropic.") || id.startsWith("anthropic.")) return "bedrock";
  if (id.includes("@")) return "vertex";
  return "anthropic";
}

/** The model record for a status line input, or null when it names no model. */
export function modelRecord(input, env = {}) {
  const id = input?.model?.id;
  if (typeof id !== "string" || !id) return null;
  const name = input.model.display_name;
  const session = input.session_id;
  return {
    app: "claude-code",
    session: typeof session === "string" ? session : null,
    id,
    name: typeof name === "string" && name ? name : null,
    provider: providerOf(id, env),
  };
}

const SAME = ["app", "session", "id", "provider"];

/**
 * Writes `record` (plus `at`, epoch ms) to model/<terminal>, atomically, unless
 * app, session, id and provider all equal the file's. Does nothing outside
 * Herdr (no terminal) or on a bad terminal id. May throw on I/O errors:
 * callers catch.
 */
export function writeModelRecord(record, terminal = process.env.HC_TERMINAL_ID, home = homedir()) {
  if (!terminal || !/^[A-Za-z0-9_-]+$/.test(terminal)) return;
  const dir = join(home, ".config", "herdr-kit", "model");
  const file = join(dir, terminal);
  try {
    const prev = JSON.parse(readFileSync(file, "utf8"));
    if (SAME.every((k) => prev?.[k] === record[k])) return;
  } catch {
    // first record, or an unreadable one
  }
  mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ ...record, at: Date.now() })}\n`);
  renameSync(tmp, file);
}

/** Writes the model record for `input` to model/<terminal>, or model/bg-<session id> for a background session (cards.js namesKey); see writeModelRecord. */
export function writeModel(input, terminal = namesKey(process.env, input?.session_id), home = homedir(), env = process.env) {
  if (!terminal || !/^[A-Za-z0-9_-]+$/.test(terminal)) return;
  const record = modelRecord(input, env);
  if (record) writeModelRecord(record, terminal, home);
}
