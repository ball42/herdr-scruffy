// Usage limits, from Claude Code's status line JSON, for the strip's usage meter.
// writeLimits is the one writer of ~/.cache/herdr-chat/claude-limits.json, shared
// by ctx-tap.mjs and statusline.mjs. Every Claude's status line writes it, and an
// idle one redraws with the reading it got on its last turn, which can be minutes
// or days old, so mergeLimits keeps the newest reading, whoever sends what.
// Plain node only (never loaded by a Herdr mod).
import { mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const WINDOWS = [["five_hour", 300], ["seven_day", 10080]];

/** The status line's windows as `[{minutes, used, resets}]`, the file's shape. */
export function freshLimits(input) {
  const rl = input?.rate_limits;
  const out = [];
  for (const [key, minutes] of WINDOWS) {
    const w = rl?.[key];
    if (typeof w?.used_percentage !== "number" || !Number.isFinite(w.used_percentage)) continue;
    out.push({ minutes, used: w.used_percentage, resets: w.resets_at ?? null });
  }
  return out;
}

const known = (v) => typeof v === "number" && Number.isFinite(v);

/** Of two readings of one window, the one with the later reset, or the higher figure when it is the same. */
function later(stored, fresh) {
  if (!known(stored?.resets)) return fresh;
  if (!known(fresh.resets)) return stored;
  if (fresh.resets !== stored.resets) return fresh.resets > stored.resets ? fresh : stored;
  return stored.used > fresh.used ? stored : fresh;
}

/**
 * The windows to store, from the file's and one status line's reading of a moment.
 * Nothing in a reading says when it was taken, but its 5-hour reset time does: that
 * only moves on, when a window runs out and when the person uses a limit reset, which
 * begins a new window at once. So:
 *
 * - a reading from a later 5-hour window is newer: its week's figure stands, lower or not;
 * - one from an earlier window is old, and changes nothing;
 * - within one window use only goes up, so the higher figure is the newer.
 *
 * The week's entry keeps the 5-hour window it was read in, `window` (its reset time).
 * A week read with no 5-hour window beside it can't be placed: it only replaces an
 * earlier week, or a lower figure that can't be placed either.
 */
export function mergeLimits(stored, fresh) {
  const prev = new Map();
  for (const l of Array.isArray(stored) ? stored : []) {
    if (l && known(l.minutes) && known(l.used)) prev.set(l.minutes, l);
  }
  const window = fresh.find((l) => l.minutes === 300)?.resets;
  const out = fresh.map((f) => {
    const p = prev.get(f.minutes);
    if (f.minutes !== 10080) return p ? later(p, f) : f;
    const week = known(window) ? { ...f, window } : f;
    if (!p) return week;
    // A file from before `window` was kept: its week is as old as its 5-hour window at least.
    const was = known(p.window) ? p.window : known(window) ? prev.get(300)?.resets : null;
    if (known(was) && known(window) && window !== was) return window > was ? week : p;
    if (known(p.window) && !known(window)) return known(week.resets) && week.resets > p.resets ? week : p;
    if (!known(p.window) && known(window)) return week;
    return later(p, week);
  });
  for (const [minutes, p] of prev) if (!out.some((l) => l.minutes === minutes)) out.push(p);
  return out;
}

/** Config `usage_meter`: off means no limits file is written. */
export function usageMeterOn(home) {
  try {
    return JSON.parse(readFileSync(join(home, ".config", "herdr-kit", "config.json"), "utf8"))?.usage_meter === true;
  } catch {
    return false;
  }
}

// A killed writer cannot clean up. Leave recent files to concurrent writers.
function sweepTemps(dir, nowSec) {
  try {
    for (const name of readdirSync(dir)) {
      if (!/^claude-limits\.json\.\d+\.tmp$/.test(name)) continue;
      const path = join(dir, name);
      try {
        if (statSync(path).mtimeMs < (nowSec - 3600) * 1000) unlinkSync(path);
      } catch {
        // Another writer may already have moved it.
      }
    }
  } catch {
    // Cleanup is optional even when the directory cannot be listed.
  }
}

/**
 * Merges the status line's reading into claude-limits.json (mergeLimits), only
 * with config `usage_meter` on. `at` (seconds) is when a status line last
 * reported. Two writers racing can still drop one reading; the next redraw
 * brings it back. May throw on I/O errors: callers catch.
 */
export function writeLimits(input, home = homedir(), nowSec = Date.now() / 1000) {
  const fresh = freshLimits(input);
  if (!fresh.length || !usageMeterOn(home)) return;
  const dir = join(home, ".cache", "herdr-chat");
  const file = join(dir, "claude-limits.json");
  let stored = null;
  try {
    stored = JSON.parse(readFileSync(file, "utf8"))?.limits;
  } catch {
    // first reading, or a malformed file: start fresh
  }
  mkdirSync(dir, { recursive: true });
  sweepTemps(dir, nowSec);
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify({ limits: mergeLimits(stored, fresh), at: nowSec }));
    renameSync(tmp, file);
  } catch (error) {
    try { unlinkSync(tmp); } catch { /* preserve the original error */ }
    throw error;
  }
}
