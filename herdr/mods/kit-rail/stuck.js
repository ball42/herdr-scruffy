// The card of an agent that stopped without finishing (the model's `stopped`,
// docs/addons.md): its turn ended, whoever runs it expected more, and nothing
// is left running that would wake it. It asks for you like a blocked one, with
// its own mark, its last words, a reply box, Open and Leave it.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { ORANGE, pill } from "./look.js";
import { piece } from "./ladder.js";
import { stop } from "./stops.js";

const WORDS_MAX = 180;

/** "just now", "6 min ago", "1 h 5 min ago". */
export function agoText(at, now = Date.now()) {
  const m = Math.max(0, Math.floor((now - at) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""} ago`;
}

/** The card's line under the name. */
export function stoppedText(stopped, now = Date.now()) {
  return `stopped without finishing, ${agoText(stopped.since, now)}`;
}

/** Its last words in quotes, cut to what a card has room for, or null. */
export function quoted(words) {
  const cps = Array.from(String(words ?? "").trim());
  if (!cps.length) return null;
  return `“${cps.length > WORDS_MAX ? `${cps.slice(0, WORDS_MAX - 1).join("").trimEnd()}…` : cps.join("")}”`;
}

/** The mark beside its name. */
export function stoppedMark() {
  return div().flex_none().text_size(12).font_semibold().text_color(ORANGE).child("■");
}

/** The line that says it stopped, on the card and the open card. */
export function stoppedLine(a, t) {
  return div().text_size(11).font_medium().text_color(t.muted).child(stoppedText(a.stopped));
}

/** Open and Leave it. `leave` puts the agent away until its next turn. */
export function stoppedPills(a, t, { open, leave }) {
  return [
    pill(t, `stuck-open-${a.address}`, "Open", open, null, "Open the terminal"),
    pill(t, `stuck-leave-${a.address}`, "Leave it", leave).tooltip("Puts it away until it speaks again"),
  ];
}

/**
 * The closed card's rows under its name: that it stopped, its last words, a
 * box that opens the card to type in (`reply` null leaves it out: another
 * machine's agent, or a card that doesn't open), and the two buttons.
 * `short` (the spotlight's strip) keeps the words to one line; their tooltip has them all.
 */
export function stoppedRows(a, t, { reply, open, leave, short = false }) {
  const words = quoted(a.stopped.words);
  return [
    piece("stuck-line", () => stoppedLine(a, t)),
    words && piece("stuck-words", () => div().id(`stuck-words-${a.address}`).text_size(12).text_color(t.foreground).when(short, (el) => el.truncate()).tooltip(a.stopped.words).child(words)),
    reply && piece("stuck-reply", () => stop(div().id(`stuck-reply-${a.address}`), `stuck-reply-${a.address}`, `Reply to ${a.name}`).focus((s) => s.border_color(t.foreground))
      .w_full().mt(3).px(8).py(5).rounded(6).border(1).border_color(t.border).bg(t.background)
      .truncate().text_size(12).text_color(t.muted).cursor_text()      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); reply(cx); })
      .child(`Reply to ${a.name}…`)),
    piece("stuck-acts", () => h_flex().gap(5).items_center().pt(3).children(stoppedPills(a, t, { open, leave }))),
  ].filter(Boolean);
}
