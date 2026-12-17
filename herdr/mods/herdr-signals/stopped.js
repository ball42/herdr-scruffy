// A run whose terminal was closed before it finished: its script never got to
// write how it ended, so its state file says "running" until herdr-signals works
// out that it stopped and writes that there. Pure: no herdr globals, no I/O.
import { splitAddress } from "./remote.js";

/**
 * `states` ({"<address>-<id>": readRunState()}) with the runs that were stopped
 * as {state: "stopped"}, and the steps that were to follow one (`rest`) as
 * skipped. A run that may still be going is never called stopped, since its card
 * would offer to run it again. Its terminal must be known to be gone:
 *   - its machine's layout is ready and `terminals` holds the agent's own
 *     terminal, so the list is there to be missing from. A terminal without a
 *     pane (sent back) is still open;
 *   - its state was read after the terminal was first missed (`readAt`): a run
 *     that ended by itself writes its result before its terminal closes.
 * While that can't be told (a machine asleep or out of reach), a run stays what
 * it was last known to be.
 * @param seen the last call's `seen`: {[key]: {run, goneAt, stopped}}
 * @param look {terminals: terminals(), panes: panes(), machines: machines(),
 *   readAt(machine, key): when the read behind that state began; machine null is this Mac}
 * @param now when `look` was taken
 * @returns {{states: object, seen: object}}
 */
export function stopRuns(states, seen, look, now) {
  const open = new Set();
  for (const t of look.terminals ?? []) if (t?.address && t.state !== "finished") open.add(t.address);
  for (const p of look.panes ?? []) if (p?.terminal) open.add(p.terminal);
  const ready = new Set((look.machines ?? []).filter((m) => m.layout === "ready").map((m) => m.name ?? null));
  const out = { ...states };
  const next = {};
  for (const [key, s] of Object.entries(states ?? {})) {
    if (s?.state !== "running" || !s.terminal) continue;
    const { machine, terminal } = splitAddress(s.terminal);
    if (terminal === "unknown") continue; // the script ran without HC_TERMINAL_ID
    if (open.has(s.terminal)) continue;
    const address = key.slice(0, key.lastIndexOf("-"));
    const run = `${s.terminal}|${s.since}`;
    const had = seen?.[key]?.run === run ? seen[key] : null;
    const known = ready.has(machine) && open.has(address);
    if (!known && !had) continue;
    const goneAt = had?.goneAt ?? now;
    const stopped = Boolean(had?.stopped) || (known && look.readAt(machine, key) > goneAt);
    next[key] = { run, goneAt, stopped };
    if (!stopped) continue;
    out[key] = { ...s, state: "stopped" };
    for (const id of s.rest ?? []) {
      const k = `${address}-${id}`;
      const was = states[k];
      // One run by itself since keeps its own result.
      if (was && (was.state === "running" || !((was.ended ?? 0) <= (s.since ?? 0)))) continue;
      out[k] = { state: "skipped", exit: null, terminal: s.terminal, log: null, since: null, ended: s.since ?? null };
    }
  }
  return { states: out, seen: next };
}

/**
 * The runs stopRuns found stopped whose own file still says "running", as
 * SAVE_STOPPED's arguments by machine (null is this Mac): Map {machine: ["<terminal>-<id>",
 * the run's terminal, its start (epoch s), "<the ids of the steps after it>", ...]}.
 * `states` is what stopRuns was given, `out` its answer.
 */
export function stoppedArgs(states, out) {
  const by = new Map();
  for (const [key, s] of Object.entries(states ?? {})) {
    if (s?.state !== "running" || out[key]?.state !== "stopped" || !Number.isInteger(s.since / 1000)) continue;
    const { machine, terminal } = splitAddress(key);
    by.set(machine, [...(by.get(machine) ?? []), terminal, splitAddress(s.terminal).terminal, String(s.since / 1000), (s.rest ?? []).join(" ")]);
  }
  return by;
}

/**
 * Writes that down in the runstate files, on the machine that has them: the
 * agent's own hook reads a card's last run there, and would go on calling a closed one
 * running. Plain sh, so a Linux machine works too. A run that ended or started
 * again since is left alone, and so is a later step that has its own newer result. The
 * stopped run goes last: until it is written, the next poll tries the lot again.
 */
export const SAVE_STOPPED = [
  'd="$HOME/.config/herdr-kit/runstate"',
  `run='{"state":"running",'`,
  'put() { { printf "%s\\n" "$2" > "$1.$$" && mv -f "$1.$$" "$1"; } 2>/dev/null || rm -f "$1.$$"; }',
  'while [ $# -ge 4 ]; do',
  '  f="$d/$1.json" own=${1%-*} t=$2 at=$3 rest=$4',
  "  shift 4",
  '  c=$(cat "$f" 2>/dev/null) || continue',
  '  case "$c" in "$run"*",\\"terminal\\":\\"$t\\",\\"at\\":$at"[,}]*) ;; *) continue ;; esac',
  "  for id in $rest; do",
  '    g="$d/$own-$id.json"',
  '    s=$(cat "$g" 2>/dev/null)',
  '    case "$s" in "$run"*) continue ;; esac',
  `    was=$(printf '%s\\n' "$s" | sed -n 's/^{"state":"[a-z]*","exit":[^,]*,"terminal":"[^"]*","at":\\([0-9][0-9]*\\).*/\\1/p')`,
  '    [ "${was:-0}" -le "$at" ] || continue',
  '    put "$g" "{\\"state\\":\\"skipped\\",\\"exit\\":null,\\"terminal\\":\\"$t\\",\\"at\\":$at}"',
  "  done",
  '  put "$f" "{\\"state\\":\\"stopped\\",${c#"$run"}"',
  "done",
  "exit 0",
].join("\n");

/** `stamps` without the files whose read failed (`reads`: [file, undefined]), so the next listing reads them again. */
export function failedStamps(stamps, reads) {
  const out = { ...stamps };
  for (const [f, d] of reads) if (d === undefined) delete out[f];
  return out;
}
