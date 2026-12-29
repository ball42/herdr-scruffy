// Which tabs are out of view in the tab bar. Pure. Derived from Herdr's shipped `sheet-tabs` mod (Herdr 0.1.21), under
// the Apache License 2.0 (LICENSE beside this file); herdr-scruffy counts the gaps, and takes back the counts' own room.

export const NONE = { left: [], right: [] };

/**
 * The tabs at least partly out of view on each side, nearest first, or null while one hasn't been measured.
 * @param m {ids, widths: Map id -> px, gap: px between two tabs, offset: how far the tabs are scrolled, view: px of them
 *   on screen, room: px for the tabs and the counts together, null when unknown}
 */
export function hiddenTabs({ ids, widths, gap, offset, view, room }) {
  if (view <= 0 || !ids.length) return NONE;
  if (ids.some((id) => widths.get(id) === undefined)) return null;
  const all = ids.reduce((sum, id) => sum + widths.get(id), gap * (ids.length - 1));
  // Without the counts they would fit, so the counts go.
  if (all <= Math.max(room ?? 0, view) + 1) return NONE;
  const left = [];
  const right = [];
  let x = 0;
  for (const id of ids) {
    const end = x + widths.get(id);
    if (x < offset - 1) left.unshift(id);
    else if (end > offset + view + 1) right.push(id);
    x = end + gap;
  }
  return { left, right };
}

/** A count's words: {tip, say} for `n` tabs out of view on `side`, `needs` of them waiting for you. */
export function countWords(side, n, needs) {
  const what = `${n} more ${n === 1 ? "tab" : "tabs"} to the ${side}${needs ? `, ${needsWords(needs)}` : ""}`;
  return { tip: `${what}. Click to list them.`, say: `${what}: list them` };
}
export const needsWords = (n) => `${n} ${n === 1 ? "needs" : "need"} you`;
