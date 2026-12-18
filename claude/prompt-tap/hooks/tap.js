// The prompt tap's pure half: what the box holds, as the rail needs it. The
// screen shows Claude Code's dim suggestion and typed text alike (no colours
// reach `hc read`), so this records which one the box has, per terminal:
// ~/.cache/herdr-chat/prompt/<terminal>.json, {v, session, typed, suggestion, at}.
// Read by herdr-signals (sleep.js readPromptTap). No I/O here.

/** A new session's box: nothing typed, no suggestion. */
export const EMPTY_TAP = Object.freeze({ typed: false, suggestion: null });

/**
 * The box after one event:
 *   {kind: "suggest", text, shown}: a suggestion was offered; `shown` is whether the box shows it.
 *   {kind: "box", text}: the box's text after an edit or any other change (Tab taking the
 *     suggestion included); text that can't be read counts as typed.
 *   {kind: "submit"}: a prompt was sent.
 * Anything else leaves it as it was.
 */
export function tapStep(state, ev) {
  const s = state ?? EMPTY_TAP;
  switch (ev?.kind) {
    case "suggest":
      return { typed: s.typed, suggestion: ev.shown === true && typeof ev.text === "string" && ev.text !== "" ? ev.text : null };
    case "box":
      return { typed: typeof ev.text !== "string" || ev.text !== "", suggestion: s.suggestion };
    case "submit":
      return { ...EMPTY_TAP };
    default:
      return s;
  }
}

/** The record's text. */
export function tapRecord(state, session, now) {
  return JSON.stringify({ v: 1, session, typed: state.typed, suggestion: state.suggestion, at: now });
}

/** The session id from the transcript's path (its file name), or null. */
export function sessionOf(transcriptPath) {
  if (typeof transcriptPath !== "string") return null;
  const m = transcriptPath.match(/([^/\\]+)\.jsonl$/);
  return m ? m[1] : null;
}

/** Where a terminal's record goes, or null for an address that isn't a plain one. */
export function tapPath(home, terminal) {
  if (typeof home !== "string" || home === "" || typeof terminal !== "string" || !/^[A-Za-z0-9_-]+$/.test(terminal)) return null;
  return `${home}/.cache/herdr-chat/prompt/${terminal}.json`;
}
