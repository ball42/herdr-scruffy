// One look of a scene, drawn large: its picture, a terminal over it, and a waiting row and a done row on the rail,
// in the scene's own theme and glass. The rail's rows follow kit-rail's (a mod can't import from another's folder).
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { flat, quietInk } from "./look.js";
import { PANE } from "./picker.js";

const WALL_RATIO = 1964 / 3024; // the scene pictures' height for their width
const RAIL_W = 196;
const TOP = 34; // under the look's name
const alpha = (p) => Math.round(Math.max(0, Math.min(1, p)) * 255).toString(16).padStart(2, "0");

/** The colours the sample is drawn with: `c` is the theme's, `needs` the scene's needs-you. Each word reads 4.5:1 on the card. */
export function sampleInks(c, needs) {
  const card = flat(c.raised, c.background) ?? c.background;
  const ink = (from) => quietInk({ ...c, muted: from }, [card]);
  return { card, muted: ink(c.muted), needs: ink(needs), done: ink(c.done ?? c.foreground) };
}

/** A picture filling the pane's width, its middle in view. */
function wall(path, ratio) {
  const h = Math.round(PANE.w * ratio);
  return image(path).absolute().left(0).top(Math.round((PANE.h - h) / 2)).w(PANE.w).h(h);
}

function row(c, inks, edge, mark, markInk, name, lines) {
  return v_flex().w_full().pl(10).pr(8).py(5).gap(1).rounded(6).bg(inks.card).border(edge.w).border_color(edge.color)
    .child(h_flex().gap(6).items_center()
      .child(div().flex_none().text_size(12).text_color(markInk).child(mark))
      .child(div().flex_1().min_w(0).truncate().text_size(12).font_medium().text_color(c.foreground).child(name)))
    .children(lines.map(([text, ink]) => div().truncate().text_size(11).text_color(ink).child(text)));
}

/**
 * The sample for one look of `tile`. `c` is that look's theme colours, `day` which look it is, and `large` whether
 * the full picture is wanted yet: until then the small one stands in for it, and it stays under the large one
 * while that loads. `font` is the terminals'.
 */
export function sample(tile, c, day, large, font) {
  const key = day ? "light" : "dark";
  const mode = day ? "day" : "night";
  const own = tile.walls?.[key] ?? null;
  const shows = tile.shows?.[key] ?? { wall: own, terminal: 0.45, rail: null };
  const inks = sampleInks(c, tile.needs[key]);
  const small = shows.wall !== null && (shows.wall === own || !own) ? tile.thumbs[key] : null;
  const term = (text, ink) => div().truncate().text_color(ink).child(text);
  return div().absolute().inset_0().bg(c.background).role("image")
    .accessibility_label(`${tile.label} by ${mode}: a sample terminal, an agent waiting and an agent done`)
    .when(Boolean(small), (el) => el.child(wall(small, 9 / 16)))
    .when(large && Boolean(shows.wall), (el) => el.child(wall(shows.wall, WALL_RATIO)))
    .child(v_flex().absolute().left(10).top(TOP).bottom(10).right(RAIL_W + 10).p(9).gap(3).rounded(6).overflow_hidden()
      .bg(shows.terminal < 1 ? `${c.background.slice(0, 7)}${alpha(shows.terminal)}` : c.background)
      .text_size(11.5).when(typeof font === "string", (el) => el.font_family(font))
      .child(term("● Imports now read recipe data.", c.foreground))
      .child(term("✓ 42 tests passed", c.ansi2 ?? c.foreground))
      .child(term("❯ ▏", c.foreground)))
    .child(v_flex().id(`sample-rail-${mode}`).absolute().right(0).top(0).bottom(0).w(RAIL_W).pl(8).pr(8).pt(10).gap(6)
      .bg(shows.rail ?? flat(c.chrome, c.background) ?? c.background)
      .child(row(c, inks, { w: 2, color: tile.needs[key] }, "✋", tile.needs[key], "radar overlay", [["May I run the tests?", inks.needs], ["waiting 1m", inks.muted]]))
      .child(row(c, inks, { w: 1, color: c.done ?? c.border }, "✓", c.done ?? c.foreground, "photo resize", [["done 5m ago", inks.muted]])));
}
