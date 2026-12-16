// The "↻ Resume" rows: an agent that went without the user closing it (a crash,
// a kill, a Mac that restarted) leaves a terminal sitting at a shell prompt, and
// the rail offers to start it again there. Only an agent this mod saw running is
// ever offered (kit.resume remembers them through a restart), and only in a
// terminal that runs nothing but its shell. Config `resume_rows`, off by default.
// Pure: no herdr globals, no I/O.
import { PIN_GRACE_MS } from "./pins.js";

/** How long an agent must be gone first: a normal exit is recorded, and a closed terminal is gone, well before. */
export const RESUME_GRACE_MS = 120_000;
/** A terminal that wasn't a bare shell when looked at is looked at again this long after. */
export const RECHECK_MS = 300_000;
/** A row nobody pressed goes after this long. */
export const RESUME_KEEP_MS = 24 * 3600_000;
/** A press that brought no agent within this is over, and the row can be pressed again. */
export const STARTING_MS = 60_000;

// Claude Code's and Codex's session ids are both UUIDs; nothing else is ever typed.
const SESSION = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// Each agent's own command for going on with a session. Others have none that is known to work.
const COMMANDS = { "claude-code": "claude --resume", codex: "codex resume" };
const SHELLS = new Set(["zsh", "bash", "fish", "sh", "dash", "ksh"]);
const LONG_FLAGS = new Set(["--login", "--interactive", "--posix", "--norc", "--noprofile"]);

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const quote = (s) => `'${s.replace(/'/g, "'\\''")}'`;
const local = (address) => typeof address === "string" && !address.includes("/");
const left = (file, session) => file?.session_id === session && typeof file.ended === "number";

/**
 * What to type to go on with `session`, or null when it isn't certain. Both
 * agents find a session by the folder it was started in, so a shell sitting
 * anywhere else (`here`) is taken to `cwd` first.
 */
export function resumeCommand({ app, session, cwd = null }, here = null) {
  if (!Object.hasOwn(COMMANDS, app ?? "") || typeof session !== "string" || !SESSION.test(session)) return null;
  const go = `${COMMANDS[app]} ${quote(session)}`;
  if (!cwd || !here || cwd === here) return go;
  // A folder with a line break in its name would press Enter halfway.
  return /[\x00-\x1f\x7f]/.test(cwd) ? null : `cd ${quote(cwd)} && ${go}`;
}

/**
 * `hc get --json`'s answer for a terminal that runs nothing but its shell:
 * {ended, cwd}, `ended` when its agent's status cleared (ms, or null). Null for
 * anything else: another program in the foreground, a shell running a script or
 * a command, an agent, an answer that can't be read.
 */
export function bareShell(text) {
  let v;
  try { v = typeof text === "string" ? JSON.parse(text) : text; } catch { return null; }
  if (!isObj(v) || v.status || !isObj(v.foreground)) return null;
  const { name, argv, cwd } = v.foreground;
  const word = (s) => String(s ?? "").split("/").pop().replace(/^-/, "");
  if (!SHELLS.has(word(name)) || !Array.isArray(argv) || !argv.length || !SHELLS.has(word(argv[0]))) return null;
  // Login and interactive flags only: -c runs a command, and a bare word is a script.
  if (!argv.slice(1).every((x) => LONG_FLAGS.has(x) || /^-[a-bd-z]+$/i.test(x))) return null;
  return { ended: Number.isFinite(v.status_ms) ? v.status_ms : null, cwd: typeof cwd === "string" && cwd ? cwd : null };
}

/** Lines of history read with the screen when looking for Codex's own goodbye. */
export const QUIT_READ_LINES = "40";
const QUIT_TAIL = 8; // its goodbye with a name in place of the id counts only this near the prompt

/**
 * Whether `screen` (hc read's text) shows Codex said how to go on with
 * `session`, which it prints when the user quits it and not when it dies: no
 * hook says a Codex ended. An older goodbye further up is some other session's.
 */
export function codexQuit(screen, session) {
  // A narrow terminal wraps the line anywhere, so the spaces go.
  const squeeze = (lines) => lines.join("").replace(/\s+/g, "");
  const lines = String(screen ?? "").split("\n").filter((l) => l.trim());
  const bye = /Tocontinuethissession,run:?codexresume/g;
  const all = squeeze(lines);
  for (const m of all.matchAll(bye)) if (all.startsWith(session, m.index + m[0].length)) return true;
  return squeeze(lines.slice(-QUIT_TAIL)).search(bye) >= 0;
}

/**
 * One poll. `state` is kit.resume: {[address]: {app, session, name, cwd,
 * space, space_name, gone, lost, checked, ended}}, one entry per agent seen
 * running here. `gone` is when it was first missed, `lost` when its terminal
 * was, `checked` when its terminal was last looked at, `ended` set (ms) once
 * that found a bare shell: the entry has a row.
 * @param agents [{address, app, session, name, cwd, space, space_name}] the agents running now
 * @param panes Herdr's panes()
 * @param files {[address]: names file}: its `ended` says the user left that session
 * @returns {{state: object, check: string[], changed: boolean}} `check`: terminals due a look (looked())
 */
export function resumeStep(state, { agents, panes, files, now }) {
  const prev = isObj(state) ? state : {};
  const next = {};
  const check = [];
  const here = new Map(panes.filter((p) => p.terminal).map((p) => [p.terminal, p]));
  const running = new Set(agents.map((a) => a.address));
  const sessions = new Set(agents.map((a) => a.session).filter(Boolean));
  for (const a of agents) {
    if (!local(a.address) || resumeCommand(a) === null) continue;
    const was = prev[a.address];
    // The folder it started in: a later one may be where it moved to work.
    const cwd = (was?.session === a.session ? was.cwd : null) ?? a.cwd ?? null;
    next[a.address] = { app: a.app, session: a.session, name: a.name, cwd, space: a.space, space_name: a.space_name, gone: null, lost: null, checked: null, ended: null };
  }
  for (const [address, e] of Object.entries(prev)) {
    // An agent runs there again, this one goes on in another terminal, or the user closed it: nothing to offer.
    if (address === "__proto__" || running.has(address) || sessions.has(e?.session) || !isObj(e) || resumeCommand(e) === null || left(files?.[address], e.session)) continue;
    const pane = here.get(address);
    if (!pane) {
      // Closed, or Herdr is still coming back: kept a while, with no row.
      const lost = e.lost ?? now;
      if (now - lost < PIN_GRACE_MS) next[address] = { ...e, lost };
      continue;
    }
    const gone = e.gone ?? now;
    if (now - gone >= RESUME_KEEP_MS) continue;
    const at = { ...e, gone, lost: null };
    if (pane.program?.shell !== true) next[address] = { ...at, checked: null, ended: null };
    else {
      next[address] = at;
      if (e.ended === null && now - gone >= RESUME_GRACE_MS && (e.checked === null || now - e.checked >= RECHECK_MS)) check.push(address);
    }
  }
  return { state: next, check, changed: JSON.stringify(next) !== JSON.stringify(prev) };
}

/** The state after looking at `address`'s terminal: `found` is bareShell's answer. The end is Herdr's own time for it, unless that is after the agent was missed. */
export function looked(state, address, session, found, now) {
  const e = state?.[address];
  if (!e || e.session !== session || e.gone === null) return state;
  const ended = found ? Math.min(found.ended ?? e.gone, e.gone) : null;
  return { ...state, [address]: { ...e, checked: now, ended } };
}

/** The state without `address`'s entry: its row was dismissed. */
export function dropResume(state, address) {
  const { [address]: _gone, ...rest } = state ?? {};
  return rest;
}

/**
 * The rows for the rail, oldest end first: {address, space, space_name, name,
 * app, ended, turns, starting}. `turns` is the session's length from its names
 * file, or null; `starting` is {[address]: ms} of presses on their way.
 */
export function resumeRows(state, files, starting, now) {
  return Object.entries(state ?? {}).filter(([, e]) => e.ended !== null && e.lost === null).sort(([, a], [, b]) => a.ended - b.ended)
    .map(([address, e]) => {
      const f = files?.[address];
      return {
        address, space: e.space, space_name: e.space_name, name: e.name, app: e.app, ended: e.ended,
        turns: f?.session_id === e.session && Number.isInteger(f.turns) && f.turns > 0 ? f.turns : null,
        starting: typeof starting?.[address] === "number" && now - starting[address] < STARTING_MS,
      };
    });
}
