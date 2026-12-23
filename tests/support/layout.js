// Where a mod's elements sit once laid out, worked out from the calls the stub records (herdr-stub.js): a mod can't
// measure text and a test has no window. Text is its size times the line height, and nothing wraps.
export const LINE = 1.6; // about GPUI's own line height

const num = (v) => (typeof v === "number" ? v : 0);
const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const has = (el, k) => el.calls.some(([n]) => n === k);
const isEl = (x) => Array.isArray(x?.calls);

/** An element's children in order: elements and strings. */
export const kidsOf = (el) => el.calls.flatMap(([k, ...a]) => (k === "child" || k === "children" ? a.flat() : [])).filter((x) => typeof x === "string" || isEl(x));

/** The top and bottom of a box side set by any of its calls, the later one winning. */
function sides(el, both, top, bottom) {
  const out = [0, 0];
  for (const [k, v] of el.calls) {
    if (both.includes(k)) out[0] = out[1] = num(v);
    else if (k === top) out[0] = num(v);
    else if (k === bottom) out[1] = num(v);
  }
  return out;
}
const borders = (el) => {
  const out = [0, 0];
  for (const [k, v] of el.calls) {
    if (k === "border") out[0] = out[1] = num(v);
    else if (k === "border_1" || k === "border_2") out[0] = out[1] = Number(k.at(-1));
    else if (k === "border_t" || k === "border_t_1") out[0] = k === "border_t" ? num(v) : 1;
    else if (k === "border_b" || k === "border_b_1") out[1] = k === "border_b" ? num(v) : 1;
  }
  return out;
};

/**
 * Lays `el` out with its top edge at `y`. Returns its height with its margins, and fills `at`: element -> {y, h},
 * its own box without them.
 */
export function layout(el, y = 0, at = new Map(), line = LINE, size = 14) {
  line = num(last(el, "line_height")) || line;
  size = num(last(el, "text_size")) || size;
  const [mt, mb] = sides(el, ["m", "my"], "mt", "mb");
  const [pt, pb] = sides(el, ["p", "py"], "pt", "pb");
  const [bt, bb] = borders(el);
  const gap = num(last(el, "gap"));
  const start = y + mt + bt + pt;
  let inner = 0;
  let n = 0;
  if (has(el, "input_box")) inner = size * line * last(el, "input_box");
  for (const kid of kidsOf(el)) {
    if (typeof kid === "string") { inner = el.across ? Math.max(inner, size * line) : inner + (n++ ? gap : 0) + size * line; continue; }
    if (has(kid, "absolute")) { layout(kid, y + mt + bt + num(last(kid, "top")), at, line, size); continue; }
    if (el.across) inner = Math.max(inner, layout(kid, start, at, line, size));
    else { if (n++) inner += gap; inner += layout(kid, start + inner, at, line, size); }
  }
  const fixed = last(el, "h") ?? last(el, "size");
  const h = Math.max(num(last(el, "min_h")), typeof fixed === "number" ? fixed : inner + pt + pb + bt + bb);
  at.set(el, { y: y + mt, h });
  return mt + h + mb;
}

/**
 * A window of `view` px on a scroll area, scrolled as Herdr does it: scroll_to_item brings a direct child in with the
 * least movement, its bottom edge when it was below and its top edge when it was above.
 */
export class Port {
  constructor(view) {
    this.view = view;
    this.top = 0;
  }

  /** Lays the area out and carries out the last request in `asked` (child indexes), if any. */
  draw(area, asked = []) {
    this.at = new Map();
    const height = layout(area, 0, this.at);
    const item = asked.length ? kidsOf(area)[asked.at(-1)] : null;
    if (asked.length && !item) throw new Error(`no child ${asked.at(-1)} to scroll to`);
    if (item) {
      const { y, h } = this.at.get(item);
      if (y < this.top) this.top = y;
      else if (y + h > this.top + this.view) this.top = y + h - this.view;
    }
    this.top = Math.max(0, Math.min(this.top, height - this.view));
  }

  /** Whether all of `el` is in the window, to the pixel. */
  shows(el) {
    const b = this.at.get(el);
    return Boolean(b) && b.y >= this.top - 0.5 && b.y + b.h <= this.top + this.view + 0.5;
  }
}
