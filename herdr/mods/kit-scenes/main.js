// kit-scenes: the scene picker. Opened as a dialog overlay by herdr-signals (the global picker key, or the
// strip's ◐ button). The list is on the left, with a search box and the starred scenes first; the selected scene
// is on the right, by night and by day (preview.js). It only draws: the scenes come from the shared key
// "kit.scenes" (herdr-signals publishes them), and Use this scene sets "kit.sceneWant", which herdr-signals
// applies. Nothing else here asks for a scene: not moving, searching, starring or previewing.
// Dialog and display are separate copies, so only shared keys cross.
import { View, div, image } from "gpui-kit";
import { Input, InputState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, fonts, nextCommand, props, setShared, settings, shared, theme, themes } from "herdr";
import {
  FIND_H, GAP, HEAD_H, HINT_H, LIST_H, PANE, RIGHT, ROW_H, SETTING, SPLIT, THUMB, TITLE_H,
  appearanceChoices, favoritesOf, move, nowOn, pickFor, rotateChoices, sceneRows, spokenRow, tileInputs, toggleFavorite, typedQuery,
} from "./picker.js";
import { commandFont, flat, isLight, quietInk, useTheme } from "./look.js";
import { DialogKeys } from "./dialog-keys.js";
import { sample } from "./preview.js";

// The two setting rows: the shared key a choice asks through. herdr-signals does the writing.
const WANT = { appearance: "kit.appearanceWant", rotate: "kit.rotateWant" };
const LANDS_MS = 3000; // a choice shows as selected this long before the published value decides
const REST_MS = 200; // the keyboard stays on a scene this long before its large pictures load
const MOVES = ["up", "down", "pageup", "pagedown", "home", "end"];
const CLEAR = "#00000000";

export default class KitScenes extends View {
  init(_props, cx) {
    this.closed = false;
    this.tabs = new DialogKeys(cx, "KitScenes", { buttons: 18, home: true });
    this.handle = this.tabs.root;
    this.handle.focus();
    // herdr-signals holds a due rotation while the picker is up.
    if (!checking()) { this.mine = props()?.overlay ?? true; setShared("kit.scenesOpen", this.mine); }
    // Built once, here: render only reads these.
    this.tiles = tileInputs(shared("kit.scenes"));
    const named = new Set(this.tiles.flatMap((t) => [t.theme?.dark, t.theme?.light]));
    this.colors = new Map((themes() ?? []).filter((t) => named.has(t.name)).map((t) => [t.name, t.colors]));
    this.scroll = ScrollHandle.new();
    this.sent = {}; // row -> {key, at}: a choice still on its way
    this.previewed = false; // Night or Day was chosen, so the pictures stay on that look
    this.day = isLight(theme()?.background);
    this.query = "";
    this.typing = false; // the search box has the keyboard
    this.search = InputState.new({ placeholder: "Find a scene" });
    this.search.on("change", (_e, icx) => { this.query = this.search.value(); this.settle(icx); });
    this.search.on("focus", (_e, icx) => { this.typing = true; icx.notify(); });
    this.search.on("blur", (_e, icx) => { this.typing = false; icx.notify(); });
    this.search.on("submit", (_e, icx) => this.use(icx));
    this.at = nowOn(this.tiles.map((t) => t.key), shared("kit.scene") ?? null); // the selected scene's key
    this.large = null; // the scene whose large pictures are drawn
    this.go(this.at, cx);
    // Scripted keys ("kit-scenes:down" ...), so a test or the deck can drive it.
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
    this.search?.release();
    this.search = null;
  }

  /** Closes the dialog; the scene stays as it is. */
  leave() {
    this.closed = true;
    this.release();
    closeOverlay(props()?.overlay);
  }

  list() {
    return sceneRows(this.tiles, shared("kit.sceneFavorites"), this.query);
  }

  /** The selected scene, or null with no scenes at all. */
  get tile() {
    return this.tiles.find((t) => t.key === this.at) ?? null;
  }

  /** Selects `key`: its row is scrolled to, and its large pictures load once the keyboard rests there. */
  go(key, cx) {
    this.at = key;
    if (this.large !== key) this.large = null;
    const { rows } = this.list();
    const i = rows.findIndex((r) => r.tile?.key === key);
    // The first row brings the heading over it into view. A lower group's can't: its heading alone might be all that shows.
    if (i >= 0) this.scroll?.scroll_to_item(i === 1 ? 0 : i);
    this.due?.cancel?.();
    this.due = checking() ? null : cx.timer.after(REST_MS, (tcx) => {
      if (this.closed || this.at !== key || this.large === key) return;
      this.large = key;
      tcx.notify();
    });
    cx.notify();
  }

  /** The list changed under the cursor: a search, or a star. */
  settle(cx) {
    this.go(nowOn(this.list().keys, this.at), cx);
  }

  /** Whether the selected scene is in the list: with no match for the search there is nothing to use or star. */
  get listed() {
    return this.list().keys.includes(this.at);
  }

  star(key, cx) {
    if (!key) return;
    setShared("kit.sceneFavorites", toggleFavorite(shared("kit.sceneFavorites"), key));
    this.settle(cx);
  }

  clear(cx) {
    this.search.set_value("");
    this.query = "";
    this.search.focus();
    this.settle(cx);
  }

  /** The scene on screen is the selected one, in its own pair: there is nothing to apply. */
  get isShown() {
    return this.at === (shared("kit.scene") ?? null) && !shared("kit.scenePin");
  }

  /** Applies the selected scene and closes: Enter, and the Use this scene button. */
  use(_cx) {
    if (!this.listed) return;
    if (!this.isShown) setShared("kit.sceneWant", pickFor(this.at));
    this.leave();
  }

  look(day, cx) {
    this.day = day;
    this.previewed = true;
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

  /** Letters typed outside the search box: the list is searched, and the keyboard goes on to it, so Enter uses the match. */
  find(query, cx) {
    this.search.set_value(query);
    this.query = query;
    this.handle.focus();
    this.settle(cx);
  }

  /** One key's act; false for a key that has none. Every letter goes to the search, so no letter is a shortcut. */
  press(key, cx, char = key) {
    if (MOVES.includes(key)) this.go(move(this.list().keys, this.at, key), cx);
    else if (key === "enter") this.use(cx);
    else if (key === "escape") this.leave();
    else if (key === "/") { this.search.focus(); cx.notify(); }
    else {
      const query = typedQuery(this.query, key, char);
      if (query === null) return false;
      this.find(query, cx);
    }
    return true;
  }

  key(e, cx) {
    const ks = e.keystroke;
    if (this.tabs.key(ks, cx)) return;
    // In the search box a letter is a letter, and its Enter comes as a submit. Up and down go on to the list,
    // so a screen reader reads the rows; esc closes from anywhere.
    if (this.typing && !["up", "down", "escape"].includes(ks)) return;
    const onList = this.handle.is_focused?.() !== false;
    if (!onList && (ks === "enter" || ks === "space")) return; // the button's own
    if (!onList && MOVES.includes(ks)) this.handle.focus();
    if (this.press(ks, cx, e.key_char)) cx.stop_propagation();
  }

  /** A button of the dialog's: a Tab stop with a spoken name, and an edge that shows the keyboard. */
  button(el, id, say, act, ring = (s) => s.border_2().border_color(this.t.foreground)) {
    return this.tabs.button(el, id).id(id).flex_none().cursor_pointer()
      .role("button").accessibility_label(say).tab_index(0)
      .focus(ring)
      .on_click((_e, cx) => act(cx));
  }

  /** The search box, with a button to clear it once something is typed. */
  searchBox(t) {
    return h_flex().id("scene-find").role("search").accessibility_label("Scene search").h(FIND_H).flex_none().pl(8).pr(4).gap(6).items_center().rounded(6).cursor_text()
      .border_1().border_color(this.typing ? t.foreground : t.border)
      .on_click((_e, cx) => { this.search?.focus(); cx.notify(); })
      .child(div().flex_none().text_size(14).text_color(t.muted).child("⌕"))
      .when(this.search !== null, (el) => el.child(Input.new(this.search).flex_1().min_w(0).text_size(13).text_color(t.foreground).accessibility_label("Find a scene by name")))
      .when(this.query !== "", (el) => el.child(this.button(div(), "scene-clear", "Clear the search", (cx) => this.clear(cx))
        .px(5).rounded(4).border_1().border_color(CLEAR).text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover)).child("✕")));
  }

  row(t, { tile, fav }) {
    const here = tile.key === this.at;
    const shown = tile.key === shared("kit.scene");
    const tag = (word) => div().flex_none().text_size(11).text_color(t.muted).child(word);
    return h_flex().id(`scene-${tile.key}`).h(ROW_H).flex_none().pl(3).pr(2).gap(7).items_center().rounded(6).cursor_pointer()
      .border_1().border_color(here ? t.foreground : CLEAR)
      .hover((s) => s.bg(t.hover))
      .role("list_box_option").accessibility_label(spokenRow(tile, { fav, shown, here, day: this.day })).aria_selected(here)
      .when(here, (el) => el.aria_active_descendant())
      .on_click((_e, cx) => { this.handle.focus(); this.go(tile.key, cx); })
      .child(div().flex_none().w(THUMB.w).h(THUMB.h).rounded(4).overflow_hidden().child(image(this.day ? tile.thumbs.light : tile.thumbs.dark).w(THUMB.w).h(THUMB.h)))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(here ? t.foreground : t.muted).child(tile.label))
      .when(tile.status === "declined", (el) => el.child(tag("declined")))
      .when(shown, (el) => el.child(tag("shown")))
      // For the pointer: by keyboard it is the ★ button beside the scene's name.
      .child(div().id(`scene-star-${tile.key}`).flex_none().px(5).rounded(4).text_size(14).text_color(fav ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .role("button").accessibility_label(`Favorite: ${tile.label}${fav ? ", selected" : ""}`).aria_selected(fav)
        .on_click((_e, cx) => { cx.stop_propagation(); this.star(tile.key, cx); })
        .child(fav ? "★" : "☆"));
  }

  side(t) {
    const { rows } = this.list();
    const list = v_flex().id("scene-list").h(LIST_H).flex_none().role("list_box").accessibility_label("Scenes")
      .overflow_y_scrollbar().when(this.scroll !== null, (el) => el.track_scroll(this.scroll))
      .children(rows.map((r) => (r.head
        ? div().h(24).flex_none().pt(6).pl(3).text_size(12).text_color(t.muted).child(r.head)
        : this.row(t, r))));
    if (!rows.length) {
      const none = this.tiles.length ? `No scene matches “${this.query.trim()}”` : "No scenes yet";
      list.child(v_flex().py(24).gap(10).items_center()
        // With no row to read, this is what a screen reader reads as the list has the keyboard.
        .child(div().id("scene-none").role("status").accessibility_label(none).aria_active_descendant()
          .max_w(SPLIT.left - 20).truncate().text_size(13).text_color(t.muted).child(none))
        .when(this.tiles.length > 0, (el) => el.child(this.button(div(), "scene-show-all", "Show all scenes", (cx) => this.clear(cx))
          .px(9).py(2).rounded(5).border_1().border_color(t.border).text_size(13).text_color(t.foreground).hover((s) => s.bg(t.hover)).child("Show all scenes"))));
    }
    return v_flex().id("scene-side").w(SPLIT.left).flex_none().gap(GAP)
      .child(div().h(TITLE_H).flex_none().text_size(20).font_semibold().text_color(t.foreground).child("Scene"))
      .child(this.searchBox(t))
      .child(list);
  }

  /** The selected scene's name, its star, and what applies it or leaves. */
  head(t, tile) {
    const fav = favoritesOf(shared("kit.sceneFavorites")).includes(tile.key);
    const listed = this.listed;
    const plain = (el) => el.px(10).py(3).rounded(5).border_1().border_color(t.border).text_size(13).text_color(t.foreground).hover((s) => s.bg(t.hover));
    return h_flex().id("scene-head").h(HEAD_H).flex_none().items_center().gap(8)
      .child(div().min_w(0).truncate().text_size(16).font_semibold().text_color(t.foreground).child(`${tile.glyph} ${tile.label}`.trim()))
      .when(listed, (el) => el.child(plain(this.button(div(), "scene-favorite", `Favorite: ${tile.label}${fav ? ", selected" : ""}`, (cx) => this.star(tile.key, cx)))
        .aria_selected(fav).child(fav ? "★ Favorite" : "☆ Add to favorites")))
      .child(div().flex_1())
      .child(plain(this.button(div(), "scene-cancel", "Cancel: keep the scene as it is", () => this.leave())).child("Cancel"))
      .when(listed, (el) => el.child(this.isShown
        ? div().flex_none().px(10).text_size(13).text_color(t.muted).child("● Shown now")
        : this.button(div(), "scene-use", `Use this scene: ${tile.label}`, (cx) => this.use(cx),
          // Its edge is its own colour already, so the keyboard shows as the button turned inside out.
          (s) => s.border_2().border_color(t.foreground).bg(t.background).text_color(t.foreground)).px(12).py(3).rounded(5)
          .border_1().border_color(t.foreground).bg(t.foreground).text_size(13).font_semibold().text_color(t.background)
          .child("Use this scene")));
  }

  /** One look of the scene, large, under a button that puts the list's pictures in that look. */
  pane(t, tile, day) {
    const on = this.day === day;
    const word = day ? "☀ Day" : "☾ Night";
    const c = this.colors.get(tile.theme?.[day ? "light" : "dark"]) ?? { ...t, background: t.background.slice(0, 7) };
    return div().id(day ? "preview-day" : "preview-night").relative().flex_none().w(PANE.w).h(PANE.h).rounded(8).overflow_hidden()
      .border_1().border_color(on ? t.foreground : t.border)
      .child(sample(tile, c, day, this.large === tile.key, commandFont(settings(), fonts)))
      .child(this.button(div(), day ? "look-day" : "look-night", `${day ? "Day" : "Night"} pictures${on ? ", selected" : ""}`, (cx) => this.look(day, cx), (s) => s.border_2().border_color(c.foreground))
        .aria_selected(on).absolute().left(10).top(7).px(8).py(1).rounded(4).text_size(12).bg(c.background).text_color(c.foreground)
        .border_1().border_color(on ? c.foreground : c.background)
        .child(on ? `● ${word}` : word));
  }

  /** A setting row: its name, its choices (Tab stops; the selected one by a ●, an outline and its name), and a note. */
  settingRow(t, row, title, note) {
    const { choices, on } = this.setting(row);
    return h_flex().id(`setting-${row}`).items_center().gap(6).h(SETTING).flex_none().text_size(12.5)
      .child(div().flex_none().w(78).text_color(t.muted).child(title))
      .children(choices.map((c) => {
        const here = c.key === on;
        return this.button(div(), `${row}-${c.key}`, `${title}: ${c.label}${here ? ", selected" : ""}`, (cx) => this.choose(row, c.key, cx))
          .aria_selected(here).px(8).py(1).rounded(4).text_color(here ? t.foreground : t.muted)
          .border_1().border_color(here ? t.foreground : t.border).hover((s) => s.bg(t.hover).text_color(t.foreground))
          .child(here ? `● ${c.label}` : c.label);
      }))
      .when(Boolean(note), (el) => el.child(div().flex_1().min_w(0).truncate().pl(4).text_size(12).text_color(t.muted).child(note)));
  }

  render(cx) {
    const base = theme();
    if (!this.previewed) this.day = isLight(base.background);
    useTheme(base, shared("kit.scene"), shared("kit.tones"));
    // Quiet words that read on the dialog, plain and under the pointer.
    const t = { ...base, muted: quietInk(base, [base.background, flat(base.hover, base.background)].filter(Boolean)) };
    this.t = t;
    const tile = this.tile;
    const kept = shared("kit.scenePin");
    const right = v_flex().w(RIGHT).flex_none().gap(GAP)
      .when(Boolean(tile), (el) => el.child(this.head(t, tile)).child(this.pane(t, tile, false)).child(this.pane(t, tile, true)))
      .child(v_flex().id("scene-settings").flex_none()
        .child(this.settingRow(t, "appearance", "Appearance", kept ? `this scene is kept in its ${kept} look` : "all of Herdr"))
        .child(this.settingRow(t, "rotate", "Rotate", null))
        .child(div().h(HINT_H).pt(5).truncate().text_size(11).text_color(t.muted)
          .child("type to find · ↑↓ move · enter uses · esc cancels · tab: ☆, Night, Day and the settings")));
    const root = this.tabs.open(v_flex().id("kit-scenes").size_full().min_h(0).bg(base.background).role("dialog").accessibility_label("Scene picker"), (e, kcx) => this.key(e, kcx))
      .child(h_flex().items_start().p(SPLIT.pad).gap(SPLIT.gap).child(this.side(t)).child(right));
    return this.tabs.shut(root, cx);
  }
}
