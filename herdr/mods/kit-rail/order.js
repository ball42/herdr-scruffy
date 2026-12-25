// The rail's two orders, as its buttons name them, and its agents in the one chosen. "spaces" is Herdr's own
// (space, tab, pane), so cards stay put; "active" lifts the agents that are working or need you to the top.
// herdr-signals works the order out once, for the rail and for the next-agent keys alike
// (herdr-signals/rail-order.js), and publishes it: kit.railOrder is the choice (config rail_order, then the
// rail's buttons through kit.railOrderWant), kit.railList the addresses in that order, and kit.railOrderNote why the
// last press moved no card. Pure.
import { PILL_TEXT, pillPx, textPx } from "./text-px.js";

/** The orders, default first; herdr-signals/rail-order.js keeps the same list (a test checks). */
export const ORDERS = ["spaces", "active"];
const WORDS = { spaces: ["Spaces"], active: ["Active first", "Active"] }; // the whole name, then a shorter one
const GLYPHS = { spaces: "≡", active: "↑" };
const IN_USE = "✓";
const HEAD = "Order:";
const TIPS = {
  spaces: ["In use: agents are in the spaces list's order, and a card stays put when its agent's state changes.",
    "Put agents in the spaces list's order, where a card stays put when its agent's state changes."],
  active: ["In use: agents that are working or need you are on top, in space order. Each goes back to its place once it is quiet; a card you have open stays put until you close it.",
    "Put agents that are working or need you on top, in space order. Each goes back to its place once it is quiet; a card you have open stays put until you close it."],
};

/** The row's own px beside the words: its px(8) each side and the rail's 1 px edge. */
const SIDES = 17;
/** Between the heading and the choices, and between the choices. */
export const HEAD_GAP = 6;
export const CHOICE_GAP = 4;
/** The rail's narrowest width: what is drawn before its width is known. */
const NARROWEST = 200;
/** Room kept over the estimate: the one in use is drawn a little bolder. */
const SPARE = 3;

/** A known order, else the default. */
export function railOrderOf(v) {
  return ORDERS.includes(v) ? v : ORDERS[0];
}

/** The rail's agents in the order herdr-signals published (kit.railList, addresses); until it has, as they come, without an add-on's grouped ones. */
export function listedAgents(agents, list) {
  const all = agents ?? [];
  if (!Array.isArray(list)) return all.filter((a) => !a.group);
  const at = new Map(all.map((a) => [a.address, a]));
  return list.map((x) => at.get(x)).filter(Boolean);
}

/** The words for a rail `width` px wide, {head, spaces, active}: they shorten, then the heading goes; neither order ever does. */
function wordsAt(width) {
  const room = (width > 0 ? width : NARROWEST) - SIDES - SPARE;
  // Measured with the widest glyph on both, so a press never changes the words.
  const wide = Math.max(...[IN_USE, ...Object.values(GLYPHS)].map((g) => textPx(g, PILL_TEXT)));
  const px = (w) => wide + pillPx(` ${w}`);
  const spaces = WORDS.spaces[0];
  const tries = [[HEAD, WORDS.active[0]], [HEAD, WORDS.active[1]], [null, WORDS.active[1]]];
  const [head, active] = tries.find(([h, a]) => (h ? textPx(h, PILL_TEXT) + HEAD_GAP : 0) + px(spaces) + CHOICE_GAP + px(a) <= room) ?? tries.at(-1);
  return { head, spaces, active };
}

/**
 * The order buttons on a rail `width` px wide: `head` ("Order:", or null with no room for it) and both `choices`,
 * `{order, on, text, say, tip}`. The one in use wears a ✓ in place of its own glyph.
 */
export function orderChoices(order, width = null) {
  const now = railOrderOf(order);
  const words = wordsAt(width);
  return {
    head: words.head,
    choices: ORDERS.map((o) => {
      const on = o === now;
      return { order: o, on, text: `${on ? IN_USE : GLYPHS[o]} ${words[o]}`, say: `Rail order: ${WORDS[o][0]}, ${on ? "in use" : "not in use"}`, tip: TIPS[o][on ? 0 : 1] };
    }),
  };
}

const NAME_MAX = 24;
/** A note older than this was left behind: herdr-signals takes its own away sooner (rail-order.js ORDER_NOTE_MS). */
const NOTE_OLD_MS = 15_000;

/** Why the last press moved no card (kit.railOrderNote), in a few words, or null. `agents` are the rail's, masked in share mode. */
export function orderNote(note, agents, now = Date.now()) {
  if (!note || typeof note !== "object" || !(Math.abs(now - note.at) < NOTE_OLD_MS)) return null;
  const cps = [...((agents ?? []).find((a) => a.address === note.address)?.name ?? "That agent")];
  const name = cps.length > NAME_MAX ? `${cps.slice(0, NAME_MAX - 1).join("").trimEnd()}…` : cps.join("");
  return {
    top: note.count ? `The ${note.count} active agents are already on top` : `${name} is already on top`,
    none: "Nothing here is working or needs you",
    snoozed: `${name} is snoozed, so it stays put`,
    open: `${name} stays put while its card is open`,
    spaces: "Already in the spaces list's order",
  }[note.why] ?? null;
}
