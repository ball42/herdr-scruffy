// Missing Claude Code hooks. Without them the rail shows Herdr's own names, with no
// asks or context, so a card on the rail says why and gives the command that adds
// them (kit-rail/first-open.js), and the strip has a few words. Pure: no herdr globals, no I/O.

/** A Claude this old with no names file, and none for any other, means the hooks aren't running. */
export const HOOKS_GRACE_MS = 120_000;

/** The strip's note and its tooltip: "off" when nothing would run the hooks, "waiting" when they are installed and no session has run them yet. */
export const HOOKS_NOTES = {
  off: { text: "⚠ hooks off", tip: "Claude Code's hooks aren't installed, so names, questions and context can't show.\nIn the folder you installed from, run ./install.sh --hooks" },
  waiting: { text: "⚠ hooks not run yet", tip: "Claude Code's hooks are installed, but no session here has run them.\nOne opened before they were added needs a restart." },
};

/** The plugin that brings the same hooks (docs/install.md). */
const PLUGIN = "scruffyherdr@scruffyherdr";

/** Whether Claude Code's settings.json (its text, or null) would run the name hook: its own entry, or the plugin's. */
export function hooksInstalled(text) {
  try {
    const v = JSON.parse(text);
    return JSON.stringify(v?.hooks ?? null).includes("name-hook.mjs") || v?.enabledPlugins?.[PLUGIN] === true;
  } catch {
    return false;
  }
}

/** The folder install was run from (update.js parseSource), as the card says it: "~/code/kit". Null when none is recorded. */
export function hooksFolder(source, home) {
  const root = source?.root ?? null;
  if (root === null) return null;
  return home && root.startsWith(`${home}/`) ? `~${root.slice(home.length)}` : root;
}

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

/** Whether an agent runs on this computer: the hooks of another machine are that machine's to install. */
export const isLocal = (agent) => !String(agent?.address ?? "").includes("/");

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
