// The sidebar's two ends on Herdr's newer main layout (config look.base "sheet"): the top row, with the fold button and
// Search or run, and the foot, with the machine picker and Settings. Where a Mac's window buttons take the top row's
// left, Search sits over the spaces list, and a folded sidebar's fold button under it.
//
// Derived from Herdr's shipped `sheet-side` mod (Herdr 0.1.21), which is under the Apache License 2.0 (LICENSE beside
// this file). herdr-scruffy changed it: share mode hides the machine's name, what can be pressed has a role and a
// spoken name that says its state, Settings says in words why it has a dot, the words are inked for the glass behind
// them (bars.js), and the width to unfold to is shared `kit.sidebarWidth`. The button folds to a rail and never hides the
// sidebar: kit-tabs has no button yet that would bring it back. The machine menu is Herdr's own, names and all.
import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { keys, layout, openOverlay, run, setShared, shared, spaces, updates, window } from "herdr";
import { isRail, sidebarWidth } from "./fit.js";
import { formatShortcut } from "./shortcut.js";

// The width the sidebar had when it was folded. Shared, not localStorage: Herdr gives each block of a mod with other
// props a store of its own, and on a Mac the block that folds the sidebar isn't the one that opens it.
const WIDTH_KEY = "kit.sidebarWidth";
/** The sidebar's width in the kit layout as built (make-layout.js withKitChrome). */
const DEFAULT_WIDTH = 200;
// The search row shows the palette's key while the words beside it stay whole: on its own row, and beside the fold button.
const KEY_ALONE = 184;
const KEY_BESIDE = 210;

const isMac = () => window()?.platform === "macos";
/** Whether a Mac's window buttons are on the window: none in full screen. */
const lights = () => isMac() && !window()?.fullscreen;
/** Whether a folded sidebar's top row is taken up by them. */
const underLights = () => lights() && window()?.titlebar === "none";
const icon = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();
const holdDrag = (_e, cx) => cx.stop_propagation(); // the top row drags the window

function foldSidebar() {
  const width = sidebarWidth(layout());
  if (!isRail(width)) {
    if (width !== null) setShared(WIDTH_KEY, width);
    run("layout.resize", { id: "sidebar", px: isMac() ? 76 : 44 });
    return;
  }
  const kept = shared(WIDTH_KEY);
  run("layout.resize", { id: "sidebar", px: Number.isFinite(kept) && !isRail(kept) ? kept : DEFAULT_WIDTH });
}

function button(t, id, glyph, tip, say, action) {
  return h_flex().id(id).role("button").accessibility_label(say).size(26).flex_none().items_center().justify_center().rounded(7)
    .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(tip)
    .on_mouse_down("left", holdDrag).on_click(action).child(icon(glyph, 15));
}

const foldButton = (t, folded) => button(t, "sidebar-fold", "sidebar", folded ? "Open the sidebar" : "Fold the sidebar",
  folded ? "Sidebar, folded to a rail: open it" : "Sidebar, open: fold it to a rail", foldSidebar);

function search(t, showKey) {
  const key = showKey ? formatShortcut(keys().find((k) => k.section === "global" && k.action === "app.palette")?.keys, isMac()) : "";
  return h_flex().id("sidebar-search").role("button").accessibility_label("Search or run: open the command palette")
    .h(28).flex_1().min_w(0).items_center().px(9).gap(8).rounded(7)
    .bg(t.hover).text_color(t.dim).hover((s) => s.text_color(t.foreground)).cursor_pointer()
    .on_mouse_down("left", holdDrag).on_click(() => run("app.palette"))
    .child(image("frame/welcome/herdr.png").size(16).rounded(4).flex_none())
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).child("Search or run"))
    .when(Boolean(key), (el) => el.child(div().flex_none().text_size(11).child(key)));
}

/** The top row, 46 px. */
export function topRow(t, width) {
  const folded = isRail(width);
  const row = h_flex().size_full().pt(11).items_center();
  if (folded) return underLights() ? row : row.justify_center().child(foldButton(t, true));
  if (lights()) return row.pr(8).justify_end().child(foldButton(t, false));
  return row.pl(10).pr(8).gap(3).child(search(t, (width ?? KEY_BESIDE) >= KEY_BESIDE)).child(foldButton(t, false));
}

/** What the list holds over its heading: Search, where the window buttons leave it no room in the top row. */
export const overList = (t, width) => (lights() && !isRail(width)
  ? [h_flex().flex_none().px(8).child(search(t, (width ?? KEY_ALONE) >= KEY_ALONE))] : []);

/** What the folded list holds under its last space: the fold button, where the window buttons are over the top row. */
export const underList = (t, width) => (underLights() && isRail(width)
  ? [h_flex().h(32).flex_none().items_center().justify_center().child(foldButton(t, true))] : []);

/** Why Settings has a dot, or null. An update Herdr is fetching by itself isn't waiting on anyone. */
function updateWaits() {
  const { app, mode } = updates() ?? {};
  if (app?.ready) return "an update is ready";
  return app?.available && !(mode === "auto" && app.downloading) ? "an update is available" : null;
}

/** The foot, 32 px. `share`: names are hidden. */
export function footRow(t, width, share) {
  const machine = spaces().find((s) => s.active)?.machine ?? null;
  const name = !machine ? "This computer" : share ? "Another computer" : machine;
  const glyph = machine ? "server" : "monitor";
  const say = `Machine: ${name}. Opens the machine menu${share ? ", which shows machine names" : ""}`;
  const tip = share ? `${name}. The menu shows machine names` : name;
  const open = () => openOverlay({ mod: "sheet-side", kind: "popup", width: 220, height: 320, props: { menu: "machines" } });
  const why = updateWaits();
  const settings = button(t, "sidebar-settings", "settings", why ? `Settings: ${why}` : "Settings", why ? `Settings, ${why}` : "Settings", () => run("app.settings"))
    .relative().when(why !== null, (el) => el.child(div().id("settings-dot").absolute().top(3).right(3).size(5).rounded_full().bg(t.accent)));
  if (isRail(width)) {
    return h_flex().size_full().items_center().justify_center()
      .child(button(t, "sidebar-machine", glyph, tip, say, open).w(22)).child(settings.w(22));
  }
  return h_flex().size_full().px(8).gap(4).items_center().justify_between().border_t(1).border_color(t.border)
    .child(h_flex().id("sidebar-machine").role("button").accessibility_label(say).tooltip(tip)
      .h(28).min_w(0).px(8).gap(9).items_center().rounded(7).text_size(12.5).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().on_click(open)
      .child(icon(glyph, 15)).child(div().min_w(0).truncate().child(name)).child(icon("chevron-down", 13)))
    .child(settings);
}
