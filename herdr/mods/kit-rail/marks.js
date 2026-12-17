// Small marks beside a card's name: cold prompt cache, running sub-agents, plan progress.
// Pure text (tests/rollup.test.js); kit-rail/main.js draws it.
/** Context left (%) at or under this makes the cold tooltip suggest /compact. */
const COMPACT_HINT_LEFT = 50;

/** "cold" word; a word, not a colour, so it reads without hue. */
export const COLD_LABEL = "cold";

/** Tooltip for a cold card: what the next prompt costs, and /compact when context is well used. */
export function coldTip(a) {
  const mins = Math.max(0, Math.round(a?.cold ?? 0));
  const base = `Idle ${mins} min: the prompt cache has expired, so the next prompt re-reads the whole context at full price.`;
  const left = a?.ctx_left;
  return typeof left === "number" && left <= COMPACT_HINT_LEFT ? `${base} ${Math.round(left)}% of context is left; try /compact first.` : base;
}

/** "cold in 8m" while the cache is about to expire, or null. */
export function coldInLabel(n) {
  if (!Number.isInteger(n) || n < 0) return null;
  return n === 0 ? "cold in <1m" : `cold in ${n}m`;
}

export function coldInTip(n) {
  const when = n === 0 ? "in under a minute" : `in about ${n} min`;
  return `The prompt cache expires ${when}. A prompt before then reads the context from cache; a later one re-reads the whole context at full price.`;
}

/** "⋯3" for running sub-agents, or null when none. */
export function subsLabel(n) {
  return Number.isInteger(n) && n > 0 ? `⋯${n}` : null;
}

export function subsTip(n) {
  return `${n} sub-agent${n === 1 ? "" : "s"} running`;
}

/** "3/7" or null. */
export function planLabel(p) {
  return p && Number.isInteger(p.total) && p.total > 0 ? `${p.done}/${p.total}` : null;
}

export function planTip(p) {
  const head = `Plan ${p.file}: ${p.done} of ${p.total} done`;
  return p.next ? `${head}. Next: ${p.next}` : `${head}.`;
}
