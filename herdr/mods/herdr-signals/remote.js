// Claudes on another machine. A remote agent's address is
// "<machine>/<terminal>", and its hooks write names/ and runstate/ under that
// machine's ~/.config/herdr-kit, so herdr-signals lists and reads them there
// (exec and readTextFile with `on`). Pure: no herdr globals, no I/O.
import { parseStamps } from "./folder.js";

/** Polls between remote listings (a poll is 2 s): one `sh` per machine every 6 s. */
export const REMOTE_POLLS = 3;
/** A remote listing that takes longer than this is given up until the next. */
export const REMOTE_TIMEOUT_MS = 10_000;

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
 * Lists both folders on the remote machine with each JSON file's mtime and
 * size. Plain sh, so a Linux machine works too: BSD stat first, then GNU's.
 * A folder's header line comes first, even when the folder is missing.
 */
export const REMOTE_LIST = [
  'k="$HOME/.config/herdr-kit"',
  "for d in names runstate; do",
  '  printf \'@%s %s\\n\' "$d" "$k/$d"',
  '  [ -d "$k/$d" ] || continue',
  '  set -- "$k/$d"/*.json',
  '  [ -e "$1" ] || continue',
  "  stat -f '%Fm %z %N' \"$@\" 2>/dev/null || stat -c '%.9Y %s %n' \"$@\" 2>/dev/null",
  "done",
  "exit 0",
].join("\n");

/**
 * REMOTE_LIST's output as {names: {dir, stamps}, runstate: {dir, stamps}}, or
 * null when it isn't one (no header for both: the script didn't run).
 */
export function parseRemoteListing(stdout) {
  const parts = {};
  let cur = null;
  for (const line of String(stdout ?? "").split("\n")) {
    const h = line.match(/^@(names|runstate) (\/.+)$/);
    if (h) { cur = parts[h[1]] = { dir: h[2], lines: [] }; continue; }
    if (cur) cur.lines.push(line);
  }
  if (!parts.names || !parts.runstate) return null;
  const out = {};
  for (const k of ["names", "runstate"]) out[k] = { dir: parts[k].dir, stamps: parseStamps(parts[k].lines.join("\n")) };
  return out;
}

/** {key: v} -> {"<machine>/<key>": v}, for laying a machine's files over the local ones. */
export function prefixKeys(machine, obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj ?? {})) out[`${machine}/${k}`] = v;
  return out;
}
