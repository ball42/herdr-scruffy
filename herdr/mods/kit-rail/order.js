// The rail's two orders, as its button names them, and its agents in the one chosen. "spaces" is Herdr's own
// (space, tab, pane), so cards stay put; "active" lifts the agents that are working or need you to the top.
// herdr-signals works the order out once, for the rail and for the next-agent keys alike
// (herdr-signals/rail-order.js), and publishes it: kit.railOrder is the choice (config rail_order, then the
// rail's button through kit.railOrderWant), kit.railList the addresses in that order. Pure.

/** The orders, default first; herdr-signals/rail-order.js keeps the same list (a test checks). */
export const ORDERS = ["spaces", "active"];
const WORDS = { spaces: "Spaces order", active: "Active first" };
const GLYPHS = { spaces: "≡", active: "↑" };
const TIPS = {
  spaces: "Agents in the spaces list's order: a card stays put when its agent's state changes.",
  active: "Agents that are working or need you go on top, in space order; each goes back to its place once it is quiet. A card you have open stays put until you close it.",
};

/** A known order, else the default. */
export function railOrderOf(v) {
  return ORDERS.includes(v) ? v : ORDERS[0];
}

/** The order the button switches to. */
export function nextOrder(order) {
  return railOrderOf(order) === "active" ? "spaces" : "active";
}

/** The rail's agents in the order herdr-signals published (kit.railList, addresses); until it has, as they come, without an add-on's grouped ones. */
export function listedAgents(agents, list) {
  const all = agents ?? [];
  if (!Array.isArray(list)) return all.filter((a) => !a.group);
  const at = new Map(all.map((a) => [a.address, a]));
  return list.map((x) => at.get(x)).filter(Boolean);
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
