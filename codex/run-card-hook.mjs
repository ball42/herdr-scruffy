#!/usr/bin/env node
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { acquireLock } from "../claude/lock.js";
import { RUN_CAP_SPEC, capReason, dropRan, isRunNote, lastSaid, nextRuns, runCap } from "../claude/cards.js";
import { writeModelRecord } from "../claude/model.js";
import { HOOK_WAIT, readStdin } from "../claude/stdin.js";
import { cardRules } from "./card-rules.mjs";
import { readRollout, rolloutProvider } from "./rollout.mjs";

const RUN_SPEC = `When the user needs to run a shell command, end your final reply with a "## Your action items" section. Give each command a "**▶ Run:** <short label>" line followed by one fenced sh block. The user can click Run in Herdr to execute the entire block in the session's working directory. The block must work as written, without placeholders or shell prompt characters. Optionally add an "**Expect:** <success condition>" line after the block.

For steps that depend on each other, use consecutive labels "**▶ Run 1/N:**" through "**▶ Run N/N:**", each with its own block. Herdr can run those steps in order and stops on failure. Leave independent commands unnumbered. Omit the section when the user has no command to run.

A message starting with "[herdr-kit] ▶ Run" reports the result of a user clicking Run. If it includes an output log, read it and summarize the outcome. The section is the whole open set: list every card still open, unchanged to keep its result, and Herdr drops any card a section leaves out. A message without the section leaves the cards as they are. A block stops at its first failing line, as under set -e.

${RUN_CAP_SPEC}`;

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

const str = (v) => (typeof v === "string" && v ? v : null);

// The model Codex reports: the hook's own field, else the rollout's latest turn
// context. The provider comes from the hook, else the rollout's session_meta.
function codexModel(input) {
  const id = str(input.model);
  const provider = str(input.model_provider) ?? (id ? rolloutProvider(input.transcript_path, input.session_id) : null);
  const rollout = id && provider ? null : readRollout(input.transcript_path, input.session_id);
  const modelId = id ?? rollout?.id;
  return modelId ? {
    app: "codex", id: modelId, name: null,
    provider: provider ?? rollout?.provider ?? rollout?.turnProvider ?? "openai",
  } : null;
}

function main() {
  const terminal = process.env.HC_TERMINAL_ID;
  if (!terminal || !/^[A-Za-z0-9_-]+$/.test(terminal)) return;
  const dir = join(homedir(), ".config", "herdr-kit");
  const runCards = readRecord(join(dir, "config.json"))?.run_cards === true;

  const input = JSON.parse(readStdin({ wait: HOOK_WAIT }).toString("utf8"));
  const event = input?.hook_event_name;
  const session = input?.session_id;
  if (typeof session !== "string" || !session || input.agent_id) return;
  if (!["SessionStart", "UserPromptSubmit", "Stop"].includes(event)) return;
  try {
    const names = join(dir, "names");
    const file = join(names, `${terminal}.json`);
    mkdirSync(names, { recursive: true });
    const model = codexModel(input);
    const release = acquireLock(`${file}.lock`);
    try {
      publish(input, dir, terminal, file, runCards, model);
    } finally {
      release();
    }
  } finally {
    // The format goes out even when the feed can't be written.
    if (runCards) cardRules(input, { kit: dir, hook: fileURLToPath(import.meta.url), give: () => giveFormat(event) });
  }
}

// Codex takes extra context from a SessionStart and from a prompt alike.
function giveFormat(event) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: RUN_SPEC } }) + "\n");
}

function publish(input, dir, terminal, file, runCards, model) {
  const { hook_event_name: event, session_id: session, turn_id: turn } = input;
  const prev = readRecord(file);
  const same = prev?.provider === "codex" && prev.session_id === session;
  // A Stop from another session or a superseded turn cannot replace current cards or the model.
  if (event === "Stop" && prev && (!same || (prev.turn_id && turn && prev.turn_id !== turn))) return;
  const path = str(input.transcript_path);
  const rollout = path && isAbsolute(path) ? path : same ? prev.codex_rollout ?? null : null;
  // With cards off, the names file still pairs the terminal with its model and
  // rollout, but a pane that tells us nothing about Codex gets no file.
  if (!runCards && !model && !rollout && prev?.provider !== "codex") return;
  if (model) {
    try {
      writeModelRecord({ ...model, session }, terminal, homedir());
    } catch {
      // best effort
    }
  }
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
    codex_rollout: rollout,
    codex_model: str(input.model) && model
      ? { id: model.id, provider: str(input.model_provider), at: now }
      : same ? prev.codex_model ?? null : null,
  };
  // Run cards stay until they run clean or the session ends: a new session
  // starts empty, and every event of this one starts from its open cards.
  const kept = runCards && same && Array.isArray(prev.runs) ? prev.runs : [];
  next.runs = kept;
  if (!runCards) {
    // Cards are off: the runs stay empty.
  } else if (event === "SessionStart") {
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
  if (!runCards || event !== "SessionStart" || !same || input.source !== "compact") {
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(next) + "\n");
    renameSync(tmp, file);
  }

  // The rail keeps a section's first 8 Run cards; send a longer
  // one back once, naming the cards it drops (Codex sets stop_hook_active on
  // the rewrite's Stop).
  const cap = runCards && event === "Stop" && !input.stop_hook_active ? runCap(input.last_assistant_message) : null;
  if (cap) {
    process.stdout.write(JSON.stringify({ decision: "block", reason: `Run cards: ${capReason(cap)}. Rewrite your last message to fix this.` }) + "\n");
  }
}

// Card publication is best effort and must leave the Codex turn running.
try {
  main();
} catch {
  // Leave the Codex turn running if the local feed cannot be written.
}
