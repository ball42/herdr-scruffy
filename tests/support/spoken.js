// What a screen reader is given: walks the stub's elements (herdr-stub.js, gpui-stub.js) for those the pointer can press.
import { last } from "./ink.js";

const PRESS = new Set(["on_click", "on_mouse_down", "on_mouse_up"]);
/** Every element under `el` that answers a press of the left button: {id, role, name, selected, active, el}. */
export function pressables(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) pressables(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  if (el.calls.some(([k, a, b]) => PRESS.has(k) && (typeof a === "function" || (a === "left" && typeof b === "function"))) && last(el, "id") !== undefined) {
    out.push({ id: last(el, "id"), role: last(el, "role"), name: last(el, "accessibility_label"), selected: last(el, "aria_selected"), active: el.calls.some(([k]) => k === "aria_active_descendant"), el });
  }
  for (const [, ...args] of el.calls) for (const a of args.flat()) if (typeof a !== "function") pressables(a, out);
  return out;
}

/** The ids of those a screen reader can't tell: no role, no name, or a name that opens with a glyph, which is read out as its own long name. */
export const unspoken = (list) => list.filter((p) => !p.role || typeof p.name !== "string" || !/^[\p{L}\p{N}]/u.test(p.name)).map((p) => p.id);
