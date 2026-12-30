// Dragging a tab along the tab bar: when a press becomes a drag, and the tab it would land by. Pure.

// A press that has moved less than this is a click.
const DRAG_PX = 4;

export const dragged = (from, to) => Math.abs(to.x - from.x) + Math.abs(to.y - from.y) >= DRAG_PX;

/**
 * The id of the tab at a point, the nearer one in a gap, or null off the tabs or while one before it isn't measured.
 * @param m {ids, widths: Map id -> px, gap: px between two tabs, offset: how far the tabs are scrolled, view and
 *   height: px of them on screen, x and y: the point, from their top left corner}
 */
export function dropAt({ ids, widths, gap, offset, view, height, x, y }) {
  if (x < 0 || x > view || y < 0 || y > height) return null;
  let left = 0;
  for (const id of ids) {
    const w = widths.get(id);
    if (w === undefined) return null;
    const last = id === ids.at(-1);
    if (x + offset < left + w + (last ? 0 : gap / 2)) return id;
    left += w + gap;
  }
  return null;
}
