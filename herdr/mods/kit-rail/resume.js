// The "↻ Resume" row: an agent that went without being closed, in its space's
// tray, dashed like the space it left. One press starts it again in its own
// terminal. herdr-signals' resume.js decides which there are and does the typing;
// this draws them and passes the press on.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { setShared } from "herdr";
import { pill } from "./look.js";
import { focusRing } from "./ring.js";
import { agoText } from "./stuck.js";

const TIP = "Starts it again in the same terminal. A long session may re-read a lot against your plan limit, so check its length first.";

/** "ended 4 min ago · 86 turns", without the length when it isn't known. */
export function endedText(r, now = Date.now()) {
  const turns = typeof r.turns === "number" ? ` · ${r.turns} ${r.turns === 1 ? "turn" : "turns"}` : "";
  return `ended ${agoText(r.ended, now)}${turns}`;
}

/** Asks herdr-signals to resume the agent of `address`, or with `leave` to drop its row. */
export function askResume(address, leave = false) {
  setShared("kit.resumeWant", { address, leave, at: Date.now() });
}

export function resumeRow(r, t) {
  const label = r.starting ? `↻ Resuming ${r.name}…` : `↻ Resume ${r.name}`;
  // The dashed box sits inside the button, so the keyboard's solid ring goes around it.
  const box = v_flex().w_full().px(9).py(4).gap(1).rounded(5).border(1).border_dashed().border_color(t.muted)
    .child(h_flex().gap(6).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(label))
      .when(!r.starting, (e) => e.child(pill(t, `resume-x-${r.address}`, "✕", () => askResume(r.address, true), t.muted).tooltip("Leave it ended"))))
    .child(div().truncate().text_size(11).text_color(t.muted).child(endedText(r)));
  const el = focusRing(v_flex().id(`resume-${r.address}`).w_full().rounded(6), t).child(box);
  if (r.starting) return el;
  return el.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(TIP)
    .role("button").accessibility_label(`${label}, ${endedText(r)}`).tab_index(0)
    .on_click(() => askResume(r.address));
}
