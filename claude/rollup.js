// Pure helpers for the name hook's sub-agent list and plan path. No I/O.
import { basename, isAbsolute, resolve } from "node:path";

const PLAN_TOOLS = new Set(["Read", "Edit", "Write", "MultiEdit"]);
const MAX_SUBS = 50;

/** True for docs/superpowers/plans/*.md anywhere in the path, or a file named PLAN.md. */
export function isPlanPath(p) {
  if (typeof p !== "string" || !p) return false;
  const norm = p.replace(/\\/g, "/");
  return basename(norm) === "PLAN.md" || /(^|\/)docs\/superpowers\/plans\/[^/]+\.md$/.test(norm);
}

/** The absolute plan path a Read/Edit/Write call touched, or null. A relative path resolves against `cwd`. */
export function planPathOf(tool, input, cwd) {
  if (!PLAN_TOOLS.has(tool)) return null;
  const f = input?.file_path;
  if (typeof f !== "string" || !isPlanPath(f)) return null;
  if (isAbsolute(f)) return f;
  return typeof cwd === "string" && isAbsolute(cwd) ? resolve(cwd, f) : null;
}

/**
 * How many minutes the session's prompt cache lives, from the newest reply in
 * `transcript` that wrote to it: 60, 5, or null when none did. A reply that wrote
 * both counts as 5, since the shorter part is the end of the conversation.
 */
export function cacheMinutesOf(transcript) {
  const lines = String(transcript ?? "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].includes('"cache_creation"')) continue; // cheap filter before parsing
    try {
      const rec = JSON.parse(lines[i]);
      if (rec?.type !== "assistant" || rec.isSidechain) continue;
      const wrote = rec.message?.usage?.cache_creation;
      if (wrote?.ephemeral_5m_input_tokens > 0) return 5;
      if (wrote?.ephemeral_1h_input_tokens > 0) return 60;
    } catch {
      // a partial first line from reading the tail, or junk: skip it
    }
  }
  return null;
}

/** The running sub-agent list after one starts: [{id, at}], deduplicated, capped at the newest 50. */
export function subStarted(list, id, now) {
  if (typeof id !== "string" || !id) return list ?? [];
  const rest = (list ?? []).filter((s) => s.id !== id);
  return [...rest, { id, at: now }].slice(-MAX_SUBS);
}

/** The list after one stops. An unknown id changes nothing. */
export function subStopped(list, id) {
  return (list ?? []).filter((s) => s.id !== id);
}
