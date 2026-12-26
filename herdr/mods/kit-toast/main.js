// How notifications look: Herdr's own and every notify({ title, body, level, icon, action }). Click to
// run its action (e.g. go to the agent) and dismiss it. The layout's root "toast" names this mod; until a
// restart has loaded it, and with another name there, Herdr shows its own or that one.
//
// kit-toast: derived from Herdr's shipped `toast` mod (Herdr 0.1.21), which is under the Apache License 2.0
// (LICENSE beside this file). herdr-scruffy changed one thing: while share mode is on, real names stay out of
// it (toast.js).

import { View, div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, panes, run, shared, theme } from "herdr";
import { TOASTS_SAID } from "./look.js";
import { loginOf, maskToast } from "./toast.js";

const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };

export default class Toast extends View {
  render(cx) {
    const t = theme();
    const share = shared("kit.share") === true;
    const real = props() ?? {};
    // Only the words and the icon change: the click, the level and the size are the real one's.
    const p = share ? { ...real, ...maskToast(real, { model: shared("herdr-kit"), panes: panes(), said: shared(TOASTS_SAID) }) } : real;
    const login = loginOf(real);
    const command = login?.command ?? null;
    const shownCommand = share ? "command hidden" : command;
    const text = (value) => p.fitHeight
      ? div().child(value)
      : div().truncate().child(typeof value === "string" ? value.split("\n", 1)[0] : value);
    return h_flex()
      .id("toast")
      .when(p.fitHeight, (el) => el.w_full().min_h(70).flex_none().py(12))
      .when(!p.fitHeight, (el) => el.size_full())
      .px(18)
      .gap(12)
      .items_center()
      .bg(t.popover)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(p.icon ? image(p.icon).w(18).h(18).flex_none() : div().size(8).rounded(4).flex_none().bg(t[DOT[p.level] ?? "accent"]))
      .child(
        v_flex()
          .flex_1()
          .overflow_hidden()
          .child(text(login ? (share ? "Another computer needs a login" : `${login.machine} needs a login: run`) : p.title ?? "").font_semibold().text_size(13).text_color(t.foreground))
          .when(!login && Boolean(p.body), (el) => el.child(text(p.body).text_size(12).text_color(t.muted)))
          .when(Boolean(login), (el) => el.child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().tooltip(shownCommand).text_size(12).text_color(t.muted).child(shownCommand))
            .child(div().id("toast-login-copy").flex_none().px(6).py(3).rounded(4).bg(t.raised)
              .text_size(12).text_color(t.foreground).cursor_pointer().hover(s => s.bg(t.hover))
              .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(command); this.copied = true; cx.notify(); })
              .child(this.copied ? "Copied" : "Copy")))),
      );
  }
}
