// What the hook's names file says about sub-agents and a plan, as the rail
// shows it. Pure: no herdr globals, no I/O (main.js reads the plan file).

/** Running sub-agents older than this are leaks, not work. */
const SUB_MAX_AGE_MS = 2 * 3600_000;

/**
 * Sub-agents running under a Claude: the file's entries younger than 2 hours,
 * and only while the Claude itself is working or blocked. A done or idle
 * Claude has none, whatever a missed SubagentStop left behind.
 */
export function subagentCount(list, status, now) {
  if (status !== "working" && status !== "blocked") return 0;
  if (!Array.isArray(list)) return 0;
  return list.filter((s) => s && typeof s.id === "string" && typeof s.at === "number" && now - s.at < SUB_MAX_AGE_MS).length;
}

const BOX = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s*(.*)$/;

/** Markdown checkbox items of a plan's text, in order: [{done, text}]. Fenced code blocks are skipped. */
export function parseCheckboxes(text) {
  const out = [];
  let fence = false;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    const m = line.match(BOX);
    if (m) out.push({ done: m[1] !== " ", text: m[2].trim() });
  }
  return out;
}

/** {done, total, next} from a plan's text, or null when it has no checkbox. `next` is the first unchecked item's text, or null when all are done. */
export function planProgress(text) {
  const items = parseCheckboxes(text);
  if (!items.length) return null;
  const next = items.find((i) => !i.done);
  return { done: items.filter((i) => i.done).length, total: items.length, next: next ? next.text : null };
}

/** A plan path from the names file: absolute, .md, under docs/superpowers/plans or named PLAN.md; else null. */
export function cleanPlanPath(p) {
  if (typeof p !== "string" || !p.startsWith("/") || p.includes("\0") || p.split("/").includes("..")) return null;
  return /(^|\/)PLAN\.md$/.test(p) || /(^|\/)docs\/superpowers\/plans\/[^/]+\.md$/.test(p) ? p : null;
}
