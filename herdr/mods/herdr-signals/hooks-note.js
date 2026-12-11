// The strip's note for missing Claude Code hooks. Without them the rail shows
// Herdr's own names, with no asks or context, and nothing says why.
// Pure: no herdr globals, no I/O.

/** A Claude this old with no names file, and none for any other, means the hooks aren't running. */
export const HOOKS_GRACE_MS = 120_000;

export const HOOKS_NOTE = "no hooks: names, asks and context are off";
export const HOOKS_TIP = "Rerun ./install.sh --hooks from the herdr-scruffy checkout to install the Claude Code hooks.";

/** `seen` kept for `addresses`: when each was first seen (ms), starting `now` for a new one, dropping the gone. */
export function trackSeen(seen, addresses, now) {
  return Object.fromEntries(addresses.map((a) => [a, seen[a] ?? now]));
}

/**
 * True when the hooks look missing: some Claude in `addresses` was first seen
 * over HOOKS_GRACE_MS ago, and no current Claude has a names file (`files`,
 * keyed by address as folder.js reads them). False with no Claudes.
 */
export function hooksMissing(addresses, seen, files, now) {
  if (!addresses.length) return false;
  if (addresses.some((a) => files?.[a])) return false;
  return addresses.some((a) => typeof seen[a] === "number" && now - seen[a] > HOOKS_GRACE_MS);
}

/**
 * Whether an agent is a Claude Code one: `app` "claude-code" or program key
 * "claude". With neither known it counts as one, as every agent did before.
 */
export function isClaude(agent) {
  const app = agent?.app ?? null;
  const key = agent?.program?.key ?? null;
  if (app === "claude-code" || key === "claude") return true;
  return app === null && key === null;
}
