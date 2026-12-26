// Draws the ⋯ menu (menu.js) in its popup: a second copy of this mod, opened with {menu, pane, terminal}. Arrows and
// Tab move, enter picks; esc or a click elsewhere closes it.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, props } from "herdr";
import { DialogKeys } from "./dialog-keys.js";
import { MENU } from "./menu.js";

export class HeaderMenu {
  constructor(cx) {
    this.keys = new DialogKeys(cx, "KitPaneMenu", { buttons: 10 });
    this.keys.root.focus();
    this.shut = false;
  }

  close() {
    if (this.shut) return;
    this.shut = true;
    closeOverlay(props()?.overlay);
  }

  key(e, cx) {
    const ks = e.keystroke;
    if (ks === "escape") { this.close(); cx.stop_propagation(); } else this.keys.key({ down: "tab", up: "shift-tab" }[ks] ?? ks, cx);
  }

  /** `act(id)` does what a row says, after the menu has closed: some of them take this pane away. */
  draw(t, cx, groups, name, act) {
    // A row that is off says why, and is neither a button nor a Tab stop.
    const off = (it) => h_flex().id(`kpm-${it.id}`).h(MENU.ROW).px(8).gap(9).items_center().text_color(t.muted)
      .child(div().w(18).flex_none().text_size(12).child(it.glyph)).child(div().flex_1().min_w(0).truncate().child(it.label));
    const row = (it) => it.off ? off(it) : this.keys.button(h_flex().id(`kpm-${it.id}`), it.id)
      .role("menu_item").accessibility_label(it.label).tab_index(0)
      .h(MENU.ROW).px(8).gap(9).rounded(6).border(1).border_color("#00000000").items_center().cursor_pointer()
      .text_color(t.foreground).hover((s) => s.bg(t.hover)).focus((s) => s.bg(t.hover).border_color(t.foreground))
      .on_click((_e, _cx) => { if (this.shut) return; this.close(); act(it.id); })
      .child(it.icon ? div().w(18).flex_none().child(svg(`mods/pane/${it.icon}.svg`).size(14).text_color(t.foreground))
        : div().w(18).flex_none().text_size(12).child(it.glyph))
      .child(div().flex_1().min_w(0).truncate().child(it.label))
      .when(Boolean(it.hint), (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(it.hint)));
    const line = () => div().mx(6).my((MENU.LINE - 1) / 2).h(1).flex_none().bg(t.border);
    const root = this.keys.open(v_flex().id("kit-pane-menu").relative().size_full().p(MENU.PAD).bg(t.popover ?? t.background).text_size(12.5)
      .role("menu").accessibility_label(`Actions for ${name}`), (e, kcx) => this.key(e, kcx))
      // A click elsewhere closes the menu and nothing more: this hears it before what is under the pointer does.
      .on_mouse_down_out((_e, mcx) => { mcx.stop_propagation(); this.close(); });
    groups.forEach((g, i) => { if (i) root.child(line()); root.children(g.map(row)); });
    return this.keys.shut(root, cx);
  }
}
