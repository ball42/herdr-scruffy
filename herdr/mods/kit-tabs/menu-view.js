// The list of tabs out of view, a popup that is a copy of this mod with {hidden: [tab ids]}. Arrows and Tab move, enter
// goes to the tab; esc or a click elsewhere closes it. Herdr's `sheet-tabs` has one like it.
import { div, image, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { closeOverlay, props, run, setShared } from "herdr";
import { DialogKeys } from "./dialog-keys.js";
import { mark, snoozeGlyph } from "./look.js";

const ROW = 30;
const PAD = 5;
const MOST = 10; // rows on screen; more scroll

/** What openOverlay takes to list the tabs `ids`. */
export const listSpec = (ids) => ({ mod: "kit-tabs", kind: "popup", width: 270, height: 2 * PAD + ROW * Math.min(ids.length, MOST), props: { hidden: ids } });

export class HiddenTabs {
  constructor(cx) {
    this.keys = new DialogKeys(cx, "KitTabsHidden", { buttons: 40 });
    this.scroll = ScrollHandle.new();
    this.keys.root.focus();
    this.shut = false;
  }

  close() {
    if (this.shut) return;
    this.shut = true;
    closeOverlay(props()?.overlay);
  }

  pick(id) {
    if (this.shut) return;
    this.close();
    run("tab.select", { id });
    // The tab you are on can be out of view too, and selecting it changes nothing: this asks the bar to show it.
    setShared("kit.tabShow", { id, at: Date.now() });
  }

  key(e, cx) {
    const ks = e.keystroke;
    if (ks === "escape") { this.close(); cx.stop_propagation(); return; }
    if (!this.keys.key({ down: "tab", up: "shift-tab" }[ks] ?? ks, cx)) return;
    const at = this.ids.findIndex((id) => this.keys.lent.get(id)?.is_focused?.());
    if (at >= 0) this.scroll.scroll_to_item(at);
  }

  /** `tabs`: [{id, look}] in the bar's order, `look` from tab-state.js. */
  draw(t, cx, tabs) {
    this.ids = tabs.map((x) => x.id);
    const glyph = (s) => (s.away ? div().text_size(11).text_color(t.foreground).child("⊘")
      : s.kind ? (s.asleep ? snoozeGlyph(t.foreground) : mark(s.kind, s.pulse))
      : s.working ? svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900) : null);
    const row = ({ id, look: s }) => {
      const state = s.kind && s.asleep ? "snoozed" : s.words[0];
      const sign = glyph(s);
      return this.keys.button(h_flex().id(`hidden-tab-${id}`), id)
        .role("menu_item").accessibility_label([s.name, ...s.words].join(", ")).tab_index(0)
        .h(ROW).flex_none().px(8).gap(9).rounded(6).border(1).border_color("#00000000").items_center().cursor_pointer()
        .text_color(t.foreground).hover((x) => x.bg(t.hover)).focus((x) => x.bg(t.hover).border_color(t.foreground))
        .on_click(() => this.pick(id))
        .child(div().size(14).flex_none().when(Boolean(s.program?.icon), (el) => el.child(s.program.tint ? svg(s.program.icon).size(14).text_color(t.foreground) : image(s.program.icon).size(14))))
        .child(div().flex_1().min_w(0).truncate().child(s.name))
        .when(sign !== null, (el) => el.child(h_flex().flex_none().gap(5).items_center().child(sign).child(div().text_size(11.5).child(state))));
    };
    const root = this.keys.open(v_flex().id("kit-hidden-tabs").relative().size_full().p(PAD).bg(t.popover ?? t.background).text_size(12.5)
      .role("menu").accessibility_label("Tabs out of view"), (e, kcx) => this.key(e, kcx))
      .on_mouse_down_out((_e, mcx) => { mcx.stop_propagation(); this.close(); });
    root.child(v_flex().id("hidden-tabs").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).children(tabs.map(row)));
    if (!tabs.length) {
      const gone = "These tabs are gone.";
      root.child(div().id("hidden-tabs-none").role("status").accessibility_label(gone).px(8).text_color(t.foreground).child(gone));
    }
    return this.keys.shut(root, cx);
  }
}
