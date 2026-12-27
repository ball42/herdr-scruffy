#!/usr/bin/env node
// Open a Herdr tab from a script and say for certain what happened.
//
//   node scripts/launch-tab.js '<tab.new JSON>' [--timeout 45] [--wait 120] [--poll 2]
//
// The JSON is tab.new's arguments and must name a space and a tab name. It
// prints one JSON object and exits:
//   0  {space, tab, terminal}: the tab is open (with recovered: true and the CLI's
//      reply when tab.new didn't say so and the tab was found afterwards)
//   1  {error}: the window refused; no tab will open. With busy: true the window
//      wasn't answering at all, so tab.new was never sent: try again later
//   3  {error, pending: true, space, name}: no answer and no new tab by --wait;
//      the window may still open it, so look for a tab of that name later
//   64 bad usage
//
// Why: `herdr-app do` stops waiting for a busy window after about 35 s, exits 2
// with "the window hung up" as plain text on stderr (no JSON), and does not
// take the command back: the window runs it when it catches up, so the tab
// opens anyway. When Herdr itself notices the stall it answers
// {"error":"the window did not answer"} and exits 1, and that tab opens late too.
// A caller reading only .terminal then reports a failed launch
// for a tab that opens, and may start the agent twice. Here a reply without
// a terminal is followed by a look at `herdr-app ls` for a tab of that name in
// that space that wasn't there before the launch. That needs the tabs of before
// the launch, so a window that doesn't answer `ls` is waited for first.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readStdin } from "../claude/stdin.js";

const HERDR = process.env.HERDR_APP || "herdr-app";
const LS_TIMEOUT_MS = 40000; // past the 35 s herdr-app itself waits: a slow answer is still an answer

/** The errors that say the window is stalled, not that it refused: it runs the command when it catches up. */
const STALLED = /^the window (did not answer|hung up)/;

/** What tab.new's stdout and exit code say: opened, refused (no tab), or unknown. */
export function readReply(stdout, code) {
  let r;
  try { r = JSON.parse(stdout); } catch { return { kind: "unknown" }; }
  if (r && typeof r.terminal === "string" && r.terminal) return { kind: "opened", space: r.space, tab: r.tab, terminal: r.terminal };
  if (r && typeof r.error === "string" && code === 1 && !STALLED.test(r.error)) return { kind: "refused", error: r.error };
  return { kind: "unknown" };
}

/** A tab named `name` in space `space` that isn't one of `before` and has a terminal. */
export function findLate(ls, space, name, before) {
  const s = (ls?.spaces ?? []).find((x) => x.id === space);
  for (const t of s?.tabs ?? []) {
    if (t.name !== name || before.has(t.id)) continue;
    const terminal = (t.terminals ?? []).map((x) => x.terminal).find(Boolean);
    if (terminal) return { space, tab: t.id, terminal };
  }
  return null;
}

/** Tab ids in a space now, or null when ls doesn't answer. */
function tabIds(space) {
  const ls = herdrLs();
  if (!ls) return null;
  return new Set(((ls.spaces ?? []).find((x) => x.id === space)?.tabs ?? []).map((t) => t.id));
}

function herdrLs() {
  const r = spawnSync(HERDR, ["ls"], { encoding: "utf8", timeout: LS_TIMEOUT_MS });
  try { return r.status === 0 ? JSON.parse(r.stdout) : null; } catch { return null; }
}

const pause = (s) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, s * 1000);

function flag(argv, name, dflt) {
  const i = argv.lastIndexOf(`--${name}`);
  const v = i >= 0 ? Number(argv[i + 1]) : dflt;
  return Number.isFinite(v) && v > 0 ? v : dflt;
}

function main(argv) {
  const raw = argv[0] && !argv[0].startsWith("--") ? argv[0] : readStdin().toString("utf8");
  let args;
  try { args = JSON.parse(raw); } catch { args = null; }
  if (!args || typeof args.space !== "string" || typeof args.name !== "string" || !args.space || !args.name) {
    process.stderr.write("launch-tab: give tab.new's arguments as JSON with a space and name\n");
    return 64;
  }
  const timeout = flag(argv, "timeout", 45), wait = flag(argv, "wait", 120), every = flag(argv, "poll", 2);
  const say = (o) => process.stdout.write(JSON.stringify(o) + "\n");
  let before = tabIds(args.space);
  for (const end = Date.now() + wait * 1000; !before && Date.now() < end; before = tabIds(args.space)) pause(every);
  if (!before) {
    say({ error: `Herdr's window didn't answer in ${wait}s, so nothing was sent`, busy: true, space: args.space, name: args.name });
    return 1;
  }
  const r = spawnSync(HERDR, ["do", "tab.new", JSON.stringify(args)], { encoding: "utf8", timeout: timeout * 1000 });
  const reply = readReply(r.stdout ?? "", r.status);
  if (reply.kind === "opened") { say({ space: reply.space, tab: reply.tab, terminal: reply.terminal }); return 0; }
  if (reply.kind === "refused") { say({ error: reply.error }); return 1; }
  const told = [r.stdout, r.stderr].map((x) => (x ?? "").trim()).filter(Boolean).join(" ")
    || (r.error ? `no answer in ${timeout}s` : `exit ${r.status}`);
  const until = Date.now() + wait * 1000;
  for (;;) {
    const found = findLate(herdrLs(), args.space, args.name, before);
    if (found) { say({ ...found, recovered: true, reply: told }); return 0; }
    if (Date.now() >= until) break;
    pause(every);
  }
  say({ error: `tab.new didn't answer (${told}) and no tab "${args.name}" opened in ${wait}s`, pending: true, space: args.space, name: args.name });
  return 3;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
