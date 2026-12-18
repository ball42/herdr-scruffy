// The Antigravity weekly meter for the footer. Pure: no herdr globals, no I/O.
// main.js runs `agy usage --json` (no model quota, about 5 s of network) while an
// Antigravity pane exists, and hands its stdout to parseAgyUsage.
import { WARN_WEEK, STALE_MS, clockTime, paceParts, weekPace, withPace } from "./usage.js";

export const AGY_POLL_MS = 5 * 60_000; // between readings
export const AGY_TIMEOUT_MS = 20_000; // one run's deadline
/** Where the CLI lives besides PATH, in the order tried (`home` is the user's home folder). */
export const agyCandidates = (home) => [`${home}/.local/bin/agy`, "/opt/homebrew/bin/agy", "/usr/local/bin/agy"];

/** Whether an agent row (raw agents: {app, program: {key}}) is an Antigravity pane. */
export const isAntigravity = (a) => a?.app === "antigravity" || a?.program?.key === "antigravity";

const isWeekly = (b) => b && typeof b === "object" && (b.window === "weekly" || (b.window == null && /week/i.test(String(b.id ?? ""))));

/**
 * `agy usage --json` stdout as `{used, resets, name}` (`used` the whole % spent of the tightest
 * weekly bucket, `resets` its reset in ms or null), or null: bad JSON, a status that isn't SUCCESS,
 * or no weekly bucket with a usable remaining_fraction. Reads groups[*].buckets[*] defensively,
 * under command.data (the print-mode envelope) or at the top.
 */
export function parseAgyUsage(stdout) {
  let v;
  try { v = JSON.parse(String(stdout)); } catch {
    // A banner before the JSON: take the outermost braces.
    const s = String(stdout);
    const a = s.indexOf("{");
    const z = s.lastIndexOf("}");
    if (a < 0 || z < a) return null;
    try { v = JSON.parse(s.slice(a, z + 1)); } catch { return null; }
  }
  if (!v || typeof v !== "object") return null;
  if (typeof v.status === "string" && v.status.toUpperCase() !== "SUCCESS") return null;
  const data = v.command?.data ?? v.data ?? v;
  let best = null;
  for (const g of Array.isArray(data?.groups) ? data.groups : []) {
    for (const b of Array.isArray(g?.buckets) ? g.buckets : []) {
      if (!isWeekly(b) || typeof b.remaining_fraction !== "number" || !Number.isFinite(b.remaining_fraction)) continue;
      const used = Math.round((1 - Math.min(1, Math.max(0, b.remaining_fraction))) * 100);
      if (best && used <= best.used) continue;
      const at = typeof b.reset_time === "string" ? Date.parse(b.reset_time) : NaN;
      best = { used, resets: Number.isFinite(at) ? at : null, name: typeof g.name === "string" ? g.name : null };
    }
  }
  return best;
}

/** A reading `{used, resets, at}` (ms) as antigravity-limits.json holds it: claude-limits.json's shape, in epoch seconds. */
export const agyLimits = ({ used, resets, at }) => ({
  limits: [{ minutes: 10080, used, resets: resets === null ? null : Math.floor(resets / 1000) }],
  at: Math.floor(at / 1000),
});

/**
 * What the footer draws for a reading `{used, resets, at}` (`at` ms when it was read), or null for
 * none: the shape usage.js usageView gives, with only a week window ("wk 99%", "⚠ wk 99%" at
 * WARN_WEEK, "wk —" once its reset has passed). `failed`: the latest poll failed, so the
 * reading is older than it looks. The tooltip carries the reset and when it was read.
 */
export function agyView(reading, now, failed = false) {
  if (!reading) return null;
  const asOf = clockTime(reading.at / 1000);
  const reset = reading.resets === null ? null : clockTime(reading.resets / 1000, true);
  const gone = reading.resets !== null && reading.resets <= now;
  const over = !gone && reading.used >= WARN_WEEK;
  const stale = now - reading.at > STALE_MS;
  // The even line and pace words, as Claude's week (usage.js weekPace); none without a reset time.
  const pace = gone || reading.resets === null ? null : paceParts(weekPace(reading.used, reading.resets, now, stale), `wk ${reading.used}%`);
  const week = gone ? { text: "wk —", over: false, used: null, reset: null } : withPace({ text: `${over ? "⚠ " : ""}wk ${reading.used}%`, over, used: reading.used, reset }, pace);
  const tips = [gone ? "week: reset, waiting for a fresh reading" : `week: ${reading.used}% used${reset ? `, resets ${reset}` : ""}`];
  if (pace?.tip) tips.push(pace.tip);
  tips.push(failed ? `read ${asOf}; the latest check failed` : `read ${asOf}`);
  return { five: null, week, out: null, outTime: null, stale, asOf, tip: tips.join("\n") };
}

/**
 * Whether to run `agy usage` now. `st`: {busy, last (ms of the latest try, 0 for none), was (a pane
 * existed at the latest check)}. `present`: a pane exists now. At once when the first pane appears,
 * then every AGY_POLL_MS; never while one is running or with no pane.
 */
export function agyDue(st, present, now) {
  if (!present || st.busy) return false;
  return !st.was || st.last === 0 || now - st.last >= AGY_POLL_MS;
}
