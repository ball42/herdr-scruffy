// kit-scenes: the scene picker. Opened as a dialog overlay by herdr-signals
// (the global picker key, or the strip's ◐ button). It only draws: the scenes
// come from the shared key "kit.scenes" (herdr-signals publishes them once), and
// a pick sets "kit.sceneWant", which herdr-signals applies to the one kit layout.
// The core scenes are page 1; an overlay's extra scenes, when it adds any, are page 2.
// Dialog and display are separate copies, so only shared keys cross.
import { View, div, image } from "gpui-kit";
import { ScrollHandle, v_flex, h_flex } from "gpui-base";
import { checking, closeOverlay, nextCommand, props, setShared, shared, theme } from "herdr";
import {
  COLS, GAP, HEAD, HEADER, LABEL, PAD, ROWS, SETTING, TILE, appearanceChoices, gridHeight, nextChoice, pageStep, pickerStart, pickerStep, rotateChoices, rowOf,
  splitPages, tileInputs,
} from "./picker.js";
import { isLight, useTheme } from "./look.js";
import { DialogKeys } from "./dialog-keys.js";

// The two setting rows: the shared key a choice asks through. herdr-signals does the writing.
const WANT = { appearance: "kit.appearanceWant", rotate: "kit.rotateWant" };
const LANDS_MS = 3000; // a choice shows as selected this long before the published value decides

export default class KitScenes extends View {
  init(_props, cx) {
    this.closed = false;
    this.tabs = new DialogKeys(cx, "KitScenes", { buttons: 12, home: true });
    this.handle = this.tabs.root;
    this.handle.focus();
    // herdr-signals holds a due rotation while the picker is up.
    if (!checking()) { this.mine = props()?.overlay ?? true; setShared("kit.scenesOpen", this.mine); }
    // Built once, here: render only reads these.
    this.scenes = shared("kit.scenes") ?? [];
    const tiles = tileInputs(this.scenes);
    this.pages = splitPages(tiles);
    this.scroll = ScrollHandle.new();
    this.sent = {}; // row -> {key, at}: a choice still on its way
    this.previewed = false; // n or d was pressed, so the pictures stay on that look
    this.state = pickerStart(tiles, shared("kit.scene") ?? null, isLight(theme()?.background));
    // Scripted keys ("kit-scenes:left" ...), so a test or the deck can drive it.
    cx.spawn(async (acx) => {
      for (;;) {
        const c = await nextCommand();
        if (this.closed) return;
        this.press(c, acx);
      }
    });
  }

  /** Clears the open flag only while it is this picker's: a newer one may have set its own. */
  release() {
    if (this.mine !== undefined && shared("kit.scenesOpen") === this.mine) setShared("kit.scenesOpen", null);
  }

  async close() {
    this.closed = true;
    this.release();
    this.scroll?.release();
    this.scroll = null;
  }

  /** The tiles on the page the cursor is on. */
  get tiles() {
    return this.pages[this.state.page] ?? [];
  }

  /** Show another page (the page button, or the p, pagedown and pageup keys). */
  flip(key, cx) {
    const next = pageStep(this.state, key, this.pages);
    if (next === this.state) return;
    this.state = next;
    this.scroll?.scroll_to_item(0);
    cx.notify();
  }

  /** A setting row's choices and which is selected: one just made, until it lands or runs out. */
  setting(row) {
    const rot = shared("kit.rotate") ?? { choice: "off", minutes: 0 };
    const now = row === "appearance" ? shared("kit.appearance") ?? "system" : rot.choice;
    const sent = this.sent[row];
    const waiting = sent && sent.key !== now && Date.now() - sent.at < LANDS_MS;
    return { choices: row === "appearance" ? appearanceChoices() : rotateChoices(rot.minutes), on: waiting ? sent.key : now };
  }

  /** Asks for a setting; the picker stays open on it. */
  choose(row, key, cx) {
    this.sent[row] = { key, at: Date.now() };
    setShared(WANT[row], key);
    cx.timer.after(LANDS_MS + 100, (tcx) => { if (!this.closed) tcx.notify(); });
    cx.notify();
  }

  press(key, cx) {
    const row = key === "a" ? "appearance" : key === "r" ? "rotate" : null;
    if (row) { const s = this.setting(row); this.choose(row, nextChoice(s.choices, s.on), cx); return; }
    if (key === "n" || key === "d") this.previewed = true;
    if (["p", "pagedown", "pageup"].includes(key)) { this.flip(key, cx); return; }
    const r = pickerStep(this.state, key, this.tiles.map((t) => t.key));
    const moved = r.state.index !== this.state.index;
    this.state = r.state;
    if (moved && this.tiles.length > COLS * ROWS) this.scroll?.scroll_to_item(rowOf(r.state.index));
    if (r.pick) setShared("kit.sceneWant", r.pick);
    if (r.close) { this.closed = true; this.release(); closeOverlay(props()?.overlay); } else cx.notify();
  }

  key(e, cx) {
    const ks = e.keystroke;
    if (this.tabs.key(ks, cx)) return;
    // With Tab on a button, Enter is that button's; an arrow brings the keys back to the scenes.
    const onButton = this.handle.is_focused?.() === false;
    if (onButton && ks === "enter") return;
    if (onButton && ["left", "right", "up", "down"].includes(ks)) this.handle.focus();
    if (["left", "right", "up", "down", "enter", "escape", "n", "d", "a", "r", ...(this.pages.length > 1 ? ["p", "pagedown", "pageup"] : [])].includes(ks)) {
      this.press(ks, cx);
      cx.stop_propagation();
    }
  }

  tile(t, tl, i, size) {
    const here = i === this.state.index;
    const shown = tl.key === shared("kit.scene");
    const day = this.state.day;
    const needs = day ? tl.needs.light : tl.needs.dark;
    const glyph = tl.glyph;
    const pic = div().relative().flex_none().w(size.w).h(size.h).rounded(8).overflow_hidden()
      .border_2().border_color(here ? t.foreground : shown ? t.muted : t.border)
      .child(image(day ? tl.thumbs.light : tl.thumbs.dark).w(size.w).h(size.h))
      // A word, not a colour: a declined scene says so on its picture's corner, so "shown" and the label keep the row.
      .when(tl.status === "declined", (el) => el.child(div().id(`scene-${tl.key}-declined`).absolute().left(4).top(4).px(4).rounded(3)
        .bg(t.background).text_size(11).text_color(t.foreground).child("declined")));
    return v_flex().id(`scene-${tl.key}`).gap(6).flex_none().w(size.w).cursor_pointer()
      .on_click((_e, cx) => { this.state = { ...this.state, index: i }; this.press("enter", cx); })
      .child(pic)
      .child(h_flex().items_center().gap(6).h(LABEL - 6).text_size(13)
        .child(div().text_color(needs).child(glyph))
        .child(div().flex_1().min_w_0().truncate().text_color(here ? t.foreground : t.muted).child(tl.label))
        .when(shown, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child("shown"))));
  }

  /** A setting row: its name, its choices (Tab stops; the selected one by a ●, an outline and its name), and a note. */
  settingRow(t, row, title, note) {
    const { choices, on } = this.setting(row);
    return h_flex().id(`setting-${row}`).items_center().gap(6).h(SETTING).px(PAD).text_size(13)
      .child(div().flex_none().w(84).text_color(t.muted).child(title))
      .children(choices.map((c) => {
        const here = c.key === on;
        return this.tabs.button(div(), `${row}-${c.key}`).id(`${row}-${c.key}`).flex_none().px(8).py(2).rounded(4).cursor_pointer()
          .text_color(here ? t.foreground : t.muted).border_1().border_color(here ? t.foreground : t.border)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .role("button").accessibility_label(`${title}: ${c.label}${here ? ", selected" : ""}`).tab_index(0)
          .focus((s) => s.border_2().border_color(t.foreground))
          .on_click((_e, cx) => this.choose(row, c.key, cx))
          .child(here ? `● ${c.label}` : c.label);
      }))
      .when(Boolean(note), (el) => el.child(div().flex_1().min_w_0().truncate().pl(6).text_size(12).text_color(t.dim).child(note)));
  }

  /**
   * The page button, drawn only with a second page: it says which page this
   * is and where it goes. A Tab stop (Enter or Space count as a click), with a
   * ring that is a shape, not a colour.
   */
  pageButton(t) {
    const n = this.pages.length;
    const here = this.state.page + 1;
    const next = this.pages[(this.state.page + 1) % n] ?? [];
    const goes = next.length && next[0].status !== undefined ? "more scenes" : "core scenes";
    const word = `${goes} ${here < n ? "›" : "‹"}`;
    return h_flex().items_center().gap(8)
      .child(div().text_size(12).text_color(t.dim).child(`page ${here} of ${n}`))
      .child(this.tabs.button(div(), "scene-page").id("scene-page").px(8).py(2).rounded(4).text_size(13).cursor_pointer()
        .text_color(t.foreground).border_1().border_color(t.border)
        .hover((s) => s.bg(t.hover))
        .role("button").accessibility_label(`Scenes page ${here} of ${n}: show ${goes}`).tab_index(0)
        .focus((s) => s.border_2().border_color(t.foreground))
        .on_click((_e, cx) => this.flip("p", cx))
        .child(word));
  }

  render(cx) {
    const t = theme();
    if (!this.previewed) this.state = { ...this.state, day: isLight(t.background) };
    useTheme(t, shared("kit.scene"), shared("kit.tones"));
    const size = { w: TILE.w, h: TILE.h };
    const rows = Math.ceil(this.tiles.length / COLS);
    const grid = v_flex().id("kit-scenes-scroll").h(gridHeight(Math.min(rows, ROWS))).flex_none().gap(GAP).p(PAD)
      .overflow_y_scrollbar().when(this.scroll !== null, (el) => el.track_scroll(this.scroll));
    for (let r = 0; r < rows; r++) {
      grid.child(h_flex().gap(GAP).children(this.tiles.slice(r * COLS, r * COLS + COLS).map((tl, k) => this.tile(t, tl, r * COLS + k, size))));
    }
    const hint = `arrows move · enter picks · a appearance · r rotate · n/d preview${this.pages.length > 1 ? " · p page" : ""} · esc closes`;
    const head = h_flex().items_center().gap(6).px(PAD).pt(14).h(HEAD)
      .child(div().flex_none().text_size(20).font_semibold().text_color(t.foreground).child("Scene"))
      .child(div().flex_1().min_w_0().truncate().pl(8).text_size(12).text_color(t.dim).child(hint))
      .when(this.pages.length > 1, (el) => el.child(this.pageButton(t)));
    const kept = shared("kit.scenePin");
    const top = v_flex().flex_none().h(HEADER).child(head)
      .child(this.settingRow(t, "appearance", "Appearance", "all of Herdr").when(Boolean(kept), (el) => el.child(div().flex_none().text_size(12).text_color(t.muted).child(`this scene is kept in its ${kept} look`))))
      .child(this.settingRow(t, "rotate", "Rotate", null));
    const root = this.tabs.open(v_flex().id("kit-scenes").size_full().min_h(0).bg(t.background), (e, kcx) => this.key(e, kcx))
      .child(top)
      .child(grid);
    return this.tabs.shut(root, cx);
  }
}
