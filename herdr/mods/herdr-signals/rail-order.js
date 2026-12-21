// The rail's order (kit-rail/order.js): config rail_order is the default, and
// a press of the rail's order button (kit.railOrderWant) wins over it until the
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

/** A press of the rail's button: `want` is the order asked for; anything else changes nothing. */
export function chooseRailOrder(state, want, cfgOrder) {
  if (!RAIL_ORDERS.includes(want)) return state;
  return { order: want, config: cfgOrder };
}
