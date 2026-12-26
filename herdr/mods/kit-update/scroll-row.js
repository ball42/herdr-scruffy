// The row a scroll key brings into view, for a list whose rows are of unlike heights. kit-keys' copy is the source: a mod
// can't import from another's folder, so edit it, then copy it over the others (tests/scroll-row.test.js fails on
// drift). Pure.

const DOWN = { down: true, pagedown: true, up: false, pageup: false };
const PAGE = 0.8; // of the window, a page key's step

/**
 * The row `key` asks Herdr's handle to reveal, or null for a key that doesn't scroll. The handle only reveals a row,
 * with the least movement, and can't say which are on screen. So this picks the first one that far past the edge: an
 * arrow moves the list a row at least (the shortest one's height), from wherever it is, the wheel's scrolling included.
 * @param heights each row's height, or a guess at it: they are scaled to the real content
 * @param area `{offset, viewport, content}` in window px
 * @param last the previous answer, `{row, offset}`: while the list hasn't moved since, the next row on, so a quick
 *   second press counts too
 */
export function scrollRow(key, heights, { offset, viewport, content }, last = null) {
  const end = heights.length - 1;
  if (end < 0) return null;
  if (key === "home") return 0;
  if (key === "end") return end;
  if (!Object.hasOwn(DOWN, key)) return null;
  const down = DOWN[key];
  const scale = (content || 1) / (heights.reduce((a, b) => a + b, 0) || 1); // Herdr's zoom, and a guess that is off
  const by = key.startsWith("page") ? viewport * PAGE : Math.min(...heights) * scale;
  const slack = 0.5; // px, for sizes that aren't whole
  let y = 0;
  let row = down ? end : 0;
  for (let i = 0; i <= end; i++) {
    const bottom = y + heights[i] * scale;
    if (down && bottom >= offset + viewport + by - slack) { row = i; break; }
    if (!down && y <= offset - by + slack) row = i;
    y = bottom;
  }
  if (last && last.offset === offset) row = down ? Math.max(row, last.row + 1) : Math.min(row, last.row - 1);
  return Math.max(0, Math.min(end, row));
}
