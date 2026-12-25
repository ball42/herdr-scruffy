// The "↻ Resume" row: an agent that went without being closed, in its space's
// tray, dashed like the space it left. One press starts it again in its own
// terminal. herdr-signals' resume.js decides which there are and does the typing;
// this draws them and passes the press on. A Claude put to sleep (sleep.js) gets
// the same row as "☾ Wake", and its card the "☾ Sleep" pill that asks for it.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { setShared } from "herdr";
import { PILL_INK, pill } from "./look.js";
import { focusRing } from "./ring.js";
import { spoken, stop } from "./stops.js";
import { agoText } from "./stuck.js";

const TIP = "Starts it again in the same terminal. A long session may re-read a lot against your plan limit, so check its length first.";
const SLEEP_TIP = "Ends its session to give the memory back, and keeps its tab. ☾ Wake starts the same conversation again there.";
const WAKE_TIP = "Starts the same conversation again in this terminal. ☾ Sleep ends it again.";

/** "ended 4 min ago · 86 turns" (or "went to sleep …"), without the length when it isn't known. */
export function endedText(r, now = Date.now()) {
  const turns = typeof r.turns === "number" ? ` · ${r.turns} ${r.turns === 1 ? "turn" : "turns"}` : "";
  return `${r.asleep ? "went to sleep" : "ended"} ${agoText(r.ended, now)}${turns}`;
}

/** The row's words: "↻ Resume alpha", "☾ Wake alpha", and their pressed forms. */
export function resumeLabel(r) {
  if (r.asleep) return r.starting ? `☾ Waking ${r.name}…` : `☾ Wake ${r.name}`;
  return r.starting ? `↻ Resuming ${r.name}…` : `↻ Resume ${r.name}`;
}

/** Asks herdr-signals to put the agent of `address` to sleep; it says why when it won't. */
export function askSleep(address) {
  setShared("kit.sleepWant", { address, at: Date.now() });
}

/** The card's ☾ Sleep pill, beside its snooze buttons. */
export function sleepPill(a, t) {
  return pill(t, `rail-sleep-${a.address}`, "☾ Sleep", () => askSleep(a.address), PILL_INK).tooltip(SLEEP_TIP);
}

/** Asks herdr-signals to resume the agent of `address`, or with `leave` to drop its row. */
export function askResume(address, leave = false) {
  setShared("kit.resumeWant", { address, leave, at: Date.now() });
}

/**
 * The row's ✕, which drops the row and never resumes: a Tab stop of its own inside the row's button,
 * its focus the rail's border colour on the pill's own border, so nothing moves. Its click (Enter's too)
 * stops at the pill (look.js), so the row under it never hears it.
 */
function leaveButton(r, t) {
  const say = r.asleep ? `Forget ${r.name}: its session stays saved` : `Leave ${r.name} ended`;
  return pill(t, `resume-x-${r.address}`, "✕", () => askResume(r.address, true), PILL_INK, say)
    .tooltip(r.asleep ? "Forget it: its session stays saved" : "Leave it ended")
    .role("button").accessibility_label(say).tab_index(0)
    .focus((s) => s.border_color(t.foreground));
}

export function resumeRow(r, t) {
  const label = resumeLabel(r);
  // The dashed box sits inside the button, so the keyboard's solid ring goes around it.
  const box = v_flex().w_full().px(9).py(4).gap(1).rounded(5).border(1).border_dashed().border_color(t.muted)
    .child(h_flex().gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(label))
      .when(!r.starting, (e) => e.child(leaveButton(r, t))))
    .child(div().truncate().text_size(11).text_color(t.muted).child(endedText(r)));
  const el = focusRing(v_flex().id(`resume-${r.address}`).w_full().rounded(6), t).child(box);
  if (r.starting) return el;
  return stop(el, `resume-${r.address}`, spoken(`${label}, ${endedText(r)}`)).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(r.asleep ? WAKE_TIP : TIP)
    .on_click(() => askResume(r.address));
}
