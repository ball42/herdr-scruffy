// How wide a row's children are once laid out, worked out from the calls the stub records (herdr-stub.js), as
// layout.js does for heights: text by the widths kit-pane/fit.js measured, and what can shrink counts as nothing.
import { textPx } from "../../herdr/mods/kit-pane/fit.js";
import { kidsOf } from "./layout.js";

const num = (v) => (typeof v === "number" ? v : 0);
const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const has = (el, k) => el.calls.some(([n]) => n === k);

/** The left and right of a box side set by any of its calls, the later one winning. */
function sides(el, both, left, right) {
  let out = [0, 0];
  for (const [k, v] of el.calls) {
    if (both.includes(k)) out = [num(v), num(v)];
    else if (k === left) out[0] = num(v);
    else if (k === right) out[1] = num(v);
  }
  return out[0] + out[1];
}
const border = (el) => Math.max(0, ...el.calls.map(([k, v]) => (k === "border" ? num(v) : k === "border_1" ? 1 : k === "border_2" ? 2 : 0))) * 2
  + num(last(el, "border_l")) + num(last(el, "border_r"));

/** What `el`'s sides take from the room inside it. */
export const around = (el) => sides(el, ["p", "px"], "pl", "pr") + border(el);

/** Whether an element gives its room up: a cut text (truncate, or min_w 0) that isn't held to its size. */
const gives = (el) => (has(el, "truncate") || last(el, "min_w") === 0) && !has(el, "flex_none");

/** The least px `el` takes across, at `size` px text. */
export function across(el, size = 12) {
  if (typeof el === "string") return textPx(el, size);
  if (typeof last(el, "w") === "number") return last(el, "w");
  if (gives(el)) return 0;
  size = num(last(el, "text_size")) || size;
  const kids = kidsOf(el).filter((k) => typeof k === "string" || !has(k, "absolute"));
  const each = kids.map((k) => across(k, size));
  const inner = el.across ? each.reduce((s, w) => s + w, 0) + num(last(el, "gap")) * Math.max(0, kids.length - 1) : Math.max(0, ...each);
  const drawn = num(last(el, "size"));
  const all = Math.max(inner, drawn) + around(el);
  return typeof last(el, "max_w") === "number" ? Math.min(all, last(el, "max_w")) : all;
}

/** Every row (h_flex) in `el`, itself included. */
export function rowsIn(el, out = []) {
  if (typeof el === "string") return out;
  if (el.across) out.push(el);
  for (const k of kidsOf(el)) rowsIn(k, out);
  return out;
}
