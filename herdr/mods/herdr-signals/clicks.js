// Herdr keeps a layout's clicks (panel sizes, hidden panels, theme pick) in
// layouts/.state/<name>.json. These pure helpers read that state and carry it
// onto a new layout tree.

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function readClicks(text) {
  const out = { nodes: {}, theme: null };
  let j;
  try { j = JSON.parse(text); } catch { return out; }
  if (!isObj(j)) return out;
  if (isObj(j.nodes)) {
    for (const [id, v] of Object.entries(j.nodes)) if (isObj(v)) out.nodes[id] = v;
  }
  if (isObj(j.theme)) out.theme = j.theme;
  return out;
}

// The fields of a click that the shown tree always says too.
const SHOWN = ["size", "hidden"];

/**
 * The saved clicks brought up to the window. Herdr has a resize in `shown` (layout()) at once and saves it a while later,
 * and a save already on its way can land after a layout.set has deleted the file. So the file can hold an older size, the
 * other view's rail among them: for a node on screen, the tree's own size and hidden win.
 */
export function liveClicks(nodes, shown) {
  const live = new Map();
  const walk = (n) => { if (!isObj(n)) return; live.set(n.id, n); (n.children ?? []).forEach(walk); };
  walk(shown);
  const out = {};
  for (const [id, saved] of Object.entries(nodes ?? {})) {
    const n = live.get(id);
    const c = { ...saved };
    if (n) for (const f of SHOWN) { if (n[f] === undefined) delete c[f]; else c[f] = n[f]; }
    if (Object.keys(c).length) out[id] = c;
  }
  return out;
}

export function keepClicks(tree, nodes) {
  const walk = (n) => {
    const c = { ...n };
    const kept = isObj(nodes) && Object.prototype.hasOwnProperty.call(nodes, n.id) ? nodes[n.id] : null;
    if (isObj(kept)) for (const [k, v] of Object.entries(kept)) c[k] = JSON.parse(JSON.stringify(v));
    if (Array.isArray(n.children)) c.children = n.children.map(walk);
    return c;
  };
  return walk(tree);
}

export function missingIds(tree, nodes) {
  const have = new Set();
  const walk = (n) => { have.add(n.id); (n.children || []).forEach(walk); };
  walk(tree);
  return Object.keys(nodes || {}).filter((id) => !have.has(id));
}
