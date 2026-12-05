#!/usr/bin/env node
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { acquireLock } from "../claude/lock.js";
import { dropRan, isRunNote, lastSaid, nextRuns } from "../claude/cards.js";

const RUN_SPEC = `When the user needs to run a shell command, end your final reply with a "## Your action items" section. Give each command a "**▶ Run:** <short label>" line followed by one fenced sh block. The user can click Run in Herdr to execute the entire block in the session's working directory. The block must work as written, without placeholders or shell prompt characters. Optionally add an "**Expect:** <success condition>" line after the block.

For steps that depend on each other, use consecutive labels "**▶ Run 1/N:**" through "**▶ Run N/N:**", each with its own block. Herdr can run those steps in order and stops on failure. Leave independent commands unnumbered. Omit the section when the user has no command to run.

A message starting with "[herdr-kit] ▶ Run" reports the result of a user clicking Run. If it includes an output log, read it and summarize the outcome. The section is the whole open set: list every card still open, unchanged to keep its result, and Herdr drops any card a section leaves out. A message without the section leaves the cards as they are. A block stops at its first failing line, as under set -e.`;

function readRecord(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function ranClean(runs, dir, terminal) {
  return new Set(runs.filter(({ id }) => {
    if (!/^[a-z0-9]{1,16}$/.test(id)) return false;
    const state = readRecord(join(dir, "runstate", `${terminal}-${id}.json`));
    return state?.state === "done" && state.exit === 0;
  }).map(({ id }) => id));
}

function main() {
  const terminal = process.env.HC_TERMINAL_ID;
  if (!terminal || !/^[A-Za-z0-9_-]+$/.test(terminal)) return;
  const dir = join(homedir(), ".config", "herdr-kit");
  if (readRecord(join(dir, "config.json"))?.run_cards !== true) return;

  const input = JSON.parse(readFileSync(0, "utf8"));
  const event = input?.hook_event_name;
  const session = input?.session_id;
  if (typeof session !== "string" || !session || input.agent_id) return;
  if (!["SessionStart", "UserPromptSubmit", "Stop"].includes(event)) return;
  const names = join(dir, "names");
  const file = join(names, `${terminal}.json`);
  mkdirSync(names, { recursive: true });
  const release = acquireLock(`${file}.lock`);
  try {
    publish(input, dir, terminal, file);
  } finally {
    release();
  }
}

function publish(input, dir, terminal, file) {
  const { hook_event_name: event, session_id: session, turn_id: turn } = input;
  const prev = readRecord(file);
  const same = prev?.provider === "codex" && prev.session_id === session;
  // A Stop from another session or a superseded turn cannot replace current cards.
  if (event === "Stop" && prev && (!same || (prev.turn_id && turn && prev.turn_id !== turn))) return;
  const now = Date.now();
  const next = {
    provider: "codex",
    session_id: session,
    turn_id: input.turn_id ?? null,
    at: now,
    card: null,
    card_at: null,
    runs: [],
    note_turn: false,
    said: null,
  };
  const kept = same && Array.isArray(prev.runs) ? prev.runs : [];
  next.runs = kept;
  if (event === "SessionStart") {
    next.said = same ? prev.said ?? null : null;
    next.note_turn = same && prev.note_turn === true;
  } else if (event === "UserPromptSubmit" && same && isRunNote(input.prompt)) {
    // The ▶ Run terminal reporting back, not the user: the cards stay as they are.
    next.note_turn = true;
  } else if (event === "UserPromptSubmit") {
    // A real prompt: a card that ran with exit 0 goes now, its ✓ seen.
    next.runs = dropRan(kept, ranClean(kept, dir, terminal));
  } else if (event === "Stop") {
    // An action items section is the whole open set; a message without one
    // keeps the open cards and adds its closing card (cards.js nextRuns).
    next.runs = nextRuns(kept, input.last_assistant_message, ranClean(kept, dir, terminal));
    next.said = lastSaid(input.last_assistant_message);
    next.note_turn = same && prev.note_turn === true;
  }

  if (next.runs.length) {
    next.card = "run";
    next.card_at = same && prev.card === "run" ? prev.card_at ?? now : now;
  }
  if (event !== "SessionStart" || !same || input.source !== "compact") {
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(next) + "\n");
    renameSync(tmp, file);
  }

  if (event === "SessionStart") {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: RUN_SPEC },
    }) + "\n");
  }
}

// Card publication is best effort and must leave the Codex turn running.
try {
  main();
} catch {
  // Leave the Codex turn running if the local feed cannot be written.
}
