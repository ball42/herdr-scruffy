// What a word drawn by a mod reads like: walks the stub's elements (herdr-stub.js), laying each fill over
// the last, and gives every word's ink, what is behind it and their contrast.
import { contrast } from "../../herdr/mods/herdr-signals/colour.js";

const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** `top` (#rrggbb or #rrggbbaa) at `opacity` laid over the solid `base`. */
export const over = (top, base, opacity = 1) => {
  const a = (top.length === 9 ? parseInt(top.slice(7, 9), 16) / 255 : 1) * opacity;
  const b = channels(base);
  return "#" + channels(top).map((c, i) => Math.round(c * a + b[i] * (1 - a)).toString(16).padStart(2, "0")).join("");
};
export const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const hoverStyle = (el) => {
  const set = {};
  const s = new Proxy({}, { get: (_, k) => (v) => { set[k] = v; return s; } });
  for (const [k, fn] of el.calls) if (k === "hover") fn(s);
  return set;
};
/** The fill `el` takes with the pointer on it. */
export const hoverFill = (el) => hoverStyle(el).bg;

/** A coloured sheet over its whole parent (absolute, inset 0, a fill): it tints what is drawn before it and lies behind what comes after. */
const isSheet = (x) => Array.isArray(x?.calls) && x.calls.some(([k]) => k === "absolute") && x.calls.some(([k]) => k === "inset_0") && Boolean(last(x, "bg"));

/** Every word drawn under `el`: {text, ink, bg, ratio}, with fills, fades and sheets laid over each other as drawn, with the pointer on all of it when `hovered`. */
export function words(el, under, out = []) {
  if (Array.isArray(el)) { for (const x of el) words(x, under, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  const opacity = under.opacity * (last(el, "opacity") ?? 1);
  const hover = under.hovered ? hoverStyle(el) : {};
  const fill = hover.bg || last(el, "bg");
  const at = { bg: fill ? over(fill, under.bg, opacity) : under.bg, ink: hover.text_color ?? last(el, "text_color") ?? under.ink, opacity, hovered: under.hovered };
  const from = out.length;
  for (const [k, ...args] of el.calls) {
    if (k === "child" && typeof args[0] === "string") {
      if (args[0].trim()) out.push({ text: args[0], ink: at.ink, shown: over(at.ink, at.bg, opacity), bg: at.bg, ratio: contrast(over(at.ink, at.bg, opacity), at.bg) });
    } else if (k === "virtual_list") words(args[4]({ start: 0, end: args[1] }), at, out);
    else for (const x of args.flat()) {
      if (isSheet(x)) {
        const [bg, o] = [last(x, "bg"), opacity * (last(x, "opacity") ?? 1)];
        for (const w of out.slice(from)) { w.shown = over(bg, w.shown, o); w.bg = over(bg, w.bg, o); w.ratio = contrast(w.shown, w.bg); }
        at.bg = over(bg, at.bg, o);
      }
      if (typeof x !== "function") words(x, at, out);
    }
  }
  return out;
}
