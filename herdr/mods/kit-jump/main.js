// kit-jump: type a Claude's name to go to it. Opened as a dialog overlay by
// herdr-signals (the jump key). It reads the model herdr-signals publishes
// ("herdr-kit") once when it opens, filters it as you type (jump.js) and, on
// Enter, focuses that Claude the way the rail's card click does: a spotlight in
// the grid, else Herdr's own focus.
import { View, div } from "gpui-kit";
import { ScrollHandle, v_flex, h_flex } from "gpui-base";
import { closeOverlay, nextCommand, props, run, setShared, shared, theme } from "herdr";
import { BLUE, ORANGE, cardClick, maskModel, useTheme } from "./look.js";
import { HEADER, PAD, ROWS, ROW_H, STATES, jumpFilter, jumpRows, jumpStart, jumpStep } from "./jump.js";

/** Goes to the Claude at `address`: a spotlight in the grid when it is in the shown space, else Herdr's focus (which switches spaces). Never opens the grid. */
function go(address) {
  const row = (shared("herdr-kit")?.agents ?? []).find((a) => a.address === address);
  const g = { ...(shared("kit.grid") ?? {}), view: shared("kit.view") };
  if (g.view !== "grid") { run("agent.focus", { terminal: address }); return; }
  const act = cardClick(address, row?.space, g);
  if (act.spotlight) setShared("kit.spotlight", act.spotlight);
  else run("agent.focus", { terminal: address });
}

export default class KitJump extends View {
  init(_props, cx) {
    this.closed = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    // Built once, here: render only reads these. While sharing the rows carry placeholders
    // (look.js maskModel), so typing matches "Agent 2" and "space B", never a real name. "Claude 2", the older placeholder, still finds it.
    const share = shared("kit.share") === true;
    this.rows = jumpRows(maskModel(shared("herdr-kit"), share)?.agents, share);
    this.state = jumpStart();
    this.scroll = ScrollHandle.new();
    // Scripted keys ("kit-jump:down" ...), so a test or the deck can drive it.
    cx.spawn(async (acx) => {
      for (;;) {
        const c = await nextCommand();
        if (this.closed) return;
        this.press({ keystroke: c }, acx);
      }
    });
  }

  async close() {
    this.closed = true;
    this.scroll?.release();
    this.scroll = null;
  }

  press(ev, cx) {
    const r = jumpStep(this.state, ev, this.rows);
    if (!r.handled) return false;
    const moved = r.state.index !== this.state.index;
    this.state = r.state;
    if (moved) this.scroll?.scroll_to_item(r.state.index);
    if (r.pick) go(r.pick);
    if (r.close) { this.closed = true; closeOverlay(props()?.overlay); } else cx.notify();
    return true;
  }

  key(e, cx) {
    if (this.press(e, cx)) cx.stop_propagation();
  }

  /** One row: the state's glyph and word (never colour alone), the name, then the space. */
  row(t, a, i) {
    const here = i === this.state.index;
    const tone = a.state === "blocked" ? ORANGE : a.state === "done" ? BLUE : a.state === "working" ? t.working : t.dim;
    const s = STATES[a.state];
    return h_flex().id(`jump-${a.address}`).items_center().gap(10).flex_none().h(ROW_H).px(10).rounded(6).cursor_pointer()
      .bg(here ? t.hover : t.background)
      .on_click((_e, cx) => { this.state = { ...this.state, index: i }; this.press({ keystroke: "enter" }, cx); })
      .child(h_flex().flex_none().w(76).gap(5).items_center().text_size(12).text_color(tone)
        .child(div().flex_none().font_semibold().child(s.glyph))
        .child(div().child(s.word)))
      .child(div().flex_1().min_w(0).truncate().text_size(14).text_color(here ? t.foreground : t.muted).child(a.name))
      .child(div().flex_none().max_w(180).truncate().text_size(12).text_color(t.dim).child(a.space));
  }

  render(cx) {
    const t = theme();
    useTheme(t, shared("kit.scene"), shared("kit.tones"));
    const shown = jumpFilter(this.rows, this.state.query);
    const list = v_flex().id("kit-jump-scroll").h(ROWS * ROW_H + 2 * PAD).flex_none().p(PAD)
      .overflow_y_scrollbar().when(this.scroll !== null, (el) => el.track_scroll(this.scroll));
    for (let i = 0; i < shown.length; i++) list.child(this.row(t, shown[i], i));
    if (!shown.length) list.child(div().text_size(13).text_color(t.dim).px(10).py(8).child(this.rows.length ? "no agent matches" : "no agents yet"));
    const head = v_flex().flex_none().h(HEADER).px(PAD + 10).pt(12).gap(4)
      .child(h_flex().items_center().gap(6)
        .child(div().flex_1().text_size(20).font_semibold().text_color(t.foreground).child("Jump to"))
        .child(div().text_size(12).text_color(t.dim).child("type to filter · arrows move · enter goes · esc closes")))
      .child(div().id("jump-query").text_size(14).text_color(this.state.query ? t.foreground : t.dim).child(this.state.query ? `${this.state.query}▏` : "start typing a name…"));
    return v_flex().id("kit-jump").size_full().min_h(0).bg(t.background)
      .track_focus(this.handle).on_key_down((e, kcx) => this.key(e, kcx))
      .child(head)
      .child(list);
  }
}
