// kit-update: the update dialog. Opened as a dialog overlay by herdr-signals
// (the strip's ↑ button or its update command) with the checkout and its
// update.sh as props. It shows what an update would bring, starts one, and
// follows it through the state file: the update runs on its own, since
// installing reloads every mod, this one too. A copy that starts in the middle
// of one picks it up from that file. update.js holds what it says.
import { Background, PathBuilder, View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, exec, home, nextCommand, props, readTextFile, run, setShared, shared, theme } from "herdr";
import { BLUE, MASK_FOLDER, isLight, useTheme } from "./look.js";
import { dialogSize, dialogView, isRunning, parseShow, parseState, versionPx } from "./update.js";

const WATCH_MS = 500; // how often the state file is read while an update runs
const QUIET_READS = 20; // reads without a change (10 s) before update.sh is asked: it can tell an update that died
const BUSY_MS = 1500; // before the second try when the lock is held but nothing runs
const APPLY_TIMEOUT_MS = 60_000;
const SETTLE_MS = 600; // Enter is ignored this long after the buttons change: it was meant for the ones before

const HERO = 196; // the picture's height in the dialog
const PAD = 26;
// Every scene's picture is 3024 by 1964. It is drawn at the dialog's width and moved up, so the header shows 62% of the way down.
const WALL_H = Math.round((dialogSize().width * 1964) / 3024);
const WALL_TOP = -Math.round((WALL_H - HERO) * 0.62);
// The picture fades into the panel between these, under the title and the versions.
const FADE_TOP = 49;
const FADE_END = 172;
const DOT = 26; // a step's circle

export default class KitUpdate extends View {
  init(_props, cx) {
    // render() tracks this handle, so it exists under the check too.
    this.handle = cx.focus_handle();
    this.show = null; // what update.sh show said, parsed
    this.state = undefined; // the state file, parsed; undefined until it was read
    this.waiting = false; // an update was asked for and hasn't reported yet
    this.followed = false; // this copy started an update or saw one run
    this.watch = null; // the timer reading the state file
    this.kind = null; // the view last drawn, and since when
    this.kindAt = 0;
    // `herdr-app check` runs init() for real: do nothing that reaches outside.
    this.closed = checking();
    if (this.closed) return;
    this.handle.focus();
    this.overlay = props()?.overlay;
    this.root = props()?.root ?? "";
    this.script = props()?.script ?? null;
    this.statePath = `${home()}/.config/herdr-kit/update-state`;
    // Scripted keys ("kit-update:enter" ...), so a test or the deck can drive it.
    cx.spawn(async (acx) => {
      for (;;) {
        const c = await nextCommand();
        if (this.closed) return;
        this.press(c, acx);
      }
    });
    // State first: install writes its record before the state says done, so a show asked after a done knows of it.
    cx.spawn(async (acx) => {
      this.state = (await this.askState()) ?? null;
      if (isRunning(this.state)) this.follow(acx);
      this.redraw(acx);
      const show = await this.askShow();
      this.show ??= show; // a running update can end first, and asked again then
      this.redraw(acx);
    });
  }

  async close() {
    this.closed = true;
    this.unwatch();
  }

  shut() {
    this.closed = true;
    this.unwatch();
    closeOverlay(this.overlay);
  }

  view() {
    return dialogView(this);
  }

  /** Redraws, and brings the keys back to the dialog when its buttons change: the focused one may be gone. */
  redraw(cx) {
    if (this.closed) return;
    const { kind } = this.view();
    if (kind !== this.kind) { this.kind = kind; this.kindAt = Date.now(); this.handle.focus(); }
    cx.notify();
  }

  /** Runs update.sh. HERDR_APP_HOME names this Herdr's home, so an update installs into it and not into the default one. */
  sh(args, options) {
    return exec("env", [`HERDR_APP_HOME=${appHome()}`, "bash", this.script, ...args], options);
  }

  async askShow() {
    const r = this.script ? await this.sh(["show"]).catch(() => null) : null;
    return (r?.code === 0 ? parseShow(r.stdout) : null) ?? { root: this.root, refuse: "The checkout could not be read." };
  }

  /** The state after update.sh has looked for a dead update; undefined when it couldn't be asked. */
  async askState() {
    const r = this.script ? await this.sh(["state"]).catch(() => null) : null;
    return r?.code === 0 ? parseState(r.stdout) : undefined;
  }

  unwatch() {
    this.watch?.cancel();
    this.watch = null;
  }

  /** Reads the state file until the update ends. */
  follow(cx) {
    this.followed = true;
    if (this.watch || this.closed) return;
    let seen = null;
    let quiet = 0;
    const take = async (state, tcx) => {
      if (!this.watch) return; // it ended while this was being read
      if (isRunning(state)) { this.state = state; this.redraw(tcx); } else await this.end(state, tcx);
    };
    this.watch = cx.timer.every(WATCH_MS, (tcx) => {
      tcx.spawn(async (tcx) => {
        // No text is a read that failed or a file that went: update.sh says which when nothing else comes.
        const text = await readTextFile(this.statePath).catch(() => null);
        if (text && text !== seen) { seen = text; quiet = 0; await take(parseState(text), tcx); return; }
        if (++quiet < QUIET_READS || !this.watch) return;
        quiet = 0;
        const state = await this.askState();
        if (state !== undefined) await take(state, tcx);
      });
    }, { owner: this }); // by name: the default is whichever view is running, and its redraws must be this dialog's
  }

  /** An update ended in `state`. What was showing stays until show has answered again, so an old offer never flashes by. */
  async end(state, cx) {
    this.unwatch();
    if (this.closed) return;
    this.show = await this.askShow();
    this.state = state;
    this.waiting = false;
    this.redraw(cx);
  }

  /**
   * Update, or Try again (`again`). One at a time. The work belongs to no view, so it goes on when the dialog closes,
   * as the footer says; a second task, the dialog's own, waits for it and redraws.
   */
  start(cx, again) {
    if (this.waiting || isRunning(this.state)) return;
    const offer = again ? this.state : this.show;
    this.waiting = true;
    this.followed = true;
    this.redraw(cx);
    const work = new Promise((done) => cx.spawn(async (wcx) => done(await this.install(wcx, offer, again)), { owner: null }));
    cx.spawn(async (acx) => {
      const { show, state } = await work;
      if (state && !isRunning(state)) { await this.end(state, acx); return; }
      this.waiting = false;
      this.state = state;
      if (state) this.follow(acx);
      else { this.show = show; this.followed = false; }
      this.redraw(acx);
    });
  }

  /**
   * Applies `offer`, and resolves to `{state}`: running, or how it ended. `again` looks first, and resolves to
   * `{show, state: null}` when that version is no longer the one on offer: nobody has seen the new one yet.
   * It can outlive the dialog, so it touches nothing of the view's and never redraws.
   */
  async install(cx, offer, again) {
    if (again) {
      const show = await this.askShow();
      // A failure can name no version, and a refusal never does: those two don't match.
      if (!offer.target || show.target !== offer.target) return { show, state: null };
      offer = show;
    }
    const { target, from, to, total } = offer;
    const failed = (reason) => ({ state: { step: "failed", target, from, to, total, log: null, restart: null, reason } });
    for (let attempt = 1; ; attempt++) {
      const r = await this.sh(["apply", target], { timeout: APPLY_TIMEOUT_MS }).catch((e) => ({ code: -1, stdout: "", stderr: e?.message ?? String(e) }));
      const busy = r.code === 0 && r.stdout.trim() === "busy";
      const state = parseState(await readTextFile(this.statePath).catch(() => null));
      if (isRunning(state)) return { state };
      if (!busy) {
        // An ended state is a refusal, or a very quick update. After an apply that failed it is an earlier one's.
        if (r.code === 0 && state) return { state };
        const why = r.stderr.trim().split("\n").at(-1);
        return failed(`The update could not start${why ? `: ${why}` : "."}`);
      }
      if (attempt === 2) return failed("Another update is running, or waiting in a terminal tab.");
      await new Promise((done) => cx.timer.after(BUSY_MS, done, { owner: null }));
    }
  }

  /** What each button does, by its id. */
  act(id, cx) {
    if (this.closed) return;
    if (id === "update" || id === "again") { this.start(cx, id === "again"); return; }
    const { log } = this.view();
    this.shut();
    if (id === "restart") run("app.restart");
    if (id === "log") {
      // The grid shows only Claudes, so the tab would open out of sight.
      if (shared("kit.view") === "grid") setShared("kit.viewWant", "focus");
      run("terminal.open", { argv: ["less", "-R", log], place: "tab", name: "update log" });
    }
  }

  press(key, cx) {
    if (this.closed) return;
    if (key === "escape") { this.shut(); return; }
    const { kind, buttons } = this.view();
    if (key === "enter" && kind !== "loading" && Date.now() - this.kindAt >= SETTLE_MS) this.act(buttons.at(-1).id, cx);
  }

  key(e, cx) {
    const ks = e.keystroke;
    // With Tab on a button, Enter is that button's.
    if (ks === "enter" && this.handle.is_focused?.() === false) return;
    if (ks !== "enter" && ks !== "escape") return;
    // A held Enter would press Update and then the Hide that takes its place.
    if (!e.is_held) this.press(ks, cx);
    cx.stop_propagation();
  }

  /** A path or a reason for people: ~ for the home folder, and no checkout path while sharing. */
  words(text) {
    const root = this.show?.root;
    if (!root || shared("kit.share") !== true) return text.replaceAll(home(), "~");
    // update.sh's by_hand writes the path for a shell, with a backslash before these.
    const typed = root.replace(/[\][ '"\\`$&|;<>(){}*?!#~^]/g, "\\$&");
    return text.replaceAll(typed, MASK_FOLDER).replaceAll(root, MASK_FOLDER).replaceAll(home(), "~");
  }

  /** The header: the shown scene's picture, in the look on screen, fading into the panel under the title and versions. */
  hero(t, v) {
    const walls = (shared("kit.scenes") ?? []).find((s) => s.key === shared("kit.scene"))?.walls;
    const bg = t.background.slice(0, 7);
    const el = div().relative().flex_none().w_full().h(HERO).rounded_t(8).overflow_hidden().bg(t.background);
    if (walls) {
      const box = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
      const fade = globalThis.window.paint_path(box, Background.linear_gradient(180, `${bg}00`, bg)).size_full();
      el.child(image(isLight(t.background) ? walls.light : walls.dark).absolute().left(0).top(WALL_TOP).w(dialogSize().width).h(WALL_H))
        .child(div().absolute().left(0).top(FADE_TOP).w_full().h(FADE_END - FADE_TOP).child(fade))
        .child(div().absolute().left(0).top(FADE_END).w_full().h(HERO - FADE_END).bg(bg));
    }
    const text = v_flex().absolute().left(PAD).right(PAD).bottom(14);
    if (!v.to) return el.child(text.child(div().text_size(24).font_semibold().text_color(t.foreground).child(v.title)));
    const px = versionPx(v.from, v.to);
    return el.child(text
      .child(div().text_size(13).text_color(t.foreground).child(v.title))
      .child(h_flex().w_full().items_baseline().gap(14).text_size(px)
        .when(Boolean(v.from), (r) => r
          .child(div().min_w(0).truncate().text_color(t.muted).child(v.from))
          .child(div().flex_none().text_size(Math.round(px * 0.75)).text_color(t.muted).child("→")))
        .child(div().min_w(0).truncate().font_bold().text_color(t.foreground).child(v.to))));
  }

  change(t, c, i, last) {
    return h_flex().id(`update-change-${i}`).flex_none().w_full().items_center().gap(12).py(8).text_size(14)
      .when(!last, (el) => el.border_b(1).border_color(t.border))
      .child(div().flex_none().text_color(t.accent).child("•"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(c.text))
      .when(Boolean(c.pr), (el) => el.child(div().flex_none().text_size(12.5).text_color(t.muted).child(c.pr)));
  }

  /** A step's circle: its glyph is a shape, so the colour never stands alone. */
  dot(t, mark) {
    const el = div().flex_none().w(DOT).h(DOT).rounded_full().flex().items_center().justify_center().text_size(13);
    if (mark === "done") return el.bg(BLUE).text_color(t.background).font_bold().child("✓");
    if (mark === "now") return el.child(svg("mods/kit-update/ring.svg").size(DOT).text_color(t.accent).spin(2400));
    if (mark === "restart") return el.border(2).border_color(t.accent).text_color(t.accent).child("↻");
    if (mark === "stop") return el.border(2).border_color(t.muted).text_color(t.foreground).font_bold().child("!");
    return el.border(1.5).border_color(t.border);
  }

  /** One step, joined to the next by a line from its circle down. */
  step(t, s, i, last) {
    const todo = s.mark === "todo";
    return h_flex().id(`update-step-${i}`).relative().flex_none().w_full().min_h(62).items_start().gap(16)
      .when(!last, (el) => el.child(div().absolute().left((DOT - 1) / 2).top(DOT).bottom(0).w(1).bg(t.border)))
      .child(this.dot(t, s.mark))
      .child(v_flex().flex_1().min_w(0)
        .child(div().text_size(15).text_color(todo ? t.muted : t.foreground).when(!todo, (el) => el.font_medium()).child(s.label))
        .when(Boolean(s.note), (el) => el.child(div().text_size(13).text_color(t.muted).child(s.note))));
  }

  body(t, v) {
    const el = v_flex().id("update-body").flex_1().min_h(0).px(PAD).overflow_y_scrollbar();
    if (v.kind === "ready") {
      const n = v.changes.length;
      el.pt(18).children(v.changes.map((c, i) => this.change(t, c, i, i === n - 1 && !v.more)));
      return v.more ? el.child(div().flex_none().py(8).text_size(13).text_color(t.muted).child(`and ${v.more} more`)) : el;
    }
    el.pt(24).children(v.steps.map((s, i) => this.step(t, s, i, i === v.steps.length - 1)));
    const said = v.reason ? ["stop", this.words(v.reason)] : v.kind === "current" ? ["done", "Nothing newer to install"] : null;
    if (!said) return el;
    return el.child(h_flex().w_full().items_start().gap(16).child(this.dot(t, said[0]))
      .child(div().flex_1().min_w(0).pt(2).text_size(14).text_color(t.foreground).child(said[1])));
  }

  /** A button: a Tab stop (Enter and Space count as a click) whose focus ring is a shape, not a colour. */
  button(t, b, main) {
    const el = div().id(`update-${b.id}`).flex_none().px(16).py(8).rounded(8).text_size(14).cursor_pointer().border_1();
    return (main ? el.bg(t.accent).border_color(t.accent).text_color(t.background).font_semibold().hover((s) => s.opacity(0.88))
      : el.border_color(t.border).text_color(t.foreground).hover((s) => s.bg(t.hover)))
      .role("button").accessibility_label(b.label).tab_index(0)
      .focus((s) => s.border_2().border_color(t.foreground))
      .on_click((_e, cx) => this.act(b.id, cx))
      .child(b.label);
  }

  /** The footer: the log, a note or the checkout's path, then the buttons. */
  foot(t, v) {
    const note = div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted)
      .child(v.kind === "updating" ? "Keeps going if you close this" : this.words(this.show?.root ?? ""));
    const log = h_flex().flex_1().min_w(0).child(div().id("update-log").flex_none().py(4).rounded(4).border_1().border_color(t.background).cursor_pointer()
      .text_size(12.5).text_color(t.muted).hover((s) => s.text_color(t.foreground))
      .role("button").accessibility_label("Show the log").tab_index(0)
      .focus((s) => s.border_2().border_color(t.foreground))
      .on_click((_e, cx) => this.act("log", cx))
      .child("Show the log"));
    const filled = ["update", "again", "restart"];
    return h_flex().flex_none().w_full().px(PAD).pt(16).pb(22).gap(10).items_center()
      .child(v.log ? log : note)
      .children(v.buttons.map((b) => this.button(t, b, filled.includes(b.id))));
  }

  render(_cx) {
    const t = theme();
    useTheme(t, shared("kit.scene"), shared("kit.tones"));
    const v = this.view();
    return v_flex().id("kit-update").size_full().min_h(0).rounded(8).overflow_hidden().bg(t.background)
      .track_focus(this.handle).on_key_down((e, kcx) => this.key(e, kcx))
      .child(this.hero(t, v))
      .child(this.body(t, v))
      .child(this.foot(t, v));
  }
}
