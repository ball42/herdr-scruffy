// Lets Node import a kit look.js: maps Herdr's gpui modules to a stub whose
// elements record every builder call.
import { registerHooks } from "node:module";
import { refuseOwner } from "./task-owner.js";
import { bindKeys } from "./keymap.js";

const STUB = `
function el() {
  const calls = [];
  const p = new Proxy({}, { get: (_, k) => {
    if (k === "calls") return calls;
    // As Herdr's own, too: a view that adds nothing as a child isn't drawn at all.
    if (k === "child") return (c) => { if (c === null || c === undefined || typeof c === "boolean") throw new TypeError("child(value) expects an element, a string, or an entity from cx.new(...)"); calls.push([k, c]); return p; };
    // As Herdr's own: anything but a handle from cx.focus_handle() throws.
    if (k === "track_focus") return (h) => { if (!h || typeof h !== "object" || Array.isArray(h.calls) || typeof h.focus !== "function") throw new TypeError("track_focus(handle) expects a FocusHandle from cx.focus_handle(), not a name or an element"); calls.push([k, h]); return p; };
    return (...a) => { calls.push([k, ...a]); return p; };
  } });
  return p;
}
export const div = el;
export const h_flex = el;
export const v_flex = el;
export const svg = (path) => el().svg_path(path);
export const image = (path) => el().image_path(path);
`;

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "gpui-kit" || spec === "gpui-base") {
      return { url: "data:text/javascript," + encodeURIComponent(STUB), shortCircuit: true };
    }
    return next(spec, ctx);
  },
});

/** A fake cx: timers run only when the test advances the clock. */
export function fakeCx() {
  let now = 0;
  const timers = [];
  const cx = {
    notifies: 0,
    notify() { cx.notifies++; },
    bind_keys: bindKeys,
    timer: {
      after(ms, fn, opts) { refuseOwner(opts); const t = { due: now + ms, fn, every: 0, live: true }; timers.push(t); return task(t); },
      every(ms, fn, opts) { refuseOwner(opts); const t = { due: now + ms, fn, every: ms, live: true }; timers.push(t); return task(t); },
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const t = timers.filter((x) => x.live && x.due <= end).sort((a, b) => a.due - b.due)[0];
        if (!t) break;
        now = t.due;
        if (t.every) t.due += t.every; else t.live = false;
        t.fn(cx);
      }
      now = end;
    },
    live() { return timers.filter((x) => x.live).length; },
  };
  return cx;
}

function task(t) { return { cancel() { t.live = false; }, is_done() { return !t.live; } }; }
