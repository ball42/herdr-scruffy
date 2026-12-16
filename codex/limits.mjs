// Codex's usage limits on disk, beside claude/limits.js's file and in its shape:
// ~/.cache/herdr-chat/codex-limits.json, `{"limits":[{minutes,used,resets}],"at"}`,
// plus `hit_until` (epoch seconds) while Codex says its limit is reached. A telemetry
// reader calls writeCodexLimits with the rollout.mjs states it has just read, so a
// script can tell whether Codex has room with no Codex pane open.
// Plain node only (never loaded by a Herdr mod).
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { usageMeterOn } from "../claude/limits.js";

const windows = (list) => (Array.isArray(list) ? list : []).filter((l) => l && [l.minutes, l.used, l.resets].every(Number.isFinite));

/**
 * The file's next content, or null when nothing is known. `readings` are readRollout states
 * (their `limits` and `hit`). The account is one, so the newest record wins whichever session
 * it came from. A hit ends at its reset, or with a later reading that has room.
 */
export function mergeCodexLimits(stored, readings, nowSec) {
  let limits = windows(stored?.limits);
  let at = Number.isFinite(stored?.at) ? stored.at : 0;
  let hit = Number.isFinite(stored?.hit_until) ? stored.hit_until : null;
  const news = readings.flatMap((r) => [
    ...(Number.isFinite(r?.limits?.at) && windows(r.limits.limits).length ? [{ at: r.limits.at, limits: windows(r.limits.limits) }] : []),
    ...(Number.isFinite(r?.hit?.at) && Number.isFinite(r.hit.until) ? [{ at: r.hit.at, until: r.hit.until }] : []),
  ]).sort((a, b) => a.at - b.at);
  for (const n of news) {
    if (n.limits) {
      if (n.at <= at && limits.length) continue;
      limits = [...limits.filter((l) => !n.limits.some((x) => x.minutes === l.minutes)), ...n.limits].sort((a, b) => a.minutes - b.minutes);
      // Of every window still open, the kept ones too: a reading may carry only one.
      if (n.at > at && limits.every((l) => l.used < 100 || l.resets <= n.at)) hit = null;
    } else {
      if (n.at < at) continue;
      hit = n.until;
    }
    at = Math.max(at, n.at);
  }
  if (hit !== null && hit <= nowSec) hit = null;
  return limits.length || hit !== null ? { limits, at, ...(hit === null ? {} : { hit_until: hit }) } : null;
}

/** Merges `readings` into the file, only with config `usage_meter` on and only when it changes. May throw on I/O errors. */
export function writeCodexLimits(readings, home = homedir(), nowSec = Date.now() / 1000) {
  if (!usageMeterOn(home)) return;
  const dir = join(home, ".cache", "herdr-chat");
  const file = join(dir, "codex-limits.json");
  let text = null;
  let stored = null;
  try {
    text = readFileSync(file, "utf8");
    stored = JSON.parse(text);
  } catch {
    // no file yet, or a malformed one: start fresh
  }
  const next = mergeCodexLimits(stored, readings, nowSec);
  if (!next || JSON.stringify(next) === text) return;
  mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(next));
    renameSync(tmp, file);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}
