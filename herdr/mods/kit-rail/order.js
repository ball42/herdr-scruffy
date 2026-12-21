// The rail's two orders. "spaces" is Herdr's own (space, tab, pane), so cards
// stay put; "active" lifts the agents that are working or need you to the top,
// in space order among themselves, and each goes back to its own place once it
// is quiet. herdr-signals publishes the one chosen as kit.railOrder (config
// rail_order, then the rail's button through kit.railOrderWant). Pure.

/** The orders, default first; herdr-signals/rail-order.js keeps the same list (a test checks). */
export const ORDERS = ["spaces", "active"];
const WORDS = { spaces: "Spaces order", active: "Active first" };
const GLYPHS = { spaces: "≡", active: "↑" };
const TIPS = {
  spaces: "Agents in the spaces list's order: a card stays put when its agent's state changes.",
  active: "Agents that are working or need you go on top, in space order; each goes back to its place once it is quiet.",
};

/** A known order, else the default. */
export function railOrderOf(v) {
  return ORDERS.includes(v) ? v : ORDERS[0];
}

/** The order the button switches to. */
export function nextOrder(order) {
  return railOrderOf(order) === "active" ? "spaces" : "active";
}

/**
 * Whether Active first lifts this agent: working, or needing you (blocked, or stopped
 * without finishing). A snoozed or settled one asked not to be lifted, so it keeps its place.
 */
export function isActive(a) {
  if (!a || a.snoozed) return false;
  return a.status === "working" || a.status === "blocked" || Boolean(a.stopped);
}

/** The rail's agents (in Herdr's order) in the chosen order. */
export function orderRail(agents, order) {
  const list = agents ?? [];
  if (railOrderOf(order) !== "active") return list;
  return [...list.filter(isActive), ...list.filter((a) => !isActive(a))];
}

/** The order button's words: the order shown, as a glyph and a word, and what a press does. */
export function orderButton(order) {
  const now = railOrderOf(order);
  const next = nextOrder(now);
  return {
    text: `${GLYPHS[now]} ${WORDS[now]}`,
    label: `Rail order: ${WORDS[now]}. Press for ${WORDS[next]}`,
    tip: `${WORDS[now]}: ${TIPS[now]}\nClick for ${WORDS[next]}.`,
  };
}
