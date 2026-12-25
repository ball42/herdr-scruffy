// The Run card hook's entries in Codex's hooks.json (~/.codex, or $CODEX_HOME), a file the kit
// doesn't own: only entries that run a codex/run-card-hook.mjs are touched, the file is backed up
// before a change, and one that can't be read as Codex's hooks is left alone (exit 1).
//   node scripts/codex-hooks.mjs add|tidy|repair|remove|check <hooks.json> <this copy's hook> [listed]
//   add     on each of EVENTS, once, with a timeout: what install writes while run_cards is on
//   tidy    the same for the entries already there, adding none (run_cards off: the hook still
//           records each pane's model, so an entry stays)
//   repair  the same again, but a working entry keeps its missing timeout: Codex skips a changed
//           hook until the person trusts it again, so an update changes only one that's broken
//   remove  this copy's entries
//   check   writes nothing: prints "none", "ok" or what is wrong, a line each (exit 1). With
//           "listed" it doesn't ask for the events that have no entry
// A write prints "updated <file>".
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { backUp, placesNow, sourceOf, stampNow } from "./backups.mjs";

const EVENTS = ["SessionStart", "UserPromptSubmit", "Stop"];
// Codex waits on the hook, for up to 10 minutes without a timeout. The hook's own work is well
// under a second, so this only cuts off a node that can't get going on a busy Mac.
const TIMEOUT = 10;

// The script in a command, quoted or bare, whatever runs it and whatever follows it.
const RUNS = /(?:^|\s)(?:"([^"]+\/codex\/run-card-hook\.mjs)"|'([^']+\/codex\/run-card-hook\.mjs)'|(\S+\/codex\/run-card-hook\.mjs))(?=\s|$)/;
const real = (p) => { try { return realpathSync(p); } catch { return p; } };
const scriptOf = (h) => {
  const m = typeof h?.command === "string" ? RUNS.exec(h.command) : null;
  return m ? m[1] ?? m[2] ?? m[3] : null;
};
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const hooksOf = (entry) => (Array.isArray(entry?.hooks) ? entry.hooks : []);

/** Whether `data` has the shape of a hooks.json, so far as this file reads it. */
const readable = (data) => isObj(data) && (data.hooks === undefined || (isObj(data.hooks) && Object.values(data.hooks).every(Array.isArray)));

/** `entries` without the hooks `drop` picks, nor an entry that leaves empty. */
function without(entries, drop) {
  return entries.flatMap((e) => {
    const kept = hooksOf(e).filter((h) => !drop(h));
    if (kept.length === hooksOf(e).length) return [e];
    return kept.length ? [{ ...e, hooks: kept }] : [];
  });
}

/**
 * A copy of `data` where each event runs the hook at `script` at most once: another copy's entry
 * becomes this one's, and extras go. An entry for this copy keeps its command (the person may name
 * their own node) and its timeout; `timeouts` gives one to an entry without. `add` puts the hook on
 * the events that lack it.
 */
export function withHooks(data, script, { add = false, timeouts = true } = {}) {
  const out = structuredClone(data);
  const ours = (h) => real(scriptOf(h)) === real(script);
  for (const [ev, entries] of Object.entries(out.hooks ?? {})) {
    const found = entries.flatMap(hooksOf).filter((h) => scriptOf(h) !== null);
    if (!found.length) continue;
    const keep = found.find(ours) ?? found[0];
    if (!ours(keep)) Object.assign(keep, { command: `node "${script}"`, timeout: keep.timeout ?? TIMEOUT });
    else if (timeouts) keep.timeout ??= TIMEOUT;
    out.hooks[ev] = without(entries, (h) => scriptOf(h) !== null && h !== keep);
  }
  if (!add) return out;
  out.hooks ??= {};
  for (const ev of EVENTS) {
    out.hooks[ev] ??= [];
    if (out.hooks[ev].flatMap(hooksOf).some((h) => scriptOf(h) !== null)) continue;
    out.hooks[ev].push({ hooks: [{ type: "command", command: `node "${script}"`, timeout: TIMEOUT }] });
  }
  return out;
}

/** A copy of `data` without the entries that run `script`, nor the containers they leave empty. */
export function withoutHooks(data, script) {
  const out = structuredClone(data);
  let had = false;
  for (const [ev, entries] of Object.entries(out.hooks ?? {})) {
    const left = without(entries, (h) => scriptOf(h) !== null && real(scriptOf(h)) === real(script));
    if (left.flatMap(hooksOf).length === entries.flatMap(hooksOf).length) continue;
    had = true;
    if (left.length) out.hooks[ev] = left;
    else delete out.hooks[ev];
  }
  if (had && !Object.keys(out.hooks).length) delete out.hooks;
  return out;
}

/** What is wrong with the hook's entries, in words; `add` also asks for the events that have none. */
export function hookProblems(data, script, { add = true } = {}) {
  const found = Object.entries(data.hooks ?? {}).flatMap(([ev, entries]) => entries.flatMap(hooksOf).filter((h) => scriptOf(h) !== null).map((h) => ({ ev, h, at: scriptOf(h) })));
  if (!found.length) return { listed: false, problems: [] };
  const problems = [];
  const say = (words, evs) => { if (evs.length) problems.push(`${words} on ${[...new Set(evs)].join(", ")}`); };
  for (const at of new Set(found.map((f) => f.at))) {
    if (real(at) !== real(script)) problems.push(`runs ${at}, ${existsSync(at) ? "another copy's" : "which is gone"}`);
  }
  const evs = found.map((f) => f.ev);
  say("runs twice", evs.filter((ev, i) => evs.indexOf(ev) !== i));
  say(`has no ${TIMEOUT} s timeout`, found.filter((f) => f.h.timeout === undefined).map((f) => f.ev));
  if (add) say("is missing", EVENTS.filter((ev) => !evs.includes(ev)));
  return { listed: true, problems };
}

function main() {
  const [op, file, script, flag] = process.argv.slice(2);
  const ops = {
    add: (d) => withHooks(d, script, { add: true }),
    tidy: (d) => withHooks(d, script),
    repair: (d) => withHooks(d, script, { timeouts: false }),
    remove: (d) => withoutHooks(d, script),
  };
  if (!(op in ops || op === "check") || !file || !script) {
    console.error("usage: codex-hooks.mjs add|tidy|repair|remove|check <hooks.json> <run-card-hook.mjs> [listed]");
    return 2;
  }
  const exists = existsSync(file);
  let data = {};
  if (exists) {
    try {
      data = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      data = null;
    }
    if (!readable(data)) {
      if (op === "check") console.log("can't be read as Codex's hooks");
      else console.error(`left ${file} alone: it can't be read as Codex's hooks`);
      return 1;
    }
  }
  if (op === "check") {
    const { listed, problems } = hookProblems(data, script, { add: flag !== "listed" });
    console.log(!listed ? "none" : problems.length ? problems.join("\n") : "ok");
    return problems.length ? 1 : 0;
  }
  const next = ops[op](data);
  if (JSON.stringify(next) === JSON.stringify(data)) return 0;
  if (exists) {
    const at = sourceOf(file);
    if (at) backUp(file, at.source, join(placesNow().kit, "backup"), stampNow(), at.rel);
  } else {
    mkdirSync(dirname(file), { recursive: true });
  }
  writeFileSync(file, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
  console.log(`updated ${file}`);
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
