// The focus view's tab strip (based on Herdr's shipped "tabs" mod). Tabs show
// herdr-kit names; a tab whose Claude needs you gets an orange outline and
// twin suns (flaring once), a done tab a blue outline and a check. A block with
// {status: true} is the status bar at the bottom left instead (status.js). This
// file and status.js derive from Herdr's mods, under the Apache License 2.0
// (LICENSE beside this file).
import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { barTheme, tintOf } from "./bars.js";
import { BLUE, Flares, ORANGE, maskModel, maskTab, sayToast, shareMenu, useTheme, mark, snoozeGlyph, tabKind } from "./look.js";
import { statusBar } from "./status.js";
import { spaces, notify as post, panes, props, run, openOverlay, setShared, theme, window, shared, layout, settings } from "herdr";

// Gives a button its role and its spoken name, with its state in words.
const spokenButton = (el, say) => el.role("button").accessibility_label(say);
const KIND_WORDS = { blocked: "needs you", done: "done" };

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
  init() {
    this.pressed = null; // the id of the tab the pointer went down on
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
    const agents = model?.agents ?? [];
    // A tab is snoozed when its row says so, or when every Claude in it is.
    const asleep = (id) => kitTabs[id]?.snoozed === true || (agents.some(a => a.tab === id) && agents.filter(a => a.tab === id).every(a => a.snoozed));
    this.flares.update(shown.map(c => ({ key: c.id, kind: kitTabs[c.id]?.kind ?? null, since: kitTabs[c.id]?.since ?? null, pulse: kitTabs[c.id]?.pulse ?? false, snoozed: asleep(c.id) })), cx);
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, say, label, action) => spokenButton(div().id(id), say).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    const item = (c, i) => {
      const program = panes().find(p => p.tab === c.id && p.program?.agent)?.program ?? panes().find(p => p.tab === c.id)?.program;
      const kit = kitTabs[c.id];
      const kind = kit?.away ? null : tabKind(kit?.kind, c.status);
      const sleeping = asleep(c.id);
      // Sharing: a one-Claude tab shows its Claude's placeholder, any other "Tab N".
      const name = share ? kit?.name ?? maskTab(i) : kit?.name ?? (/^tb\d+$/.test(c.name) ? program?.name ?? "Terminal" : c.name);
      // The marks drawn below, in words, as a screen reader says them: "alpha, needs you, current tab".
      const state = kit?.away ? "offline" : KIND_WORDS[kind] ?? (c.status === "working" ? "working" : null);
      const say = [name, state, Boolean(kind) && sleeping && "snoozed", c.zoomed && "zoomed", c.active && "current tab"].filter(Boolean).join(", ");
      return h_flex().id(`tab-${c.id}`).role("tab").accessibility_label(say).aria_selected(Boolean(c.active)).set_position(i + 1, shown.length).relative().h(29).px(10).gap(7).rounded(7).items_center().flex_none().text_size(12.8)
        .border(kind === "blocked" ? 2 : 1)
        .border_color(kind === "blocked" ? ORANGE : kind === "done" ? BLUE : c.active ? t.border : t.chrome)
        .bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = c.id; if (e.click_count !== 2) return;
          if (share) notify({ title: "Renaming waits while you share", body: "Herdr's box would show the tab's real name.", level: "info" });
          else run("tab.rename", { id: c.id });
        })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          // Null when the press never came: it closed a menu, or the view had just changed.
          if (from !== null && from !== c.id && shown.some(x => x.id === from)) run("tab.move", { id: from, index: i + 1 });
        })
        // A click, not the button coming up: a screen reader's press is a click too. A drag onto another tab is none.
        .on_click(() => run("tab.select", { id: c.id }))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay(share ? shareMenu("tab", { id: c.id, space: space.id }) : { mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(kit?.away === true, el => el.child(div().flex_none().text_size(11).text_color(t.muted).child("⊘")))
        .when(c.status === "working" && !kit?.away, el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(Boolean(kind) && !sleeping, el => el.child(mark(kind, kit?.pulse ?? false)))
        .when(Boolean(kind) && sleeping, el => el.child(snoozeGlyph(t.dim)))
        .when(c.active, el => el.child(spokenButton(div().id(`close-${c.id}`), `Close ${name}`).text_color(t.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))))
        .child(this.flares.overlay(c.id, { l: 8, r: 8, y: 3 }));
    };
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
    return h_flex().size_full().min_w(0).px(10).pl(lightsPadding).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => { if (Math.abs(e.delta.y) >= 1) run(e.delta.y > 0 ? "tab.prev" : "tab.next"); })
      .child(h_flex().id("tab-scroll").role("tab_list").accessibility_label("Tabs").flex_1().min_w(0).h_full().items_center().gap(3).overflow_x_scrollbar().children(shown.map(item)))
      .child(button("tab-new", "New tab, agent or space", "+", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 })))
      .when(enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
      .when(enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
      .when(w?.buttons, el => el.child(button("minimize", "Minimize the window", w.platform === "windows" ? svg("mods/tabs/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.maximized ? "Restore the window" : "Maximize the window", w.platform === "windows" ? svg(`mods/tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", "Close the window", w.platform === "windows" ? svg("mods/tabs/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}
