import { constants, closeSync, fstatSync, openSync, readSync } from "node:fs";
import { isAbsolute } from "node:path";

const TAIL_BYTES = 4 * 1024 * 1024;
const HEADER_BYTES = 64 * 1024;
const BASELINE_TOKENS = 12_000; // same reserve as the Codex TUI
const str = (value) => typeof value === "string" && value ? value : null;

function readAt(fd, offset, length) {
  const bytes = Buffer.alloc(length);
  return bytes.subarray(0, readSync(fd, bytes, 0, length, offset));
}

export function contextLeft(info) {
  const used = info?.last_token_usage?.total_tokens;
  const limit = info?.model_context_window;
  if (!Number.isSafeInteger(used) || used < 0 || !Number.isSafeInteger(limit) || limit <= 0) return null;
  if (limit <= BASELINE_TOKENS) return 0;
  const capacity = limit - BASELINE_TOKENS;
  const remaining = capacity - Math.max(0, used - BASELINE_TOKENS);
  return Math.round(100 * Math.max(0, remaining) / capacity);
}

function readMeta(fd) {
  const line = readAt(fd, 0, HEADER_BYTES).toString("utf8").split("\n", 1)[0];
  try {
    const row = JSON.parse(line);
    return row?.type === "session_meta" ? row.payload : null;
  } catch {
    // Codex writes the ID and provider before its potentially huge instructions.
    const prefix = line.match(/^\s*\{[^\n]*?"type"\s*:\s*"session_meta"\s*,\s*"payload"\s*:\s*\{(.*)/)?.[1];
    const id = prefix?.match(/^\s*"id"\s*:\s*"([A-Za-z0-9_-]+)"/)?.[1];
    if (!id) return null;
    const fields = prefix.split(/"base_instructions"\s*:/, 1)[0];
    return { id, model_provider: fields.match(/"model_provider"\s*:\s*"([^"\\]+)"/)?.[1] };
  }
}

export function rolloutProvider(path, session) {
  if (typeof path !== "string" || !isAbsolute(path)) return null;
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
    if (!fstatSync(fd).isFile()) return null;
    const meta = readMeta(fd);
    return meta?.id === session ? str(meta.model_provider) : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// Codex reports the window duration and reset epoch with each usage snapshot.
function rateLimits(data, timestamp) {
  const at = Date.parse(timestamp) / 1000;
  if (!Number.isFinite(at) || !data || (data.limit_id && data.limit_id !== "codex")) return null;
  const limits = [data.primary, data.secondary].flatMap((w) => {
    if (![300, 10080].includes(w?.window_minutes) ||
      !Number.isFinite(w.used_percent) || !Number.isFinite(w.resets_at)) return [];
    return [{ minutes: w.window_minutes, used: w.used_percent, resets: w.resets_at }];
  });
  return limits.length ? { at, limits } : null;
}

function reduce(state, row) {
  const data = row?.payload;
  if (row?.type === "turn_context" && str(data?.model)) {
    if (state.id !== data.model) state.ctxLeft = null;
    state.id = data.model;
    state.effort = str(data.effort);
    state.turnAt = Date.parse(row.timestamp) || null;
    state.turnProvider = str(data.model_provider);
  } else if (row?.type === "event_msg" && data?.type === "thread_settings_applied" && str(data.thread_settings?.model)) {
    // A model switch between turns (a usage-limit prompt, /model) lands here before any turn_context.
    const settings = data.thread_settings;
    const changed = state.id !== settings.model;
    if (changed) state.ctxLeft = null;
    state.id = settings.model;
    // A missing effort or provider keeps the old one for the same model, never for a new one.
    state.effort = str(settings.reasoning_effort) ?? (changed ? null : state.effort);
    state.turnAt = Date.parse(row.timestamp) || state.turnAt;
    state.turnProvider = str(settings.model_provider_id) ?? (changed ? null : state.turnProvider);
  } else if (row?.type === "event_msg" && data?.type === "token_count") {
    state.ctxLeft = contextLeft(data.info) ?? state.ctxLeft;
    state.limits = rateLimits(data.rate_limits, row.timestamp) ?? state.limits;
  } else if (row?.type === "compacted" || (row?.type === "event_msg" && data?.type === "context_compacted")) {
    state.ctxLeft = null;
  }
}

/** Resume at the last complete JSONL record. Validate the file when first opened or replaced. */
export function readRollout(path, session, previous) {
  if (typeof path !== "string" || !isAbsolute(path)) return null;
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
    const stat = fstatSync(fd);
    if (!stat.isFile()) return null;
    const { dev, ino, size } = stat;
    const same = previous?.path === path && previous.session === session &&
      previous.dev === dev && previous.ino === ino && previous.offset <= size && previous.size <= size;
    if (same && previous.size === size) return previous;
    const meta = same ? null : readMeta(fd);
    if (!same && (!meta || meta.id !== session || meta.parent_thread_id ||
      (meta.thread_source && meta.thread_source !== "user") || meta.source?.subagent)) return null;
    const offset = same ? previous.offset : 0;
    const start = Math.max(offset, size - TAIL_BYTES);
    const state = same ? { ...previous } : {
      path, session, dev, ino, provider: str(meta.model_provider),
      id: null, effort: null, ctxLeft: null, turnAt: null, turnProvider: null,
    };
    if (start > offset) state.ctxLeft = null;
    const bytes = readAt(fd, start, size - start);
    const cutsLine = start > offset && readAt(fd, start - 1, 1)[0] !== 10;
    const first = cutsLine ? bytes.indexOf(10) : -1;
    const last = bytes.lastIndexOf(10);
    for (const line of bytes.subarray(first + 1, Math.max(first + 1, last)).toString("utf8").split("\n")) {
      if (!/"(?:turn_context|thread_settings_applied|token_count|context_compacted|compacted)"/.test(line)) continue;
      try { reduce(state, JSON.parse(line)); } catch { /* malformed record */ }
    }
    state.offset = start + last + 1;
    state.size = start + bytes.length;
    return state;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
