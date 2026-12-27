#!/usr/bin/env node
// Claude Code hook: the card rules for asking the user for things.
//   SessionStart      injects CARD_SPEC, which states the rail's Run card
//                     cap, as additional context, and records that the rules
//                     landed (card-rules/<names key>.json).
//   A session whose SessionStart never landed (a starved node start past the
//   hook's 10 s timeout) is caught by its first UserPromptSubmit, which gives
//   the rules then and records them "late", or else by its Stop, which records
//   "missed". An add-on can badge both on the session's rail card
//   (docs/addons.md, Card rules marks).
//   UserPromptSubmit  hands Claude the rail's open Run cards, each with its
//                     last run (openRunsNote) and the ones the owner
//                     dismissed marked, so its next action items section
//                     lists the open set right.
//   Stop              blocks a badly formatted final message once (lintMessage,
//                     which also names the cards a section past the rail's
//                     cap drops); Claude then rewrites it. stop_hook_active
//                     ends the loop.
// It never fails the hook: every path exits 0.
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { agentProcess, agentRuns } from "./alive.mjs";
import { CARD_SPEC, dismissedIds, dropRan, isHarnessPrompt, lastAssistantText, lintMessage, namesKey, openRunsNote } from "./cards.js";
import { HOOK_WAIT, readStdin } from "./stdin.js";

const TAIL_BYTES = 512 * 1024;

function readTail(path) {
  const size = statSync(path).size;
  const start = Math.max(0, size - TAIL_BYTES);
  const buf = Buffer.alloc(size - start);
  const fd = openSync(path, "r");
  try {
    readSync(fd, buf, 0, buf.length, start);
  } finally {
    closeSync(fd);
  }
  return buf.toString("utf8");
}

const KIT = join(homedir(), ".config", "herdr-kit");

/**
 * The last run of each of `ids`, from the runstate files the ▶ Run script
 * writes (runstate/<terminal>-<run id>.json): {id: {state, exit}}.
 */
function runStates(ids) {
  const out = {};
  if (!ids.size) return out;
  let files = [];
  try {
    files = readdirSync(join(KIT, "runstate"));
  } catch {
    return out;
  }
  for (const f of files) {
    const m = f.match(/^[A-Za-z0-9_-]+-([a-z0-9]{1,16})\.json$/);
    if (!m || !ids.has(m[1])) continue;
    try {
      out[m[1]] = JSON.parse(readFileSync(join(KIT, "runstate", f), "utf8"));
    } catch {
      // half-written: it shows at the next prompt
    }
  }
  return out;
}

/**
 * The card ids the owner hid on the rail for the Claude at `key`, from
 * kit.runsDismissed as herdr-signals mirrors it: this Mac's in
 * runs-dismissed.json, and in runs-dismissed-remote.json the ones hidden on
 * another Mac's rail that shows this Claude in a remote space.
 */
function dismissed(key) {
  const out = new Set();
  for (const f of ["runs-dismissed.json", "runs-dismissed-remote.json"]) {
    try {
      for (const id of dismissedIds(JSON.parse(readFileSync(join(KIT, f), "utf8")), key)) out.add(id);
    } catch {
      // not written yet, or broken: the other one still counts
    }
  }
  return out;
}

// Whether the card rules reached each session: card-rules/<names key>.json
// holds {session_id, state, at, agent}, state "given" (SessionStart landed), "late" (the
// first prompt gave them) or "missed" (Stop found none). An add-on reads it.
const RULES = join(KIT, "card-rules");
const RULES_KEEP_MS = 7 * 86_400_000;
const RULES_FRESH_MS = 86_400_000;

function readMark(key) {
  try {
    return JSON.parse(readFileSync(join(RULES, `${key}.json`), "utf8"));
  } catch {
    return null;
  }
}

function writeMark(key, session, state, more = {}) {
  try {
    mkdirSync(RULES, { recursive: true });
    const file = join(RULES, `${key}.json`);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify({ session_id: session, state, at: Date.now(), ...more }) + "\n");
    renameSync(tmp, file);
  } catch {
    // best effort: the hook's own output matters more
  }
}

/**
 * Adds the session's process to its mark, once, so pruneMarks can tell that it is open.
 * Last in a run, after its output: it takes a ps, and the hook can be stopped.
 */
function nameAgent(input) {
  const key = namesKey(process.env, input.session_id);
  const mark = key ? readMark(key) : null;
  if (!mark || mark.session_id !== input.session_id || mark.agent) return;
  const agent = agentProcess();
  if (agent) writeMark(key, mark.session_id, mark.state, { at: mark.at, agent });
}

/** A live session's prompt keeps its mark from pruneMarks: touched once it is a day old. */
function keepMark(key) {
  try {
    const file = join(RULES, `${key}.json`);
    if (Date.now() - statSync(file).mtimeMs > RULES_FRESH_MS) utimesSync(file, new Date(), new Date());
  } catch {
    // gone, or not ours to touch
  }
}

/** Marks for terminals long gone: a week with no prompt, and the session's process has ended. */
function pruneMarks(keep) {
  let files = [];
  try {
    files = readdirSync(RULES);
  } catch {
    return;
  }
  const now = Date.now();
  for (const f of files) {
    if (f === `${keep}.json`) continue;
    try {
      if (now - statSync(join(RULES, f)).mtimeMs > RULES_KEEP_MS && !agentRuns(readMark(f.replace(/\.json$/, ""))?.agent)) unlinkSync(join(RULES, f));
    } catch {
      // gone already
    }
  }
}

/**
 * A session with no mark that began before this hook file was installed
 * (its transcript is older) had its rules from the hook it started with.
 */
function startedBeforeHook(transcript) {
  if (typeof transcript !== "string" || !transcript) return false;
  try {
    return statSync(transcript).birthtimeMs < statSync(fileURLToPath(import.meta.url)).mtimeMs;
  } catch {
    return false;
  }
}

/**
 * The rules for a prompt in a session that has no mark: CARD_SPEC when its
 * SessionStart never landed, recorded "late"; null when the session has them.
 */
function lateRules(input) {
  const key = namesKey(process.env, input.session_id);
  if (!key || typeof input.session_id !== "string") return null;
  const mark = readMark(key);
  if (mark?.session_id === input.session_id && mark.state !== "missed") {
    keepMark(key);
    return null;
  }
  if (mark?.session_id !== input.session_id && startedBeforeHook(input.transcript_path)) {
    writeMark(key, input.session_id, "given");
    return null;
  }
  writeMark(key, input.session_id, "late");
  return CARD_SPEC;
}

/** A Stop in a session no hook run gave the rules to: recorded "missed". */
function markMissed(input) {
  const key = namesKey(process.env, input.session_id);
  if (!key || typeof input.session_id !== "string") return;
  if (readMark(key)?.session_id === input.session_id) return;
  writeMark(key, input.session_id, startedBeforeHook(input.transcript_path) ? "given" : "missed");
}

/** The note for this prompt: the session's Run cards as the rail will hold them, or null. */
function openRuns(input) {
  const key = namesKey(process.env, input.session_id);
  if (!key) return null;
  let rec;
  try {
    rec = JSON.parse(readFileSync(join(KIT, "names", `${key}.json`), "utf8"));
  } catch {
    return null;
  }
  if (rec?.session_id !== input.session_id || !Array.isArray(rec.runs) || !rec.runs.length) return null;
  const states = runStates(new Set(rec.runs.map((r) => r?.id).filter((id) => typeof id === "string")));
  // A prompt the user typed drops the cards that ran clean (the name hook does
  // the same, beside this one); a Run note or a hand-back keeps them.
  const clean = new Set(Object.entries(states).filter(([, st]) => st?.state === "done" && st.exit === 0).map(([id]) => id));
  const runs = isHarnessPrompt(input.prompt) ? rec.runs : dropRan(rec.runs, clean);
  return openRunsNote(runs, states, dismissed(key));
}

function main() {
  const input = JSON.parse(readStdin({ wait: HOOK_WAIT }).toString("utf8"));
  const event = input?.hook_event_name;
  if (event === "SessionStart") {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: CARD_SPEC } }) + "\n");
    const key = namesKey(process.env, input.session_id);
    if (key && typeof input.session_id === "string") {
      writeMark(key, input.session_id, "given");
      nameAgent(input);
      pruneMarks(key);
    }
    return;
  }
  if (event === "UserPromptSubmit") {
    const note = [lateRules(input), openRuns(input)].filter(Boolean).join("\n\n");
    if (note) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: note } }) + "\n");
    nameAgent(input);
    return;
  }
  if (event !== "Stop") return;
  markMissed(input);
  if (input.stop_hook_active) return;
  let text = typeof input.last_assistant_message === "string" ? input.last_assistant_message : "";
  if (!text && typeof input.transcript_path === "string") text = lastAssistantText(readTail(input.transcript_path));
  const reasons = lintMessage(text);
  if (reasons.length) {
    const reason = `Card format: ${reasons.join("; ")} — rewrite your last message to fix this.`;
    process.stdout.write(JSON.stringify({ decision: "block", reason }) + "\n");
  }
}

try {
  main();
} catch {
  // a hook must never block Claude
}
process.exit(0);
