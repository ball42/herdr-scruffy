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

// Asked closer together than this, two prompts are queued: nobody answers one and gets asked again that fast.
const TOGETHER_MS = 1000;

const uid = (p) => `${p.at}:${p.key}`;

/** Whether Herdr's own message ("approve Bash: npm test") is for the prompt `perm`; null when it names no prompt. (kit-rail/answer.js has the same.) */
export function saysPrompt(msg, perm) {
  const m = String(msg ?? "").match(/^approve\s+([^:\s]+)(?::\s*(.*))?$/s);
  if (!m) return null;
  const squash = (s) => String(s ?? "").replace(/\s+/g, "");
  const got = squash(m[2]).replace(/(…|\.\.\.)$/, "");
  const want = squash(perm.detail);
  const cut = Array.from(String(perm.detail ?? "")).length >= 300; // the model keeps no more of it (names.js)
  return m[1] === perm.tool && (want.startsWith(got) || want.endsWith(got) || (cut && got.startsWith(want)));
}

/** Whether `p` was answered before this block: another prompt, asked well after it, is the one nearer to its start. */
function answered(p, perms, since) {
  return since !== null && perms.some((q) => q.at - p.at >= TOGETHER_MS && Math.abs(q.at - since) < Math.abs(p.at - since));
}

/**
 * @param prev {[address]: {shown: {uid, since, waited}|null, over: [uid], queued: [uid], saw}} from the last poll
 * @param agents [{address, status, since}]
 * @param files {[address]: names file}
 * @param said {[address]: Herdr's own message for the prompt on screen}, where it matters (promptsWait)
 * @returns {{state, shown: {[address]: entry|null}}} no key for a file without a list (an older hook, another agent)
 */
export function permStep(prev, agents, files, now, said = {}) {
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
    let live = perms.filter((p) => !over.includes(uid(p)) && (was.queued.includes(uid(p)) || (blocked && p.at >= from)));
    let turn = live; // the ones it can be
    if (blocked && live.length > 1) {
      // Two asked within moments: one may be answered and still listed (denied with a reason, or its command still runs).
      // Herdr's words say which is up; else its time does, except for one that waited its turn, asked long before.
      const waited = (p) => was.queued.includes(uid(p)) || (on?.uid === uid(p) && on.waited);
      const named = live.filter((p) => saysPrompt(said[a.address], p.perm));
      const can = named.length ? named : live;
      const gone = live.filter((p) => (can.includes(p) ? !waited(p) && answered(p, can, since) : can[0].at - p.at >= TOGETHER_MS));
      over = [...over, ...gone.map(uid)];
      live = live.filter((p) => !gone.includes(p));
      turn = can.filter((p) => !gone.includes(p));
      if (on && (over.includes(on.uid) || (named.length && !turn.some((p) => uid(p) === on.uid)))) on = null;
    }
    if (blocked && !on && turn.length && !questionFirst(f, turn[0])) on = { uid: uid(turn[0]), since, waited: was.queued.includes(uid(turn[0])) };
    state[a.address] = { shown: on, over, queued: live.map(uid).filter((u) => u !== on?.uid), saw };
    shown[a.address] = perms.find((p) => uid(p) === on?.uid) ?? null;
  }
  return { state, shown };
}

/** The blocked agents with more than one prompt listed: only for them does Herdr's own message matter. */
export function promptsWait(agents, files) {
  return agents.filter((a) => a.status === "blocked" && files[a.address]?.perms?.length > 1).map((a) => a.address);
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
