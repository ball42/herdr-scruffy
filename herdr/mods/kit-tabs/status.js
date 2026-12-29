// The status bar at the bottom left: this computer or the space's machine, the space's branch, how many agents
// there are and how many need you, and the command palette's key.
//
// Derived from Herdr's shipped `workspace-status` mod (Herdr 0.1.21), which is under the Apache License 2.0
// (LICENSE beside this file). herdr-scruffy changed it: share mode hides the machine's name and the branch, and
// the words are inked for the glass behind them (bars.js). It is a second block of kit-tabs, `{status: true}`,
// and not a mod of its own: Herdr loads a new mod folder only at start, and an update must not leave the bar empty.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, keys, layout, run, spaces, theme, window } from "herdr";
import { barTheme, tintOf } from "./bars.js";
import { formatShortcut } from "./shortcut.js";

// The palette key as actually bound; without a binding the hint is just the word.
function hint() {
  const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
  const key = formatShortcut(b?.keys, window()?.platform === "macos");
  return key ? `${key}  commands` : "commands";
}

export function statusBar(share) {
  const plain = theme();
  const t = barTheme(plain, tintOf(layout(), "status"));
  const space = spaces().find((s) => s.active);
  const list = agents();
  const needs = list.filter((a) => a.status === "blocked").length;
  const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
  const machine = space?.machine ? (share ? "Another computer" : space.machine) : "This computer";
  return h_flex().size_full().px(14).gap(16).items_center().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted)
    .child(label(space?.machine ? "server" : "monitor", machine))
    .when(Boolean(space?.branch), (el) => el.child(label("branch", share ? "branch hidden" : space.branch)))
    .child(h_flex().gap(6).items_center().child(div().size(6).rounded(3).bg(t.dim)).child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
      .when(needs > 0, (el) => el.child(div().text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`))))
    .child(div().flex_1())
    .child(div().id("palette").role("button").accessibility_label("Commands: open the command palette").text_color(t.dim).on_click(() => run("app.palette")).child(hint()));
}
