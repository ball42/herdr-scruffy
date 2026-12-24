// The slim lines under an add-on's `top` row (docs/addons.md), one per agent it
// groups there: the agent's mark, its name, where it works and how long it has
// been at it. An agent with a card on the rail has no line, so it never shows
// twice. A click, or Enter on the focused line, opens its tab.
import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { cardTheme, hereBar, hereFill, restTheme } from "./here.js";
import { cardClick, snoozeGlyph, snoozeLabel, waited } from "./look.js";
import { focusRing } from "./ring.js";
import { stop } from "./stops.js";

const SPINNER = "mods/workspace-chrome/spinner.svg";

/** "41m", "1h 5m": whole minutes, since the rail redraws every 30 s. Null without a start. */
export function ageText(since, now = Date.now()) {
  if (!Number.isFinite(since)) return null;
  return now - since < 60_000 ? "<1m" : waited(since, now);
}

/** Row `r`'s lines as [{line, a}]: those whose agent `a` is up and has no card among `carded`. */
export function linesFor(r, agents, carded) {
  const up = new Map(agents.map((a) => [a.address, a]));
  for (const a of carded) up.delete(a.address);
  return (r.lines ?? []).filter((l) => up.has(l.address)).map((line) => ({ line, a: up.get(line.address) }));
}

/** What opening a line does: the agent's own tab, or in the grid what a chip does (cardClick). */
export function tabClick(address, space, g) {
  return g?.view === "grid" ? cardClick(address, space, g) : { focus: address };
}

/** One line. `current` is the agent you are in, `tones` kit.here. */
export function agentLine({ line, a }, t, { current, tones, open }) {
  t = current ? cardTheme(t, tones, true) : restTheme(t, "card");
  const working = a.status === "working";
  const state = a.away ? `can't reach ${a.away.machine}` : a.snoozed ? "snoozed" : working ? "working" : "quiet";
  const age = ageText(line.since);
  const where = [line.sub, working && !a.snoozed ? null : state].filter(Boolean).map((w) => `· ${w}`).join(" ");
  const glyph = a.away ? div().w(11).flex_none().text_center().text_size(10.5).text_color(t.muted).child("⊘") : a.snoozed ? snoozeGlyph(t.dim, snoozeLabel(a))
    : working ? svg(SPINNER).size(11).flex_none().text_color(t.working).spin(900)
      : div().w(11).flex_none().text_center().text_color(t.muted).child("·");
  const said = [line.text, line.sub, state, age].filter(Boolean);
  return focusRing(stop(h_flex().id(`top-line-${a.address}`), `top-line-${a.address}`, said.join(", ")).relative().w_full().pl(10).pr(7).py(2).gap(6).items_center().rounded(5), t)
    .when(current, (e) => e.bg(hereFill(tones, t)))
    .when(!current, (e) => e.hover((s) => s.bg(t.hover))).cursor_pointer().tooltip(said.join(" · ")).on_click(open)
    .child(glyph)
    // The place gives way before the name does: it takes only the room the name leaves.
    .child(div().flex_shrink_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(line.text))
    .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).when(Boolean(where), (e) => e.child(where)))
    .when(Boolean(age), (e) => e.child(div().flex_none().text_size(11).text_color(t.muted).child(age)))
    .when(current, (e) => e.child(hereBar(tones, t)));
}
