// What the rail says when something it typed for you didn't go through, in the words of a reply to several
// (multi.js): ✕ nothing was typed, ? it was, or may have been, and ≠ it had moved on. Pure.

/**
 * The open card's line for `f`: {kind, sent, reply}. kind is "failed" (nothing was typed), "stuck" (typed, or
 * may have been, and the prompt is still there) or "unread" (its terminal can't be read). `sent` is what went
 * out ("“1”", "your reply"), `reply` whether it was text for an agent that isn't asking. `machine` is the
 * agent's other machine when the trouble was that it didn't answer.
 */
export function failWords(f, name) {
  const on = f.machine;
  if (f.kind === "unread") return `✕ Can't read this agent's terminal${on ? ` on ${on}` : ""} right now.`;
  if (f.kind === "failed" && on) return `✕ Not sent: no answer from ${on}. Nothing was typed into ${name}.`;
  if (f.kind === "stuck" && on) return `? ${on} stopped answering. ${f.sent[0].toUpperCase()}${f.sent.slice(1)} may have arrived. Look before you send again.`;
  if (f.kind === "failed") return `✕ Not sent. Nothing was typed into ${name}.`;
  return `? Sent ${f.sent}, but ${f.reply ? "it hasn't moved on" : "it is still asking"}. Look before you send again.`;
}

/** What an answer is called once it went out: the option's number, else what it was. */
export function sentWords(kind, pick) {
  if (Number.isInteger(pick)) return `“${pick}”`;
  return kind === "reply" ? "your reply" : "your answers";
}

/** Beside a card's ⟲ compact, by sendCompact's result: [the line, its short form for a strip card]; undefined for one that went. */
export const COMPACT_WORDS = {
  failed: ["✕ Not sent. Nothing was typed.", "✕ not sent"],
  stuck: ["? Sent, but it hasn't started. Look before you send again.", "? check it"],
  moved: ["≠ Not sent: it had moved on.", "≠ changed"],
};
