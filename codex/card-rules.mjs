// Whether the Run card format reached each Codex session. A SessionStart hook can
// miss its time on a busy machine, which used to leave the session without the
// format for good. ~/.config/herdr-kit/card-rules/codex-<session>.json holds
// {session_id, state, at}: "given" when SessionStart landed, "late" when a prompt
// gave the format instead, "missed" when a Stop came first (docs/addons.md, Card
// rules marks). Keyed by session, so another agent run inside the same terminal
// can't write over it.
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const KEEP_MS = 7 * 86_400_000;
const FRESH_MS = 86_400_000;
const SESSION = /^[A-Za-z0-9-]{1,64}$/;
const OURS = /^codex-[A-Za-z0-9-]{1,64}\.json$/;

/** The mark file for a session, or null when its id can't name one. */
const markFile = (kit, session) => (SESSION.test(session) ? join(kit, "card-rules", `codex-${session}.json`) : null);

function readState(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8")).state ?? null;
  } catch {
    return null;
  }
}

function writeState(file, session, state) {
  mkdirSync(join(file, ".."), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ session_id: session, state, at: Date.now() }) + "\n");
  renameSync(tmp, file);
}

/** Codex marks untouched for a week go; a live session's prompts keep its own fresh. */
function prune(kit) {
  const dir = join(kit, "card-rules");
  const now = Date.now();
  for (const f of readdirSync(dir).filter((x) => OURS.test(x))) {
    try {
      if (now - statSync(join(dir, f)).mtimeMs > KEEP_MS) unlinkSync(join(dir, f));
    } catch {
      // gone already
    }
  }
}

/** A session whose rollout is older than the hook had the format from the hook it started with. */
function startedBefore(hook, rollout) {
  try {
    return statSync(rollout).birthtimeMs < statSync(hook).mtimeMs;
  } catch {
    return false;
  }
}

/**
 * Gives the session the format through `give` when this event should, and records
 * it. `give` goes first: a hook stopped between the two gives it again at the next
 * prompt, where the other order would lose it for good.
 */
export function cardRules(input, { kit, hook, give }) {
  const { hook_event_name: event, session_id: session } = input;
  const file = markFile(kit, session);
  if (event === "SessionStart") {
    give();
    if (!file) return;
    writeState(file, session, "given");
    prune(kit);
    return;
  }
  if (!file) return;
  const state = readState(file);
  if (state === "given" || state === "late") {
    if (event === "UserPromptSubmit" && Date.now() - statSync(file).mtimeMs > FRESH_MS) utimesSync(file, new Date(), new Date());
    return;
  }
  if (state === null && startedBefore(hook, input.transcript_path)) {
    writeState(file, session, "given");
  } else if (event === "UserPromptSubmit") {
    give();
    writeState(file, session, "late");
  } else if (state === null) {
    writeState(file, session, "missed");
  }
}
