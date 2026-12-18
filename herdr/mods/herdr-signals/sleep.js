// ☾ Sleep and ☾ Wake: a finished Claude ended on purpose, to give its memory
// back, with its tab kept, and a Wake row in its space's tray that starts the
// same conversation again in the same terminal. Nothing sleeps by itself: only a
// press on the card's Sleep pill does it, and only when nothing would be lost.
// Claude Code on this machine only. kit.sleep (and sleeping.json, so a Herdr
// restart keeps it) is its state. Config `sleep_wake`, off by default.
// Pure: no herdr globals, no I/O.
import { PIN_GRACE_MS } from "./pins.js";
import { resumeCommand } from "./resume.js";

/** What is typed to end the session the way the user would: its hooks run, and it can be resumed. */
export const EXIT_COMMAND = "/exit";
/** An agent still running this long after its /exit didn't go to sleep. */
export const SLEEP_SETTLE_MS = 60_000;
/** Lines of history read with the screen when looking at its prompt. */
export const PROMPT_READ_LINES = "0";

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const local = (address) => typeof address === "string" && address !== "" && !address.includes("/");
const str = (v) => (typeof v === "string" && v !== "" ? v : null);
const num = (v) => (Number.isFinite(v) ? v : null);

/** Whether the rail offers Sleep on this model row at all: a finished Claude Code here. Refusals come at the press. */
export function canOffer(row) {
  return isObj(row) && row.app === "claude-code" && local(row.address) && (row.status === "done" || row.status === "idle");
}

/**
 * What its prompt holds, from `hc read`'s screen: "" when empty, the text
 * when something is typed there, null when no prompt is found (it can't be
 * known, so nothing is typed). The prompt is the `❯` (or `>`) line under a
 * rule, as Claude Code draws it, and the lines after it up to the next rule.
 */
export function promptDraft(screen) {
  if (typeof screen !== "string") return null;
  const lines = screen.split("\n");
  const rule = (l) => /^\s*[╭╰]?─{3,}/.test(l);
  for (let i = lines.length - 1; i > 0; i--) {
    const m = lines[i].match(/^\s*(?:│\s*)?[❯>](?:\s(.*))?$/);
    if (!m || !rule(lines[i - 1])) continue;
    const text = [m[1] ?? ""];
    for (let j = i + 1; j < lines.length && !rule(lines[j]); j++) text.push(lines[j]);
    return text.map((l) => l.replace(/│\s*$/, "").replace(/^\s*│/, "").trim()).filter(Boolean).join("\n");
  }
  return null;
}

/**
 * The prompt tap's record (claude/prompt-tap, ~/.cache/herdr-chat/prompt/<terminal>.json)
 * read back: {session, typed, suggestion, at}, or null for a missing, torn or odd one.
 * `typed` is whether a person has text in the box; `suggestion` the dim text
 * Claude Code shows in an empty box, which the screen can't tell from typed text.
 */
export function readPromptTap(text) {
  let v;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isObj(v) || v.v !== 1 || !str(v.session) || typeof v.typed !== "boolean") return null;
  if (v.suggestion !== null && typeof v.suggestion !== "string") return null;
  return { session: v.session, typed: v.typed, suggestion: v.suggestion, at: num(v.at) };
}

/** Whether `draft` is only the session's suggestion: nothing typed, and the same words (lines wrap anywhere). */
function onlySuggestion(draft, tap, session) {
  if (!isObj(tap) || tap.session !== session || tap.typed !== false || !str(tap.suggestion)) return false;
  const bare = (s) => s.replace(/\s+/g, "");
  return bare(draft) !== "" && bare(draft) === bare(tap.suggestion);
}

/**
 * Why `row` (the model's row for the agent) mustn't sleep, in words, or null
 * when it may. `draft` is promptDraft's answer; undefined leaves that check
 * for later (the screen hasn't been read yet). `tap` is readPromptTap's: a
 * draft that is only Claude Code's suggestion is no draft.
 */
export function sleepRefusal(row, { draft, session, tap } = {}) {
  if (!isObj(row)) return "It isn't on the rail any more.";
  if (row.app !== "claude-code" || !local(row.address)) return "Only a Claude Code agent on this computer can sleep.";
  if (resumeCommand({ app: row.app, session: session ?? row.session }) === null) return "Its session isn't known, so it couldn't be woken again.";
  if (row.status === "working") return "It's working.";
  if (row.status === "blocked") return "It's waiting on you.";
  if (row.status !== "done" && row.status !== "idle") return "It hasn't finished.";
  if ((row.background ?? 0) > 0) return "It left work running in the background.";
  if (row.group !== undefined && row.group !== null) return "It's part of a group an add-on is running.";
  if (row.card) return "It has open Run or Ask cards.";
  if (draft === undefined) return null;
  if (draft === null) return "Its prompt couldn't be read, so it was left running.";
  if (draft !== "" && !onlySuggestion(draft, tap, session ?? row.session)) return "Something is typed in its prompt. Send it or clear it first.";
  return null;
}

/** kit.sleep after a press that passed: the agent is going to sleep. */
export function sleepStart(state, address, { session, name, cwd, space, space_name }, now) {
  return { ...(isObj(state) ? state : {}), [address]: { session, name, cwd: cwd ?? null, space, space_name, at: now, asleep: null, lost: null } };
}

/** The state without `address`'s entry: woken, failed, or its row dismissed. */
export function dropSleep(state, address) {
  const { [address]: _gone, ...rest } = isObj(state) ? state : {};
  return rest;
}

/**
 * One poll. Each entry is going to sleep (`asleep` null) until its agent is
 * gone from the terminal, then asleep until an agent runs there again, its
 * session runs anywhere, or its terminal has been gone PIN_GRACE_MS. Never by
 * age: a sleeping agent stays until it is woken or its row dismissed.
 * @param agents [{address, session}] the agents running now
 * @param panes Herdr's panes()
 * @returns {{state, changed, failed: string[]}} `failed`: still running SLEEP_SETTLE_MS after the press
 */
export function sleepStep(state, { agents, panes, now }) {
  const prev = isObj(state) ? state : {};
  const next = {};
  const failed = [];
  const running = new Set(agents.map((a) => a.address));
  const sessions = new Set(agents.map((a) => a.session).filter(Boolean));
  const here = new Set(panes.map((p) => p.terminal).filter(Boolean));
  for (const [address, e] of Object.entries(prev)) {
    if (address === "__proto__" || !isObj(e)) continue;
    if (e.asleep === null) {
      if (!running.has(address)) next[address] = { ...e, asleep: now };
      else if (now - e.at >= SLEEP_SETTLE_MS) failed.push(address);
      else next[address] = e;
      continue;
    }
    if (running.has(address) || sessions.has(e.session)) continue;
    if (!here.has(address)) {
      // Closed, or Herdr is still coming back after a restart.
      const lost = e.lost ?? now;
      if (now - lost < PIN_GRACE_MS) next[address] = { ...e, lost };
      continue;
    }
    next[address] = e.lost === null ? e : { ...e, lost: null };
  }
  return { state: next, failed, changed: JSON.stringify(next) !== JSON.stringify(prev) };
}

/**
 * The Wake rows, drawn in the Resume rows' place: {address, space, space_name,
 * name, app, ended, asleep: true, turns, starting}. `ended` is when it went to
 * sleep; `starting` is {[address]: ms} of presses on their way.
 */
export function wakeRows(state, files, starting, now, startingMs) {
  return Object.entries(isObj(state) ? state : {}).filter(([, e]) => isObj(e) && e.asleep !== null && e.lost === null)
    .sort(([, a], [, b]) => a.asleep - b.asleep)
    .map(([address, e]) => {
      const f = files?.[address];
      return {
        address, space: e.space, space_name: e.space_name, name: e.name, app: "claude-code", ended: e.asleep, asleep: true,
        turns: f?.session_id === e.session && Number.isInteger(f.turns) && f.turns > 0 ? f.turns : null,
        starting: typeof starting?.[address] === "number" && now - starting[address] < startingMs,
      };
    });
}

/** The command that wakes `e` from a shell in `here`, or null when it can't be typed safely. */
export function wakeCommand(e, here) {
  return resumeCommand({ app: "claude-code", session: e?.session, cwd: e?.cwd ?? null }, here);
}

/**
 * sleeping.json's text read back: the entries that can still be woken. A
 * missing, torn or odd file is no entries; an odd entry is left out.
 */
export function readSleeping(text) {
  let v;
  try { v = JSON.parse(text); } catch { return {}; }
  if (!isObj(v)) return {};
  const out = {};
  for (const [address, e] of Object.entries(v)) {
    if (address === "__proto__" || !local(address) || !isObj(e) || wakeCommand(e, null) === null) continue;
    const at = num(e.at);
    if (at === null) continue;
    out[address] = {
      session: e.session, name: str(e.name) ?? address, cwd: str(e.cwd), space: str(e.space), space_name: str(e.space_name),
      at, asleep: num(e.asleep), lost: num(e.lost),
    };
  }
  return out;
}
