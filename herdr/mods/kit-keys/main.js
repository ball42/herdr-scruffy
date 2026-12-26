// kit-keys: the key sheet. Opened as a dialog overlay by herdr-signals (the
// keys command, cmd-.). It reads Herdr's keys() live, so an overlay's bindings
// show too (keys.json only for the arguments keys() leaves out), and sorts them (keys.js) into the kit's, the rail's and Herdr's own
// groups, each key a macOS keycap. Type to filter; arrows and page keys scroll;
// esc or cmd-. closes.
import { View, div } from "gpui-kit";
import { ScrollHandle, v_flex, h_flex } from "gpui-base";
import { appHome, checking, closeOverlay, keys, nextCommand, props, readTextFile, setShared, shared, theme } from "herdr";
import { useTheme } from "./look.js";
import { DialogKeys } from "./dialog-keys.js";
import { HEADER, HEAD_H, LIST_H, PAD, ROW_H, buildSheet, flatten, heightsOf, keysStart, keysStep, namedArgs } from "./keys.js";
import { scrollRow } from "./scroll-row.js";

export default class KitKeys extends View {
  init(_props, cx) {
    // render() tracks this handle, so it exists under the check too.
    this.tabs = new DialogKeys(cx, "KitKeys", { home: true });
    this.handle = this.tabs.root;
    // `herdr-app check` runs init() for real: do nothing that reaches outside.
    if (checking()) { this.closed = true; this.state = keysStart(); return; }
    this.closed = false;
    this.handle.focus();
    this.state = keysStart();
    this.scroll = ScrollHandle.new();
    this.scrolled = null; // the last scroll key's answer, and where the list was then
    readTextFile(`${appHome()}/keys.json`).then((text) => { this.named = namedArgs(text); if (!this.closed) cx.notify(); }).catch(() => {});
    // herdr-signals reads this to make a second cmd-. close the sheet.
    this.mine = props()?.overlay ?? true;
    setShared("kit.keysOpen", this.mine);
    // Scripted keys ("kit-keys:down" ...), so a test or the deck can drive it.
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
    this.release();
    this.scroll?.release();
    this.scroll = null;
  }

  items() {
    return flatten(buildSheet(keys(), this.state.query, shared("kit.share") === true, this.named));
  }

  /** Clears the open flag only while it is this sheet's: a newer sheet may have set its own. */
  release() {
    if (this.mine !== undefined && shared("kit.keysOpen") === this.mine) setShared("kit.keysOpen", null);
  }

  shut() {
    this.closed = true;
    this.release();
    closeOverlay(props()?.overlay);
  }

  press(ev, cx) {
    const r = keysStep(this.state, ev);
    if (!r.handled) return false;
    const typed = r.state.query !== this.state.query;
    this.state = r.state;
    if (typed) { this.scrolled = null; this.scroll?.scroll_to_item(0); }
    if (r.scroll) this.move(r.scroll);
    if (r.close) this.shut(); else cx.notify();
    return true;
  }

  /** Scrolls the list for an arrow, page, home or end key. */
  move(way) {
    if (!this.scroll) return;
    const offset = this.scroll.offset().y;
    const row = scrollRow(way, heightsOf(this.items()), { offset, viewport: this.scroll.viewport_size().height, content: this.scroll.content_size().height }, this.scrolled);
    if (row === null) return;
    this.scrolled = { row, offset };
    this.scroll.scroll_to_item(row);
  }

  key(e, cx) {
    if (this.tabs.key(e.keystroke, cx)) return;
    if (this.press(e, cx)) cx.stop_propagation();
  }

  /** One keycap: a small raised key with a heavier bottom edge. */
  cap(t, text, i) {
    return div().id(`cap-${i}-${text}`).flex_none().h(22).min_w(22).px(6).flex().items_center().justify_center()
      .rounded(5).bg(t.raised).border_1().border_color(t.border).border_b(2)
      .text_size(12).font_semibold().text_color(t.foreground).child(text);
  }

  /** The chords of a row: each a few keycaps, a dim "or" between alternatives. */
  chords(t, caps, n) {
    const out = h_flex().flex_none().items_center().gap(8);
    caps.forEach((chord, ci) => {
      if (ci > 0) out.child(div().text_size(11).text_color(t.dim).child("or"));
      out.child(h_flex().items_center().gap(3).children(chord.map((c, i) => this.cap(t, c, `${n}-${ci}-${i}`))));
    });
    return out;
  }

  item(t, it, n) {
    if (it.kind === "head") {
      return h_flex().id(`keys-head-${n}`).flex_none().h(HEAD_H).px(10).pt(10).items_center().gap(8)
        .child(div().text_size(11.5).font_semibold().text_color(t.accent).child(it.title.toUpperCase()))
        .child(div().flex_1().h(1).bg(t.border));
    }
    return h_flex().id(`keys-row-${n}`).flex_none().h(ROW_H).px(10).items_center().gap(12).rounded(6)
      .hover((s) => s.bg(t.hover))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(it.label))
      .when(Boolean(it.scope), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(it.scope)))
      .child(this.chords(t, it.caps, n));
  }

  render(cx) {
    const t = theme();
    useTheme(t, shared("kit.scene"), shared("kit.tones"));
    const items = checking() ? [] : this.items();
    const list = v_flex().id("kit-keys-scroll").h(LIST_H).flex_none().px(PAD)
      .overflow_y_scrollbar().when(this.scroll != null, (el) => el.track_scroll(this.scroll));
    items.forEach((it, n) => list.child(this.item(t, it, n)));
    if (!items.length) list.child(div().text_size(13).text_color(t.dim).px(10).py(8).child("no key matches"));
    const head = v_flex().flex_none().h(HEADER).px(PAD + 10).pt(12).gap(6)
      .child(h_flex().items_center().gap(6)
        .child(div().flex_1().text_size(20).font_semibold().text_color(t.foreground).child("Keys"))
        .child(div().text_size(12).text_color(t.dim).child("type to filter · arrows scroll · esc or ⌘. closes"))
        .child(div().id("keys-close").px(8).py(2).rounded(4).text_size(12).cursor_pointer()
          .text_color(t.foreground).border_1().border_color(t.border)
          .hover((s) => s.bg(t.hover))
          .role("button").accessibility_label("Close the key sheet").tab_index(0)
          .focus((s) => s.border_2().border_color(t.foreground))
          .on_click(() => this.shut())
          .child("esc")))
      .child(div().id("keys-query").text_size(14).text_color(this.state.query ? t.foreground : t.dim).child(this.state.query ? `${this.state.query}▏` : "start typing a key or an action…"));
    const root = this.tabs.open(v_flex().id("kit-keys").size_full().min_h(0).bg(t.background), (e, kcx) => this.key(e, kcx))
      .child(head)
      .child(list);
    return this.tabs.shut(root, cx);
  }
}
