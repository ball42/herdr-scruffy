// The permission prompts a session has waiting, oldest first: {id, key, at, perm, ask}. Code Mode can put
// up a second one, from another script, behind the first; Claude Code shows them in order. One stays until
// its own tool ends (PostToolUse or PostToolUseFailure), or the turn is interrupted or over, whatever other
// scripts' tools run meanwhile. No event says one was allowed, or denied with a reason: herdr-signals sees
// that from the agent's state (herdr-signals/perms.js). Pure: no I/O.
import { createHash } from "node:crypto";

const MAX = 30;
// A prompt's two events land within moments of each other, in either order.
const PAIR_MS = 5000;

/** One call's tool and input, as a short key: PermissionRequest carries no tool_use_id to match on. */
export function callKey(tool, input) {
  return createHash("sha1").update(JSON.stringify([tool ?? null, input ?? null])).digest("hex").slice(0, 16);
}

/**
 * A call about to run (PreToolUse), `{id, key, at}`: kept in `calls` for the prompt it may put up, or
 * given to the prompt of the same call that landed first.
 */
export function callSeen(calls, perms, call) {
  const i = perms.findIndex((p) => p.id === null && !p.sub && p.key === call.key && call.at - p.at < PAIR_MS);
  if (i >= 0) return { calls, perms: perms.map((p, k) => (k === i ? { ...p, id: call.id } : p)) };
  return { calls: [...calls, call].slice(-MAX), perms };
}

/** `perms` with the prompt `p` last, under the id of the latest call it matches (a subagent's, `sub`, has none here). */
export function permUp(calls, perms, p) {
  const i = p.sub ? -1 : calls.findLastIndex((c) => c.key === p.key);
  return {
    calls: calls.filter((_, k) => k !== i),
    perms: [...perms, { ...p, id: calls[i]?.id ?? null }].slice(-MAX),
  };
}

/** `perms` without the one whose tool ended: the one with `id`, else one whose id never came that ran the same. */
export function permDone(perms, id, key) {
  let i = id === null ? -1 : perms.findIndex((p) => p.id === id);
  if (i < 0) i = perms.findIndex((p) => p.id === null && p.key === key);
  return perms.filter((_, k) => k !== i);
}
