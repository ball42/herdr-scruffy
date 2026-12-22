// Which permission prompt is on an agent's screen. The name hook lists the ones a session has waiting
// (`perms`, oldest first; claude/perms.js) and takes one out when its tool ends. No hook event says one was
// allowed, or denied with a reason, so the agent's own state does: a prompt shown while the agent was
// blocked is over once it isn't, or once it is blocked anew (Herdr's `since`). A prompt shown for another
// one's is worse than none, so one that can't be placed isn't shown. Pure.
import { herdrSince } from "./since.js";

// How long before Herdr's "blocked since" a prompt's own hook may have run, and before the poll that first
// saw it blocked, where Herdr gives no time.
const EARLY_MS = 3000;
const EARLY_SEEN_MS = 10_000;

const uid = (p) => `${p.at}:${p.key}`;

/**
 * @param prev {[address]: {shown: {uid, since}|null, over: [uid], queued: [uid], saw}} from the last poll
 * @param agents [{address, status, since}]
 * @param files {[address]: names file}
 * @returns {{state, shown: {[address]: entry|null}}} no key for a file without a list (an older hook, another agent)
 */
export function permStep(prev, agents, files, now) {
  const state = {};
  const shown = {};
  for (const a of agents) {
    const f = files[a.address];
    if (!Array.isArray(f?.perms)) continue;
    const perms = f.perms.filter((p) => p && typeof p === "object" && p.perm);
    const was = prev?.[a.address] ?? { shown: null, over: [], queued: [], saw: null };
    const blocked = a.status === "blocked";
    const since = blocked ? herdrSince(a.since, now) : null;
    const saw = blocked ? was.saw ?? now : null; // the poll that first saw this block
    const ids = perms.map(uid);
    let on = was.shown;
    let over = was.over;
    if (on && (!blocked || (on.since !== null && since !== null && on.since !== since))) {
      over = [...over, on.uid];
      on = null;
    }
    over = over.filter((u) => ids.includes(u));
    if (on && !ids.includes(on.uid)) on = null; // its tool ended: the next one's turn
    // Asked about now, or while another prompt was up. An older one was answered with nobody looking.
    const from = since === null ? saw - EARLY_SEEN_MS : since - EARLY_MS;
    const live = perms.filter((p) => !over.includes(uid(p)) && (was.queued.includes(uid(p)) || (blocked && p.at >= from)));
    if (blocked && !on && live.length && !questionFirst(f, live[0])) on = { uid: uid(live[0]), since };
    state[a.address] = { shown: on, over, queued: live.map(uid).filter((u) => u !== on?.uid), saw };
    shown[a.address] = perms.find((p) => uid(p) === on?.uid) ?? null;
  }
  return { state, shown };
}

/** Whether a question is up that was asked before the prompt `p`, which then waits behind it. */
function questionFirst(f, p) {
  if (!f.menu) return false;
  const at = f.questions?.[0]?.ask?.at;
  return !(typeof at === "number" && p.at < at);
}

/**
 * The names files with each one's `perm` and `ask` set to the prompt on screen. A question that waits behind it
 * is left out until then, so its picks are never offered on the prompt; with none up, a question's words stay.
 */
export function permFiles(files, shown) {
  const out = { ...files };
  for (const [address, p] of Object.entries(shown)) {
    const f = files[address];
    out[address] = p ? { ...f, perm: p.perm, ask: p.ask ?? null, menu: null } : { ...f, perm: null, ask: f.menu ? f.ask : null };
  }
  return out;
}
