// Claudes on another machine. A remote agent's address is
// "<machine>/<terminal>", and its hooks and status line write names/, runstate/,
// ctx/ and model/ under that machine's ~/.config/herdr-kit, so herdr-signals
// reads them there (exec and readTextFile with `on`). Each call with `on` is a
// trip to that machine, so one `sh` does all it can. What comes back is data:
// it never goes into a command's text. Pure: no herdr globals, no I/O.
import { parseStamps } from "./folder.js";

/** Polls between remote listings (a poll is 2 s): one `sh` per machine every 6 s. */
export const REMOTE_POLLS = 3;
/** A remote listing that takes longer than this is given up until the next. */
export const REMOTE_TIMEOUT_MS = 10_000;

/** How long a machine whose last agent left is still read after its last open run closed, so that run's result gets here. */
export const REMOTE_HOLD_MS = 20_000;

/** "studio/t12" -> {machine: "studio", terminal: "t12"}; a local address has machine null. */
export function splitAddress(address) {
  const s = String(address ?? "");
  const i = s.lastIndexOf("/");
  return i < 0 ? { machine: null, terminal: s } : { machine: s.slice(0, i), terminal: s.slice(i + 1) };
}

/** The machines the given agents live on, other than this one, sorted. */
export function remoteMachines(agents) {
  const out = new Set();
  for (const a of agents ?? []) {
    const m = splitAddress(a?.address).machine;
    if (m) out.add(m);
  }
  return [...out].sort();
}

/**
 * Lists names/ and runstate/ on the remote machine with each JSON file's mtime
 * and size, and prints ctx/ and model/ whole: they are one short line a file, so
 * grep's "<path>:<line>" saves reading each. Plain sh, so a Linux machine works
 * too: BSD stat first, then GNU's. A folder's header line comes first, even when
 * the folder is missing.
 * Given an argument (remoteDismissed's text), it first saves that as
 * runs-dismissed-remote.json for the machine's card hook, and says when it did.
 * Its own file: a Herdr on that machine writes runs-dismissed.json itself.
 */
export const REMOTE_LIST = [
  'k="$HOME/.config/herdr-kit"',
  'f="$k/runs-dismissed-remote.json"',
  'if [ $# -gt 0 ] && [ -d "$k" ] && [ ! -d "$f" ]; then',
  '  { printf \'%s\\n\' "$1" > "$f.$$" && mv -f "$f.$$" "$f" && echo "@dismissed saved"; } 2>/dev/null || rm -f "$f.$$"',
  "fi",
  "for d in names runstate; do",
  '  printf \'@%s %s\\n\' "$d" "$k/$d"',
  '  [ -d "$k/$d" ] || continue',
  '  set -- "$k/$d"/*.json',
  '  [ -e "$1" ] || continue',
  "  stat -f '%Fm %z %N' \"$@\" 2>/dev/null || stat -c '%.9Y %s %n' \"$@\" 2>/dev/null",
  "done",
  "for d in ctx model; do",
  '  printf \'@%s %s\\n\' "$d" "$k/$d"',
  '  set -- "$k/$d"/*',
  '  [ -e "$1" ] || continue',
  "  grep '' /dev/null \"$@\" 2>/dev/null",
  "done",
  "exit 0",
].join("\n");

/**
 * The argument for REMOTE_LIST: `dismissed` (kit.runsDismissed) for one machine's
 * Claudes as JSON, keyed as its card hook looks them up, "<terminal>:<id>".
 */
export function remoteDismissed(dismissed, machine) {
  const out = {};
  for (const k of Object.keys(dismissed && typeof dismissed === "object" ? dismissed : {}).sort()) {
    if (dismissed[k] === true && k.startsWith(`${machine}/`)) out[k.slice(machine.length + 1)] = true;
  }
  return JSON.stringify(out);
}

/** A ctx/ or model/ section's "<dir>/<terminal>:<line>" lines as {terminal: parse(line)}, undefined ones left out. */
function contents(part, parse) {
  const out = {};
  for (const line of part?.lines ?? []) {
    if (!line.startsWith(`${part.dir}/`)) continue;
    const m = line.slice(part.dir.length + 1).match(/^([A-Za-z0-9_-]+):(.*)$/);
    const v = m ? parse(m[2]) : undefined;
    if (v !== undefined) out[m[1]] = v;
  }
  return out;
}

/** `grep` args that print every line of every file in this machine's ctx/ or model/ as "<path>:<line>". The slash follows a linked folder. */
export function wholeArgs(dir) {
  return ["-rs", "", `${dir}/`];
}

/** What wholeArgs printed, as {terminal: parse(line)}. */
export function parseWhole(dir, stdout, parse) {
  return contents({ dir, lines: String(stdout ?? "").split("\n") }, parse);
}

export const percent = (s) => (/^\d{1,3}$/.test(s.trim()) && Number(s) <= 100 ? Number(s) : undefined);
export function record(s) {
  try {
    const rec = JSON.parse(s);
    return rec && typeof rec === "object" && !Array.isArray(rec) ? rec : undefined;
  } catch {
    return undefined;
  }
}

/**
 * REMOTE_LIST's output as {names: {dir, stamps}, runstate: {dir, stamps},
 * ctx: {terminal: percent left}, model: {terminal: record}, saved}, or null
 * when it isn't one (no header for the first two: the script didn't run).
 * `saved`: the dismissed cards it was given are in their file.
 */
export function parseRemoteListing(stdout) {
  const parts = {};
  let cur = null;
  for (const line of String(stdout ?? "").split("\n")) {
    const h = line.match(/^@(names|runstate|ctx|model) (\/.+)$/);
    if (h) { cur = parts[h[1]] = { dir: h[2], lines: [] }; continue; }
    if (cur) cur.lines.push(line);
  }
  if (!parts.names || !parts.runstate) return null;
  const out = { ctx: contents(parts.ctx, percent), model: contents(parts.model, record), saved: /^@dismissed saved$/m.test(stdout) };
  for (const k of ["names", "runstate"]) out[k] = { dir: parts[k].dir, stamps: parseStamps(parts[k].lines.join("\n")) };
  return out;
}

/** {key: v} -> {"<machine>/<key>": v}, for laying a machine's files over the local ones. */
export function prefixKeys(machine, obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj ?? {})) out[`${machine}/${k}`] = v;
  return out;
}
