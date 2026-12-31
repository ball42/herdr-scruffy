// kit-update: the update dialog. Opened as a dialog overlay by herdr-signals
// (the strip's ↑ button or its update command) with the checkout and its
// update.sh as props, or by the check key (check-update), which adds `check`:
// herdr-signals' fresh check, whose answer it publishes in kit.updateCheck. It shows what an update would bring, starts one, and
// follows it through the state file: the update runs on its own, since
// installing reloads every mod, this one too. A copy that starts in the middle
// of one picks it up from that file. update.js holds what it says, and motion.js
// where the header's picture is while an update runs.
import { Background, PathBuilder, View, div, image, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, exec, home, nextCommand, props, readTextFile, run, setShared, shared, theme } from "herdr";
import { BLUE, MASK_FOLDER, isLight, useTheme } from "./look.js";
import { askView, bodyRows, dialogView, isRunning, parseShow, parseState, rowHeights, versionPx } from "./update.js";
import { scrollRow } from "./scroll-row.js";
import { DialogKeys } from "./dialog-keys.js";
import { HERO, REST, glideFrom, isOver, placeAt, readGlide, settle } from "./motion.js";

const WATCH_MS = 500; // how often the state file is read while an update runs
const QUIET_READS = 20; // reads without a change (10 s) before update.sh is asked: it can tell an update that died
const APPLY_TIMEOUT_MS = 60_000; // well past the 3 s update.sh apply waits for a held lock
const RESTART_WAIT_MS = 8_000; // past herdr-signals' own wait for the reopen helper: nothing took the press, so the button works again
const SETTLE_MS = 600; // Enter is ignored this long after the buttons change: it was meant for the ones before
const CHECK_LOOK_MS = 250; // how often kit.updateCheck is read while the check key's check runs
const CHECK_WAIT_MS = 90_000; // past update.sh's own 60 s and herdr-signals' 10 s beyond it: then the dialog says it has no answer yet, and goes on looking

const RESUME_MS = 50; // a new copy draws the picture where it was, then lets it go on: Herdr animates only a change
const NOW = "kit.updateNow"; // {overlay, state}: the running update as last read, for that copy's first draw
const RESTART = "kit.restartWant"; // {at, overlay}: the restart this dialog asked herdr-signals for; null calls it off
const GLIDE = "kit.updateScene"; // {overlay, glide}: the picture's move, for the copy that a reload starts
// The Mac's Reduce motion setting, in both places macOS keeps it: a line that says 1 means nothing may move.
const REDUCE = "defaults read com.apple.universalaccess reduceMotion; defaults read com.apple.Accessibility ReduceMotionEnabled";
const REDUCE_TIMEOUT_MS = 3_000;

const PAD = 26;
// The picture fades into the panel between these, under the title and the versions.
const FADE_TOP = 20;
const FADE_END = 132;
const DOT = 26; // a step's circle

export default class KitUpdate extends View {
  init(_props, cx) {
    // render() tracks this handle, so it exists under the check too.
    this.tabs = new DialogKeys(cx, "KitUpdate", { buttons: 8 });
    this.handle = this.tabs.root;
    this.show = null; // what update.sh show said, parsed
    this.state = undefined; // the state file, parsed; undefined until it was read
    this.waiting = false; // an update was asked for and hasn't reported yet
    this.followed = false; // this copy started an update or saw one run
    this.restarting = false; // Restart Herdr was pressed
    this.watch = null; // the timer reading the state file
    this.kind = null; // the view last drawn, and since when
    this.kindAt = 0;
    this.scroll = null; // the list's position, so the keys can move it
    this.scrolled = null; // the last key's answer: {row, offset}
    this.calm = null; // whether the Mac asks for reduced motion; null until it has answered
    this.glide = null; // the picture's move (motion.js), or null while it has never moved
    this.aim = { frame: REST, duration: 0, easing: "linear" }; // what the picture is drawn with
    // `herdr-app check` runs init() for real: do nothing that reaches outside.
    this.closed = checking();
    if (this.closed) return;
    this.handle.focus();
    this.scroll = ScrollHandle.new();
    this.overlay = props()?.overlay;
    this.root = props()?.root ?? "";
    this.script = props()?.script ?? null;
    this.ask = props()?.ask === true; // opened by a notice that wants a restart: it asks, and looks at no update
    this.check = typeof props()?.check === "number" ? props().check : null; // when the check key asked
    this.checked = null; // herdr-signals' answer to it: {state: "done", offline, problem}
    this.statePath = `${home()}/.config/herdr-kit/update-state`;
    // Scripted keys ("kit-update:enter" ...), so a test or the deck can drive it.
    cx.spawn(async (acx) => {
      for (;;) {
        const c = await nextCommand();
        if (this.closed) return;
        this.press(c, acx);
      }
    });
    if (this.ask) { this.kind = "ask"; this.kindAt = Date.now(); return; }
    // The update a reload interrupted this dialog in, until update.sh has answered.
    const kept = shared(NOW);
    const was = kept && kept.overlay === this.overlay && isRunning(kept.state) ? kept.state : null;
    if (was) { this.state = was; this.kind = "updating"; this.kindAt = Date.now(); }
    this.resume(cx);
    cx.spawn(async (acx) => {
      const r = await exec("sh", ["-c", REDUCE], { timeout: REDUCE_TIMEOUT_MS }).catch(() => null);
      this.calm = /^1$/m.test(r?.stdout ?? "");
      this.redraw(acx);
    });
    // State first: install writes its record before the state says done, so a show asked after a done knows of it.
    cx.spawn(async (acx) => {
      const said = await this.askState();
      const state = said === undefined && was ? was : said ?? null;
      if (was && !isRunning(state)) {
        this.followed = state?.target === was.target;
        if (this.check !== null) await this.awaitCheck(acx);
        await this.end(state, acx);
        return;
      }
      this.state = state;
      if (isRunning(this.state)) this.follow(acx);
      this.redraw(acx);
      // show reads the last fetch: after the check key, it waits for the fresh one.
      if (this.check !== null) await this.awaitCheck(acx);
      if (this.closed) return;
      const show = await this.askShow();
      this.show ??= show; // a running update can end first, and asked again then
      this.redraw(acx);
    });
  }

  async close() {
    this.closed = true;
    this.unwatch();
    this.scroll?.release();
    this.scroll = null;
  }

  shut() {
    this.closed = true;
    if (this.glide) setShared(GLIDE, null);
    if (this.restarting) setShared(RESTART, null);
    this.keep(null);
    this.unwatch();
    closeOverlay(this.overlay);
  }

  /** Notes the running update for the copy a reload starts, or that there is none. */
  keep(state) {
    const kept = shared(NOW) ?? null;
    if (state === null ? kept === null : kept?.overlay === this.overlay && JSON.stringify(kept.state) === JSON.stringify(state)) return;
    setShared(NOW, state && { overlay: this.overlay, state });
  }

  view() {
    if (this.ask) return askView();
    return dialogView({ ...this, check: this.check === null ? null : this.checked ?? { state: "checking" } });
  }

  /**
   * Waits for herdr-signals' answer to this dialog's check, in kit.updateCheck. After CHECK_WAIT_MS the dialog says
   * there is none yet, but goes on looking: a press that lands on a hung check is answered by the next one, about
   * 130 s later.
   */
  awaitCheck(cx) {
    const began = Date.now();
    return new Promise((done) => {
      const look = cx.timer.every(CHECK_LOOK_MS, (tcx) => {
        const got = shared("kit.updateCheck");
        const answered = got?.asked === this.check && got.state === "done";
        if (answered || this.closed) look.cancel();
        else if (this.checked || Date.now() - began < CHECK_WAIT_MS) return;
        this.checked = answered ? { state: "done", offline: got.offline === true, problem: typeof got.problem === "string" ? got.problem : null }
          : { state: "done", offline: false, problem: "The check hasn't answered yet. If it does, the answer shows here." };
        this.redraw(tcx);
        if (answered || this.closed) done();
      });
    });
  }

  /** Redraws, and brings the keys back to the dialog when its buttons change: the focused one may be gone. */
  redraw(cx) {
    if (this.closed) return;
    if (this.state !== undefined) this.keep(isRunning(this.state) ? this.state : null);
    const { kind } = this.view();
    if (kind !== this.kind) { this.kind = kind; this.kindAt = Date.now(); this.scrolled = null; this.handle.focus(); this.scroll?.scroll_to_item(0); }
    this.steer(kind === "updating");
    cx.notify();
  }

  /** A copy that a reload started in the middle of a move draws the picture where it is by now, and then lets it go on. */
  resume(cx) {
    this.glide = readGlide(shared(GLIDE), this.overlay);
    if (!this.glide) return;
    this.aim = { frame: placeAt(this.glide, Date.now()), duration: 0, easing: "linear" };
    if (this.glide.held) return;
    this.calm = false; // it moved, so it may
    const { glide } = this;
    cx.timer.after(RESUME_MS, (tcx) => {
      if (this.closed || this.glide !== glide) return;
      this.aim = { frame: glide.to, duration: Math.max(0, glide.at + glide.ms - Date.now()), easing: "linear" };
      tcx.notify();
    });
  }

  /**
   * Starts, turns round or ends the picture's move. Herdr animates each change of aim natively, so this only acts when
   * the move itself changes: a redraw in the middle of one finds the same aim. Nothing here keeps a clock: a move that
   * has reached its end waits there for the next redraw (10 s at most while an update runs) and then goes back.
   */
  steer(updating) {
    if (this.state === undefined && !this.waiting) return; // a new copy doesn't know yet whether an update runs
    const now = Date.now();
    const { glide } = this;
    const moving = glide !== null && !glide.held;
    if (updating && this.calm === false) {
      if (!moving || isOver(glide, now)) this.sail(glideFrom(glide ? placeAt(glide, now) : REST, shared("kit.scene"), now), "linear");
    } else if (moving) this.sail(settle(glide, now), "ease-out");
  }

  sail(glide, easing) {
    this.glide = glide;
    this.aim = { frame: glide.to, duration: glide.ms, easing };
    setShared(GLIDE, { overlay: this.overlay, glide });
  }

  /** Runs update.sh. HERDR_APP_HOME names this Herdr's home, so an update installs into it and not into the default one. */
  async sh(args, options) {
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
    });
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
   * Update, or Try again (`again`), one at a time. Closing the dialog ends every task of its own, but not an exec that
   * has begun: so the press itself starts the one exec that does it all, and a task only waits for the answer.
   * `latest` has update.sh look first whether that version is still the one on offer: nobody has seen a newer one yet.
   */
  start(cx, again) {
    if (this.waiting || isRunning(this.state)) return;
    const offer = again ? this.state : this.show;
    // A failure that names no version has nothing to try again.
    const work = !offer.target ? Promise.resolve({ code: 0, stdout: "changed", stderr: "" })
      : this.sh(["apply", offer.target, ...(again ? ["latest"] : [])], { timeout: APPLY_TIMEOUT_MS })
        .catch((e) => ({ code: -1, stdout: "", stderr: e?.message ?? String(e) }));
    this.waiting = true;
    this.followed = true;
    this.redraw(cx);
    cx.spawn(async (acx) => {
      const r = await work;
      if (this.closed) return;
      if (r.code === 0 && r.stdout.trim() === "changed") {
        this.followed = false;
        await this.end(null, acx);
        return;
      }
      const state = await this.outcome(r, offer);
      if (!isRunning(state)) { await this.end(state, acx); return; }
      this.waiting = false;
      this.state = state;
      this.follow(acx);
      this.redraw(acx);
    });
  }

  /** The state after an apply of `offer` that answered `r`: running, or how it ended. */
  async outcome(r, { target, from, to, total }) {
    const state = parseState(await readTextFile(this.statePath).catch(() => null));
    if (isRunning(state)) return state;
    const busy = r.code === 0 && r.stdout.trim() === "busy";
    // An ended state is a refusal, or a very quick update. After an apply that failed it is an earlier one's.
    if (r.code === 0 && !busy && state) return state;
    // The update that held the lock can end before its state is read here. A done for this version can also be an
    // old one (a checkout put back by hand, a terminal's run waiting at its prompt): it counts only once show no
    // longer offers that version.
    if (busy && state?.step === "done" && state.target === target && (await this.askShow()).target !== target) return state;
    const why = r.stderr.trim().split("\n").at(-1);
    const reason = busy ? "Another update is running, or waiting in a terminal tab." : `The update could not start${why ? `: ${why}` : "."}`;
    return { step: "failed", target, from, to, total, log: null, restart: null, reason };
  }

  /**
   * Has herdr-signals restart Herdr: its restart command is the kit's one way to (scripts/reopen.sh watches first, since
   * Herdr can quit without coming back). It closes this dialog as Herdr goes; closing it before that calls it off.
   */
  restart(cx) {
    if (this.restarting) return;
    this.restarting = true;
    if (this.glide) setShared(GLIDE, null);
    setShared(RESTART, { at: Date.now(), overlay: this.overlay });
    run("herdr-signals.restart");
    cx.timer.after(RESTART_WAIT_MS, () => {
      if (this.closed) return;
      this.restarting = false;
      setShared(RESTART, null);
    });
  }

  /** What each button does, by its id. */
  act(id, cx) {
    if (this.closed) return;
    if (id === "update" || id === "again") { this.start(cx, id === "again"); return; }
    // The update shown is over: on to the version that came out since.
    if (id === "next") { this.followed = false; this.redraw(cx); return; }
    if (id === "restart") { this.restart(cx); return; }
    const { log } = this.view();
    this.shut();
    if (id === "log") {
      // The grid shows only Claudes, so the tab would open out of sight.
      if (shared("kit.view") === "grid") setShared("kit.viewWant", "focus");
      run("terminal.open", { argv: ["less", "-R", log], place: "tab", name: "update log" });
    }
  }

  /** Scrolls the list for an arrow, page, home or end key; false for any other. */
  scrollKey(key) {
    if (this.closed || !this.scroll) return false;
    const offset = this.scroll.offset().y;
    const row = scrollRow(key, rowHeights(bodyRows(this.view())), { offset, viewport: this.scroll.viewport_size().height, content: this.scroll.content_size().height }, this.scrolled);
    if (row === null) return false;
    this.scrolled = { row, offset };
    this.scroll.scroll_to_item(row);
    return true;
  }

  press(key, cx) {
    if (this.closed) return;
    if (key === "escape") { this.shut(); return; }
    if (this.scrollKey(key)) { cx.notify(); return; }
    const { kind, buttons } = this.view();
    if (key === "enter" && kind !== "loading" && kind !== "checking" && Date.now() - this.kindAt >= SETTLE_MS) this.act(buttons.at(-1).id, cx);
  }

  key(e, cx) {
    const ks = e.keystroke;
    if (this.tabs.key(ks, cx)) return;
    if (this.scrollKey(ks)) { cx.notify(); cx.stop_propagation(); return; }
    // With Tab on a button, Enter is that button's.
    if (ks === "enter" && this.handle.is_focused?.() === false) return;
    if (ks !== "enter" && ks !== "escape") return;
    // A held Enter would press Update and then the Hide that takes its place.
    if (!e.is_held) this.press(ks, cx);
    cx.stop_propagation();
  }

  /** A path or a reason for people: ~ for the home folder, and no checkout path or branch while sharing. */
  words(text) {
    const root = this.show?.root || this.root;
    if (shared("kit.share") !== true) return text.replaceAll(home(), "~");
    // update.sh's "Not on main (on <branch>).": a branch can be named for a client.
    text = text.replace(/^(Not on main \(on )(?!a detached HEAD\)).*(\)\. Switch)/, (_all, a, b) => `${a}another branch${b}`);
    if (!root) return text.replaceAll(home(), "~");
    // update.sh's by_hand writes the path for a shell, with a backslash before these.
    const typed = root.replace(/[\][ '"\\`$&|;<>(){}*?!#~^]/g, "\\$&");
    return text.replaceAll(typed, MASK_FOLDER).replaceAll(root, MASK_FOLDER).replaceAll(home(), "~");
  }

  /** The picture, where its move has it. It has one id in both looks, so Herdr knows it as the same element. */
  picture(path) {
    const { frame, duration, easing } = this.aim;
    const el = div().id("update-scene").absolute().left(frame.left).top(frame.top).w(frame.width).h(frame.height);
    return ["left", "top", "width", "height"].reduce((e, side) => e.transition(side, { duration, easing }), el).child(image(path).size_full());
  }

  /** The header: the shown scene's picture, in the look on screen, fading into the panel under the title and versions. */
  hero(t, v) {
    const walls = (shared("kit.scenes") ?? []).find((s) => s.key === shared("kit.scene"))?.walls;
    const bg = t.background.slice(0, 7);
    const el = div().relative().flex_none().w_full().h(HERO).rounded_t(8).overflow_hidden().bg(t.background);
    if (walls) {
      const box = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
      const fade = globalThis.window.paint_path(box, Background.linear_gradient(180, `${bg}00`, bg)).size_full();
      el.child(this.picture(isLight(t.background) ? walls.light : walls.dark))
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

  /** A reason, or what the dialog is doing, beside its mark. */
  said(t, { mark, text }) {
    return h_flex().id("update-said").flex_none().w_full().items_start().gap(16).child(this.dot(t, mark))
      .child(div().flex_1().min_w(0).pt(2).text_size(14).text_color(t.foreground).child(this.words(text)));
  }

  /** A group's name over its changes: a version, or the overlay's own. */
  head(t, r, i) {
    return h_flex().id(`update-group-${i}`).flex_none().w_full().items_center().gap(10).pt(i === 0 ? 0 : 14).pb(4)
      .child(div().flex_none().text_size(13).font_semibold().text_color(t.foreground).child(r.name))
      .child(div().flex_1().h(1).bg(t.border));
  }

  /** One change, in full: its text wraps. */
  change(t, c, i) {
    return h_flex().id(`update-change-${i}`).flex_none().w_full().items_start().gap(10).py(5).text_size(14)
      .child(div().flex_none().text_color(t.accent).child("•"))
      .child(div().flex_1().min_w(0).text_color(t.foreground).child(c.text))
      .when(Boolean(c.pr), (el) => el.child(div().flex_none().pt(1).text_size(12.5).text_color(t.muted).child(c.pr)));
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
  step(t, s, i, last, tall) {
    const todo = s.mark === "todo";
    return h_flex().id(`update-step-${i}`).relative().flex_none().w_full().min_h(tall ? 62 : 52).items_start().gap(16)
      .when(!last, (el) => el.child(div().absolute().left((DOT - 1) / 2).top(DOT).bottom(0).w(1).bg(t.border)))
      .child(this.dot(t, s.mark))
      .child(v_flex().flex_1().min_w(0)
        .child(div().text_size(15).text_color(todo ? t.muted : t.foreground).when(!todo, (el) => el.font_medium()).child(s.label))
        .when(Boolean(s.note), (el) => el.child(div().text_size(13).text_color(t.muted).child(s.note))));
  }

  body(t, v) {
    const el = v_flex().id("update-body").flex_1().min_h(0).px(PAD).pt(16).overflow_y_scrollbar().when(this.scroll !== null, (b) => b.track_scroll(this.scroll));
    // Each row is a child of its own: the scroll handle counts them.
    return el.children(bodyRows(v).map((r, i) => (r.kind === "said" ? this.said(t, r.said) : r.kind === "step" ? this.step(t, r.step, i, r.last, v.kind === "updating")
      : r.kind === "head" ? this.head(t, r, i) : this.change(t, r.change, i))));
  }

  /** A button: a Tab stop (Enter and Space count as a click) whose focus ring is a shape, not a colour. */
  button(t, b, main) {
    const el = this.tabs.button(div(), b.id).id(`update-${b.id}`).flex_none().px(16).py(8).rounded(8).text_size(14).cursor_pointer().border_1();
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
    const log = h_flex().flex_1().min_w(0).child(this.tabs.button(div(), "log").id("update-log").flex_none().px(6).py(4).rounded(4).border_1().border_color(t.background).cursor_pointer()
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

  render(cx) {
    const t = theme();
    useTheme(t, shared("kit.scene"), shared("kit.tones"));
    const v = this.view();
    const root = this.tabs.open(v_flex().id("kit-update").size_full().min_h(0).rounded(8).overflow_hidden().bg(t.background), (e, kcx) => this.key(e, kcx))
      .child(this.hero(t, v))
      .child(this.body(t, v))
      .child(this.foot(t, v));
    return this.tabs.shut(root, cx);
  }
}
