// The urgency rail: every Claude in every space, grouped by space in Herdr's
// order, so cards stay put, or Active first (order.js, its buttons at the top); the focused one carries a bar (here.js). Draws from shared("herdr-kit") (published by herdr-signals).
// Click a card to expand it in place and answer the Claude from there
// (expand.js draws it); double-click, or ↗ open, spotlights that Claude from any
// view (land.js spotClick). Chips, strip cards and share mode go by cardClick. Props: compact
// draws one row of chips (the grid's overflow strip); strip draws the current
// space's other Claudes as cards beside a spotlight. Chips and strip cards
// don't expand: a click there still jumps.
import { View, div, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, focused, home, nextCommand, notify as post, openOverlay, panes, props, run, settings, setShared, shared, theme } from "herdr";
import { OpenCard } from "./expand.js";
import { chipSize, openHead } from "./fit.js";
import { CELL, CELL_GAP, arrowAction, arrowButton, flaring, listArrows, spansOf, stripArrows, switchVia } from "./arrow.js";
import { CARD_FLARE, CARD_PAD, CHIP_FLARE, CHIP_PAD, QUIET_PAD, cardTheme, hereBar, hereFill, hereOutline, hoverFill, railRows, restTheme, scrollStep, OPEN_FLARE } from "./here.js";
import { LOOSE_HEAD_AFTER_TRAY, LOOSE_HEAD_PT, ROW_GAP, TRAY_GAP, TRAY_H_PAD, TRAY_PAD, TRAY_RADIUS, ground, headingInk, trayLook } from "./tray.js";
import { COLD_LABEL, coldInLabel, coldInTip, coldTip, planLabel, planTip, subsLabel, subsTip } from "./marks.js";
import { MultiReply } from "./multi-ui.js";
import { QUICK } from "./multi.js";
import { isRemote, saidGist, saidLines } from "./answer.js";
import { stoppedLine, stoppedMark, stoppedRows } from "./stuck.js";
import { resumeRow, sleepPill } from "./resume.js";
import { keyboardLanding, spotClick } from "./land.js";
import { agentLine, linesFor, tabClick } from "./lines.js";
import { Ladder, fitSpan, onLadder, piece } from "./ladder.js";
import { focusRing, lineRing, rowRing } from "./ring.js";
import { donePlan, openPlan, runRoom } from "./run-fit.js";
import { isKey, keyAt, keysOf } from "./rail-keys.js";
import { Stops, drawingWith, named, pillStop, rowId, spoken, stateWords, stepRow, stop } from "./stops.js";
import { CHOICE_GAP, HEAD_GAP, listedAgents, orderChoices, orderNote } from "./order.js";
import { STRIP_LINE, STRIP_PLAIN, buttonLines, dropLines } from "./strip-lines.js";
import { FIRST_STOP, HOOKS_COMMAND, emptyCard, hooksCard } from "./first-open.js";
import { WORDS_FROM, previewSpec, readLabel, readSay, showLabel, showSay } from "./unfold.js";
import { askText, awayText, awayTip, firstOpenRun, BLUE, Flares, ORANGE, PILL_INK, maskModel, useTheme, RunGate, asksBadge, canCompact, cardClick, commandPreview, cardMark, commandLine, confirmRun, copyCommand, ctxEdge, ctxFigure, ctxMeter, heldRun, dismissRun, dismissRuns, gapText, goLabel, hiddenRuns, hiddenText, launchStatus, mark, modelChip, openItems, openRunLog, outline, pill, placeFolder, planCounts, planRuns, pressRun, ranAgo, ranClean, runCard, sayToast, runKey, runPlace, runStatus, runText, runningText, runTick, setPillHook, showRuns, undelivered, visibleRuns, waitPill, waitsOn, snoozeControls, snoozeGlyph, snoozeLabel, snoozeSet, settleSet, waited, withCard } from "./look.js";

/** Every notification goes through here, so kit-toast can show the kit's own words while sharing. */
const notify = (n) => sayToast(n, { shared, setShared, notify: post });

const READ_BACK_MS = 60; // after a dialog closes, Herdr's own hand-over of the keyboard comes first
const REACH_FRESH_MS = 5_000; // an older ask for the keyboard is one nobody waits for any more
// Herdr's window, and a text box, take Tab before on_key_down hears it: the box types it. Bindings in the
// rail's own key context, and in a box inside it, come first.
const KEYS = "KitRail";
const TABS = Object.fromEntries(["kit-rail-next", "kit-rail-prev"].map((action, i) => [action, keysOf("step")[i]]));
let bound = false; // the keymap is the app's: once is enough
const NOTE_TOP = 30; // px: just under the order buttons' row
const BOX_EDGE = 4; // px kept in view over and under the part of an open card scrolled to
const LOOK_MS = 200; // how often the rail looks whether the keyboard is still on it: nothing tells it when it goes
const LEFT_FOR = 1000; // ms after the keyboard was sent to a terminal in which a button that goes doesn't call it back
const SPINNER = "mods/workspace-chrome/spinner.svg";
const LIST_PAD = 8; // the rail list's p(8)
const CHIP_GAP = 4; // between two chips
const zoomed = (px) => px / (settings()?.zoom || 1); // Herdr tells sizes in window px

/**
 * A Claude's open-card badge, or null. On a blocked, awake Claude it carries
 * the pulsing needs-you glyph and replaces the attention glyph, so the card
 * shows that glyph once, with the count beside it. A stale one's glyph fades, but never on the row you're in (`current`).
 */
function asksFor(a, current = false) {
  const items = openItems(a);
  if (a.status === "working" || a.away || a.stopped || items.length === 0) return null;
  const blocked = !a.snoozed && a.attention.kind === "blocked";
  return asksBadge(items, a.card_stale && !blocked && !current, blocked && a.attention.pulse);
}

/** The small marks beside a name (sub-agents, plan progress, cold cache), each with its tooltip. */
function marks(a, t) {
  const out = [];
  const one = (id, text, tip, color) => out.push(div().id(`${id}-${a.address}`).flex_none().text_size(10.5).text_color(color).tooltip(tip).child(text));
  const subs = subsLabel(a.subagents);
  if (subs) one("subs", subs, subsTip(a.subagents), t.muted);
  const plan = planLabel(a.plan_progress);
  if (plan) one("plan", plan, planTip(a.plan_progress), t.muted);
  const soon = coldInLabel(a.cold_in);
  if (typeof a.cold === "number") one("cold", COLD_LABEL, coldTip(a), t.dim);
  else if (soon) one("cold", soon, coldInTip(a.cold_in), t.dim);
  return out;
}

/** What stands for an agent whose machine can't be reached: that it can't, since when, and Herdr's reason on hover. */
const awayLine = (a, t, id) => div().id(`${id}-${a.address}`).truncate().text_size(11).font_medium().text_color(t.foreground).tooltip(awayTip(a.away)).child(awayText(a.away));

/** The glyph for what an agent wants of you: ■ for one that stopped without finishing, else look.js's mark. */
const needMark = (a) => (a.stopped ? stoppedMark() : mark(a.attention.kind, a.attention.pulse));

function statusGlyph(a, t) {
  if (a.status === "working") return svg(SPINNER).size(11).flex_none().text_color(t.working).spin(900);
  if (a.away) return div().flex_none().text_size(11).text_color(t.muted).child("⊘");
  if (a.status === "idle") return div().flex_none().text_color(t.dim).child("·");
  return null;
}

// Linked or actionable badges use the same foreground as the card title.
function hintColor(a, t) {
  return a.badge?.url || a.badge?.action || a.badge?.tone === "bright" ? t.foreground : t.dim;
}

/** Tells the add-on that owns `id` it was pressed; herdr-signals' press command sets the same key. */
function press(id) {
  setShared("kit.addon.press", { id, at: Date.now() });
}

/** The hint line. With a badge link, a click opens it; with a badge action, a right-click presses it. */
function hintLine(a, t) {
  const el = div().id(`hint-${a.address}`).truncate().text_size(11).text_color(hintColor(a, t)).child(a.hint);
  const b = a.badge;
  if (!b?.url && !b?.action) return el;
  return el.font_medium()
    .when(Boolean(b.action), (e) => e.tooltip(`Right-click: ${b.action.tip}`)
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); press(b.action.id); }))
    .when(Boolean(b.url), (e) => lineRing(stop(e, `hint-${a.address}`, named(`Open ${spoken(a.hint)}`), "link"), t).cursor_pointer().hover((s) => s.underline())
      .on_click((_e, cx) => { cx.stop_propagation(); cx.open_url(b.url); }));
}

const hasPr = (a) => a.pr?.state === "OPEN" && Boolean(a.pr.masked || a.pr.url);

/** The PR line for an open or draft PR. Click opens it on GitHub. */
function prLine(a, t) {
  const pr = a.pr;
  if (!hasPr(a)) return null;
  if (pr.masked && pr.state === "OPEN") return div().id(`pr-${a.address}`).truncate().text_size(11).text_color(t.muted).child(`PR${pr.draft ? " draft" : ""}`);
  return lineRing(stop(div().id(`pr-${a.address}`), `pr-${a.address}`, named(`Open PR ${pr.number}${pr.draft ? ", a draft" : ""}`), "link"), t).truncate().text_size(11).font_medium().text_color(t.foreground)
    .cursor_pointer().hover((s) => s.underline())
    .on_click((_e, cx) => { cx.stop_propagation(); cx.open_url(pr.url); })
    .child(`PR #${pr.number}${pr.draft ? " draft" : ""} ↗`);
}

/** "18%" beside the name once context runs low (ctxMeter decides). */
function ctxBadge(a, t) {
  return ctxFigure(ctxMeter(a.ctx_left), t);
}

/** A done card's peek: the last reply's first paragraph on one line; hover for all of it, click to open the card. */
function saidPeek(a, t) {
  return div().id(`said-${a.address}`).truncate().text_size(11).italic().text_color(t.muted)
    .tooltip(saidLines(a).join("\n"))
    .child(`“${saidGist(a)}”`);
}

/**
 * A card or chip was clicked: jump to the Claude, then, when `cx` is given, put the
 * keyboard on its terminal (land.js). The alert arrow passes no `cx`: it switches
 * but leaves the keyboard where it is. `spot` always spotlights it (land.js spotClick),
 * and `tab` opens its own tab (lines.js tabClick).
 */
function click(a, cx = null, spot = false, tab = false) {
  if (a.away?.gone) {
    notify({ title: `Can't reach ${a.away.machine}`, body: `${a.name}'s terminal opens again when it is back.`, level: "info" });
    return;
  }
  const g = { ...(shared("kit.grid") ?? {}), view: shared("kit.view") };
  const act = (spot ? spotClick : tab ? tabClick : cardClick)(a.address, a.space, g);
  const land = cx ? keyboardLanding(act, a.space) : null;
  if (land?.request) setShared("kit.land", { ...land.request, at: Date.now() });
  if (act.spotlight) setShared("kit.spotlight", act.spotlight);
  else if (act.grid) {
    // Focus first (it switches spaces), then open the grid; herdr-signals
    // lands the cursor on that Claude's tile once the grid is built.
    run("agent.focus", { terminal: act.grid });
    setShared("kit.gridFocus", { address: act.grid, at: Date.now(), ...(act.spot ? { spot: true } : {}) });
    setShared("kit.viewWant", "grid");
  } else run("agent.focus", { terminal: act.focus });
  if (land) run("pane.focus", { terminal: land.terminal });
}

/** Hides one Run card on the rail and the pane header. */
/** The rail's Clear: dismisses every Run card `list` of the Claude at `address`. */
function clearRuns(address, list) {
  setShared("kit.runsDismissed", dismissRuns(shared("kit.runsDismissed"), shared("herdr-kit")?.agents, address, list));
}

/** Asks the mod that offered (the model's runOpen) to open these Run cards: ids only, it reads the cards from the model. */
function popOut(address, ids) {
  setShared("kit.run.open", { at: Date.now(), address, ids });
}

/** Shows the Run cards of the Claude at `address` that were dismissed. */
function showHidden(address) {
  setShared("kit.runsDismissed", showRuns(shared("kit.runsDismissed"), address));
}

function dismiss(address, r) {
  setShared("kit.runsDismissed", dismissRun(shared("kit.runsDismissed"), shared("herdr-kit")?.agents, address, r));
}

/** Snoozes a Claude ("15m", "1h", "done"), wakes it (null), or settles ("settle") or unsettles ("unsettle") it. */
function snooze(address, choice, status = null) {
  if (choice === "settle" || choice === "unsettle") {
    setShared("kit.settle", settleSet(shared("kit.settle"), address, status));
    return;
  }
  setShared("kit.snooze", snoozeSet(shared("kit.snooze"), address, choice));
}

/** Whether a pointer move is outside the element that heard it. False when the move doesn't say where that is. */
function pointerOff({ position: p, bounds: b }) {
  return Boolean(p && b) && (p.x < b.x || p.y < b.y || p.x > b.x + b.width || p.y > b.y + b.height);
}

/** What a row of the rail's list is known by from draw to draw. */
const rowKey = (r) => `${r.kind}:${r.a?.address ?? r.r?.id ?? ""}`;
/** What a row has under its card: its tray's foot and the gap after it, on the tray's last row. */
const underCard = (row) => (["last", "only"].includes(row.tray.pos) ? TRAY_PAD + TRAY_GAP : 0);

export default class Rail extends View {
  init(_props, cx) {
    this.flares = new Flares();
    this.copied = null;
    this.gate = new RunGate();
    this.unfolded = new Map(); // runKey -> {key, pulled} of each Run card shown whole
    this.readFrom = null; // the button whose dialog has the keyboard, when keys opened it
    this.reachSeen = null; // the last kit.railReach answered
    this.previewShut = shared("kit.previewShut") ?? null; // when a dialog last closed, as last seen
    this.handle = cx.focus_handle();
    this.stops = new Stops(() => cx.focus_handle());
    this.watching = null; // the timer that looks, while an element here has the keyboard
    this.byKeys = false; // last driven by keys, not the mouse
    this.rowOf = {}; // address -> its row's place in the list, as last drawn
    // Scrolls the focused Claude's card into view when focus moves (here.js).
    this.scroll = ScrollHandle.new();
    this.lastFocus = undefined;
    this.listAt = null; // where the list, the strip or the chip row is: {left, view, full} (arrow.js listArrows)
    this.looking = null; // the timer that looks, while an agent there waits
    this.pick = () => null; // that place -> the arrows it asks for, as last drawn
    this.tall = new Map(); // a row of the rail's list -> its height, as Herdr tells it
    this.cards = new Map(); // address -> its closed card's height
    this.wide = new Map(); // address -> its chip's width
    this.ladders = new Map(); // address -> where each part of its closed card is (ladder.js)
    this.following = null; // the agent whose closed card is kept in view part by part, so a new height needs a draw
    this.markAt = null; // the row the text box's mark is drawn after (markBox)
    this.markSeen = null; // the place last scrolled to for it
    this.answer = new OpenCard(this.handle, (a, jcx) => click(a, jcx, true));
    this.answer.nav = { current: () => this.stops.current(), toRow: (address) => this.stops.focus(rowId(address)), byKeys: () => this.byKeys };
    this.multi = new MultiReply((a, rcx) => {
      if (this.answer.open?.address !== a.address) this.answer.clicked(a, {}, rcx);
      this.reveal = a.address;
    });
    // A rail starts with no card open, whatever the last one left behind. The strip and chip-row
    // copies come and go beside it (the grid), and its card may be open then.
    if (!checking() && !props()?.strip && !props()?.compact && shared("kit.railOpen")) setShared("kit.railOpen", null);
    if (!checking() && !bound) {
      cx.bind_keys(Object.entries(TABS).flatMap(([action, keystroke]) => [KEYS, `${KEYS} > Input`].map((context) => ({ keystroke, action, context }))));
      bound = true;
    }
    // "focusable": pane.go hands the rail the keyboard with "focus".
    cx.spawn(async (acx) => {
      for (;;) {
        const c = await nextCommand();
        this.command(c, acx);
      }
    });
  }

  async close() {
    this.answer.release();
  }

  /** "reach": the kit's key (cmd-shift-r) for the rail's full list, and back again. "focus": Herdr's pane.go came onto this copy. */
  command(c, cx) {
    if (c === "reach" && !props()?.strip && !props()?.compact) {
      if (this.hasKeyboard()) this.leave();
      else this.arrive();
    } else if (c === "focus" && !(this.readFrom && this.stops.focus(this.readFrom))) this.arrive();
    this.readFrom = null;
    cx.notify();
  }

  /** The dialog opened from here by keys closed: Herdr gives the keyboard to the terminal, so take it back to the button. */
  backFromRead(cx) {
    const at = shared("kit.previewShut") ?? null;
    if (at === this.previewShut) return;
    this.previewShut = at;
    if (!this.readFrom) return;
    cx.timer.after(READ_BACK_MS, (acx) => this.command("focus", acx));
  }

  /** cmd-shift-r brought this rail back from hidden (herdr-signals handRail): the keyboard comes with it, once Herdr has drawn it. */
  broughtBack(cx) {
    const at = shared("kit.railReach")?.at ?? null;
    if (at === null || at === this.reachSeen || props()?.strip || props()?.compact) return;
    this.reachSeen = at;
    if (Date.now() - at > REACH_FRESH_MS) return;
    cx.timer.after(READ_BACK_MS, (acx) => {
      setShared("kit.railReach", null);
      if (!this.hasKeyboard()) this.command("reach", acx);
    });
  }

  hasKeyboard() {
    return this.handle.is_focused?.() === true || Boolean(this.answer.typing) || this.multi.typing || this.stops.current() !== null;
  }

  /** The keyboard comes to the rail: to an open card, else the row of the agent you're in, else the first row. */
  arrive() {
    this.answer.remember();
    for (const u of this.unfolded.values()) u.pulled = false; // you came by yourself, so folding a card keeps you here
    if (shared("kit.land")) setShared("kit.land", null); // a jump still handing the keyboard to its terminal
    this.byKeys = true;
    if (this.answer.open || !this.toHome()) this.handle.focus();
  }

  toHome() {
    const list = this.lastListed ?? [];
    const at = list.find((a) => a.address === focused()?.terminal) ?? list[0];
    return this.stops.focus(at ? rowId(at.address) : FIRST_STOP);
  }

  /** The keyboard goes back to the terminal it came from, else the one you're in. */
  leave() {
    if (!this.answer.back) this.answer.back = { terminal: focused()?.terminal ?? null };
    this.answer.goBack();
  }

  /** Every key on the rail. Moving the keyboard only moves it: Enter or Space on a row or a button is what presses it. */
  key(e, cx) {
    const ks = e.keystroke;
    this.byKeys = true;
    this.readFrom = null;
    const at = this.stops.current();
    const open = this.answer.open;
    const whole = isKey("fold", ks) && at ? this.unfoldedAt(at.id) : null;
    if (whole) {
      this.fold(whole);
      cx.stop_propagation();
      cx.notify();
      return;
    }
    if (this.multi.key(e, cx, Boolean(open))) {
      if (!at) this.handle.focus(); // its text box went with the selection
      return;
    }
    if (open && this.answer.key(e, cx)) return;
    const across = Boolean(props()?.strip || props()?.compact);
    const way = across ? keyAt("across", ks) : keyAt("move", ks);
    if (isKey("step", ks)) this.tab(keyAt("step", ks) === 1, at);
    else if (way >= 0) {
      if (!at && !this.handle.is_focused?.()) return; // a text box's own
      const to = at ? stepRow((this.lastListed ?? []).map((a) => a.address), at, way === 1 ? 1 : -1, this.rowOf) : null;
      if (to) this.stops.focus(rowId(to));
      else if (!at) this.toHome();
    } else if (isKey("close", ks)) this.leave();
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  /** Tab and Shift-Tab: the next or previous button as drawn. From the rail itself, or a text box in it, to a place of the rail's own. */
  tab(back, at) {
    const { open, typing } = this.answer;
    const go = !back && open && typing ? { deny: "perm-go", reply: "reply-go" }[typing] ?? "menu-go" : null;
    // After a send that didn't go through, the buttons that say what to do stand in for Send.
    if (go && [go, "fail-again", "fail-open"].some((id) => this.stops.focus(`${id}-${open.address}`))) return;
    if (this.multi.typing && this.stops.focus(back ? "multi-clear" : `multi-q-${QUICK[0]}`)) return;
    if (at || !this.hasKeyboard()) globalThis.window?.[back ? "focus_prev" : "focus_next"]?.();
    else if (open) this.stops.focus(rowId(open.address));
    else this.toHome();
  }

  /** Whether `a`'s row shows the buttons a hover shows: the pointer or the keyboard is on it. */
  active(a) {
    return this.hoverCard === a.address || this.keyRow === a.address;
  }

  /**
   * Keeps `hoverCard`, the row the pointer is on. Herdr's own report of the pointer leaving is lost when a dialog lay over
   * the row in between, so the row under the pointer also follows each move in the window, and is left once one is outside
   * it. Any other row takes a move over it for the pointer coming, since Herdr may still think it never left. Neither
   * needs a timer, and with nothing hovered nothing follows the pointer beyond the rows.
   */
  pointed(el, address) {
    const on = this.hoverCard === address;
    const set = (to, cx) => { if (this.hoverCard !== to) { this.hoverCard = to; cx.notify(); } };
    const left = (cx) => { if (this.hoverCard === address) set(null, cx); };
    return el.on_hover((h, cx) => (h ? set(address, cx) : left(cx)))
      .when(on, (e) => e.on_window_mouse_move((ev, cx) => { if (pointerOff(ev)) left(cx); }))
      .when(!on, (e) => e.on_mouse_move((_ev, cx) => set(address, cx)));
  }

  /** Whether the keyboard moved since the last draw without one (a key the window handled). */
  moved(cx) {
    if ((this.stops.current()?.id ?? null) !== this.keyAt) cx.notify();
  }

  /**
   * While an element here has the keyboard, looks whether it still does. Esc asks for a redraw and for the terminal,
   * and Herdr moves the keyboard after that redraw, which drew the row as if it had stayed; nothing comes later.
   */
  watchKeyboard(cx) {
    if (this.keyAt === null) { this.watching?.cancel(); this.watching = null; } else this.watching ??= cx.timer.every(LOOK_MS, (acx) => this.moved(acx));
  }

  /** After the rows are drawn: keeps the row with the keyboard in view, and gives a keyboard whose button or row went a place to be. */
  keepKeyboard(cx) {
    const lost = this.stops.end();
    drawingWith(null);
    setPillHook(null);
    const now = this.stops.current();
    this.keyAt = now?.id ?? null;
    this.watchKeyboard(cx);
    // In an open card the mark has it (markBox): asking for the whole card would undo that.
    if (now && now.n >= 0 && now.n !== this.markAt && (now.row !== this.keptRow || now.n !== this.keptN)) this.toRow(now.n);
    this.keptRow = now?.row ?? null;
    this.keptN = now?.n ?? -1;
    const list = (this.lastListed ?? []).map((a) => a.address);
    const was = this.wasListed ?? [];
    this.wasListed = list;
    // An agent being opened, or a card closed back to its terminal: the keyboard is on its way there.
    if (!lost || shared("kit.land") || Date.now() - this.answer.wentBack < LEFT_FOR) return;
    cx.timer.after(0, (acx) => {
      const i = was.indexOf(lost.row);
      const near = list.includes(lost.row) ? lost.row : i >= 0 ? list[Math.min(i, list.length - 1)] : null;
      // In an open card the rail itself takes the keys, as when the card opened: numbers pick, Enter sends a pick.
      if (!near || this.answer.open?.address === near || !this.stops.focus(rowId(near))) this.handle.focus();
      acx.notify();
    });
  }

  /**
   * The model chip of a Claude at the width its row has: the strip's cards are 220
   * wide, the rail reports its own (on_size_change in render), and none yet is "full".
   */
  modelChip(a, t) {
    const width = props()?.strip ? 220 : this.width;
    // The rail's rows sit in a tray (it takes TRAY_H_PAD of the width); the strip's cards don't.
    return modelChip(a.model ?? null, t, chipSize(width, a.name.length, { pad: props()?.strip ? 0 : TRAY_H_PAD, icon: Boolean(a.model?.icon), coldIn: coldInLabel(a.cold_in) !== null }));
  }

  /** The open card, drawn by expand.js. */
  expanded(a, base, current = false) {
    const t = cardTheme(base, shared("kit.here"), current);
    const mark = a.card && !a.stopped;
    const fit = openHead(this.width, {
      name: a.name, glyph: a.snoozed ? snoozeLabel(a) : null, mark, ctx: ctxMeter(a.ctx_left)?.figure ?? null,
      icon: Boolean(a.model?.icon), model: { full: a.model?.label ?? "model ?", short: a.model?.short ?? "?", letter: a.model?.letter ?? "?" },
    });
    const glyph = a.snoozed ? snoozeGlyph(t.dim, snoozeLabel(a)) : needMark(a) ?? statusGlyph(a, t);
    const meta = [
      a.away ? () => awayLine(a, t, "away-open") : null,
      a.stopped ? () => stoppedLine(a, t) : null,
      a.attention.kind === "blocked" && !a.stopped && a.attention.since ? () => div().text_size(11).text_color(t.muted).child(`waiting ${waited(a.attention.since)}`) : null,
      a.attention.kind === "done" && a.attention.since ? () => div().text_size(11).text_color(t.muted).child(`done ${waited(a.attention.since)} ago`) : null,
      a.hint ? () => hintLine(a, t) : null,
      hasPr(a) ? () => prLine(a, t) : null,
      a.status === "working" && a.tool ? () => div().truncate().text_size(11).text_color(t.dim).child(a.tool) : null,
    ].filter(Boolean);
    return this.answer.draw(a, t, {
      glyph,
      fit,
      mark: mark ? cardMark(a.card, a.attention.kind === "blocked" ? ORANGE : BLUE) : null,
      chip: modelChip(a.model ?? null, t, fit.chip),
      ctx: ctxBadge(a, t),
      edge: ctxEdge(ctxMeter(a.ctx_left), base, 7),
      meta,
      runs: () => this.runRows(a, t),
      font: typeof settings()?.font_family === "string" ? settings().font_family : null,
      overlay: this.flares.overlay(a.address, OPEN_FLARE),
      here: current ? hereBar(shared("kit.here"), t) : null,
      current,
      hereTones: shared("kit.here"),
    });
  }

  /**
   * The ▶ button of a card or sequence (`gk`), through the gate: a card that
   * already ran clean arms on a press and the button becomes Cancel. `what` names it when spoken.
   */
  goPill(t, id, gk, label, clean, start, what, color = t.needsInk ?? ORANGE) {
    if (this.gate.armed(gk, Date.now())) return pill(t, id, "Cancel", (_e, cx) => { this.gate.cancel(gk); cx.notify(); }, PILL_INK, `Cancel running ${what} again`);
    return pill(t, id, label, (_e, cx) => pressRun(this.gate, gk, clean, start, cx), color, `${{ "▶ Again": "Run again:", "▶ Retry": "Retry" }[label] ?? "Run"} ${what}`);
  }

  /** The armed card's own line: "▶ Run again" on the left, away from the button. */
  againLine(t, id, gk, start, what) {
    return h_flex().gap(6).items_center().pt(2)
      .child(pill(t, id, "▶ Run again", (_e, cx) => confirmRun(this.gate, gk, start, cx), t.needsInk ?? ORANGE, `Yes, run ${what} again`))
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.muted).child("It already ran clean."));
  }

  /** Why a press came to nothing (look.js launchStatus), or a run never finished (runStatus), under its card or set; null in the strip, which has it on the status (statusTip). */
  launchLine(t, id, l) {
    if (props()?.strip) return null;
    return div().id(id).text_size(10.5).text_color(t.muted).child(l.tip);
  }

  /** In the strip, `el` (a run's status) with its reason as a tooltip: there is no room for launchLine. */
  statusTip(el, id, tip) {
    return props()?.strip && tip ? el.id(id).tooltip(tip) : el;
  }

  /** A result that didn't reach the agent, with Copy for the text it would have got (look.js undelivered). */
  lostLine(t, key, l) {
    const k = `note-${key}`;
    return h_flex().id(`run-note-${key}`).gap(5).items_center().pt(2)
      .child(div().id(`run-note-tx-${key}`).flex_1().min_w(0).truncate().text_size(10.5).font_medium().text_color(t.needsInk ?? ORANGE).tooltip(`${l.text}\n${l.tip}`).child(l.text))
      .child(pill(t, `run-note-cp-${key}`, this.copied === k ? "✓ Copied" : "Copy result", (_e, cx) => copyCommand(this, k, l.message, cx), null, "Copy the result it didn't get"));
  }

  /** The unfolded card the button `id` belongs to, as its runKey, or null. */
  unfoldedAt(id) {
    for (const [k, u] of this.unfolded) if (id.startsWith("run-") && id.endsWith(`-${u.key}`)) return k;
    return null;
  }

  /** Shows a Run card whole. Its button, now Hide, has the keyboard: never ▶ Run. */
  unfold(a, r, key) {
    const pulled = !this.byKeys && !this.answer.open; // a click took it from the terminal
    if (pulled) this.answer.remember();
    this.unfolded.set(runKey(a.address, r), { key, pulled });
    this.stops.focus(`run-pv-${key}`);
  }

  /**
   * Folds it again. The keyboard goes back to a terminal when a click took it from there (the one you're in now, for
   * a `click` on Hide: it may be another since), else stays on the button.
   */
  fold(k, click = false) {
    const { key, pulled } = this.unfolded.get(k);
    this.unfolded.delete(k);
    if (!pulled || this.answer.open) { this.stops.focus(`run-pv-${key}`); return; }
    const f = click ? focused() : null;
    if (f?.terminal) this.answer.back = { pane: f.pane, terminal: f.terminal };
    this.leave();
  }

  /** Opens `steps` whole in a dialog over the window. */
  read(a, steps, id) {
    this.readFrom = this.byKeys ? id : null;
    try {
      openOverlay(previewSpec(a.address, steps));
    } catch (e) {
      console.log(`kit-rail: the Run preview failed to open (${e})`);
      notify({ title: "The steps can't be shown yet", body: "Restart Herdr to load the new dialog (kit-preview).", level: "warning" });
    }
  }

  /** The button that shows a card whole, or hides it again. In the strip's short cards it opens the dialog. */
  showPill(a, r, key, t, wide) {
    const id = `run-pv-${key}`;
    const k = runKey(a.address, r);
    if (this.unfolded.has(k) && !props()?.strip) return pill(t, id, "▾ Hide", (_e, cx) => { this.fold(k, !this.byKeys); cx.notify(); }, null, `Hide the whole command of ${r.label}`);
    const text = runText(r);
    return pill(t, id, showLabel(text, wide), (_e, cx) => { if (props()?.strip) this.read(a, [r], id); else this.unfold(a, r, key); cx.notify(); }, null, showSay(r.label, text))
      .tooltip("Read the whole command, where it runs and in which folder");
  }

  /** A card's whole command under where it runs: the text Copy and ▶ Run use. */
  wholeCommand(a, r, key, t) {
    const place = runPlace(a.address, panes());
    const font = typeof settings()?.font_family === "string" ? settings().font_family : null;
    const line = (...parts) => h_flex().w_full().flex_wrap().gap_x(4).text_size(11).text_color(t.muted)
      .children(parts.filter(Boolean).map(([text, strong]) => div().min_w(0).when(Boolean(strong), (el) => el.font_semibold().text_color(t.foreground)).child(text)));
    return v_flex().id(`run-full-${key}`).w_full().my(3).px(8).py(6).gap(3).rounded(5).border(1).border_color(t.border).bg(t.background)
      .children(place ? [line(["Runs in a new terminal under"], [a.name, true], place.machine && [`on ${place.machine}`, true]), line(["Folder"], [placeFolder(place, home()), true])]
        : [div().text_size(11).font_medium().text_color(t.foreground).child("⚠ The agent's pane is gone, so it can't run")])
      .child(v_flex().w_full().pt(3).gap(3).children(runText(r).split("\n").map((l, i) => commandLine(t, `run-line-${key}-${i}`, l, font))));
  }

  /**
   * One Run card. Line one is the label (full width, so it isn't cut for the
   * buttons) and its last result; line two is the command's first working line (commandPreview) with
   * ▶ Run, Copy and ✕. A card that ran clean folds to one quiet line:
   * ✓, the label, log, ▶ Again and ✕, or two where they don't fit beside the label (run-fit.js). Hover the label or command for the full text, or press ▸ to
   * unfold a card on its own (a set's steps are read in its dialog).
   * A press that hasn't shown up as a run yet unfolds it and says how it stands; `held`
   * is a set whose own press is still starting (`launchOf` its first step). A result that never reached the agent has its own line.
   */
  runRow(a, r, i, t, wait = null, held = false, launchOf = r) {
    const key = `${a.address}-${r.id ?? i}`;
    const first = commandPreview(r.command);
    const st = runStatus(r.state);
    const launch = launchStatus(shared("kit.runLaunch"), a.address, r);
    // A Run all is said on the set's header, not on its first step.
    const said = launch?.n === 1 ? launch : null;
    const running = st?.tone === "run";
    const going = running || held || Boolean(launch?.held) || Boolean(a.away); // nothing runs, and no log opens, where it can't be reached
    // In the grid a press waits for the focus view: its button says so, and a second one lines up behind it (look.js viewThen).
    const strip = Boolean(props()?.strip);
    const after = shared("kit.afterView");
    const opening = said?.held ? askText(after, a.address, { launch: runKey(a.address, r), what: "Run" }) : null;
    const logText = r.state?.log ? askText(after, a.address, { log: r.state.log, what: "log" }) : null;
    // While its Run waits, the last run's log is still the one to open.
    const asked = !running && Boolean(askText(after, a.address, { launch: runKey(a.address, launchOf), what: "" }));
    // A strip card is 220 px wide: what waits takes the room of the command, Copy and ✕.
    const tight = Boolean(opening || logText);
    const lost = undelivered(r.state);
    const own = lost?.batch === 1 && !running ? lost : null;
    const tone = { run: t.foreground, ok: t.doneInk ?? BLUE, bad: t.needsInk ?? ORANGE, dim: t.dim };
    const head = r.step ? `${r.step}/${r.of} ${r.label}` : `▶ ${r.label}`;
    const clean = st?.tone === "ok";
    const start = () => runCard(a.address, [r], { panes, shared, setShared, run, notify });
    const armed = !going && this.gate.armed(key, Date.now());
    // Buttons are made where they are drawn: a Tab stop belongs to the piece it is made in (ladder.js).
    const hasLog = Boolean(logText) || (Boolean(r.state?.log) && (!going || asked));
    const logPill = () => (logText ? waitPill(t, `run-log-wait-${key}`, logText) : pill(t, `run-log-${key}`, "log", () => openRunLog(a.address, r.state.log, { panes, shared, setShared, run, notify }, r.label), PILL_INK, `Open the log of ${r.label}`));
    const xPill = () => pill(t, `run-x-${key}`, "✕", () => dismiss(a.address, r), PILL_INK, `Hide ${r.label}`);
    const alone = !r.step && !this.share;
    const whole = alone && !props()?.strip && this.unfolded.has(runKey(a.address, r));
    const stuck = whole && (going || !runPlace(a.address, panes()));
    const room = runRoom(this.width, { strip, open: !strip && !this.share && this.answer.open?.address === a.address });
    const logWords = logText ?? (hasLog ? "log" : null);
    if (clean && !said && !whole) {
      const label = r.step ? `${r.step}/${r.of} ${r.label}` : r.label;
      const ago = ranAgo(r.state);
      const fit = donePlan(room, { label, ago, log: logWords, go: going ? null : "▶ Again", show: alone ? showLabel(runText(r), false) : null, x: "✕" });
      const buttons = (el) => el
        .when(hasLog, (e) => e.child(logPill()))
        .when(!going, (e) => e.child(this.goPill(t, `run-go-${key}`, key, "▶ Again", true, start, r.label, PILL_INK)))
        .when(alone && fit.show, (e) => e.child(this.showPill(a, r, key, t, false)))
        .when(!fit.up, (e) => e.child(xPill()));
      return piece(`run-${key}`, () => v_flex().id(`run-${key}`).gap(2).mt(2).pt(3).border_t(1).border_color(t.border)
        .child(piece(`run-${key}-head`, () => h_flex().gap(5).items_center()
          .child(div().flex_none().text_size(11).font_semibold().text_color(BLUE).child("✓"))
          .child(div().id(`run-lb-${key}`).flex_1().min_w(0).truncate().text_size(11).text_color(t.foreground).tooltip(`${head}\n✓ exit 0${ago ? `, ${ago}` : ""}\n\n${r.command}`).child(label))
          .when(fit.age, (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(ago)))
          .when(fit.up, (el) => el.child(xPill()))
          .when(!fit.own, buttons)))
        .when(fit.own, (el) => el.child(piece(`run-${key}-buttons`, () => buttons(h_flex().gap(5).items_center().justify_end().flex_wrap()))))
        .when(Boolean(own), (el) => el.child(piece(`run-${key}-lost`, () => this.lostLine(t, key, own))))
        .when(armed, (el) => el.child(piece(`run-${key}-again`, () => this.againLine(t, `run-again-${key}`, key, start, r.label)))), { pad: 2 + 3 + 1, gap: 2 });
    }
    const showWide = (this.width ?? 0) >= WORDS_FROM;
    const why = said ? (said.tip ? said : null) : st?.tip ? st : null;
    const fit = whole || tight ? { cmd: true, up: false, copied: "✓ Copied" } : openPlan(room, {
      before: [going ? null : wait == null ? goLabel(st) : `waits on ${wait}`, logWords], show: alone ? showLabel(runText(r), showWide) : null, x: "✕",
    });
    return piece(`run-${key}`, () => v_flex().id(`run-${key}`).gap(fit.up ? 1 : 2).mt(2).pt(4).border_t(1).border_color(t.border)
      .child(piece(`run-${key}-head`, () => h_flex().gap(5).items_center()
        .child(div().id(`run-lb-${key}`).flex_1().min_w(0).truncate().text_size(11).text_color(t.foreground).tooltip(fit.cmd ? head : `${head}\n\n${r.command}`).child(head))
        .when(Boolean(said) && !opening, (el) => el.child(this.statusTip(div().flex_none(), `run-st-${key}`, said.tip).text_size(10.5).font_medium().text_color(said.held ? t.foreground : t.needsInk ?? ORANGE).child(said.text)))
        .when(Boolean(st) && !said, (el) => el.child(this.statusTip(div().flex_none(), `run-st-${key}`, st.tip).text_size(10.5).font_medium().text_color(tone[st.tone]).child(st.text)))
        .when(fit.up, (el) => el.child(xPill()))))
      .when(whole, (el) => el.child(piece(`run-${key}-whole`, () => this.wholeCommand(a, r, key, t))))
      .child(piece(`run-${key}-buttons`, () => h_flex().gap(5).items_center().when(whole, (el) => el.flex_wrap()).when(!fit.cmd, (el) => el.justify_end().flex_wrap())
        .when(!whole && tight && strip, (el) => el.child(div().flex_1().min_w(0)))
        .when(!whole && fit.cmd && !(tight && strip), (el) => el.child(div().id(`run-cmd-${key}`).flex_1().min_w(0).truncate().text_size(12).font_medium().text_color(t.foreground).tooltip(r.command)
          .when(typeof settings()?.font_family === "string", (el) => el.font_family(settings().font_family))
          .child(first)))
        // A step after a missing or dismissed one can't run: it says what it waits on.
        .when(stuck, (el) => el.child(heldRun(t, `run-held-${key}`, "▶ Run").px(6).py(1).rounded(4).text_size(11).font_medium()))
        .when(!going && !stuck && wait == null, (el) => el.child(this.goPill(t, `run-go-${key}`, key, goLabel(st), clean, start, r.label)))
        .when(!going && wait != null, (el) => el.child(div().flex_none().text_size(10.5).text_color(t.muted).child(`waits on ${wait}`)))
        .when(Boolean(opening), (el) => el.child(waitPill(t, `run-wait-${key}`, opening)))
        .when(hasLog, (el) => el.child(logPill()))
        .when(!tight, (el) => el.child(pill(t, `run-cp-${key}`, this.copied === key ? fit.copied : "Copy", (_e, cx) => copyCommand(this, key, runText(r), cx), null, `Copy the command of ${r.label}`)))
        .when(alone && !tight, (el) => el.child(this.showPill(a, r, key, t, showWide)))
        .when(!tight && !fit.up, (el) => el.child(xPill()))))
      .when(Boolean(why) && !strip, (el) => el.child(piece(`run-${key}-why`, () => this.launchLine(t, `run-${said ? "why" : "stop"}-${key}`, why))))
      .when(Boolean(own), (el) => el.child(piece(`run-${key}-lost`, () => this.lostLine(t, key, own))))
      .when(armed, (el) => el.child(piece(`run-${key}-again`, () => this.againLine(t, `run-again-${key}`, key, start, r.label)))), { pad: 2 + 4 + 1, gap: fit.up ? 1 : 2 });
  }

  /**
   * A numbered set: a header with ▶ Run all, then its steps. A set with a step
   * missing or dismissed says which, offers no Run all, and its later steps
   * can't run. `only` draws just that step of it (stripRuns).
   */
  runSeq(a, g, t, only = null) {
    const seq = g.seq;
    const live = seq.find((r) => r.state?.state === "running");
    const launch = live ? null : launchStatus(shared("kit.runLaunch"), a.address, seq[0]);
    const said = launch && launch.n > 1 ? launch : null;
    const held = Boolean(launch?.held);
    const opening = said?.held ? askText(shared("kit.afterView"), a.address, { launch: runKey(a.address, seq[0]), what: `Run all ${seq.length}` }) : null;
    const going = Boolean(live) || held || Boolean(a.away);
    // One result for the whole run, however many of its steps carry it.
    const lost = live ? null : seq.map((r) => undelivered(r.state)).find((l) => l && l.batch > 1) ?? null;
    const key = `${a.address}-seq-${seq[0].id ?? seq[0].label}`;
    const start = () => runCard(a.address, seq, { panes, shared, setShared, run, notify });
    const armed = !going && this.gate.armed(key, Date.now());
    const whole = g.wait == null;
    const head = whole ? `In order · ${g.of} steps${ranClean(seq) ? " · all ran clean" : ""}` : `In order · ${g.of} steps`;
    return piece(`runs-${key}`, () => v_flex().id(`runs-${key}`).gap(2).mt(2)
      .child(piece(`runs-${key}-head`, () => h_flex().gap(5).items_center().pt(4).border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(11).font_medium().text_color(t.muted).child(head))
        .when(Boolean(live), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.foreground).child(runningText(live.state))))
        .when(Boolean(opening), (el) => el.child(waitPill(t, `run-all-wait-${key}`, opening)))
        .when(Boolean(said) && !opening, (el) => el.child(this.statusTip(div().flex_none(), `runs-st-${key}`, said.tip).text_size(10.5).font_medium().text_color(said.held ? t.foreground : t.needsInk ?? ORANGE).child(said.text)))
        .when(!this.share, (el) => el.child(pill(t, `run-read-${key}`, readLabel(seq.length, (this.width ?? 0) >= WORDS_FROM), () => this.read(a, seq, `run-read-${key}`), null, readSay(seq.length))
          .tooltip("Read every step, where they run and in which folder")))
        .when(!going && whole, (el) => el.child(this.goPill(t, `run-all-${key}`, key, `▶ Run all ${seq.length}`, ranClean(seq), start, `all ${seq.length} steps`, ranClean(seq) ? PILL_INK : undefined)))))
      .when(!whole, (el) => el.child(piece(`runs-${key}-gap`, () => div().id(`run-gap-${key}`).truncate().text_size(10.5).font_medium().text_color(t.needsInk ?? ORANGE)
        .tooltip("The steps after it wait on it. Ask the agent to post the set again.")
        .child(`⚠ ${gapText(g.gaps)}`))))
      .when(Boolean(said?.tip) && !props()?.strip, (el) => el.child(piece(`runs-${key}-why`, () => this.launchLine(t, `run-all-why-${key}`, said))))
      .when(armed, (el) => el.child(piece(`runs-${key}-again`, () => this.againLine(t, `run-all-again-${key}`, key, start, `all ${seq.length} steps`))))
      .when(Boolean(lost), (el) => el.child(piece(`runs-${key}-lost`, () => this.lostLine(t, key, lost))))
      .children(seq.map((r, i) => (only && r !== only ? null : this.runRow(a, r, i, t, waitsOn(g, r) ? g.wait : null, held, held ? seq[0] : r))).filter(Boolean)), { pad: 2, gap: 2 });
  }

  /**
   * The Run cards of a strip card, which is short and doesn't scroll: the first that hasn't run clean, whole (a set
   * with its header, so Run all and Read all too), then how many more the rail has. The strip's height is worked
   * out from this (herdr-signals/grid.js stripHeight).
   */
  stripRuns(a, t, plan, hidden) {
    const g = plan.find((x) => x.card || firstOpenRun(x.seq)) ?? plan[0]; // a set that all ran clean keeps its place in the plan
    const step = g.seq ? firstOpenRun(g.seq) ?? g.seq[0] : null;
    const shown = step ?? g.card ?? g.done[0];
    const rest = plan.flatMap((x) => x.seq ?? x.done ?? [x.card]).filter((r) => r !== shown);
    // A status's own line (why nothing started, a closed terminal) is its tooltip here.
    const row = step ? this.runSeq(a, g, t, step) : this.runRow(a, shown, 0, t);
    if (!rest.length && !hidden) return [row];
    const text = [rest.length ? `+${rest.length} more on the rail` : null, hidden ? hiddenText(hidden) : null].filter(Boolean).join(" · ");
    return [row, h_flex().id(`runs-more-${a.address}`).gap(5).items_center()
      .child(div().id(`runs-more-tx-${a.address}`).flex_1().min_w(0).truncate().text_size(10.5).font_medium().text_color(t.muted)
        .tooltip([...rest.map((r) => (r.step ? `${r.step}/${r.of} ${r.label}` : `▶ ${r.label}`)), "The rail in the focus view shows them all."].join("\n")).child(text))
      .when(hidden > 0, (el) => el.child(pill(t, `runs-show-${a.address}`, "Show", () => showHidden(a.address), PILL_INK, "Show the hidden Run cards")))];
  }

  /**
   * The Claude's Run cards that aren't dismissed: open cards and numbered sets
   * first, the ones that ran clean last. With two or more, a line above them
   * counts them and offers Clear, and, while another mod offers to open Run
   * cards (docs/addons.md), a button that asks it to. The spotlight's strip has room for one (stripRuns).
   */
  runRows(a, t) {
    const plan = planRuns(a, shared("kit.runsDismissed"));
    const rows = () => plan.flatMap((g, i) => (g.seq ? [this.runSeq(a, g, t)] : g.done ? g.done.map((r, k) => this.runRow(a, r, `d${k}`, t)) : [this.runRow(a, g.card, i, t)]));
    const { open, done } = planCounts(plan);
    // Cards hidden with ✕ or Clear stay hidden while the session lists them, so say how many.
    const hidden = hiddenRuns(a, shared("kit.runsDismissed"));
    if (props()?.strip && plan.length) return this.stripRuns(a, t, plan, hidden);
    const more = () => (hidden ? [piece("runs-hidden", () => h_flex().id(`runs-hidden-${a.address}`).gap(5).items_center().mt(4)
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(`▶ ${hiddenText(hidden)}`))
      .child(pill(t, `runs-show-${a.address}`, "Show", () => showHidden(a.address), PILL_INK, "Show the hidden Run cards")))] : []);
    if (open + done < 2) return [...rows(), ...more()];
    const shown = visibleRuns(a, shared("kit.runsDismissed"));
    const words = [open ? `${open} open` : null, done ? `${done} done` : null].filter(Boolean).join(" · ");
    const offer = this.runOpen;
    const ids = offer ? plan.flatMap((g) => g.seq ?? g.done ?? [g.card]).map((r) => r.id).filter(Boolean) : [];
    // Both buttons keep the pill's full text colour: dim is under 4:1 on a card, and muted under 4.5:1 on the focused one.
    const head = () => h_flex().id(`runs-head-${a.address}`).gap(5).items_center().mt(4)
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).font_semibold().text_color(t.muted).child(`▶ RUNS · ${words}`))
      .when(ids.length > 0, (el) => el.child(pill(t, `runs-open-${a.address}`, `⤢ ${offer.label}`, () => popOut(a.address, ids), null, `Open the Run cards in ${offer.label}`).max_w(120).truncate().tooltip(`Open these in ${offer.label}`)))
      .child(pill(t, `runs-clear-${a.address}`, "Clear", () => clearRuns(a.address, shown), null, "Hide every Run card"));
    return [piece("runs-head", head), ...rows(), ...more()];
  }

  /**
   * A Claude with nothing for you (no attention, card, ask, run, hint or PR):
   * one slim line on the rail's own background, so the cards that want you
   * stand out. Working ones keep their tool, quieter, after the name; every
   * quiet word still reads (here.js restTheme, cardTheme on the row you're in),
   * so a snoozed one says so with its glyph and a quieter name, never a fade. Clicks
   * behave as on a card: one expands it, two jump to it.
   */
  quiet(a, base, current) {
    this.ladders.delete(a.address); // one line: nothing to look for in it
    const t = current ? cardTheme(base, shared("kit.here"), true) : restTheme(base, "rail");
    const glyph = a.snoozed ? snoozeGlyph(t.dim, snoozeLabel(a)) : statusGlyph(a, t);
    const m = ctxMeter(a.ctx_left);
    const hidden = hiddenRuns(a, shared("kit.runsDismissed"));
    const withTool = a.status === "working" && Boolean(a.tool);
    const name = current ? t.foreground : a.snoozed ? t.dim : t.muted;
    const el = this.pointed(this.rowStop(div().id(`rail-${a.address}`), a, t, QUIET_PAD), a.address).relative().w_full().pl(QUIET_PAD.l).pr(QUIET_PAD.r).py(QUIET_PAD.y).rounded(6)
      .bg(current ? hereFill(shared("kit.here"), t) : t.chrome)
      .when(!current, (el) => el.hover((s) => s.bg(t.hover)))
      .on_mouse_down("left", () => this.answer.remember())
      .on_click((e, cx) => (this.share ? click(a, cx) : this.answer.clicked(a, e, cx)))
      .child(h_flex().gap(7).items_center()
        .when(!this.share && this.multi.showTick(a, this.active(a) ? a.address : null), (el) => el.child(this.multi.tick(a, t)))
        .when(Boolean(glyph), (el) => el.child(glyph))
        // The name gives way before the chip and ctx figure: it shrinks (min_w 0) and truncates; with no tool text it also takes the spare room.
        .child(withTool
          ? div().flex_shrink_1().min_w(0).truncate().text_size(12).text_color(name).child(a.name)
          : div().flex_1().min_w(0).truncate().text_size(12).text_color(name).child(a.name))
        .when(withTool, (el) => el.child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(a.tool)))
        .children(marks(a, t))
        .when(!this.share && Boolean(this.multi.chip(a, t)), (el) => el.child(this.multi.chip(a, t)))
        .when(hidden > 0, (el) => el.child(pill(t, `quiet-show-${a.address}`, `▶ ${hiddenText(hidden)}`, () => showHidden(a.address), PILL_INK, "Show the hidden Run cards")))
        .child(this.modelChip(a, t))
        .when(Boolean(ctxFigure(m, t)), (el) => el.child(ctxFigure(m, t))))
      .when(canCompact(a), (el) => el.child(h_flex().pt(3).child(this.compactPill(a, t))))
      .when(this.active(a), (el) => el.child(this.hoverRow(a, t)))
      .when(Boolean(m), (el) => el.child(ctxEdge(m, base)))
      .when(current, (el) => el.child(hereBar(shared("kit.here"), t)))
      .border(1).border_color(t.chrome);
    return hereOutline(el, current, a.attention.kind, shared("kit.here"), t, QUIET_PAD);
  }

  /** A card of the spotlight's strip. Its line height is set, since the strip's height is worked out from it (herdr-signals/grid.js STRIP). */
  cell(a, t, current) {
    this.stops.enter(a.address, a.name, this.rowOf[a.address]);
    return this.card(a, t, current).line_height(STRIP_LINE);
  }

  /** `a`'s row as a Tab stop: its name and state, what Enter does (what a click does), and the keyboard's ring. */
  rowStop(el, a, t, pad, opens = !this.share) {
    return rowRing(stop(el, rowId(a.address), `${stateWords(a)}: press to ${opens ? "open its card" : "go to it"}`), t, pad, a.attention.kind === "blocked");
  }

  /** The buttons a row shows while the pointer or the keyboard is on it. The keyboard also gets the badge's right-click action. */
  hoverRow(a, t) {
    const act = this.keyRow === a.address && !this.share ? a.badge?.action : null;
    return h_flex().id(`rail-acts-${a.address}`).pt(3).gap(5).items_center().flex_wrap()
      .child(snoozeControls(t, `rail-zz-${a.address}`, a, (c) => snooze(a.address, c, a.status)))
      .when(Boolean(a.can_sleep) && !this.share, (r) => r.child(sleepPill(a, t)))
      .when(Boolean(act), (r) => r.child(pill(t, `hint-act-${a.address}`, act.tip, () => press(act.id), PILL_INK)));
  }

  /** The "⟲ compact" pill of a Claude at critical context. */
  compactPill(a, t) {
    return this.answer.compactRow(a, t, Boolean(props()?.strip));
  }

  /** True when a Claude has nothing for you: drawn as a slim quiet() line. */
  isQuiet(a) {
    return !a.attention.kind && !a.away?.wanted && !a.card && !a.ask && !a.ask_text && !a.hint && !(a.pr?.state === "OPEN") &&
      visibleRuns(a, shared("kit.runsDismissed")).length === 0 && a.status !== "blocked";
  }

  /** A row of the rail's list, with its height kept in `this.tall` under `key`. */
  row(el, key) {
    return el.on_size_change((size, cx) => { this.tall.set(key, zoomed(size.height)); this.told(cx); });
  }

  /** Herdr told a size: draws again when that moves an arrow, or a part of the closed card the keyboard is on. */
  told(cx, address = null) {
    if (address && address === this.following) cx.notify();
    else if (this.looking) this.look(cx);
  }

  /** Where each part of `address`'s closed card is, as the open card's are kept (ladder.js). */
  ladderOf(address) {
    const had = this.ladders.get(address);
    if (had) return had;
    const ladder = new Ladder((el, key) => v_flex().id(`part-${key}-${address}`).w_full().child(el)
      .on_size_change((size, cx) => { ladder.tall[key] = zoomed(size.height); this.told(cx, address); }), {});
    this.ladders.set(address, ladder);
    return ladder;
  }

  /** What a strip card leaves out so its buttons are whole (strip-lines.js); nothing on the rail, whose cards are as tall as they need. */
  dropped(a) {
    if (!props()?.strip || a.stopped || visibleRuns(a, shared("kit.runsDismissed")).length) return new Set();
    const blocked = a.attention.kind === "blocked";
    const act = this.keyRow === a.address && !this.share ? a.badge?.action?.tip : null;
    const lines = [
      a.hint && { key: "hint", link: Boolean(a.badge?.url || a.badge?.action) }, hasPr(a) && { key: "pr", link: true }, a.away && { key: "away", link: true },
      (blocked ? a.ask : a.card && a.ask_text) && { key: "ask" }, saidGist(a) && !a.away && { key: "said" },
      (blocked || a.attention.kind === "done") && a.attention.since && { key: "since" }, a.status === "working" && a.tool && { key: "tool" },
    ].filter(Boolean);
    return dropLines(lines, this.stripTall ?? STRIP_PLAIN, {
      needs: blocked, compact: canCompact(a), hidden: hiddenRuns(a, shared("kit.runsDismissed")) > 0,
      buttons: this.active(a) ? buttonLines(a, [a.can_sleep && !this.share ? "☾ Sleep" : null, act].filter(Boolean)) : 0,
    });
  }

  /** A closed card. On the rail its parts are pieces, each measured, so Tab can bring the right one into view (closedBox). */
  card(a, base, current, expandable = false) {
    if (!expandable) return this.cardBody(a, base, current, false);
    const ladder = this.ladderOf(a.address);
    ladder.begin((a.attention.kind === "blocked" ? 2 : 1) + CARD_PAD.y, 2);
    onLadder(ladder);
    try { return this.cardBody(a, base, current, true); } finally { onLadder(null); }
  }

  cardBody(a, base, current, expandable) {
    const gone = this.dropped(a);
    const t = current ? cardTheme(base, shared("kit.here"), true) : restTheme(base, "card");
    const badge = asksFor(a, current);
    const glyph = a.snoozed ? snoozeGlyph(t.dim, snoozeLabel(a)) : badge && a.attention.kind === "blocked" ? null : needMark(a) ?? statusGlyph(a, t);
    const body = this.pointed(this.rowStop(v_flex().id(`rail-${a.address}`), a, t, CARD_PAD, expandable), a.address).relative().w_full().pl(CARD_PAD.l).pr(CARD_PAD.r).py(CARD_PAD.y).gap(2).rounded(6)
      .bg(current ? hereFill(shared("kit.here"), t) : t.raised)
      .when(!current, (el) => el.hover((s) => s.bg(hoverFill(t, t.raised))))
      .when(expandable, (el) => el.on_mouse_down("left", () => this.answer.remember()))
      .on_click((e, cx) => (expandable ? this.answer.clicked(a, e, cx) : click(a, cx)))
      .on_size_change((size, cx) => {
        const h = zoomed(size.height);
        this.cards.set(a.address, h);
        const ladder = this.ladders.get(a.address);
        if (ladder) ladder.tall.card = h;
        this.told(cx, a.address);
      })
      .child(piece("head", () => h_flex().gap(7).items_center()
        .when(expandable && this.multi.showTick(a, this.active(a) ? a.address : null), (el) => el.child(this.multi.tick(a, t)))
        .when(Boolean(glyph), (el) => el.child(glyph))
        .when(Boolean(a.card) && !a.stopped, (el) => el.child(cardMark(a.card, a.card_stale && !current ? t.muted : a.attention.kind === "blocked" ? ORANGE : BLUE)))
        .when(Boolean(badge), (el) => el.child(badge))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(a.name))
        .children(marks(a, t))
        .when(expandable && Boolean(this.multi.chip(a, t)), (el) => el.child(this.multi.chip(a, t)))
        .child(this.modelChip(a, t))
        .when(Boolean(ctxBadge(a, t)), (el) => el.child(ctxBadge(a, t)))))
      .when(Boolean(a.hint) && !gone.has("hint"), (el) => el.child(piece("hint", () => hintLine(a, t))))
      .when(hasPr(a), (el) => el.child(piece("pr", () => prLine(a, t))))
      .when(a.attention.kind === "blocked" && Boolean(a.ask) && !gone.has("ask"), (el) => el.child(piece("ask", () => div().truncate().text_size(11).text_color(t.needsInk ?? ORANGE).child(withCard(a.card, a.ask)))))
      // A finished Claude's closing question, so it reads without expanding. One left 30 minutes is quieter, not faded.
      .when(a.attention.kind !== "blocked" && Boolean(a.card) && Boolean(a.ask_text) && !gone.has("ask"), (el) => el.child(piece("ask", () => div().id(`ask-${a.address}`).truncate().text_size(11)
        .text_color(a.card_stale && !current ? t.muted : a.attention.kind === "done" ? t.doneInk ?? BLUE : t.foreground).tooltip(a.ask_text).child(withCard(a.card, a.ask_text)))))
      .when(Boolean(a.stopped), (el) => el.children(stoppedRows(a, t, {
        short: Boolean(props()?.strip),
        reply: expandable && !isRemote(a.address) ? (cx) => { this.answer.remember(); this.answer.expand(a, cx); } : null,
        open: (_e, cx) => click(a, cx, true),
        leave: (_e, cx) => this.answer.leave(a, cx),
      })))
      .when(a.attention.kind === "blocked" && !a.stopped && Boolean(a.attention.since) && !gone.has("since"), (el) => el.child(piece("since", () => div().text_size(11).text_color(t.muted).child(`waiting ${waited(a.attention.since)}`))))
      .when(Boolean(a.away) && Boolean(props()?.strip), (el) => el.child(awayLine(a, t, "away-cell")))
      .when(Boolean(saidGist(a)) && !(a.away && props()?.strip) && !gone.has("said"), (el) => el.child(piece("said", () => saidPeek(a, t))))
      .when(a.attention.kind === "done" && Boolean(a.attention.since) && !gone.has("since"), (el) => el.child(piece("since", () => div().text_size(11).text_color(t.muted).child(`done ${waited(a.attention.since)} ago`))))
      .when(a.status === "working" && Boolean(a.tool) && !gone.has("tool"), (el) => el.child(piece("tool", () => div().truncate().text_size(11).text_color(t.dim).child(a.tool))))
      .children(this.runRows(a, t))
      .when(Boolean(ctxMeter(a.ctx_left)), (el) => el.child(ctxEdge(ctxMeter(a.ctx_left), base)))
      .when(canCompact(a), (el) => el.child(piece("compact", () => h_flex().pt(3).child(this.compactPill(a, t)))))
      .when(this.active(a), (el) => el.child(piece("acts", () => this.hoverRow(a, t))))
      .when(current, (el) => el.child(hereBar(shared("kit.here"), t)))
      .child(this.flares.overlay(a.address, CARD_FLARE));
    const out = outline(body, a.attention.kind, t);
    return hereOutline(out, current, a.attention.kind, shared("kit.here"), t, CARD_PAD);
  }

  /**
   * A space's heading on the rail: its name in the tray's accent, and a count
   * of its Claudes on the right. Click it to show that space (the current one
   * is marked ● and doesn't click).
   */
  spaceHeader(a, agents, current, t, row) {
    const here = a.space === current;
    const n = agents.filter((x) => x.space === a.space).length;
    const el = h_flex().id(`space-${a.space}`);
    return (here ? el : lineRing(stop(el, `space-${row}`, `Show the space ${a.space_name}`), t)).pb(1).px(4).gap(5).items_center()
      .text_size(12.5).font_semibold().text_color(headingInk(t, here))
      .when(!here, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground))
        .tooltip(`Show ${a.space_name}`)
        .on_click(() => run("space.select", { id: a.space })))
      .when(here, (el) => el.child(div().flex_none().text_size(8).child("●")))
      .child(div().flex_1().min_w(0).truncate().child(a.space_name))
      .when(n > 1, (el) => el.child(div().flex_none().text_size(11).font_normal().text_color(restTheme(t, "rail").muted).child(String(n))));
  }

  /**
   * One Claude's row, drawn as a slice of its space's tray (tray.js). The tray is
   * one continuous box built from per-row chrome so each Claude stays its own
   * scroll item: every row has the side edges and fill; the first adds the top
   * edge, rounded corners and the heading; the last adds the bottom edge, rounded
   * corners and the gap after the tray. `draw` makes the Claude's own row.
   */
  trayRow(row, agents, current, t, draw) {
    const here = row.tray.a.space === current;
    const look = trayLook(t, here);
    const { pos } = row.tray;
    const top = pos === "first" || pos === "only";
    const bottom = pos === "last" || pos === "only";
    const w = look.border;
    const chrome = v_flex().id(`tray-${row.a.address}`).w_full().px(look.pad).gap(ROW_GAP)
      .border_l(w).border_r(w).border_color(look.edge).bg(look.fill)
      .when(top, (el) => el.border_t(w).rounded_t(TRAY_RADIUS).pt(look.pad).child(this.spaceHeader(row.tray.a, agents, current, t, row.a.address))
        .when(Boolean(row.tray.a.away), (e) => e.child(div().px(4).child(awayLine(row.tray.a, restTheme(t, "rail"), "away")))))
      .when(!top, (el) => el.pt(ROW_GAP))
      .when(bottom, (el) => el.border_b(w).rounded_b(TRAY_RADIUS).pb(look.pad))
      .child(draw(row.a));
    // Rows touch (the list has no gap), so the edges and fill run on without a seam; the spacer below the last row is the gap between trays.
    return this.row(div().id(`row-${row.a.address}`), rowKey(row)).w_full().when(bottom, (el) => el.pb(TRAY_GAP)).child(chrome);
  }

  /**
   * An add-on's `top` row, a card above the trays: its text, `side` on the right, a sub-line, and a click that presses it (or opens its link).
   * `lines` (lines.js linesFor) go under that, each a button of its own beside the card's, never inside it.
   * `needs` is the mark of a row that asks for the needs-you look: drawn before the text, in a card with a blocked agent's border.
   * The button is always `top-head-<id>` inside `top-<id>`: Herdr knows an element by its path, and one whose path changes loses the keyboard.
   */
  topRow(r, base, lines = [], here = null) {
    const t = restTheme(base, "card");
    const go = r.press ? () => press(r.press) : r.url ? (_e, cx) => cx.open_url(r.url) : null;
    const edge = r.needs ? 2 : 1; // taken from the padding, so the words sit where they do in a plain row
    const card = outline(v_flex().id(`top-${r.id}`).w_full().rounded(8).bg(t.raised), r.needs ? "blocked" : null, t);
    const head = focusRing(v_flex().id(`top-head-${r.id}`).w_full().px(10 - edge).py(8 - edge).gap(3).rounded(8 - edge), t)
      .when(Boolean(go), (e) => stop(e, `top-head-${r.id}`, [r.needs ? `${r.needs} ${r.text}` : r.text, r.sub, r.side].filter(Boolean).join(", "))
        .cursor_pointer().hover((s) => s.bg(t.hover)).on_click(go))
      .child(h_flex().gap(8).items_center()
        .when(Boolean(r.needs), (e) => e.child(div().flex_none().text_size(13).font_semibold().text_color(ORANGE).child(r.needs)))
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(r.text))
        .when(Boolean(r.side), (e) => e.child(div().flex_none().text_size(11).text_color(t.muted).child(r.side))))
      .when(Boolean(r.sub), (e) => e.child(div().text_size(12).text_color(t.muted).child(r.sub)));
    if (!lines.length) return card.child(head);
    const tones = shared("kit.here");
    return card.child(head)
      .child(v_flex().w_full().px(3).pb(5).children(lines.map((l) => agentLine(l, base, { current: l.a.address === here, tones, open: (_e, cx) => click(l.a, cx, false, true) }))));
  }

  /**
   * An add-on's row for work no Claude is on: its text, a dim sub-line, and a click that presses it or opens its link.
   * One with a click is a Tab stop with the rail's focus border; that border's pixel comes out of its padding, so its words sit where a plain row's do.
   */
  looseRow(r, t) {
    const go = r.press ? () => press(r.press) : r.url ? (_e, cx) => cx.open_url(r.url) : null;
    const row = v_flex().id(`loose-${r.id}`).w_full().gap(1).rounded(6).bg(ground(t));
    const el = go
      ? stop(focusRing(row.px(9).py(3), t), `loose-${r.id}`, [r.text, r.sub].filter(Boolean).join(", ")).cursor_pointer().hover((s) => s.bg(hoverFill(t, ground(t)))).on_click(go)
      : row.px(10).py(4);
    return el
      .child(div().truncate().text_size(12).text_color(t.foreground).child(r.text))
      .when(Boolean(r.sub), (e) => e.child(div().truncate().text_size(11).text_color(t.dim).child(r.sub)));
  }

  chip(a, base, current) {
    const t = current ? cardTheme(base, shared("kit.here"), true) : restTheme(base, "card");
    const badge = asksFor(a, current);
    const glyph = a.snoozed ? snoozeGlyph(t.dim) : badge && a.attention.kind === "blocked" ? null : needMark(a) ?? statusGlyph(a, t);
    this.stops.enter(a.address, a.name, this.rowOf[a.address] ?? -1);
    const el = this.rowStop(h_flex().id(`chip-${a.address}`), a, t, CHIP_PAD, false).relative().h(24).pl(CHIP_PAD.l).pr(CHIP_PAD.r).gap(6).flex_none().items_center().rounded(6)
      .bg(current ? hereFill(shared("kit.here"), t) : t.raised)
      .when(!current, (e) => e.hover((s) => s.bg(hoverFill(t, t.raised))))
      .on_click((_e, cx) => click(a, cx))
      .on_size_change((size, cx) => { this.wide.set(a.address, zoomed(size.width)); this.told(cx); })
      .when(Boolean(glyph), (e) => e.child(glyph))
      .when(Boolean(a.card) && !a.stopped, (e) => e.child(cardMark(a.card, a.attention.kind === "blocked" ? ORANGE : BLUE)))
      .when(Boolean(badge), (e) => e.child(badge))
      .child(div().max_w(160).truncate().text_size(12).text_color(t.foreground).child(a.name))
      .child(modelChip(a.model ?? null, t, "letter"))
      .when(Boolean(a.away), (e) => e.child(div().flex_none().child(awayLine(a, t, "away-chip"))))
      .when(current, (e) => e.child(hereBar(shared("kit.here"), t)))
      .child(this.flares.overlay(a.address, CHIP_FLARE));
    const out = outline(el, a.attention.kind, t);
    return hereOutline(out, current, a.attention.kind, shared("kit.here"), t, CHIP_PAD);
  }

  /**
   * The flaring-Claude arrows for one view: `pick` its two targets (arrow.js),
   * `rowOf` its address -> scroll-child index, `dirs` [before, after] glyph
   * directions. A click scrolls,
   * flares and/or switches as config alert_arrow says.
   */
  arrows(pick, rowOf, t, dirs) {
    const one = (target, dir) => target && arrowButton({
      dir, target, t, lit: Boolean(this.flares.lit[target.address]),
      onClick: (_e, cx) => {
        const act = arrowAction(shared("kit.alertArrow"), rowOf[target.address] ?? -1);
        if (act.scroll !== null) this.toRow(act.scroll);
        if (act.flash) this.flares.flash(target.address, cx);
        // Masked while sharing: an agent out of reach is named in a note.
        const a = act.switch ? (maskModel(shared("herdr-kit"), shared("kit.share") === true)?.agents ?? []).find((x) => x.address === target.address) : null;
        if (a && switchVia(shared("kit.view")) === "card") click(a);
        else if (a) run("agent.focus", { terminal: a.address });
      },
    });
    return { before: one(pick.before, dirs[0]), after: one(pick.after, dirs[1]) };
  }

  /**
   * The rail's order buttons (order.js), above the list so they never scroll away: both orders, the one in use
   * marked ✓. A press asks herdr-signals for that one (kit.railOrderWant), which keeps it across restarts and
   * says why when no card moved (orderSaid). Each is a Tab stop; Enter does what a click does.
   */
  orderRow(order, t) {
    const { head, choices } = orderChoices(order, this.width);
    const solid = (el) => div().flex_none().rounded(4).bg(ground(t)).child(el); // under its words, over a picture too
    const one = (c) => pill(t, `rail-order-${c.order}`, c.text, () => setShared("kit.railOrderWant", c.order), c.on ? t.foreground : PILL_INK, c.say)
      .tooltip(c.tip).when(c.on, (el) => el.font_semibold());
    return h_flex().id("rail-order-row").on_size_change((size, cx) => { this.orderTall = zoomed(size.height); this.fullTall(cx); }).flex_none().w_full().justify_end().items_center().gap(HEAD_GAP).px(8).pt(6)
      .when(Boolean(head), (el) => el.child(solid(div().text_size(11).text_color(PILL_INK).child(head))))
      .child(h_flex().flex_none().gap(CHOICE_GAP).children(choices.map((c) => solid(one(c)))));
  }

  /** Why the last press on the order buttons moved no card, just under them and over the list, so nothing shifts; null when there is nothing to say. */
  orderSaid(agents, t) {
    const said = orderNote(shared("kit.railOrderNote"), agents);
    return said && div().id("rail-order-note").absolute().top(NOTE_TOP).left(8).right(8).px(8).py(4).rounded(6)
      .border(1).border_color(t.foreground).bg(ground(t)).text_size(11).text_color(t.foreground)
      .role("status").accessibility_label(said).child(said);
  }

  /** The missing-hooks card (first-open.js). Not now sets kit.hooksAway, which herdr-signals keeps across restarts. */
  hooksRow(hooks, t) {
    const font = typeof settings()?.font_family === "string" ? settings().font_family : null;
    return hooksCard(t, { folder: this.share ? null : hooks.folder ?? null, copied: this.copied === "hooks", font }, {
      copy: (_e, cx) => copyCommand(this, "hooks", HOOKS_COMMAND, cx),
      away: (_e, cx) => { setShared("kit.hooksAway", true); cx.notify(); },
    });
  }

  /** Scroll row `index` into view when the focused terminal has changed (here.js). */
  scrollTo(focus, index) {
    const step = scrollStep(this.lastFocus, focus ?? null, index);
    this.lastFocus = step.prev;
    if (step.index !== null) this.toRow(step.index);
  }

  /** Reads where the list is, and redraws when that moves an arrow. Not while drawing: Herdr has it after layout. */
  look(cx) {
    const [at, view] = [this.scroll.offset(), this.scroll.viewport_size()];
    const across = Boolean(props()?.strip || props()?.compact);
    this.listAt = { left: across ? at.x : at.y, view: across ? view.width : view.height, full: this.full ?? null };
    if (JSON.stringify(this.pick(this.listAt)) !== this.picked) cx.notify();
  }

  /** What the rail's list would have with no arrow over or under it: the rail less its order buttons. */
  fullTall(cx) {
    if (!(this.height > 0) || !(this.orderTall > 0)) return;
    this.full = this.height - this.orderTall;
    this.told(cx);
  }

  /**
   * The arrows `pick` asks for, given where the list is. While one of `list` waits, looks where that is: nothing tells a
   * mod it was scrolled. What was seen before the last wait is forgotten, so an arrow never goes by an old place.
   */
  ends(list, pick, rowOf, t, dirs, cx) {
    if (!list.some(flaring)) { this.looking?.cancel(); this.looking = this.listAt = null; } else this.looking ??= cx.timer.every(LOOK_MS, (acx) => this.look(acx));
    this.pick = pick;
    const drawn = pick(this.listAt);
    this.picked = JSON.stringify(drawn);
    return this.arrows(drawn, rowOf, t, dirs);
  }

  /** The arrows for the rail's own list: each closed or open card's place, from the heights of the rows over it. */
  railPick(listed, plan, here) {
    return (at) => {
      const { spans, total } = spansOf(plan.rows.map((r) => this.tall.get(rowKey(r))), 0, LIST_PAD);
      const cards = listed.map((a) => {
        const row = spans[plan.rowOf[a.address]];
        const h = this.cardTall(a.address);
        const to = row && row.to - underCard(plan.rows[plan.rowOf[a.address]]);
        return row && Number.isFinite(h) ? { from: to - h, to } : null;
      });
      return listArrows(listed, cards, here, at && { ...at, total: total + LIST_PAD });
    };
  }

  /** The height of `address`'s card, open or closed; undefined while it isn't known. */
  cardTall(address) {
    return this.answer.open?.address === address && !this.share ? this.answer.open.tall.card : this.cards.get(address);
  }

  /** Scrolls the list's row `n` into view. */
  toRow(n) {
    this.scroll.scroll_to_item(this.markAt !== null && n > this.markAt ? n + 1 : n);
  }

  /**
   * The part of a closed card to keep in view, as OpenCard.boxAt says it for the open one: for a card whose row is
   * taller than the rail, which Herdr can't bring into view whole. The card if it fits, else what the keyboard is on
   * in it. Null for the mouse, for a row that fits, and until its parts have been measured.
   */
  closedBox(plan, view) {
    const at = this.stops.current();
    const row = at && plan.rows[plan.rowOf[at.row]];
    const ladder = row && this.ladders.get(at.row);
    this.following = null;
    if (!this.byKeys || this.share || !ladder || this.answer.open?.address === at.row) return null;
    this.following = at.row;
    const [tall, card] = [this.tall.get(rowKey(row)), this.cards.get(at.row)];
    if (!(tall > view + 2 * BOX_EDGE) || !(card > 0)) return null;
    const own = at.part ? ladder.place(at.part) : null;
    if (at.part && !own) return null;
    const over = underCard(row) + card - tall; // the row's top, over the card's: its space's heading is there
    const spans = own ? [{ from: 0, to: card }, { from: own.down, to: own.down + own.h }]
      : at.id === rowId(at.row) ? [{ from: 0, to: card }] : [{ from: over, to: card }, { from: over, to: 0 }];
    const fit = fitSpan(spans, view);
    return { address: at.row, what: at.part ?? at.id, up: card - fit.down, ...fit };
  }

  /**
   * Puts a mark over what the keyboard is on in a card taller than the rail (OpenCard.boxAt: a text box, a button's line,
   * the answers; closedBox) and scrolls to it: Herdr scrolls only to a child of the list. The mark is that child: it draws
   * nothing, comes after the card's row, and its margins take it back up to that part and down again, so it takes no room.
   */
  markBox(rows, plan) {
    const view = this.scroll.viewport_size().height - 2 * BOX_EDGE;
    const openRow = this.share ? undefined : plan.rowOf[this.answer.open?.address];
    const closed = this.closedBox(plan, view);
    const box = (openRow === undefined ? null : this.answer.boxAt(view)) ?? closed;
    const n = box ? plan.rowOf[box.address] : null;
    this.markAt = n;
    if (!box) { this.markSeen = null; return; }
    const [up, h] = [box.up + underCard(plan.rows[n]) + BOX_EDGE, box.h + 2 * BOX_EDGE];
    rows.splice(n + 1, 0, div().flex_none().w_full().mt(-up).h(h).mb(up - h));
    // Scrolled to again whenever the part itself moves: the screen's last lines come in over it, or the row changes place.
    const seen = [box.address, box.what, n, box.down, up, h].join(" ");
    if (seen !== this.markSeen) this.scroll.scroll_to_item(n + 1);
    this.markSeen = seen;
  }

  render(cx) {
    // "waiting 4m" and "done 12m ago" are relative to now and the model doesn't change as time passes: redraw every 30 s.
    if (!this.clock) this.clock = cx.timer.every(30_000, (acx) => acx.notify());
    const t = theme();
    useTheme(t, shared("kit.scene"), shared("kit.tones"), shared("kit.here"));
    // Share mode: placeholders for every name, and no open cards (they show questions, commands and screen text).
    this.share = shared("kit.share") === true;
    const model = maskModel(shared("herdr-kit"), this.share);
    const agents = model?.agents ?? [];
    this.runOpen = this.share ? null : model?.runOpen ?? null; // the other mod would show the real commands
    if (this.share && this.answer.open) {
      this.answer.close(null);
      cx.timer.after(0, () => this.answer.release()); // a shared key isn't written while drawing
    }
    runTick(this, agents.some((a) => (a.runs ?? []).some((r) => r.state?.state === "running")), cx);
    this.backFromRead(cx);
    this.broughtBack(cx);
    const here = focused()?.terminal;
    this.flares.update(agents.map((a) => ({ key: a.address, kind: a.attention.kind, since: a.attention.since, pulse: a.attention.pulse, snoozed: Boolean(a.snoozed) })), cx);
    if (model) this.answer.tidyCompact(agents);
    if (model && !this.share) this.answer.sync(agents, cx);
    // A press anywhere on the rail means the person is working here: drop a pending keyboard landing
    // (a card click sets a new one on release, after this).
    const keys = (el) => Object.entries(TABS).reduce((e, [action, keystroke]) => e.on_action(action, (_e, kcx) => this.key({ keystroke }, kcx)), el.key_context(KEYS)).on_mouse_down("left", () => { this.byKeys = false; if (shared("kit.land")) setShared("kit.land", null); })
      // The pointer moving over the rail is the mouse again; a button's own press doesn't reach the listener above.
      .on_mouse_move(() => { this.byKeys = false; })
      .track_focus(this.handle).on_key_down((e, kcx) => this.key(e, kcx)).on_key_up((_e, kcx) => this.moved(kcx));

    this.keyRow = this.stops.current()?.row ?? null;
    if (props()?.strip || props()?.compact) this.markAt = null; // no card opens there
    this.stops.begin();
    drawingWith(this.stops);
    setPillHook(pillStop);

    if (props()?.strip) {
      const spot = shared("kit.grid")?.spotlight;
      const all = Boolean(shared("kit.gridAll"));
      const shown = agents.filter((a) => all || a.space === model?.current_space);
      const others = shown.filter((a) => a.address !== spot);
      this.lastListed = others;
      this.rowOf = Object.fromEntries(others.map((a, i) => [a.address, i]));
      this.scrollTo(here, others.findIndex((a) => a.address === here));
      const ends = this.ends(others, (at) => stripArrows(others, here, at), this.rowOf, t, ["left", "right"], cx);
      const list = h_flex().id("kit-cards-list").flex_1().min_w_0().h_full().gap(CELL_GAP).items_stretch()
        .overflow_x_scrollbar().track_scroll(this.scroll)
        .children(others.map((a) => div().id(`cell-${a.address}`).w(CELL).flex_none().child(this.cell(a, t, a.address === here))));
      this.keepKeyboard(cx);
      // Its width with no arrow in it, inside its px(8); size is in window px, the zoom divides out.
      return keys(h_flex().id("kit-cards").on_size_change((size, scx) => {
        const tall = zoomed(size.height);
        if (tall !== this.stripTall) { this.stripTall = tall; scx.notify(); }
        this.full = zoomed(size.width) - 16;
        this.told(scx);
      })).size_full().px(8).py(6).gap(6).items_center().bg(t.chrome).border_t(1).border_color(t.border)
        .children([ends.before, list, ends.after].filter(Boolean));
    }

    if (props()?.compact) {
      this.lastListed = agents;
      this.rowOf = Object.fromEntries(agents.map((a, i) => [a.address, i]));
      const ends = this.ends(agents, (at) => {
        const { spans, total } = spansOf(agents.map((a) => this.wide.get(a.address)), CHIP_GAP);
        return listArrows(agents, spans, here, at && { ...at, total });
      }, this.rowOf, t, ["left", "right"], cx);
      const list = h_flex().id("kit-chips-list").flex_1().min_w_0().h_full().gap(CHIP_GAP).items_center()
        .overflow_x_scrollbar().track_scroll(this.scroll)
        .children(agents.map((a) => this.chip(a, t, a.address === here)));
      this.keepKeyboard(cx);
      return keys(h_flex().id("kit-chips").on_size_change((size, scx) => { this.full = zoomed(size.width) - 16; this.told(scx); })).size_full().px(8).gap(4).items_center().bg(t.chrome)
        .children([ends.before, list, ends.after].filter(Boolean));
    }

    // The Claudes an add-on groups are its row's to show; the strip and chip row above still list them.
    const order = shared("kit.railOrder");
    // herdr-signals orders the list, and holds an open card's row in it (kit.railOpen), so cmd-] and cmd-[ step
    // through what is drawn here.
    const listed = listedAgents(agents, shared("kit.railList"));
    this.lastListed = listed;
    if (!this.share) this.multi.sync(listed, cx);
    const bar = this.share ? null : this.multi.bar(restTheme(t, "card"));
    const onRail = restTheme(t, "rail");
    const hooks = agents.length && !shared("kit.hooksAway") ? shared("kit.hooks") ?? null : null;
    const plan = railRows(listed, { bar: Boolean(bar), hooks: Boolean(hooks), loose: model?.rows ?? [], resume: model?.resume ?? [] });
    const rowOf = plan.rowOf;
    this.rowOf = rowOf;
    const hereRow = rowOf[here] ?? -1;
    const drawClaude = (a) => {
      const current = a.address === here;
      if (!this.share && this.answer.open?.address === a.address) return this.expanded(a, t, current);
      return this.isQuiet(a) ? this.quiet(a, t, current) : this.card(a, t, current, !this.share);
    };
    const drawn = new Set(plan.rows.map(rowKey));
    for (const key of this.tall.keys()) if (!drawn.has(key)) this.tall.delete(key);
    for (const kept of [this.cards, this.ladders]) for (const address of kept.keys()) if (!(address in rowOf)) kept.delete(address);
    const other = (r) => this.row(div().id(`list-${rowKey(r)}`), rowKey(r)); // a row that is no agent's
    const rows = plan.rows.map((r, n) => {
      const own = r.kind === "claude" || r.kind === "resume";
      this.stops.enter(own ? r.a.address : r.r ? `${r.kind}:${r.r.id}` : r.kind, own ? r.a.name : null, n);
      if (r.kind === "bar") return other(r).pb(ROW_GAP).child(bar);
      if (r.kind === "claude") return this.trayRow(r, listed, model?.current_space, t, drawClaude);
      if (r.kind === "resume") return this.trayRow(r, listed, model?.current_space, t, (a) => resumeRow(a, onRail));
      if (r.kind === "top") return other(r).pb(plan.rows[n + 1]?.kind === "top" ? ROW_GAP : TRAY_GAP).child(this.topRow(r.r, t, linesFor(r.r, agents, listed), here));
      if (r.kind === "hooks") return other(r).pb(TRAY_GAP).child(this.hooksRow(hooks, onRail));
      if (r.kind === "empty" && model && !agents.length) return other(r).pb(ROW_GAP).child(emptyCard(onRail, shared("kit.sheetKey") ?? null, { keys: () => run("herdr-signals.keys"), scenes: () => run("herdr-signals.scenes") }));
      if (r.kind === "empty") return other(r).pb(ROW_GAP).child(div().p(8).rounded(6).bg(ground(t)).text_size(12).text_color(onRail.dim).child(agents.length ? "No other agents" : "Looking for agents…"));
      if (r.kind === "looseHead") return other(r).pb(ROW_GAP).child(div().pt(["claude", "resume"].includes(plan.rows[n - 1]?.kind) ? LOOSE_HEAD_AFTER_TRAY : LOOSE_HEAD_PT).pb(2).text_size(10.5).font_semibold().text_color(onRail.muted)
        .child(h_flex().child(div().px(2).rounded(3).bg(ground(t)).child("No agent on these"))));
      return other(r).pb(ROW_GAP).child(this.looseRow(r.r, onRail));
    });
    this.stops.enter(null);
    this.markBox(rows, plan);
    this.scrollTo(here, hereRow);
    // Review in a batch's panel: its agent's card may be far down the list.
    if (this.reveal) {
      if (this.reveal in rowOf) this.toRow(rowOf[this.reveal]);
      this.reveal = null;
    }
    // The arrows sit outside the scrolling list, so they stay put while it scrolls;
    // the list is always its own element, so an arrow appearing keeps its scroll.
    const ends = this.ends(listed, this.railPick(listed, plan, here), rowOf, t, ["up", "down"], cx);
    const list = v_flex().id("kit-rail-list").flex_1().min_h_0().w_full().p(LIST_PAD)
      .overflow_y_scrollbar().track_scroll(this.scroll).children(rows);
    const edge = (el, top) => el && div().flex_none().w_full().px(8).when(top, (d) => d.pt(8)).when(!top, (d) => d.pb(8)).child(el);
    // The rail's width picks each chip's word (fit.js); size is in window px, the zoom divides out.
    const fit = (el) => el.on_size_change((size, scx) => {
      const w = zoomed(size.width);
      if (Math.abs(w - (this.width ?? 0)) >= 1) { this.width = w; scx.notify(); }
      this.height = zoomed(size.height);
      this.fullTall(scx);
    });
    const parts = [this.orderRow(order, t), edge(ends.before, true), list, edge(ends.after, false), this.orderSaid(agents, t)].filter(Boolean);
    this.keepKeyboard(cx);
    return fit(keys(v_flex().id("kit-rail"))).relative().size_full().bg(t.chrome).border_l(1).border_color(t.border).children(parts);
  }
}
