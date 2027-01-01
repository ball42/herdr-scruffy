// kit-update: the update dialog. Opened as a dialog overlay by herdr-signals
// (the strip's ↑ button or its update command) with the checkout and its
// update.sh as props, or by the check key (check-update), which adds `check`:
// herdr-signals' fresh check, whose answer it publishes in kit.updateCheck. It shows what an update would bring, starts one, and
// follows it through the state file: the update runs on its own, since
// installing reloads every mod, this one too. A copy that starts in the middle
// of one picks it up from that file. update.js holds what it says, and motion.js
// the header's jump to hyperspace while an update runs, drawn here frame by frame. Opened with
// `rehearse` it plays that jump over made-up versions, and installs nothing.
import { Background, PathBuilder, View, div, image, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { appHome, checking, closeOverlay, exec, home, nextCommand, props, readTextFile, run, setShared, shared, theme, window as screen } from "herdr";
import { BLUE, MASK_FOLDER, isLight, useTheme } from "./look.js";
import { askView, bodyRows, dialogView, isRunning, parseShow, parseState, rehearsalView, rowHeights, versionPx } from "./update.js";
import { scrollRow } from "./scroll-row.js";
import { DialogKeys } from "./dialog-keys.js";
import { COLOURS, CORE, FRAME_MS, HERO, VANISH, endTrip, frameOf, glows, isOver, joinIn, landsAt, lookAt, readTrip, setOff, streaks } from "./motion.js";

const WATCH_MS = 500; // how often the state file is read while an update runs
const QUIET_READS = 20; // reads without a change (10 s) before update.sh is asked: it can tell an update that died
const APPLY_TIMEOUT_MS = 60_000; // well past the 3 s update.sh apply waits for a held lock
const RESTART_WAIT_MS = 8_000; // past herdr-signals' own wait for the reopen helper: nothing took the press, so the button works again
const SETTLE_MS = 600; // Enter is ignored this long after the buttons change: it was meant for the ones before
const CHECK_LOOK_MS = 250; // how often kit.updateCheck is read while the check key's check runs
const CHECK_WAIT_MS = 90_000; // past update.sh's own 60 s and herdr-signals' 10 s beyond it: then the dialog says it has no answer yet, and goes on looking

const NOW = "kit.updateNow"; // {overlay, state}: the running update as last read, for that copy's first draw
const RESTART = "kit.restartWant"; // {at, overlay}: the restart this dialog asked herdr-signals for; null calls it off
const TRIP = "kit.updateTrip"; // {overlay, trip}: the header's trip, for the copy that a reload starts
// A rehearsal's steps, and how long each shows before the next. It lands after the last.
const REHEARSAL = [["ready", 600], ["download", 1_800], ["install", 2_400]];
// The Mac's Reduce motion setting, in both places macOS keeps it: a line that says 1 means nothing may move.
const REDUCE = "defaults read com.apple.universalaccess reduceMotion; defaults read com.apple.Accessibility ReduceMotionEnabled";
const REDUCE_TIMEOUT_MS = 3_000;

const PAD = 26;
// The picture fades into the panel between these, under the title and the versions.
const FADE_TOP = 20;
const FADE_END = 132;
// While the tunnel runs there is more of the panel's colour behind the words: none at VEIL_TOP, VEIL from VEIL_END down.
export const VEIL_TOP = 44;
export const VEIL_END = 66;
export const VEIL = 0.4;
const TUNNEL = "#0a0b2a"; // its ground, by day too
export const SPARK = 64; // the middle of the light at its end
const FLASH_COLOUR = "#eaf2ff";
const DOT = 26; // a step's circle
const POP = { duration: 180, easing: "ease-out" }; // a step's ✓ comes up
const FILL = { duration: 300, easing: "ease-in-out" }; // and the line to the next step fills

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
    this.trip = null; // the header's trip (motion.js), or null while there is none
    this.beat = null; // the timer that draws the trip, frame by frame; null while nothing moves
    this.landing = false; // the update has ended, and how is held back until the trip lands
    this.rehearsal = null; // the step a rehearsal shows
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
    if (props()?.rehearse === true) {
      this.rehearsal = "ready";
      cx.spawn(async (acx) => { await this.askCalm(); await this.rehearse(acx); });
      return;
    }
    // The update a reload interrupted this dialog in, until update.sh has answered.
    const kept = shared(NOW);
    const was = kept && kept.overlay === this.overlay && isRunning(kept.state) ? kept.state : null;
    if (was) { this.state = was; this.kind = "updating"; this.kindAt = Date.now(); }
    this.trip = readTrip(shared(TRIP), this.overlay, Date.now());
    if (this.trip) { this.calm = false; this.arm(cx); } // it moved, so it may
    cx.spawn(async (acx) => { await this.askCalm(); this.redraw(acx); });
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
      else if (this.trip && !this.trip.end) this.sail(endTrip(this.trip, Date.now(), false)); // a trip that was kept, and no update to go with it
      this.redraw(acx);
      // show reads the last fetch: after the check key, it waits for the fresh one.
      if (this.check !== null) await this.awaitCheck(acx);
      if (this.closed) return;
      const show = await this.askShow();
      this.show ??= show; // a running update can end first, and asked again then
      this.redraw(acx);
    });
  }

  async askCalm() {
    const r = await exec("sh", ["-c", REDUCE], { timeout: REDUCE_TIMEOUT_MS }).catch(() => null);
    this.calm = /^1$/m.test(r?.stdout ?? "");
    if (this.calm) this.dropTrip();
  }

  async close() {
    this.closed = true;
    this.beat?.cancel();
    this.unwatch();
    this.scroll?.release();
    this.scroll = null;
  }

  shut() {
    this.closed = true;
    this.dropTrip();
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
    if (this.rehearsal) return rehearsalView(this.rehearsal);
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
    this.arm(cx);
    cx.notify();
  }

  /**
   * Starts the header's trip when an update runs, from the scene when it was asked for here, else in the tunnel. Its
   * end is `arrive`'s. Nothing moves until the Mac has said that Reduce motion is off.
   */
  steer(updating) {
    if (this.state === undefined && !this.waiting && !this.rehearsal) return; // a new copy doesn't know yet whether an update runs
    if (!updating || this.calm !== false || this.landing) return;
    const now = Date.now();
    if (this.trip && !this.trip.end) return;
    this.sail(this.waiting || this.rehearsal ? setOff(now) : joinIn(now));
  }

  sail(trip) {
    this.trip = trip;
    if (!this.rehearsal) setShared(TRIP, trip && { overlay: this.overlay, trip });
  }

  dropTrip() {
    this.beat?.cancel();
    this.beat = null;
    if (this.trip) this.sail(null);
  }

  /**
   * Draws the trip frame by frame while there is one, and stops for good when it is over or the dialog closes. Each
   * frame draws the whole window, so nothing else in the kit may do this: a trip lasts as long as an update.
   */
  arm(cx) {
    if (this.closed || !this.trip || this.beat) return;
    this.beat = cx.timer.every(FRAME_MS, (tcx) => {
      if (this.closed || !this.trip) return;
      if (isOver(this.trip, Date.now())) this.dropTrip();
      else if (screen()?.visible === false) return;
      tcx.notify();
    });
  }

  /** The update has ended, well (`done`) or not: the trip ends too, and this waits until it lands. */
  async arrive(done, cx) {
    if (!this.trip || this.trip.end) return;
    this.landing = true;
    this.sail(endTrip(this.trip, Date.now(), done));
    this.arm(cx);
    const wait = landsAt(this.trip) - Date.now();
    if (wait > 0) await this.pause(cx, wait);
    this.landing = false;
  }

  pause(cx, ms) {
    return new Promise((done) => { cx.timer.after(Math.ceil(ms), () => done()); });
  }

  /** Plays the whole trip in the real dialog: no script runs, and no file or shared state changes. */
  async rehearse(cx) {
    for (const [step, ms] of REHEARSAL) {
      if (this.closed) return;
      this.rehearsal = step;
      this.redraw(cx);
      await this.pause(cx, ms);
    }
    await this.arrive(true, cx);
    if (this.closed) return;
    this.rehearsal = "done";
    this.redraw(cx);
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
    await this.arrive(state?.step === "done", cx);
    if (this.closed) return;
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
    this.dropTrip();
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
    if (this.rehearsal && id === "again") { cx.spawn((acx) => this.rehearse(acx)); return; }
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

  /** A change of `sides` in the step list, natively: Herdr follows an element only when every draw names the transition. */
  move(el, sides, ease) {
    return this.calm === false ? sides.reduce((e, side) => e.transition(side, ease), el) : el;
  }

  /** The picture, where the trip has it. */
  picture(path, scale) {
    const f = frameOf(scale);
    return div().id("update-scene").absolute().left(f.left).top(f.top).w(f.width).h(f.height).child(image(path).size_full());
  }

  /** A part of the trip that only comes and goes, over the whole header. */
  sheet(id, opacity) {
    return div().id(id).absolute().left(0).top(0).w_full().h(HERO).opacity(opacity);
  }

  /** A soft round picture about a point. */
  light(name, x, y, size, opacity) {
    return div().absolute().left(x - size / 2).top(y - size / 2).w(size).h(size).opacity(opacity).child(image(`mods/kit-update/${name}.svg`).size_full());
  }

  /** The tunnel: its ground, the glow that comes past, the light at the end, and the stars. */
  tunnel(look) {
    const paints = new Map(); // one path for every star line of a colour and brightness
    for (const { colour, alpha, quad } of streaks(look)) {
      const ink = COLOURS[colour] + Math.round(alpha * 255).toString(16).padStart(2, "0");
      if (!paints.has(ink)) paints.set(ink, PathBuilder.fill());
      paints.get(ink).add_polygon(quad, true);
    }
    return [
      this.sheet("update-dark", look.dark).bg(TUNNEL),
      ...(look.glow > 0 ? glows(look).map((g) => this.light("jump-glow", g.x, g.y, g.size, g.opacity)) : []),
      ...(look.core > 0 ? [this.light("jump-core", VANISH.x, VANISH.y, CORE * (0.4 + 0.6 * look.core), 0.85 * look.core)] : []),
      this.sheet("update-stars", 1).children([...paints].map(([ink, path]) => div().absolute().left(0).top(0).size_full().child(globalThis.window.paint_path(path.build(), ink).size_full()))),
    ];
  }

  /** The header: the shown scene's picture, in the look on screen, fading into the panel under the title and versions. */
  hero(t, v, look) {
    const walls = (shared("kit.scenes") ?? []).find((s) => s.key === shared("kit.scene"))?.walls;
    const bg = t.background.slice(0, 7);
    const el = div().relative().flex_none().w_full().h(HERO).rounded_t(8).overflow_hidden().bg(t.background);
    const box = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
    const down = (from, to) => globalThis.window.paint_path(box, Background.linear_gradient(180, from, to)).size_full();
    const jumps = !this.ask && this.calm === false;
    if (walls) el.child(this.picture(isLight(t.background) ? walls.light : walls.dark, look.scene));
    if (jumps) el.children(this.tunnel(look));
    if (jumps) el.child(this.sheet("update-flash", look.flash).bg(FLASH_COLOUR)); // behind the fade, so the words keep their ground
    if (walls || jumps) {
      el.child(div().absolute().left(0).top(FADE_TOP).w_full().h(FADE_END - FADE_TOP).child(down(`${bg}00`, bg)))
        .child(div().absolute().left(0).top(FADE_END).w_full().h(HERO - FADE_END).bg(bg));
    }
    if (jumps) {
      const thick = bg + Math.round(VEIL * 255).toString(16).padStart(2, "0");
      el.child(this.sheet("update-veil", look.veil)
        .child(div().absolute().left(0).top(VEIL_TOP).w_full().h(VEIL_END - VEIL_TOP).child(down(`${bg}00`, thick)))
        .child(div().absolute().left(0).top(VEIL_END).w_full().h(HERO - VEIL_END).bg(thick)));
    }
    // The light's own middle, over the fade, which would turn it grey: it is above the versions and right of the title.
    if (jumps && look.core > 0) el.child(this.light("jump-core", VANISH.x, VANISH.y, SPARK, 0.9 * look.core));
    const text = v_flex().absolute().left(PAD).right(PAD).bottom(14);
    if (!v.to) return el.child(text.child(div().text_size(24).font_semibold().text_color(t.foreground).child(v.title)));
    const px = versionPx(v.from, v.to);
    return el.child(text
      .child(div().text_size(13).text_color(t.foreground).child(v.title))
      .child(h_flex().w_full().items_baseline().gap(14).text_size(px)
        .when(Boolean(v.from), (r) => r
          .child(div().min_w(0).truncate().text_color(t.muted).child(v.from))
          .child(div().flex_none().text_size(Math.round(px * 0.75)).text_color(t.muted).child("→")))
        .child(div().id("update-to").relative().top(look.hop).min_w(0).truncate().font_bold().text_color(t.foreground).child(v.to))));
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
    if (mark === "now") {
      const ring = svg("mods/kit-update/ring.svg").size(DOT).text_color(t.accent);
      return el.child(this.calm === false ? ring.spin(2400) : ring);
    }
    if (mark === "restart") return el.border(2).border_color(t.accent).text_color(t.accent).child("↻");
    if (mark === "stop") return el.border(2).border_color(t.muted).text_color(t.foreground).font_bold().child("!");
    return el.border(1.5).border_color(t.border);
  }

  /** A step's ✓, over its circle: it comes up as the step ends. `id` tells an ended update's from a running one's. */
  tick(t, id, on) {
    const size = on ? DOT : DOT * 0.6;
    const at = (DOT - size) / 2;
    return this.move(div().id(id).absolute().left(at).top(at).w(size).h(size).opacity(on ? 1 : 0), ["left", "top", "width", "height", "opacity"], POP)
      .rounded_full().bg(BLUE).text_color(t.background).font_bold().text_size(13).flex().items_center().justify_center().overflow_hidden().when(on, (el) => el.child("✓"));
  }

  /** One step, joined to the next by a line from its circle down, which fills when the step is done. `landed`: an ended update's ✓ may show. */
  step(t, s, i, last, tall, landed) {
    const todo = s.mark === "todo";
    const done = s.mark === "done" && (tall || landed);
    const height = tall ? 62 : 52;
    const id = `${tall ? "run" : "end"}-${i}`;
    return h_flex().id(`update-step-${i}`).relative().flex_none().w_full().min_h(height).items_start().gap(16)
      .when(!last, (el) => el.child(div().absolute().left((DOT - 1) / 2).top(DOT).bottom(0).w(1).bg(t.border))
        .child(this.move(div().id(`update-line-${id}`).absolute().left((DOT - 2) / 2).top(DOT).w(2).h(done ? height - DOT : 0), ["height"], FILL).bg(BLUE)))
      .child(div().relative().flex_none().w(DOT).h(DOT).child(this.dot(t, s.mark === "done" ? "todo" : s.mark)).child(this.tick(t, `update-tick-${id}`, done)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().text_size(15).text_color(todo ? t.muted : t.foreground).when(!todo, (el) => el.font_medium()).child(s.label))
        .when(Boolean(s.note), (el) => el.child(div().text_size(13).text_color(t.muted).child(s.note))));
  }

  body(t, v, look) {
    const el = v_flex().id("update-body").flex_1().min_h(0).px(PAD).pt(16).overflow_y_scrollbar().when(this.scroll !== null, (b) => b.track_scroll(this.scroll));
    // Each row is a child of its own: the scroll handle counts them.
    return el.children(bodyRows(v).map((r, i) => (r.kind === "said" ? this.said(t, r.said) : r.kind === "step" ? this.step(t, r.step, i, r.last, v.kind === "updating", look.tick)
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
      .child(this.rehearsal ? (this.calm ? "Reduce motion is on, so nothing moves" : "Nothing is installed") : v.kind === "updating" ? "Keeps going if you close this" : this.words(this.show?.root ?? ""));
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
    const look = lookAt(this.trip, Date.now());
    const root = this.tabs.open(v_flex().id("kit-update").size_full().min_h(0).rounded(8).overflow_hidden().bg(t.background), (e, kcx) => this.key(e, kcx))
      .child(this.hero(t, v, look))
      .child(this.body(t, v, look))
      .child(this.foot(t, v));
    return this.tabs.shut(root, cx);
  }
}
