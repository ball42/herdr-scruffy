// A dialog in a window with other things in it, for its keyboard: one element has the focus, the window's own Tab
// steps through every Tab stop there is, the dialog's and the ones around it, and a key reaches the dialog only
// while the focus is inside it. Tab comes through keymap.js, as Herdr delivers it.
import assert from "node:assert/strict";
import { boundKey } from "./keymap.js";

export function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
export const call = (el, name) => el?.calls.filter(([k]) => k === name).at(-1)?.[1];
const OUT = [{ outside: "before" }, { outside: "after" }];

/** Opens `make(cx)`'s view. `cx` is the stub's; `flush` lets its work finish. */
export async function windowed(cx, make, flush = async () => {}) {
  const u = { on: null, root: null };
  cx.focus_handle = () => ({ focus() { u.on = this; }, is_focused() { return u.on === this; }, release() {} });
  cx.stop_propagation = () => {};
  u.v = make(cx);
  await flush();
  // An element is focused by the handle it tracks, else by its id.
  const key = (e) => call(e, "track_focus") ?? call(e, "id");
  const order = () => [OUT[0], ...walk(u.root).filter((e) => call(e, "tab_index") === 0).map(key), OUT[1]];
  const step = (d) => () => { const s = order(); const i = s.indexOf(u.on); u.on = i < 0 ? s[d > 0 ? 0 : s.length - 1] : s[(i + d + s.length) % s.length]; };
  Object.assign(globalThis.window, { focus_next: step(1), focus_prev: step(-1) });
  u.draw = () => { u.root = u.v.render(cx); return u.root; };
  u.byId = (id) => walk(u.root).find((e) => call(e, "id") === id);
  const el = () => walk(u.root).find((e) => u.on !== null && key(e) === u.on);
  /** Where the keyboard is: a control's spoken name, "(dialog)" for the dialog itself, or "(lost)". */
  u.at = () => { const e = el(); return !e ? "(lost)" : e === u.root ? "(dialog)" : call(e, "accessibility_label") ?? `(${call(e, "id")})`; };
  u.key = async (ks) => {
    if (/tab$/.test(ks)) { if (!(el() && boundKey(u.root, ks, cx))) step(ks === "tab" ? 1 : -1)(); } else if (el()) {
      const e = el();
      call(u.root, "on_key_down")({ keystroke: ks }, cx);
      if (ks === "enter" && e !== u.root) call(e, "on_click")?.({ click_count: 1 }, cx);
    }
    u.draw();
    await cx.advance(1); // what a draw left for just after it
    await flush();
    u.draw();
  };
  /** The places `n` presses of `ks` go to. */
  u.go = async (ks, n) => { const out = []; for (let i = 0; i < n; i++) { await u.key(ks); out.push(u.at()); } return out; };
  u.draw();
  assert.equal(u.at(), "(dialog)", "it opens with the keyboard");
  return u;
}
