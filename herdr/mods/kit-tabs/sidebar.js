// The sidebar on Herdr's newer main layout (config look.base "sheet"): folding it to a rail, hiding it (Settings, Look,
// Sidebar button) and bringing it back. kit-tabs' copy is the source; kit-spaces holds the same file, since a mod can't
// import from another's folder (tests/look.test.js). Derived from Herdr's shipped `sheet-side` mod (Herdr 0.1.21),
// which is under the Apache License 2.0 (LICENSE beside this file).
import { layout, layoutOptions, run, setShared, shared, window } from "herdr";

/** The width the sidebar had when it was put away. Shared, not localStorage: Herdr gives each block of a mod with other props a store of its own. */
const WIDTH_KEY = "kit.sidebarWidth";
/** The sidebar's width in the kit layout as built (make-layout.js withKitChrome). */
const DEFAULT_WIDTH = 200;
/** Narrower than this it is a rail (kit-spaces' fit.js RAIL_BELOW). */
const RAIL_BELOW = 160;

const find = (n, id) => (n?.id === id ? n : (n?.children ?? []).map((c) => find(c, id)).find(Boolean) ?? null);
const open = (px) => Number.isFinite(px) && px >= RAIL_BELOW;
const resize = (px) => run("layout.resize", { id: "sidebar", px });
const railWidth = () => (window()?.platform === "macos" ? 76 : 44);
const lastWidth = () => (open(shared(WIDTH_KEY)) ? shared(WIDTH_KEY) : DEFAULT_WIDTH);

/** What the sidebar button does: "hide" or "rail". */
export const sidebarMode = () => (layoutOptions()?.sidebar_button === "hide" ? "hide" : "rail");

/** Whether the sidebar is hidden and this layout has a button for it: Herdr's own key hides the classic one too, which brings it back. */
export const sidebarGone = (root) => find(root, "sidebar")?.hidden === true && find(root, "sidebar-top") !== null;

/** Puts the sidebar away, as the choice says. */
function putAway(width) {
  if (open(width)) setShared(WIDTH_KEY, width);
  if (sidebarMode() === "hide") run("layout.hide", { id: "sidebar" });
  else resize(railWidth());
}

/** The fold button's press: puts an open sidebar away, and opens a rail to the width it had. */
export function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (width === undefined || open(width)) putAway(width);
  else resize(lastWidth());
}

/** Brings a hidden sidebar back whole, one that was a rail too. */
export function showSidebar() {
  if (!open(find(layout(), "sidebar")?.size?.px)) resize(lastWidth());
  run("layout.show", { id: "sidebar" });
}

/** The choice went from `was` to `now`: a sidebar that is put away is put away the new way. An open one stays. */
export function changeMode(root, was, now) {
  const sidebar = find(root, "sidebar");
  if (!was || was === now || !sidebar || !find(root, "sidebar-top")) return;
  const width = sidebar.size?.px;
  if (now === "hide" && !sidebar.hidden && !open(width)) {
    run("layout.hide", { id: "sidebar" });
    resize(lastWidth()); // so it comes back whole
  } else if (now === "rail" && sidebar.hidden) {
    if (open(width)) setShared(WIDTH_KEY, width);
    resize(railWidth());
    run("layout.show", { id: "sidebar" });
  }
}
