// Tab in a dialog. Herdr's window takes Tab for itself before on_key_down hears it, and steps on through every Tab
// stop in the window, so past a dialog's last button the keyboard is behind the dialog, where esc no longer closes
// it. A binding in the dialog's own key context comes first; this makes it, and turns the keyboard round at two
// ends of the dialog's own, drawn before its first button and after its last. What is between them keeps the order
// it is drawn in, text boxes too. A button lent a handle that goes while it has the keyboard gives it to the
// dialog, never to the button in its place.
// A mod can't import from another's folder, so each has a copy of this file: kit-scenes' is the source.
import { div } from "gpui-kit";
import { checking } from "herdr";

const TABS = { next: "tab", prev: "shift-tab" };
let bound = false; // the keymap is the app's: once is enough

const focusedOn = (h) => h.is_focused?.() === true;

export class DialogKeys {
  /**
   * Made in a view's init. `name` is its key context, `buttons` how many handles to keep for buttons that can go,
   * and `home` makes the dialog itself a stop of the round, for one that has a cursor or a filter of its own.
   */
  constructor(cx, name, { buttons = 0, home = false } = {}) {
    this.name = name;
    this.home = home;
    this.root = cx.focus_handle();
    this.first = cx.focus_handle();
    this.last = cx.focus_handle();
    this.free = Array.from({ length: buttons }, () => cx.focus_handle());
    this.lent = new Map(); // id -> its handle
    this.drawn = new Set();
    if (bound || checking()) return;
    cx.bind_keys(Object.entries(TABS).flatMap(([way, keystroke]) => [name, `${name} > Input`].map((context) => ({ keystroke, action: this.action(way), context }))));
    bound = true;
  }

  action(way) {
    return `${this.name}-${way}`;
  }

  /** Starts the dialog's own element, before anything is drawn in it. `key(e, cx)` hears every key, Tab too. */
  open(el, key) {
    el.key_context(this.name).track_focus(this.root).on_key_down(key);
    for (const [way, keystroke] of Object.entries(TABS)) el.on_action(this.action(way), (_e, cx) => key({ keystroke }, cx));
    return el.child(this.end(this.first, "dialog-first"));
  }

  /** Ends it, after everything else in it. `gone`: handles of the mod's own that nothing drawn has now. */
  shut(el, cx, gone = []) {
    const lost = [...gone, ...[...this.lent].filter(([id]) => !this.drawn.has(id)).map(([, h]) => h)].find(focusedOn);
    this.drawn.clear();
    if (lost && !checking()) cx.timer.after(0, (acx) => { if (focusedOn(lost)) { this.root.focus(); acx.notify(); } });
    return el.child(this.end(this.last, "dialog-last"));
  }

  /** An end: nothing to see or hear, and the keyboard never rests on it. */
  end(handle, id) {
    return div().id(id).absolute().w(1).h(1).tab_index(0).track_focus(handle);
  }

  /**
   * Follows the button `id`, as drawn now. With more buttons than handles the rest are Tab stops all the same, and
   * so is a second one with an id already drawn: one handle on two elements would send Tab back to the first.
   */
  button(el, id) {
    if (this.drawn.has(id)) return el;
    this.drawn.add(id);
    if (!this.lent.has(id)) {
      const spare = [...this.lent].find(([was, h]) => !this.drawn.has(was) && !focusedOn(h));
      const handle = this.free.pop() ?? spare?.[1];
      if (!handle) return el;
      if (spare?.[1] === handle) this.lent.delete(spare[0]);
      this.lent.set(id, handle);
    }
    return el.track_focus(this.lent.get(id));
  }

  /** Answers Tab and Shift-Tab; false for any other key. */
  key(keystroke, cx) {
    if (keystroke !== TABS.next && keystroke !== TABS.prev) return false;
    this.step(keystroke === TABS.prev);
    cx.stop_propagation();
    cx.notify();
    return true;
  }

  /** The next button, or the one before. */
  step(back = false) {
    const [near, far] = back ? [this.last, this.first] : [this.first, this.last];
    const on = () => globalThis.window?.[back ? "focus_prev" : "focus_next"]?.();
    if (focusedOn(this.root) || focusedOn(far)) near.focus();
    on();
    if (!focusedOn(far)) return;
    if (!this.home) { near.focus(); on(); }
    if (this.home || focusedOn(far)) this.root.focus();
  }
}
