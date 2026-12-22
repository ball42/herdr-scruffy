#!/usr/bin/env node
// Claude Code hook: tells the kit's rail this session's name.
// Writes ~/.config/herdr-kit/names/<HC_TERMINAL_ID>.json, where Herdr's
// herdr-signals mod reads it. Outside Herdr (no HC_TERMINAL_ID) it does
// nothing. It never fails the hook: every path exits 0.
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gitBranch } from "./git.js";
import { acquireLock } from "./lock.js";
import { askCards, askText, backgroundWork, cardKind, countTurns, dropRan, isHarnessPrompt, lastAssistantText, lastSaid, menuFromInput, namesKey, nextRuns, turnText } from "./cards.js";
import { callKey, callSeen, permDone, permUp } from "./perms.js";
import { questionDone, questionUp } from "./questions.js";
import { cacheMinutesOf, planPathOf, subStarted, subStopped } from "./rollup.js";
import { latestTitles, summarizeAsk, summarizeTool } from "./titles.js";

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

/** The call's id, or null. */
const idOf = (input) => (typeof input.tool_use_id === "string" ? input.tool_use_id : null);

/** A tool other than the question ended. */
const toolEnded = (event, input) => (event === "PostToolUse" || event === "PostToolUseFailure") && input.tool_name !== "AskUserQuestion";

/** SessionEnd reasons that mean the user meant to leave. */
const USER_EXITS = new Set(["prompt_input_exit", "logout"]);

const WEEK_MS = 7 * 24 * 3600 * 1000;

function cleanStale(dir, keep) {
  for (const f of readdirSync(dir)) {
    if (f === keep) continue;
    try {
      const p = join(dir, f);
      if (Date.now() - statSync(p).mtimeMs > WEEK_MS) unlinkSync(p);
    } catch {
      // gone already, or not ours to delete
    }
  }
}

/**
 * The ids among `runs` whose run ended with exit 0. The ▶ Run script writes
 * runstate/<terminal>-<run id>.json; a background session's terminal is the
 * one herdr-signals gave its file to, so match on the id alone.
 */
function ranClean(runs) {
  const ids = new Set((runs ?? []).map((r) => r?.id).filter((id) => typeof id === "string"));
  const out = new Set();
  if (!ids.size) return out;
  const dir = join(homedir(), ".config", "herdr-kit", "runstate");
  let files = [];
  try {
    files = readdirSync(dir);
  } catch {
    return out;
  }
  for (const f of files) {
    const m = f.match(/^[A-Za-z0-9_-]+-([a-z0-9]{1,16})\.json$/);
    if (!m || !ids.has(m[1])) continue;
    try {
      const st = JSON.parse(readFileSync(join(dir, f), "utf8"));
      if (st?.state === "done" && st.exit === 0) out.add(m[1]);
    } catch {
      // half-written: it counts at the next prompt
    }
  }
  return out;
}

function main() {
  // Outside Herdr, leave before reading stdin: nothing may be piped in.
  if (!namesKey(process.env, "x")) return;
  const input = JSON.parse(readFileSync(0, "utf8"));
  const terminal = namesKey(process.env, input?.session_id);
  if (!terminal) return;
  const event = input.hook_event_name;
  // Code Mode: Poll only waits for the scripts beside it. One of them may have just
  // put up a question or a permission prompt, which another tool call would clear.
  if (event === "PreToolUse" && input.tool_name === "Poll") return;
  // A tool's end, through tool-end.sh, which runs this only while a permission prompt waits.
  // A question's own end comes without it (install's AskUserQuestion matcher), so never count it twice.
  const toolEnd = process.argv[2] === "tool-end";
  if ((event === "PostToolUse" || event === "PostToolUseFailure") && (input.tool_name === "AskUserQuestion") === toolEnd) return;
  // A background subagent's tool calls carry the parent's session_id and an
  // agent_id (set only inside a subagent). They must not touch the parent's
  // record, or a subagent's next command wipes the Decide buttons. Its permission
  // prompt is on the parent's screen, though, so that one's end counts.
  if ((event === "PreToolUse" || (event === "PostToolUse" && !toolEnd)) && typeof input.agent_id === "string" && input.agent_id) return;
  // PermissionRequest and PreToolUse fire on every tool call: patch the file, never read the transcript.
  const fast = event === "PermissionRequest" || event === "PreToolUse" || event === "PostToolUse" || event === "PostToolUseFailure" || event === "Interrupt" || event === "SubagentStart" || event === "SubagentStop" || event === "SessionEnd";
  // Only the user leaving a session is kept: after /clear and /resume another one goes on in its place,
  // and a session that was killed or lost should still be offered again.
  if (event === "SessionEnd" && !USER_EXITS.has(input.reason)) return;
  if (!fast && !input.transcript_path) return;

  const dir = join(homedir(), ".config", "herdr-kit", "names");
  const file = join(dir, `${terminal}.json`);
  // Serialize this terminal's read-modify-write: overlapping hooks lose updates otherwise.
  mkdirSync(dir, { recursive: true });
  const release = acquireLock(`${file}.lock`);
  try {
    markWaiting(terminal, update(input, terminal, event, fast, dir, file));
  } finally {
    release();
  }
}

/** Keeps the mark tool-end.sh looks for while a permission prompt waits; `waiting` undefined changes nothing. */
function markWaiting(terminal, waiting) {
  if (waiting === undefined) return;
  const dir = join(homedir(), ".config", "herdr-kit", "perm");
  const mark = join(dir, `${process.env.HC_TERMINAL_ID}.${terminal}`);
  if (waiting) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(mark, "");
  } else {
    try { unlinkSync(mark); } catch { /* none was up */ }
  }
}

/** Patches the terminal's names file for one event. Returns whether a permission prompt waits, or undefined when the event isn't its business. */
function update(input, terminal, event, fast, dir, file) {
  let prev = null;
  try {
    prev = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    prev = null;
  }
  // A new session in the same terminal starts fresh; the same session keeps
  // its name when the title fell out of the tail we read.
  const same = prev && prev.session_id === input.session_id;
  // A late exit from the session before this one says nothing about the one here now; nor does the end of its question.
  if ((event === "SessionEnd" || event === "PostToolUse" || event === "PostToolUseFailure" || event === "Interrupt") && !same) return;
  const now = Date.now();
  const keep = (k) => (same ? (prev[k] ?? null) : null);
  let next;
  let counted = null;
  let tail = "";
  if (fast) {
    // Hot path (every tool call): no transcript read, just patch the file.
    next = {
      name: same ? prev.name : null,
      hint: same ? prev.hint : null,
      session_id: input.session_id ?? null,
      at: same ? prev.at : now,
      ask: same ? (prev.ask ?? null) : null,
      tool: same ? (prev.tool ?? null) : null,
      card: same ? (prev.card ?? null) : null,
      runs: same ? (prev.runs ?? []) : [],
      asks: same ? (prev.asks ?? []) : [],
      note_turn: same ? Boolean(prev.note_turn) : false,
      ask_turn: same ? Boolean(prev.ask_turn) : false,
      menu: same ? (prev.menu ?? null) : null,
      perm: same ? (prev.perm ?? null) : null,
      ask_text: same ? (prev.ask_text ?? null) : null,
      said: same ? (prev.said ?? null) : null,
    };
  } else {
    tail = readTail(input.transcript_path);
    const { custom, ai } = latestTitles(tail);
    // First sight of this session (fresh install, or resumed in a new
    // terminal): an old /rename may sit before the tail, so read it all once.
    let all = null;
    const whole = () => (all ??= readFileSync(input.transcript_path, "utf8"));
    const name = custom ?? (same ? prev.name : latestTitles(whole()).custom);
    // Its turns so far are counted once too; each event adds its own from then on.
    if (!same || !Number.isInteger(prev.turns)) {
      try {
        counted = countTurns(whole());
      } catch {
        // too big to read in one go: the count stays unknown
      }
    }
    next = {
      name,
      hint: ai ?? (same ? prev.hint : null),
      session_id: input.session_id ?? null,
      at: same && prev.name === name ? prev.at : now,
      ask: keep("ask"),
      tool: keep("tool"),
      card: keep("card"),
      runs: keep("runs") ?? [],
      asks: keep("asks") ?? [],
      note_turn: same ? Boolean(prev.note_turn) : false,
      ask_turn: same ? Boolean(prev.ask_turn) : false,
      menu: keep("menu"),
      perm: keep("perm"),
      ask_text: keep("ask_text"),
      said: keep("said"),
    };
  }

  // The questions up, the one on screen first (questions.js).
  next.questions = keep("questions") ?? (next.menu ? [{ id: null, menu: next.menu, ask: next.ask }] : []);
  // The permission prompts up, the same way, and the calls that may yet put one up (perms.js).
  next.perms = keep("perms") ?? (next.perm ? [{ id: null, key: null, at: now, perm: next.perm, ask: keep("held_ask") ?? next.ask }] : []);
  next.calls = keep("calls") ?? [];

  // Cold-cache stamp, running sub-agents and the plan being worked from: carried across every event.
  next.stop_at = keep("stop_at");
  // The turn's start, so a session thinking before its first tool still shows it is alive (folder.js tookOver).
  next.prompt_at = event === "UserPromptSubmit" ? now : keep("prompt_at");
  next.cache_minutes = keep("cache_minutes");
  next.subagents = keep("subagents") ?? [];
  next.plan = keep("plan");
  // How much the last turn left running, which will wake the session again (Stop says).
  // A new turn makes the last one's count stale, even if it ends without a Stop (an API error).
  next.background = event === "UserPromptSubmit" ? 0 : keep("background") ?? 0;
  // The session's length in turns: one per tool call and one per reply, near enough.
  next.turns = counted ?? keep("turns");
  if (counted === null && next.turns !== null && (event === "PreToolUse" || event === "Stop")) next.turns += 1;
  // When the user left the session; any other event means it is going again.
  next.ended = event === "SessionEnd" ? now : null;
  // Code Mode: the description of the latest script (the REPL tool) this turn.
  // Its Bash calls carry no description of their own, so a permission box for
  // one borrows the script's. Kept past Stop for a script left running in the
  // background; a new prompt from the user clears it.
  next.script = keep("script");

  // Which card the session is on: Decide while AskUserQuestion is up, then
  // whatever the last message ended with, or Run while an earlier Run card is
  // open; a new prompt clears all but that.
  if ((event === "PreToolUse" || event === "PermissionRequest") && input.tool_name === "AskUserQuestion") {
    next.card = "decide";
    next.questions = questionUp(next.questions, {
      id: event === "PreToolUse" && typeof input.tool_use_id === "string" ? input.tool_use_id : null,
      menu: menuFromInput(input.tool_input),
      ask: { text: summarizeAsk(input.tool_name, input.tool_input), at: now },
    });
    // The message before the menu ended the reply's text, but no Stop has read
    // it: take its Run cards now, and let the Stop after the answer add to them.
    if (input.transcript_path) {
      next.runs = nextRuns(next.runs, turnText(readTail(input.transcript_path)), ranClean(next.runs));
      next.ask_turn = true;
    }
  } else if (toolEnded(event, input)) {
    // A tool ended: if it had put up a permission prompt, that one was answered.
    next.perms = permDone(next.perms, idOf(input), callKey(input.tool_name, input.tool_input));
  } else if (event === "PostToolUse") {
    // Answered. A permission that waited behind it, or the next question, is on screen now.
    next.questions = questionDone(next.questions, idOf(input), menuFromInput(input.tool_input));
  } else if (event === "Interrupt") {
    // Esc on a question or a permission ends the turn with no Stop: nothing is asked any more.
    if (next.card === "decide") next.card = next.runs.length ? "run" : null;
    next.questions = [];
    next.perms = [];
  } else if (event === "UserPromptSubmit" && isHarnessPrompt(input.prompt)) {
    // The ▶ Run terminal reporting back, or a subagent or background task
    // finishing (even while a menu is up), not the user: the cards stay.
    next.note_turn = true;
  } else if (event === "UserPromptSubmit") {
    // Run cards stay until they run or the session ends; one that ran clean
    // goes now, its ✓ seen. The rest of the turn's state clears.
    next.runs = dropRan(next.runs, ranClean(next.runs));
    next.card = next.runs.length ? "run" : null;
    next.asks = [];
    next.note_turn = false;
    next.ask_turn = false;
    next.questions = [];
    next.perms = [];
    next.ask_text = null;
    next.said = null;
    next.script = null;
  } else if (event === "Stop") {
    const text = typeof input.last_assistant_message === "string" && input.last_assistant_message ? input.last_assistant_message : lastAssistantText(tail);
    // An action items section is the whole open set; a message
    // without one keeps the cards and adds its closing card.
    next.runs = nextRuns(next.runs, text, ranClean(next.runs));
    if (next.note_turn || next.ask_turn) {
      // A reply to a Run note, or the rest of a turn that asked a question.
      next.card = cardKind(text) ?? (next.runs.length ? "run" : next.card);
      next.asks = askCards(text).length ? askCards(text) : next.asks;
    } else {
      next.card = cardKind(text) ?? (next.runs.length ? "run" : null);
      next.asks = askCards(text);
    }
    next.note_turn = false;
    next.ask_turn = false;
    next.questions = [];
    next.perms = [];
    next.ask_text = askText(text);
    next.said = lastSaid(text);
  } else if (event === "PermissionRequest") {
    const ti = input.tool_input;
    const detail = ti?.command ?? ti?.file_path ?? summarizeAsk(input.tool_name, ti);
    const perm = { tool: String(input.tool_name ?? ""), detail: String(detail ?? "") };
    // Bash's own description of the command: the one extra line its permission box shows, so the deck can tell it from a second command line.
    if (input.tool_name === "Bash" && typeof ti?.description === "string" && ti.description.trim()) perm.description = ti.description;
    else if (input.tool_name === "Bash" && next.script) perm.description = next.script;
    const sub = typeof input.agent_id === "string" && input.agent_id !== "";
    const ask = { text: summarizeAsk(input.tool_name, ti), at: now };
    Object.assign(next, permUp(next.calls, next.perms, { key: callKey(input.tool_name, ti), at: now, perm, ask, ...(sub ? { sub } : {}) }));
  } else if (event === "PreToolUse") {
    // Another script's call says nothing about a question or a permission prompt that is up.
    if (idOf(input) !== null) Object.assign(next, callSeen(next.calls, next.perms, { id: idOf(input), key: callKey(input.tool_name, input.tool_input), at: now }));
    next.plan = planPathOf(input.tool_name, input.tool_input, input.cwd) ?? next.plan;
    const d = input.tool_input?.description;
    if (input.tool_name === "REPL" && typeof d === "string" && d.trim()) next.script = d;
  } else if (event === "SubagentStart") {
    next.subagents = subStarted(next.subagents, input.agent_id, now);
  } else if (event === "SubagentStop") {
    next.subagents = subStopped(next.subagents, input.agent_id);
  }
  // A new session or a compacted one starts with no prompt up; one that ends leaves none.
  if (event === "SessionStart" || event === "SessionEnd") next.perms = [];
  if (event === "UserPromptSubmit" || event === "Stop" || event === "SessionStart") next.calls = [];
  if (event === "Stop") {
    // The turn ended: its prompt cache lifetime starts now, and no sub-agent is still the turn's.
    next.stop_at = now;
    next.cache_minutes = cacheMinutesOf(tail) ?? next.cache_minutes;
    next.subagents = [];
    next.background = backgroundWork(input);
  }

  // When this card first showed, so herdr can fade one left unanswered.
  next.card_at = next.card && same && prev.card === next.card ? (prev.card_at ?? now) : next.card ? now : null;

  // What is on screen: the first question, else the first permission prompt.
  const waiting = next.questions[0] ?? null;
  next.menu = waiting?.menu ?? null;
  next.perm = next.perms[0]?.perm ?? null;
  next.ask = (waiting ?? next.perms[0])?.ask ?? null;
  if (event === "PreToolUse") next.tool = { text: summarizeTool(input.tool_name, input.tool_input), at: now };
  else if (event === "UserPromptSubmit" || event === "Stop" || event === "SessionStart") next.tool = null;

  if (event === "SessionStart") {
    try {
      cleanStale(dir, `${terminal}.json`);
      cleanStale(join(homedir(), ".config", "herdr-kit", "perm"), null); // a killed session's mark
    } catch {
      // no folder yet
    }
  }
  // The pane's folder can sit on another branch than the one this session works in.
  next.branch = gitBranch(input.cwd) ?? keep("branch");
  // Same state: skip the write, keeping the old timestamps.
  const strip = (o) => JSON.stringify({ ...o, ask: o.ask?.text ?? null, tool: o.tool?.text ?? null });
  const up = next.perms.length > 0;
  if (prev && strip(prev) === strip(next)) return up;
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next) + "\n");
  renameSync(tmp, file);
  return up;
}

try {
  main();
} catch {
  // a hook must never block Claude
}
process.exit(0);
