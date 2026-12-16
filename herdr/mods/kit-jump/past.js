// The picker's past sessions: closed ones a command of yours lists (config
// `past_sessions_command`, with `past_search_command` and `past_page_command`
// beside it; all off while empty). Pure: what their JSON becomes, which rows a
// typed query keeps, what Enter does. No herdr globals; main.js runs the
// commands. A title is another tool's text: it is drawn, never run, and no
// command line it prints is run either (resumeArgv).

/** A full search waits this long after the last key. */
export const SEARCH_PAUSE_MS = 350;
/** Fewer letters than this never start a full search, nor bring in a fleet agent's session. */
export const SEARCH_MIN = 3;
/** At most this many past rows are drawn; typing narrows the rest. */
export const PAST_SHOWN = 40;
const PAST_KEPT = 2000;
const TITLE_MAX = 200;

const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
// The end of a `resume` line: the only two programs the kit starts for a past session.
const RESUME = new RegExp(`(?:^|&& )(claude --resume|codex resume) '?(${UUID})'?$`, "i");
const ID = /^[a-z0-9][a-z0-9:._-]{0,150}$/i;

// One line of plain text: control and invisible formatting characters become spaces.
const text = (v) => (typeof v === "string" ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim() : "");
const argv = (v) => Array.isArray(v) && v.length > 0 && v.every((a) => typeof a === "string" && a !== "");

/**
 * The three commands from the config, a leading `~/` made absolute: {list, search, page},
 * the last two null when unset or without their placeholder. Null when nothing
 * lists past sessions, which is the default: the picker then shows open agents only.
 */
export function pastCommands(cfg, home) {
  const read = (v, holder) => (argv(v) && (!holder || v.some((a) => a.includes(holder))) ? v.map((a) => (a.startsWith("~/") ? home + a.slice(1) : a)) : null);
  const list = read(cfg?.past_sessions_command);
  if (!list) return null;
  return { list, search: read(cfg.past_search_command, "{query}"), page: read(cfg.past_page_command, "{id}") };
}

/** `cmd` with `holder` replaced by `value` in every argument: one argument stays one, whatever was typed. */
export const fill = (cmd, holder, value) => cmd.map((a) => a.split(holder).join(value));

/** The program and arguments that reopen a session, read from its `resume` line, or null when that isn't certain. */
export function resumeArgv(resume, id) {
  const m = RESUME.exec(typeof resume === "string" ? resume.trim() : "");
  if (!m || String(id).replace(/^codex:/, "").toLowerCase() !== m[2].toLowerCase()) return null;
  return [...m[1].split(" "), m[2]];
}

/**
 * The rows of one command's output, in its order, or null when it isn't the
 * shape (docs/addons.md, Past sessions). A row: {past, key, id, name, space,
 * path, argv, turns, at, fleet, why, find}. `argv` is null when the session can
 * only be read, and `why` says so; such a row needs a page command (`canRead`),
 * else it is left out.
 */
export function parsePast(stdout, canRead) {
  let list;
  try { list = JSON.parse(stdout)?.sessions; } catch { return null; }
  if (!Array.isArray(list)) return null;
  const rows = [];
  const seen = new Set();
  for (const s of list.slice(0, PAST_KEPT)) {
    const id = s?.session_id;
    if (typeof id !== "string" || !ID.test(id) || seen.has(id)) continue;
    const path = typeof s.project_path === "string" && s.project_path.startsWith("/") ? s.project_path : null;
    const cmd = s.transcript === true && path ? resumeArgv(s.resume, id) : null;
    if (!cmd && !canRead) continue;
    seen.add(id);
    const at = Date.parse(s.last_at);
    const name = text(s.title).slice(0, TITLE_MAX) || "untitled session";
    const space = text(s.project).slice(0, 80);
    rows.push({
      past: true, key: `past-${id}`, id, name, space, path, argv: cmd,
      turns: Number.isInteger(s.turns) && s.turns >= 0 ? s.turns : null,
      at: Number.isFinite(at) ? at : null, fleet: s.fleet === true,
      why: cmd ? null : s.transcript === true ? "can't be resumed from here" : "too old to resume",
      find: [name.toLowerCase(), space.toLowerCase()],
    });
  }
  return rows;
}

/** While sharing: no names or projects, so none can be read or found by typing, and no fleet agents. */
export function maskPast(rows) {
  return rows.filter((r) => !r.fleet).map((r, i) => ({ ...r, name: `Past session ${i + 1}`, space: "", find: [`past session ${i + 1}`, ""] }));
}

const words = (query) => String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);

/** Whether `query` is long enough for a full search. */
export const wantsSearch = (query) => words(query).join(" ").length >= SEARCH_MIN;

/**
 * The past rows under the open ones: the `recent` ones whose title or project
 * holds every typed word, newest first, then what the full search `found` for
 * this same query, its best first. A session that is `open` now is left out, and
 * so is a fleet agent's unless the typed words are in its name.
 */
export function pastFilter(recent, found, query, open = new Set()) {
  const ws = words(query);
  const long = wantsSearch(query);
  const ok = (r) => !open.has(r.id.replace(/^codex:/, "")) && (!r.fleet || (long && ws.every((w) => r.find[0].includes(w))));
  const out = recent.filter((r) => ws.every((w) => r.find[0].includes(w) || r.find[1].includes(w)) && ok(r));
  const have = new Set(out.map((r) => r.id));
  for (const r of found ?? []) if (ok(r) && !have.has(r.id)) { have.add(r.id); out.push(r); }
  return out;
}

/** How long ago, in one unit: "9 days", "3 weeks", "2 months". */
export function ageWords(at, now) {
  if (at === null) return "";
  const n = (v, unit) => `${v} ${unit}${v === 1 ? "" : "s"}`;
  const min = Math.max(0, Math.floor((now - at) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return n(h, "hour");
  const d = Math.floor(h / 24);
  if (d < 14) return n(d, "day");
  if (d < 61) return n(Math.floor(d / 7), "week");
  if (d < 730) return n(Math.floor(d / 30.44), "month");
  return n(Math.floor(d / 365.25), "year");
}

/** A past row's second line: its length and what Enter does. Only the row under the cursor has one, except a row that can only be read. */
export function pastNote(row, here) {
  if (!row.argv) return `${row.why} · enter opens the transcript`;
  if (!here) return null;
  const turns = row.turns === null ? "length not known" : `${row.turns} turn${row.turns === 1 ? "" : "s"}`;
  return `${turns} · enter reopens it in the right folder`;
}

/**
 * The space a session's tab opens in: this computer's space in that folder, or
 * the nearest one above it (never home, which is above everything), else the
 * shown one, else any here. Null when there is none, so a new one is made.
 */
export function spaceFor(spaces, path, home) {
  const here = (spaces ?? []).filter((s) => s && !s.machine);
  const folder = (s) => (typeof s.folder === "string" ? s.folder.replace(/\/+$/, "") : "");
  const holds = (s) => folder(s) === path || (folder(s) !== "" && folder(s) !== home && path.startsWith(`${folder(s)}/`));
  const best = here.filter(holds).sort((a, b) => folder(b).length - folder(a).length || Number(b.active === true) - Number(a.active === true))[0];
  return (best ?? here.find((s) => s.active) ?? here[0])?.id ?? null;
}
