// The rail's order, worked out here once for the rail (kit.railList) and the next-agent
// keys (setAgentOrder): config rail_order is the default, and
// a press of the rail's order buttons (kit.railOrderWant) wins over it until the
// config's value is edited. The choice is kept in ~/.config/herdr-kit/rail-order.json
// as {order, config}, `config` being the config value it was made over, so a
// restart keeps it and the kit never writes config.json. Pure.

/** The orders, default first; kit-rail/order.js keeps the same list (a test checks). */
export const RAIL_ORDERS = ["spaces", "active"];

/** Config `rail_order`: a known order, else the default and a problem for the strip. */
export function validRailOrder(v) {
  if (v === undefined || v === null) return { order: RAIL_ORDERS[0], problem: null };
  if (RAIL_ORDERS.includes(v)) return { order: v, problem: null };
  const shown = Array.isArray(v) ? "a list" : typeof v === "object" ? "an object" : `"${String(v)}"`;
  return { order: RAIL_ORDERS[0], problem: `rail_order: ${shown} isn't spaces or active` };
}

/** The state after the config's order is (re)read: an edit to it wins over an earlier press. */
export function withRailConfig(state, cfgOrder) {
  if (state && RAIL_ORDERS.includes(state.order) && state.config === cfgOrder) return state;
  return { order: cfgOrder, config: cfgOrder };
}

/** rail-order.json's text (null when there is none) as a state, against the config's order now. */
export function readRailOrder(text, cfgOrder) {
  let d = null;
  try { d = JSON.parse(text); } catch { /* no choice saved */ }
  const state = d && typeof d === "object" ? { order: d.order, config: d.config } : null;
  return withRailConfig(state, cfgOrder);
}

/** A press of one of the rail's order buttons: `want` is the order asked for; the one in use, or anything else, changes nothing. */
export function chooseRailOrder(state, want, cfgOrder) {
  if (!RAIL_ORDERS.includes(want) || want === state?.order) return state;
  return { order: want, config: cfgOrder };
}

/**
 * The Claudes the rail lists: all but the ones an add-on shows as a group
 * (`group`, docs/addons.md), keeping a grouped one that waits on the user
 * (blocked, or `stopped` without finishing), so it can be answered from the rail like any other. `open` is the
 * Claude whose card is open: it stays until the card closes, whatever its state.
 */
export function railAgents(agents, open = null) {
  return (agents ?? []).filter((a) => !a.group || a.status === "blocked" || Boolean(a.stopped) || a.address === open);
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
  if (order !== "active") return list;
  return [...list.filter(isActive), ...list.filter((a) => !isActive(a))];
}

/**
 * The place an open card keeps, so it doesn't jump away while you answer it: in Active first,
 * `{address, index}` of the card whose answer box is open, taken from `list` (the rail's order now)
 * when it opens and kept, unchanged, while that same card stays open. Null when no card is open, when it
 * isn't on the rail, or in Spaces order, where a state change never moves a card.
 * @param prev the hold from the last render, or null
 * @param open the open card's address, or null
 */
export function holdFor(prev, open, list, order) {
  if (!open || order !== "active") return null;
  if (prev?.address === open) return prev;
  const index = (list ?? []).findIndex((a) => a.address === open);
  return index < 0 ? null : { address: open, index };
}

/** `list` with the held card put back at its held index (the end, when the list has grown shorter). */
export function holdPlace(list, held) {
  const all = list ?? [];
  if (!held) return all;
  const i = all.findIndex((a) => a.address === held.address);
  if (i < 0 || i === held.index) return all;
  const rest = all.filter((_, n) => n !== i);
  const at = Math.min(held.index, rest.length);
  return [...rest.slice(0, at), all[i], ...rest.slice(at)];
}

/** The open card's address, from kit.railOpen ("<address> <when it opened>"), or null. */
export function openCard(flag) {
  return typeof flag === "string" && flag ? flag.split(" ")[0] : null;
}

/**
 * What the rail lists, in order: `{list: [address], held}`. `open` is the open card's address and `held` the
 * last call's, so that card keeps its row (holdFor) until it closes.
 */
export function railList(agents, order, open, held) {
  const ordered = orderRail(railAgents(agents, open), order);
  const hold = holdFor(held, open, ordered, order);
  return { list: holdPlace(ordered, hold).map((a) => a.address), held: hold };
}

/** How long the line about a press that moved no card stays on the rail (kit.railOrderNote). */
export const ORDER_NOTE_MS = 5000;

/** Working or needing you, whether or not it was snoozed. */
const busy = (a) => isActive({ ...a, snoozed: false });

/**
 * Why a press asking for the order `to`, with `from` in use, leaves every card where it is, or null when one moves:
 * `{why, address?, count?}`, which kit-rail/order.js puts into words. "top": the active agents are already first
 * (`address` when there is one, else `count`); "none": nothing is active; "snoozed": only `address` would be, and it
 * was put away; "open": `address` keeps its row while its card is open; "spaces": both orders are the same just now.
 */
export function orderPress(agents, from, to, open, held) {
  const before = railList(agents, from, open, held);
  const after = railList(agents, to, open, before.held);
  const same = (a, b) => a.join("\n") === b.join("\n");
  if (!same(before.list, after.list)) return null;
  if (to !== "active") return { why: "spaces" };
  const shown = railAgents(agents, open);
  if (after.held && !same(after.list, orderRail(shown, to).map((a) => a.address))) return { why: "open", address: after.held.address };
  const up = shown.filter(isActive);
  if (up.length) return up.length === 1 ? { why: "top", address: up[0].address } : { why: "top", count: up.length };
  const away = shown.find(busy);
  return away ? { why: "snoozed", address: away.address } : { why: "none" };
}
