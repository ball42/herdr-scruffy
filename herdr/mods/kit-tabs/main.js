// The focus view's tab strip (based on Herdr's shipped "tabs" mod). Tabs show
// herdr-kit names; a tab whose Claude needs you gets an orange outline and
// twin suns (flaring once), a done tab a blue outline and a check. A block with
// {status: true} is the status bar at the bottom left instead (status.js), and a
// popup with {hidden: [...]} the list of tabs out of view (menu-view.js). This
// file, status.js, drag.js, join.js, overflow.js, menu-view.js and sidebar.js derive from Herdr's
// mods, under the Apache License 2.0 (LICENSE beside this file).
import { View, div, svg, image } from "gpui-kit";
import { ScrollHandle, h_flex } from "gpui-base";
import { barTheme, tintOf } from "./bars.js";
import { BLUE, Flares, ORANGE, maskModel, sayToast, shareMenu, useTheme, mark, snoozeGlyph } from "./look.js";
import { dragged, dropAt } from "./drag.js";
import { JOINED_PX, isOneSheet, joinMark, joinTheme } from "./join.js";
import { HiddenTabs, listSpec } from "./menu-view.js";
import { NONE, countWords, hiddenTabs, needsWords } from "./overflow.js";
import { changeMode, showSidebar, sidebarGone, sidebarMode } from "./sidebar.js";
import { tabReader } from "./tab-state.js";
import { statusBar } from "./status.js";
import { spaces, notify as post, panes, props, run, openOverlay, setShared, theme, window, shared, layout, settings } from "herdr";

// Gives a button its role and its spoken name, with its state in words.
const spokenButton = (el, say) => el.role("button").accessibility_label(say);
const TAB_GAP = 3;
// With less room than this for the tabs, a count keeps its needs-you glyph and leaves the words to its tooltip.
const ROOM_FOR_WORDS = 320;

/** Every notification goes through here, so kit-toast can show the kit's own words while sharing. */
const notify = (n) => sayToast(n, { shared, setShared, notify: post });

const PANELS = { files: "Files", changes: "Changes" };
/** Files and Changes are Herdr's own and list real names, so they are closed while sharing: this says so. */
const heldPanel = (id) => ({ title: `The ${PANELS[id] ?? "side"} panel is closed while you share`, body: "It shows real names, so it waits until you stop sharing.", level: "info" });

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export default class Tabs extends View {
  init(_props, cx) {
    if (props()?.hidden) { this.menu = new HiddenTabs(cx); return; }
    this.scroll = ScrollHandle.new();
    this.widths = new Map(); // tab id -> px
    this.room = null; // px for the tabs and their counts
    this.off = NONE; // the ids out of view each side
    this.shown = []; // the ids drawn, in order
    this.told = shared("kit.tabShow")?.at ?? null;
    this.pressed = null; // the id of the tab the pointer went down on
    this.from = null; // where it went down, in the window
    this.dragging = false; // it has moved since, further than a click does
    this.over = null; // the id of the tab a dragged one would land by
    this.flares = new Flares();
    this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    this.held = false; // sharing holds the side panel closed
    this.closing = false; // it was asked to close since it was last seen open
    this.stuck = false; // it didn't, and a note said so
  }

  /**
   * While sharing the side panel is closed, once each time it is seen open, whoever opened it, with a note that says
   * why. What each space had open is kept, and comes back when sharing ends. True while sharing.
   */
  holdPanel(share, space, panel, body, cx) {
    if (!share) {
      // As if the space had just been switched to: syncPanel opens what it had.
      if (this.held) { this.held = false; this.closing = false; this.stuck = false; this.space = null; this.pending = null; }
      return false;
    }
    const open = panel && !panel.hidden ? body?.active ?? null : null;
    if (!this.held) {
      this.held = true;
      if (open && space) { this.panels[space.id] = open; localStorage.setItem("panels", JSON.stringify(this.panels)); }
    }
    if (!panel || panel.hidden) this.closing = false;
    else if (!this.closing) {
      this.closing = true;
      try {
        run("layout.hide", { id: "panel" });
        cx.timer.after(0, () => notify(heldPanel(open)));
      } catch (e) {
        this.closing = false; // the next draw tries again
        if (this.stuck) return true;
        this.stuck = true;
        console.log(`kit-tabs: the side panel didn't close (${e})`);
        cx.timer.after(0, () => notify({ title: `The ${PANELS[open] ?? "side"} panel didn't close`, body: "It still shows real names. Close it by hand while you share.", level: "warning" }));
      }
    }
    return true;
  }

  // The side panel is remembered per space: switching shows that space's choice
  // (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  /** What is out of view settles only after the layout, so this looks shortly after anything moved. */
  measure(cx) {
    if (this.measuring || !this.shown.length) return;
    this.measuring = cx.timer.after(30, (acx) => {
      this.measuring = null;
      const next = hiddenTabs({ ids: this.shown, widths: this.widths, gap: TAB_GAP, offset: this.scroll.offset().x, view: this.scroll.viewport_size().width, room: this.room });
      if (next === null || JSON.stringify(next) === JSON.stringify(this.off)) return;
      this.off = next;
      acx.notify();
    });
  }

  /** Brings the tab you are on into view when it or its place changes, and any tab the list of hidden ones asks for. */
  follow(shown) {
    const at = shown.findIndex((c) => c.active);
    const on = at < 0 ? null : `${shown[at].id} ${at}`;
    if (on !== this.on) {
      this.on = on;
      if (at >= 0) this.scroll.scroll_to_item(at);
    }
    const ask = shared("kit.tabShow");
    if (!ask || ask.at === this.told) return;
    this.told = ask.at;
    const want = shown.findIndex((c) => c.id === ask.id);
    if (want >= 0) this.scroll.scroll_to_item(want);
  }

  /**
   * The tab `id` was laid out `width` px wide, or with no id the room for the tabs changed, as when a count comes. The
   * tab you are on stays in view if that pushed it out; one you scrolled away from stays away.
   */
  sized(cx, id = null, width = 0) {
    if (id !== null) this.widths.set(id, width / (settings().zoom || 1));
    const tabs = spaces().find((p) => p.active)?.tabs ?? [];
    const at = tabs.findIndex((c) => c.active);
    const seen = at >= 0 && ![...this.off.left, ...this.off.right].includes(tabs[at].id);
    if (seen && tabs.findIndex((c) => c.id === id) <= at) this.scroll.scroll_to_item(at);
    this.measure(cx);
  }

  /** Where a drag is now, on every move of the pointer in the window. `e` is against the tabs' own box. */
  drag(e, cx) {
    if (this.pressed === null) return;
    if (e.pressed_button !== "left") { this.endDrag(cx); return; } // let go outside the window
    if (!this.dragging && !dragged(this.from ?? e.position, e.position)) return;
    const zoom = settings().zoom || 1;
    const over = dropAt({
      ids: this.shown, widths: this.widths, gap: TAB_GAP, offset: this.scroll.offset().x, view: this.scroll.viewport_size().width,
      height: e.bounds.height / zoom, x: e.local_position.x / zoom, y: e.local_position.y / zoom,
    });
    if (this.dragging && over === this.over) return;
    this.dragging = true;
    this.over = over;
    cx.notify();
  }

  endDrag(cx) {
    this.pressed = this.from = this.over = null;
    if (this.dragging) cx.notify();
    this.dragging = false;
  }

  /** The button came up: a dragged tab lands where the mark was, or nowhere. The window or the tab may hear of it first. */
  drop(cx, id = this.over) {
    const { pressed } = this;
    this.endDrag(cx);
    const tabs = spaces().find((p) => p.active)?.tabs ?? [];
    const at = tabs.findIndex((c) => c.id === id);
    // Pressed is null when the press never came: it closed a menu, or the view had just changed.
    if (pressed !== null && pressed !== id && at >= 0 && tabs.some((c) => c.id === pressed)) run("tab.move", { id: pressed, index: at + 1 });
  }

  render(cx) {
    if (props()?.status) return statusBar(shared("kit.share") === true);
    const root = layout();
    const plain = theme();
    useTheme(plain, shared("kit.scene"), shared("kit.tones"));
    const t = barTheme(plain, tintOf(root, "tabs")); // words that read on the bar's glass
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    const share = shared("kit.share") === true;
    const model = maskModel(shared("herdr-kit"), share);
    const kitTabs = model?.tabs ?? {};
    const looks = shown.map(tabReader(model, panes(), share));
    if (this.menu) return this.menu.draw(plain, cx, shown.map((c, i) => ({ id: c.id, look: looks[i] })).filter(c => props().hidden.includes(c.id)));
    this.flares.update(shown.map((c, i) => ({ key: c.id, kind: kitTabs[c.id]?.kind ?? null, since: kitTabs[c.id]?.since ?? null, pulse: kitTabs[c.id]?.pulse ?? false, snoozed: looks[i].asleep })), cx);
    this.follow(shown);
    this.shown = shown.map(c => c.id);
    for (const id of this.widths.keys()) if (!this.shown.includes(id)) this.widths.delete(id);
    const stop = (_e, cx) => cx.stop_propagation();
    const fromAt = this.dragging ? shown.findIndex(c => c.id === this.pressed) : -1;
    const button = (id, say, label, action) => spokenButton(div().id(id), say).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    const sheet = isOneSheet(root); // Settings, Look, Panes: the tab you are on joins its pane
    const joinT = sheet ? joinTheme(plain, panes().filter(p => p.tab === shown.find(c => c.active)?.id)) : null;
    const item = (c, i) => {
      const { name, kind, asleep: sleeping, away, working, pulse, words, program } = looks[i];
      const joined = sheet && Boolean(c.active);
      const ink = joined ? joinT : t;
      const px = kind === "blocked" ? 2 : 1;
      // The marks drawn below, in words, as a screen reader says them: "alpha, needs you, current tab".
      const say = [name, ...words, c.zoomed && "zoomed", c.active && "current tab"].filter(Boolean).join(", ");
      return h_flex().id(`tab-${c.id}`).role("tab").accessibility_label(say).aria_selected(Boolean(c.active)).set_position(i + 1, shown.length).relative().px(10).gap(7).items_center().flex_none().text_size(12.8)
        // The same width either way: the counts of hidden tabs and a drag's mark add these up.
        .when(!joined, el => el.h(29).rounded(7).border(px)).when(joined, el => el.h(JOINED_PX).self_end().rounded_t(9).border_t(px).border_l(px).border_r(px))
        .border_color(kind === "blocked" ? ORANGE : kind === "done" ? BLUE : c.active ? t.border : t.chrome)
        .bg(joined ? ink.background : c.active ? t.raised : t.chrome).text_color(c.active ? ink.foreground : t.muted)
        .when(!joined, el => el.hover(s => s.bg(t.hover)))
        .on_size_change((size, cx) => this.sized(cx, c.id, size.width))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.endDrag(cx); if (e.click_count !== 2) { this.pressed = c.id; this.from = e.position ?? null; return; }
          if (share) notify({ title: "Renaming waits while you share", body: "Herdr's box would show the tab's real name.", level: "info" });
          else run("tab.rename", { id: c.id });
        })
        .on_mouse_up("left", (_e, cx) => this.drop(cx, this.dragging ? this.over : c.id))
        // A click, not the button coming up: a screen reader's press is a click too. A drag onto another tab is none.
        .on_click(() => run("tab.select", { id: c.id }))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay(share ? shareMenu("tab", { id: c.id, space: space.id }) : { mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(ink.muted) : image(program.icon).size(14)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(away, el => el.child(div().flex_none().text_size(11).text_color(ink.muted).child("⊘")))
        .when(working, el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(ink.working).spin(900)))
        .when(Boolean(kind) && !sleeping, el => el.child(joined ? joinMark(kind, pulse, ink) : mark(kind, pulse)))
        .when(Boolean(kind) && sleeping, el => el.child(snoozeGlyph(ink.dim)))
        .when(c.active, el => el.child(spokenButton(div().id(`close-${c.id}`), `Close ${name}`).text_color(ink.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))))
        .child(this.flares.overlay(c.id, { l: 8, r: 8, y: 3 }))
        // Picked up: a dashed outline, as on a space in the sidebar. A fade would take its words under 4.5:1.
        .when(fromAt === i, el => el.child(div().id("tab-dragged").absolute().inset_0().rounded(6).border_1().border_dashed().border_color(ink.foreground)))
        // Where it will land: a line at that side of this tab, taller than the tab.
        .when(fromAt >= 0 && fromAt !== i && this.over === c.id, el => el.child(div().id("tab-lands").absolute().top(-5).bottom(joined ? 0 : -5).w(3).rounded(2).bg(t.foreground)
          .when(fromAt < i, line => line.right(0)).when(fromAt > i, line => line.left(0))));
    };
    // How many tabs are out of view on a side, and how many of them need you; a click lists them.
    const more = (side) => {
      const ids = this.off[side].filter(id => this.shown.includes(id));
      if (!ids.length) return null;
      const waiting = shown.map((c, i) => ({ id: c.id, ...looks[i] })).filter(c => c.needs && ids.includes(c.id));
      const { tip, say } = countWords(side, ids.length, waiting.length);
      const count = div().flex_none().child(side === "left" ? `‹ ${ids.length}` : `${ids.length} ›`);
      const needs = !waiting.length ? null : h_flex().flex_none().gap(4).items_center().child(mark("blocked", waiting.some(c => c.pulse)))
        .when((this.room ?? Infinity) >= ROOM_FOR_WORDS, el => el.child(div().flex_none().child(needsWords(waiting.length))));
      return spokenButton(h_flex().id(`more-${side}`), say).tooltip(tip).h(24).px(8).gap(6).flex_none().items_center().rounded(12).text_size(11.5).cursor_pointer()
        .border(needs ? 2 : 1).border_color(needs ? ORANGE : t.border).bg(t.raised).text_color(t.foreground).hover(s => s.bg(t.hover))
        .on_mouse_down("left", stop).on_click(() => openOverlay(listSpec(shown.filter(c => ids.includes(c.id)).map(c => c.id))))
        .children((side === "left" ? [count, needs] : [needs, count]).filter(Boolean));
    };
    const moreLeft = more("left"), moreRight = more("right");
    const mode = sidebarMode();
    changeMode(root, this.mode, mode);
    this.mode = mode;
    const sidebar = find(root, "sidebar"), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(10, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 10;
    const panel = find(root, "panel"), body = find(root, "panel-body");
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    if (!this.holdPanel(share, space, panel, body, cx)) this.syncPanel(space, panel, body, enabled);
    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      return spokenButton(h_flex().id(`panel-${id}`), `${label} panel, ${share ? "closed while you share" : on ? "open" : "closed"}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click(() => {
          if (share) notify(heldPanel(id));
          else if (on) run("layout.hide", { id: "panel" });
          else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
        })
        .when(share, el => el.tooltip(heldPanel(id).title).child("◍")).when(!share, el => el.child(svg(icon).size(14))).child(label);
    };
    return h_flex().size_full().min_w(0).px(10).pl(lightsPadding).gap(3).items_center().bg(t.chrome)
      .when(!sheet, el => el.border_b(1).border_color(t.border))
      // Behind the tabs, so the joined one covers it.
      .when(sheet, el => el.relative().child(div().id("tab-line").absolute().left(0).right(0).bottom(0).h(1).bg(t.border)))
      .on_mouse_up("left", (_e, cx) => { if (this.dragging) this.drop(cx); else this.endDrag(cx); })
      .on_scroll_wheel((e, cx) => { if (Math.abs(e.delta.y) >= 1) run(e.delta.y > 0 ? "tab.prev" : "tab.next"); this.measure(cx); })
      .when(sidebarGone(root), el => el.child(button("sidebar-show", "Sidebar, hidden: show it", svg("mods/workspace-chrome/sidebar.svg").size(15), showSidebar).tooltip("Show the sidebar")))
      .child(h_flex().id("tab-room").flex_1().min_w(0).h_full().items_center().gap(4)
        .on_size_change((size, cx) => { this.room = size.width / (settings().zoom || 1); this.measure(cx); cx.notify(); })
        .when(moreLeft !== null, el => el.child(moreLeft))
        .child(h_flex().id("tab-scroll").role("tab_list").accessibility_label("Tabs").flex_1().min_w(0).h_full().items_center().gap(TAB_GAP).overflow_x_scroll().track_scroll(this.scroll)
          .on_window_mouse_move((e, cx) => this.drag(e, cx)).on_window_mouse_up("left", (_e, cx) => { if (this.dragging) this.drop(cx); })
          .on_size_change((_size, cx) => this.sized(cx)).children(shown.map(item)))
        .when(moreRight !== null, el => el.child(moreRight)))
      .child(button("tab-new", "New tab, agent or space", "+", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .when(enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
      .when(enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
      .when(w?.buttons, el => el.child(button("minimize", "Minimize the window", w.platform === "windows" ? svg("mods/tabs/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.maximized ? "Restore the window" : "Maximize the window", w.platform === "windows" ? svg(`mods/tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", "Close the window", w.platform === "windows" ? svg("mods/tabs/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}
