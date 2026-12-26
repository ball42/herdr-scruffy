// kit-preview: Run cards in full before they run, opened as a dialog overlay by the rail (kit-rail/unfold.js)
// with the steps' text as props. It shows that text, copies that text and runs that text: opening and closing it
// starts nothing. The keyboard starts on Close, never on ▶ Run. preview.js holds what it says.
import { View, div } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, home, nextCommand, notify as post, panes, props, run, setShared, settings, shared, theme } from "herdr";
import { BLUE, ORANGE, RunGate, commandLine, confirmRun, copyCommand, goLabel, heldRun, pressRun, runCard, sayToast, runTextAll, runTick, useTheme } from "./look.js";
import { previewRows, previewView, rowHeights } from "./preview.js";
import { scrollRow } from "./scroll-row.js";

/** Every notification goes through here, so kit-toast can show the kit's own words while sharing. */
const notify = (n) => sayToast(n, { shared, setShared, notify: post });

const PAD = 20;
const BUTTONS = ["close", "copy", "again", "run"]; // in the order they are drawn
// Herdr's window takes Tab for itself before on_key_down hears it, and steps on out of the dialog, where esc no
// longer closes it. A binding in the dialog's own key context comes first.
const KEYS = "KitPreview";
const TABS = { "kit-preview-next": "tab", "kit-preview-prev": "shift-tab" };
let bound = false; // the keymap is the app's: once is enough

export default class KitPreview extends View {
  init(_props, cx) {
    // render() tracks these, so they exist under the check too.
    this.handle = cx.focus_handle();
    this.handles = Object.fromEntries(BUTTONS.map((b) => [b, cx.focus_handle()]));
    this.gate = new RunGate();
    this.copied = null;
    this.drawn = [];
    this.scroll = null;
    this.scrolled = null; // the last key's answer: {row, offset}
    this.steps = props()?.steps ?? [];
    this.address = props()?.address ?? null;
    // `herdr-app check` runs init() for real: do nothing that reaches outside.
    this.closed = checking();
    if (this.closed) return;
    this.scroll = ScrollHandle.new();
    this.handles.close.focus();
    if (!bound) { cx.bind_keys(Object.entries(TABS).map(([action, keystroke]) => ({ keystroke, action, context: KEYS }))); bound = true; }
    // Scripted keys ("kit-preview:down" ...), so a test or the deck can drive it.
    cx.spawn(async (acx) => {
      for (;;) {
        const c = await nextCommand();
        if (this.closed) return;
        this.press(c);
        acx.notify();
      }
    });
  }

  async close() {
    if (!checking()) setShared("kit.previewShut", Date.now()); // the rail takes the keyboard back (kit-rail)
    this.closed = true;
    this.scroll?.release();
    this.scroll = null;
  }

  shut() {
    this.closed = true;
    closeOverlay(props()?.overlay);
  }

  /** Runs the steps shown and closes. A run that couldn't start leaves the dialog up, which says why. */
  start(live) {
    // The text as shown, with each card's last run: a press is marked against it (look.js launchSet).
    const steps = this.steps.map((s, i) => ({ ...s, state: live[i]?.state ?? null }));
    const ok = runCard(this.address, steps, { panes, shared, setShared, run, notify });
    if (ok !== false) this.shut();
    return ok;
  }

  /** Keys that only move or close; Enter and Space are the focused button's own. False for any other. */
  press(ks) {
    if (this.closed) return false;
    if (ks === "escape") { this.shut(); return true; }
    if (ks === "tab" || ks === "shift-tab") {
      const n = this.drawn.length;
      const at = this.drawn.findIndex((b) => this.handles[b].is_focused?.() === true);
      const to = ks === "tab" ? (at + 1) % n : (Math.max(at, 0) - 1 + n) % n;
      this.handles[this.drawn[to]].focus();
      return true;
    }
    if (!this.scroll) return false;
    const offset = this.scroll.offset().y;
    const row = scrollRow(ks, rowHeights(previewRows(this.steps)), { offset, viewport: this.scroll.viewport_size().height, content: this.scroll.content_size().height }, this.scrolled);
    if (row === null) return false;
    this.scrolled = { row, offset };
    this.scroll.scroll_to_item(row);
    return true;
  }

  key(e, cx) {
    if (!this.press(e.keystroke)) return;
    cx.stop_propagation();
    cx.notify();
  }

  /** A button: a Tab stop (Enter and Space count as a click) whose focus ring is a thicker border in the text's colour. `edge` marks ▶ Run:
   *  the needs-you colour is a border only, since as text it is under 4.5:1 in most day themes. */
  button(t, b, label, say, action, edge = null) {
    this.drawn.push(b);
    return div().id(`preview-${b}`).flex_none().px(12).py(5).rounded(8).text_size(13).font_medium().cursor_pointer()
      .border_1().border_color(edge ?? t.border).text_color(t.foreground).hover((s) => s.bg(t.hover))
      .role("button").accessibility_label(say).tab_index(0).track_focus(this.handles[b])
      .focus((s) => s.border_2().border_color(t.foreground))
      .on_click((_e, cx) => action(cx))
      .child(label);
  }

  row(t, r, v, font) {
    const side = (el) => h_flex().flex_none().w_full().border_l(3).border_color(t.border).pl(12).child(el);
    if (r.kind === "line") {
      // One box over a step's lines, drawn a row at a time.
      return side(div().flex_1().min_w(0).px(10).py(1.5).bg(t.raised).when(r.first, (el) => el.rounded_t(6).pt(8)).when(r.last, (el) => el.rounded_b(6).pb(8))
        .child(commandLine(t, `preview-line-${r.i}-${r.k}`, r.line, font)));
    }
    const m = v.marks[r.i];
    return div().w_full().flex_none().when(r.i > 0, (el) => el.pt(12)).child(side(h_flex().flex_1().min_w(0).items_start().gap(6).pb(5).text_size(13.5).text_color(t.foreground)
      .when(Boolean(r.s.step), (el) => el.child(div().flex_none().font_semibold().child(`${r.s.step}/${r.s.of}`)))
      .child(div().flex_1().min_w(0).child(r.s.label))
      .when(Boolean(m), (el) => el.child(div().flex_none().text_size(12).text_color(m.tone === "ok" ? BLUE : m.tone === "dim" ? t.muted : t.foreground).child(m.text)))));
  }

  /** Copy, and ▶ Run while the steps can run. A set that ran clean asks first, as on the rail. */
  buttons(t, v) {
    const n = this.steps.length;
    const what = n > 1 ? `all ${n} steps` : this.steps[0]?.label ?? "it";
    const out = [this.button(t, "copy", this.copied ? "✓ Copied" : n > 1 ? "Copy all" : "Copy", n > 1 ? `Copy all ${n} commands` : "Copy the command", (cx) => copyCommand(this, "all", runTextAll(this.steps), cx))];
    if (!v.canRun) return [...out, heldRun(t, "preview-run-held", n > 1 ? `▶ Run all ${n}` : "▶ Run").px(12).py(5).rounded(8).text_size(13).font_medium()];
    const start = () => this.start(v.live);
    if (this.gate.armed("run", Date.now())) {
      out.unshift(this.button(t, "again", "▶ Run again", `Yes, run ${what} again`, (cx) => confirmRun(this.gate, "run", start, cx), ORANGE),
        div().flex_1().min_w(0).text_size(12.5).text_color(t.muted).child("It already ran clean."));
      this.drawn = ["close", "again", "copy"];
      out.push(this.button(t, "run", "Cancel", `Cancel running ${what} again`, (cx) => { this.gate.cancel("run"); cx.notify(); }));
    } else {
      const label = n > 1 ? `▶ Run all ${n}` : v.clean ? "▶ Again" : goLabel(v.marks[0]);
      out.push(this.button(t, "run", label, `Run ${what}`, (cx) => pressRun(this.gate, "run", v.clean, start, cx), ORANGE));
    }
    return out;
  }

  render(cx) {
    const t = theme();
    useTheme(t, shared("kit.scene"), shared("kit.tones"), shared("kit.here"));
    // Sharing started with the dialog up: no name, folder or command on screen.
    const share = shared("kit.share") === true;
    const font = typeof settings()?.font_family === "string" ? settings().font_family : null;
    const v = previewView({ address: this.address, steps: this.steps, model: shared("herdr-kit"), dismissed: shared("kit.runsDismissed"), launches: shared("kit.runLaunch"), panes: panes(), home: home() });
    this.drawn = [];
    const head = h_flex().flex_none().items_center().gap(10).px(PAD).pt(18)
      .child(div().flex_1().min_w(0).text_size(17).font_semibold().text_color(t.foreground).child(share ? "Before you run" : v.heading))
      .child(this.button(t, "close", "esc closes", "Close without running", () => this.shut()));
    const out = v_flex().id("kit-preview").size_full().min_h(0).rounded(8).overflow_hidden().bg(t.background)
      .key_context(KEYS).track_focus(this.handle).on_key_down((e, kcx) => this.key(e, kcx))
      .child(head);
    for (const [action, keystroke] of Object.entries(TABS)) out.on_action(action, (_e, kcx) => this.key({ keystroke }, kcx));
    if (share) out.child(div().px(PAD).pt(10).text_size(13).text_color(t.muted).child("◍ Hidden while you share your screen"));
    else {
      if (!this.closed) runTick(this, v.going, cx);
      out.child(h_flex().flex_none().flex_wrap().gap_x(5).px(PAD).pt(6).text_size(13).text_color(t.muted)
        .children(v.where.map(([text, strong]) => div().min_w(0).when(Boolean(strong), (el) => el.font_semibold().text_color(t.foreground)).child(text))))
        .child(v_flex().id("preview-steps").flex_1().min_h(0).mt(14).px(PAD).overflow_y_scrollbar().when(this.scroll !== null, (el) => el.track_scroll(this.scroll))
          .children(previewRows(this.steps).map((r) => this.row(t, r, v, font))))
        .when(Boolean(v.why), (el) => el.child(div().id("preview-why").flex_none().px(PAD).pt(10).text_size(12.5).font_medium().text_color(t.foreground).child(v.why)))
        .child(h_flex().flex_none().items_center().justify_end().gap(8).px(PAD).pt(14).pb(18).children(this.buttons(t, v)));
    }
    // The button with the keyboard went: Close takes it, never the one in its place.
    const lost = BUTTONS.find((b) => !this.drawn.includes(b) && this.handles[b].is_focused?.() === true);
    if (lost && !this.closed) cx.timer.after(0, (acx) => { this.handles.close.focus(); acx.notify(); });
    return out;
  }
}
