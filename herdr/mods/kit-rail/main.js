// The urgency rail: every Claude in every space, grouped by space in Herdr's
// order, so cards stay put, or Active first (order.js, its button at the top); the focused one carries a bar (here.js). Draws from shared("herdr-kit") (published by herdr-signals).
// Click a card to expand it in place and answer the Claude from there
// (expand.js draws it); double-click, or ↗ open, spotlights that Claude from any
// view (land.js spotClick). Chips, strip cards and share mode go by cardClick. Props: compact
// draws one row of chips (the grid's overflow strip); strip draws the current
// space's other Claudes as cards beside a spotlight. Chips and strip cards
// don't expand: a click there still jumps.
import { View, div, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, focused, nextCommand, notify, panes, props, run, settings, setShared, shared, theme } from "herdr";
import { OpenCard } from "./expand.js";
import { chipSize } from "./fit.js";
import { alertArrows, arrowAction, arrowButton, switchVia } from "./arrow.js";
import { CARD_PAD, CHIP_PAD, QUIET_PAD, hereBar, hereFill, hereOutline, railAgents, railRows, scrollStep } from "./here.js";
import { LOOSE_HEAD_AFTER_TRAY, LOOSE_HEAD_PT, ROW_GAP, TRAY_GAP, TRAY_H_PAD, TRAY_RADIUS, headingInk, trayLook } from "./tray.js";
import { COLD_LABEL, coldInLabel, coldInTip, coldTip, planLabel, planTip, subsLabel, subsTip } from "./marks.js";
import { MultiReply } from "./multi-ui.js";
import { isRemote, saidGist, saidLines } from "./answer.js";
import { stoppedLine, stoppedMark, stoppedRows } from "./stuck.js";
import { resumeRow, sleepPill } from "./resume.js";
import { keyboardLanding, spotClick } from "./land.js";
import { agentLine, linesFor, tabClick } from "./lines.js";
import { focusRing } from "./ring.js";
import { holdFor, holdPlace, nextOrder, orderButton, orderRail } from "./order.js";
import { BLUE, Flares, ORANGE, PILL_INK, maskModel, realRun, useTheme, RunGate, asksBadge, canCompact, cardClick, commandPreview, compactPill, cardMark, confirmRun, copyCommand, ctxEdge, ctxFigure, ctxMeter, dismissRun, dismissRuns, gapText, goLabel, hiddenRuns, hiddenText, launchStatus, mark, modelChip, openItems, openRunLog, outline, pill, planCounts, planRuns, pressRun, ranAgo, ranClean, runCard, runStatus, runningText, runTick, showRuns, undelivered, visibleRuns, waitsOn, snoozeControls, snoozeGlyph, snoozeLabel, snoozeSet, settleSet, waited, withCard } from "./look.js";

const SPINNER = "mods/workspace-chrome/spinner.svg";

/**
 * A Claude's open-card badge, or null. On a blocked, awake Claude it carries
 * the pulsing needs-you glyph and replaces the attention glyph, so the card
 * shows that glyph once, with the count beside it.
 */
function asksFor(a) {
  const items = openItems(a);
  if (a.status === "working" || a.stopped || items.length === 0) return null;
  const blocked = !a.snoozed && a.attention.kind === "blocked";
  return asksBadge(items, a.card_stale && !blocked, blocked && a.attention.pulse);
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

/** The glyph for what an agent wants of you: ■ for one that stopped without finishing, else look.js's mark. */
const needMark = (a) => (a.stopped ? stoppedMark() : mark(a.attention.kind, a.attention.pulse));

function statusGlyph(a, t) {
  if (a.status === "working") return svg(SPINNER).size(11).flex_none().text_color(t.working).spin(900);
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
    .when(Boolean(b.url), (e) => e.cursor_pointer().hover((s) => s.underline())
      .on_click((_e, cx) => { cx.stop_propagation(); cx.open_url(b.url); }));
}

/** The PR line for an open or draft PR. Click opens it on GitHub. */
function prLine(a, t) {
  const pr = a.pr;
  if (pr?.masked && pr.state === "OPEN") return div().id(`pr-${a.address}`).truncate().text_size(11).text_color(t.muted).child(`PR${pr.draft ? " draft" : ""}`);
  if (!pr?.url || pr.state !== "OPEN") return null;
  return div().id(`pr-${a.address}`).truncate().text_size(11).font_medium().text_color(t.foreground)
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

export default class Rail extends View {
  init(_props, cx) {
    this.flares = new Flares();
    this.copied = null;
    this.gate = new RunGate();
    this.handle = cx.focus_handle();
    // Scrolls the focused Claude's card into view when focus moves (here.js).
    this.scroll = ScrollHandle.new();
    this.lastFocus = undefined;
    this.answer = new OpenCard(this.handle, (a, jcx) => click(a, jcx, true));
    this.multi = new MultiReply((a, rcx) => {
      if (this.answer.open?.address !== a.address) this.answer.clicked(a, {}, rcx);
      this.reveal = a.address;
    });
    // A rail starts with no card open, whatever the last one left behind. The strip and chip-row
    // copies come and go beside it (the grid), and its card may be open then.
    if (!checking() && !props()?.strip && !props()?.compact && shared("kit.railOpen")) setShared("kit.railOpen", null);
    // "focusable": pane.go hands the rail the keyboard with "focus".
    cx.spawn(async (acx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "focus") this.handle.focus();
        acx.notify();
      }
    });
  }

  async close() {
    this.answer.release();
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
  expanded(a, t, current = false) {
    const glyph = a.snoozed ? snoozeGlyph(t.dim, snoozeLabel(a)) : needMark(a) ?? statusGlyph(a, t);
    const meta = [
      a.stopped ? stoppedLine(a, t) : null,
      a.attention.kind === "blocked" && !a.stopped && a.attention.since ? div().text_size(11).text_color(t.muted).child(`waiting ${waited(a.attention.since)}`) : null,
      a.attention.kind === "done" && a.attention.since ? div().text_size(11).text_color(t.muted).child(`done ${waited(a.attention.since)} ago`) : null,
      a.hint ? hintLine(a, t) : null,
      prLine(a, t),
      a.status === "working" && a.tool ? div().truncate().text_size(11).text_color(t.dim).child(a.tool) : null,
    ].filter(Boolean);
    return this.answer.draw(a, t, {
      glyph,
      mark: a.card && !a.stopped ? cardMark(a.card, a.attention.kind === "blocked" ? ORANGE : BLUE) : null,
      chip: modelChip(a.model ?? null, t, "full"),
      ctx: ctxBadge(a, t),
      edge: ctxEdge(ctxMeter(a.ctx_left), t, 7),
      meta,
      runs: this.runRows(a, t),
      font: typeof settings()?.font_family === "string" ? settings().font_family : null,
      overlay: this.flares.overlay(a.address),
      here: current ? hereBar(shared("kit.here"), t) : null,
      current,
      hereTones: shared("kit.here"),
    });
  }

  /**
   * The ▶ button of a card or sequence (`gk`), through the gate: a card that
   * already ran clean arms on a press and the button becomes Cancel.
   */
  goPill(t, id, gk, label, clean, start, color = ORANGE) {
    if (this.gate.armed(gk, Date.now())) return pill(t, id, "Cancel", (_e, cx) => { this.gate.cancel(gk); cx.notify(); }, PILL_INK);
    return pill(t, id, label, (_e, cx) => pressRun(this.gate, gk, clean, start, cx), color);
  }

  /** The armed card's own line: "▶ Run again" on the left, away from the button. */
  againLine(t, id, gk, start) {
    return h_flex().gap(6).items_center().pt(2)
      .child(pill(t, id, "▶ Run again", (_e, cx) => confirmRun(this.gate, gk, start, cx), ORANGE))
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.muted).child("It already ran clean."));
  }

  /** Why a press came to nothing (look.js launchStatus), or a run never finished (runStatus), under its card or set. */
  launchLine(t, id, l) {
    return div().id(id).text_size(10.5).text_color(t.muted).child(l.tip);
  }

  /** A result that didn't reach the agent, with Copy for the text it would have got (look.js undelivered). */
  lostLine(t, key, l) {
    const k = `note-${key}`;
    return h_flex().id(`run-note-${key}`).gap(5).items_center().pt(2)
      .child(div().id(`run-note-tx-${key}`).flex_1().min_w(0).truncate().text_size(10.5).font_medium().text_color(ORANGE).tooltip(`${l.text}\n${l.tip}`).child(l.text))
      .child(pill(t, `run-note-cp-${key}`, this.copied === k ? "✓ Copied" : "Copy result", (_e, cx) => copyCommand(this, k, l.message, cx)));
  }

  /**
   * One Run card. Line one is the label (full width, so it isn't cut for the
   * buttons) and its last result; line two is the command's first working line (commandPreview) with
   * ▶ Run, Copy and ✕. A card that ran clean folds to one quiet line:
   * ✓, the label, log, ▶ Again and ✕. Hover the label or command for the full text.
   * A press that hasn't shown up as a run yet unfolds it and says how it stands; `held`
   * is a set whose own press is still starting. A result that never reached the agent has its own line.
   */
  runRow(a, r, i, t, wait = null, held = false) {
    const key = `${a.address}-${r.id ?? i}`;
    const first = commandPreview(r.command);
    const st = runStatus(r.state);
    const launch = launchStatus(shared("kit.runLaunch"), a.address, r);
    // A Run all is said on the set's header, not on its first step.
    const said = launch?.n === 1 ? launch : null;
    const running = st?.tone === "run";
    const going = running || held || Boolean(launch?.held);
    const lost = undelivered(r.state);
    const own = lost?.batch === 1 && !running ? lost : null;
    const tone = { run: t.foreground, ok: BLUE, bad: ORANGE, dim: t.dim };
    const head = r.step ? `${r.step}/${r.of} ${r.label}` : `▶ ${r.label}`;
    const clean = st?.tone === "ok";
    const start = () => runCard(a.address, [r], { panes, shared, setShared, run, notify });
    const armed = !going && this.gate.armed(key, Date.now());
    const logPill = Boolean(r.state?.log) && !going ? pill(t, `run-log-${key}`, "log", () => openRunLog(a.address, r.state.log, { panes, shared, setShared, run, notify }, r.label), PILL_INK) : null;
    const xPill = pill(t, `run-x-${key}`, "✕", () => dismiss(a.address, r), PILL_INK);
    if (clean && !said) {
      const label = r.step ? `${r.step}/${r.of} ${r.label}` : r.label;
      return v_flex().id(`run-${key}`).mt(2).pt(3).border_t(1).border_color(t.border)
        .child(h_flex().gap(5).items_center()
          .child(div().flex_none().text_size(11).font_semibold().text_color(BLUE).child("✓"))
          .child(div().id(`run-lb-${key}`).flex_1().min_w(0).truncate().text_size(11).text_color(t.foreground).tooltip(`${head}\n✓ exit 0\n\n${r.command}`).child(label))
          .when(Boolean(ranAgo(r.state)), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(ranAgo(r.state))))
          .when(Boolean(logPill), (el) => el.child(logPill))
          .when(!going, (el) => el.child(this.goPill(t, `run-go-${key}`, key, "▶ Again", true, start, PILL_INK)))
          .child(xPill))
        .when(Boolean(own), (el) => el.child(this.lostLine(t, key, own)))
        .when(armed, (el) => el.child(this.againLine(t, `run-again-${key}`, key, start)));
    }
    return v_flex().id(`run-${key}`).gap(2).mt(2).pt(4).border_t(1).border_color(t.border)
      .child(h_flex().gap(5).items_center()
        .child(div().id(`run-lb-${key}`).flex_1().min_w(0).truncate().text_size(11).text_color(t.foreground).tooltip(head).child(head))
        .when(Boolean(said), (el) => el.child(div().flex_none().text_size(10.5).font_medium().text_color(said.held ? t.foreground : ORANGE).child(said.text)))
        .when(Boolean(st) && !said, (el) => el.child(div().flex_none().text_size(10.5).font_medium().text_color(tone[st.tone]).child(st.text))))
      .child(h_flex().gap(5).items_center()
        .child(div().id(`run-cmd-${key}`).flex_1().min_w(0).truncate().text_size(12).font_medium().text_color(t.foreground).tooltip(r.command)
          .when(typeof settings()?.font_family === "string", (el) => el.font_family(settings().font_family))
          .child(first))
        // A step after a missing or dismissed one can't run: it says what it waits on.
        .when(!going && wait == null, (el) => el.child(this.goPill(t, `run-go-${key}`, key, goLabel(st), clean, start)))
        .when(!going && wait != null, (el) => el.child(div().flex_none().text_size(10.5).text_color(t.muted).child(`waits on ${wait}`)))
        .when(Boolean(logPill), (el) => el.child(logPill))
        .child(pill(t, `run-cp-${key}`, this.copied === key ? "✓ Copied" : "Copy", (_e, cx) => copyCommand(this, key, realRun(r).command, cx)))
        .child(xPill))
      .when(Boolean(said?.tip), (el) => el.child(this.launchLine(t, `run-why-${key}`, said)))
      .when(Boolean(st?.tip) && !said, (el) => el.child(this.launchLine(t, `run-stop-${key}`, st)))
      .when(Boolean(own), (el) => el.child(this.lostLine(t, key, own)))
      .when(armed, (el) => el.child(this.againLine(t, `run-again-${key}`, key, start)));
  }

  /**
   * A numbered set: a header with ▶ Run all, then its steps. A set with a step
   * missing or dismissed says which, offers no Run all, and its later steps
   * can't run.
   */
  runSeq(a, g, t) {
    const seq = g.seq;
    const live = seq.find((r) => r.state?.state === "running");
    const launch = live ? null : launchStatus(shared("kit.runLaunch"), a.address, seq[0]);
    const said = launch && launch.n > 1 ? launch : null;
    const held = Boolean(launch?.held);
    const going = Boolean(live) || held;
    // One result for the whole run, however many of its steps carry it.
    const lost = live ? null : seq.map((r) => undelivered(r.state)).find((l) => l && l.batch > 1) ?? null;
    const key = `${a.address}-seq-${seq[0].id ?? seq[0].label}`;
    const start = () => runCard(a.address, seq, { panes, shared, setShared, run, notify });
    const armed = !going && this.gate.armed(key, Date.now());
    const whole = g.wait == null;
    const head = whole ? `In order · ${g.of} steps${ranClean(seq) ? " · all ran clean" : ""}` : `In order · ${g.of} steps`;
    return v_flex().id(`runs-${key}`).gap(2).mt(2)
      .child(h_flex().gap(5).items_center().pt(4).border_t(1).border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(11).font_medium().text_color(t.muted).child(head))
        .when(Boolean(live), (el) => el.child(div().flex_none().text_size(10.5).text_color(t.foreground).child(runningText(live.state))))
        .when(Boolean(said), (el) => el.child(div().flex_none().text_size(10.5).font_medium().text_color(said.held ? t.foreground : ORANGE).child(said.text)))
        .when(!going && whole, (el) => el.child(this.goPill(t, `run-all-${key}`, key, `▶ Run all ${seq.length}`, ranClean(seq), start, ranClean(seq) ? PILL_INK : ORANGE))))
      .when(!whole, (el) => el.child(div().id(`run-gap-${key}`).truncate().text_size(10.5).font_medium().text_color(ORANGE)
        .tooltip("The steps after it wait on it. Ask the agent to post the set again.")
        .child(`⚠ ${gapText(g.gaps)}`)))
      .when(Boolean(said?.tip), (el) => el.child(this.launchLine(t, `run-all-why-${key}`, said)))
      .when(armed, (el) => el.child(this.againLine(t, `run-all-again-${key}`, key, start)))
      .when(Boolean(lost), (el) => el.child(this.lostLine(t, key, lost)))
      .children(seq.map((r, i) => this.runRow(a, r, i, t, waitsOn(g, r) ? g.wait : null, held)));
  }

  /**
   * The Claude's Run cards that aren't dismissed: open cards and numbered sets
   * first, the ones that ran clean last. With two or more, a line above them
   * counts them and offers Clear, and, while another mod offers to open Run
   * cards (docs/addons.md), a button that asks it to.
   */
  runRows(a, t) {
    const plan = planRuns(a, shared("kit.runsDismissed"));
    const rows = plan.flatMap((g, i) => (g.seq ? [this.runSeq(a, g, t)] : g.done ? g.done.map((r, k) => this.runRow(a, r, `d${k}`, t)) : [this.runRow(a, g.card, i, t)]));
    const { open, done } = planCounts(plan);
    // Cards hidden with ✕ or Clear stay hidden while the session lists them, so say how many.
    const hidden = hiddenRuns(a, shared("kit.runsDismissed"));
    const more = hidden ? [h_flex().id(`runs-hidden-${a.address}`).gap(5).items_center().mt(4)
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(`▶ ${hiddenText(hidden)}`))
      .child(pill(t, `runs-show-${a.address}`, "Show", () => showHidden(a.address), PILL_INK))] : [];
    if (open + done < 2) return [...rows, ...more];
    const shown = visibleRuns(a, shared("kit.runsDismissed"));
    const words = [open ? `${open} open` : null, done ? `${done} done` : null].filter(Boolean).join(" · ");
    const offer = this.runOpen;
    const ids = offer ? plan.flatMap((g) => g.seq ?? g.done ?? [g.card]).map((r) => r.id).filter(Boolean) : [];
    // Both buttons keep the pill's full text colour: dim is under 4:1 on a card, and muted under 4.5:1 on the focused one.
    const head = h_flex().id(`runs-head-${a.address}`).gap(5).items_center().mt(4)
      .child(div().flex_1().min_w(0).truncate().text_size(10.5).font_semibold().text_color(t.muted).child(`▶ RUNS · ${words}`))
      .when(ids.length > 0, (el) => el.child(pill(t, `runs-open-${a.address}`, `⤢ ${offer.label}`, () => popOut(a.address, ids)).max_w(120).truncate().tooltip(`Open these in ${offer.label}`)))
      .child(pill(t, `runs-clear-${a.address}`, "Clear", () => clearRuns(a.address, shown)));
    return [head, ...rows, ...more];
  }

  /**
   * A Claude with nothing for you (no attention, card, ask, run, hint or PR):
   * one slim line on the rail's own background, so the cards that want you
   * stand out. Working ones keep their tool, dimmed, after the name. Clicks
   * behave as on a card: one expands it, two jump to it.
   */
  quiet(a, t, current) {
    const glyph = a.snoozed ? snoozeGlyph(t.dim, snoozeLabel(a)) : statusGlyph(a, t);
    const m = ctxMeter(a.ctx_left);
    const hidden = hiddenRuns(a, shared("kit.runsDismissed"));
    const withTool = a.status === "working" && Boolean(a.tool);
    const el = div().id(`rail-${a.address}`).relative().w_full().pl(QUIET_PAD.l).pr(QUIET_PAD.r).py(QUIET_PAD.y).rounded(6)
      .bg(current ? hereFill(shared("kit.here"), t) : t.chrome)
      .hover((s) => s.bg(t.hover))
      .on_mouse_down("left", () => this.answer.remember())
      .on_hover((h, cx) => { if (h) this.hoverCard = a.address; else if (this.hoverCard === a.address) this.hoverCard = null; cx.notify(); })
      .on_click((e, cx) => (this.share ? click(a, cx) : this.answer.clicked(a, e, cx)))
      .when(Boolean(a.snoozed), (el) => el.opacity(0.6))
      .child(h_flex().gap(7).items_center()
        .when(!this.share && this.multi.showTick(a, this.hoverCard), (el) => el.child(this.multi.tick(a, t)))
        .when(Boolean(glyph), (el) => el.child(glyph))
        // The name gives way before the chip and ctx figure: it shrinks (min_w 0) and truncates; with no tool text it also takes the spare room.
        .child(withTool
          ? div().flex_shrink_1().min_w(0).truncate().text_size(12).text_color(current ? t.foreground : t.muted).child(a.name)
          : div().flex_1().min_w(0).truncate().text_size(12).text_color(current ? t.foreground : t.muted).child(a.name))
        .when(withTool, (el) => el.child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(a.tool)))
        .children(marks(a, t))
        .when(!this.share && Boolean(this.multi.chip(a, t)), (el) => el.child(this.multi.chip(a, t)))
        .when(hidden > 0, (el) => el.child(pill(t, `quiet-show-${a.address}`, `▶ ${hiddenText(hidden)}`, () => showHidden(a.address), PILL_INK)))
        .child(this.modelChip(a, t))
        .when(Boolean(ctxFigure(m, t)), (el) => el.child(ctxFigure(m, t))))
      .when(canCompact(a), (el) => el.child(h_flex().pt(3).child(this.compactPill(a, t))))
      .when(this.hoverCard === a.address, (el) => el.child(h_flex().pt(3).gap(5).items_center().child(snoozeControls(t, `rail-zz-${a.address}`, a, (c) => snooze(a.address, c, a.status)))
        .when(Boolean(a.can_sleep) && !this.share, (r) => r.child(sleepPill(a, t)))))
      .when(Boolean(m), (el) => el.child(ctxEdge(m, t)))
      .when(current, (el) => el.child(hereBar(shared("kit.here"), t)))
      .border(1).border_color(t.chrome);
    return hereOutline(el, current, a.attention.kind, shared("kit.here"), t, QUIET_PAD);
  }

  /** The "⟲ compact" pill of a Claude at critical context. */
  compactPill(a, t) {
    return compactPill(t, a, this.answer.compacting.has(a.address), (_e, cx) => this.answer.compact(a, cx));
  }

  /** True when a Claude has nothing for you: drawn as a slim quiet() line. */
  isQuiet(a) {
    return !a.attention.kind && !a.card && !a.ask && !a.ask_text && !a.hint && !(a.pr?.state === "OPEN") &&
      visibleRuns(a, shared("kit.runsDismissed")).length === 0 && a.status !== "blocked";
  }

  card(a, t, current, expandable = false) {
    const badge = asksFor(a);
    const glyph = a.snoozed ? snoozeGlyph(t.dim, snoozeLabel(a)) : badge && a.attention.kind === "blocked" ? null : needMark(a) ?? statusGlyph(a, t);
    const body = v_flex().id(`rail-${a.address}`).relative().w_full().pl(CARD_PAD.l).pr(CARD_PAD.r).py(CARD_PAD.y).gap(2).rounded(6)
      .bg(current ? hereFill(shared("kit.here"), t) : t.raised)
      .when(!current, (el) => el.hover((s) => s.bg(t.hover)))
      .when(expandable, (el) => el.on_mouse_down("left", () => this.answer.remember()))
      .on_hover((h, cx) => { if (h) this.hoverCard = a.address; else if (this.hoverCard === a.address) this.hoverCard = null; cx.notify(); })
      .on_click((e, cx) => (expandable ? this.answer.clicked(a, e, cx) : click(a, cx)))
      .child(h_flex().gap(7).items_center()
        .when(expandable && this.multi.showTick(a, this.hoverCard), (el) => el.child(this.multi.tick(a, t)))
        .when(Boolean(glyph), (el) => el.child(glyph))
        .when(Boolean(a.card) && !a.stopped, (el) => el.child(cardMark(a.card, a.attention.kind === "blocked" ? ORANGE : BLUE).opacity(a.card_stale ? 0.45 : 1)))
        .when(Boolean(badge), (el) => el.child(badge))
        .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(a.name))
        .children(marks(a, t))
        .when(expandable && Boolean(this.multi.chip(a, t)), (el) => el.child(this.multi.chip(a, t)))
        .child(this.modelChip(a, t))
        .when(Boolean(ctxBadge(a, t)), (el) => el.child(ctxBadge(a, t))))
      .when(Boolean(a.hint), (el) => el.child(hintLine(a, t)))
      .when(Boolean(prLine(a, t)), (el) => el.child(prLine(a, t)))
      .when(a.attention.kind === "blocked" && Boolean(a.ask), (el) => el.child(div().truncate().text_size(11).text_color(ORANGE).child(withCard(a.card, a.ask))))
      // A finished Claude's closing question, so it reads without expanding.
      .when(a.attention.kind !== "blocked" && Boolean(a.card) && Boolean(a.ask_text), (el) => el.child(div().id(`ask-${a.address}`).truncate().text_size(11)
        .text_color(a.attention.kind === "done" ? BLUE : t.foreground).opacity(a.card_stale ? 0.6 : 1).tooltip(a.ask_text).child(withCard(a.card, a.ask_text))))
      .when(Boolean(a.stopped), (el) => el.children(stoppedRows(a, t, {
        reply: expandable && !isRemote(a.address) ? (cx) => { this.answer.remember(); this.answer.expand(a, cx); } : null,
        open: (_e, cx) => click(a, cx, true),
        leave: (_e, cx) => this.answer.leave(a, cx),
      })))
      .when(a.attention.kind === "blocked" && !a.stopped && Boolean(a.attention.since), (el) => el.child(div().text_size(11).text_color(t.muted).child(`waiting ${waited(a.attention.since)}`)))
      .when(Boolean(saidGist(a)), (el) => el.child(saidPeek(a, t)))
      .when(a.attention.kind === "done" && Boolean(a.attention.since), (el) => el.child(div().text_size(11).text_color(t.muted).child(`done ${waited(a.attention.since)} ago`)))
      .when(a.status === "working" && Boolean(a.tool), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(a.tool)))
      .children(this.runRows(a, t))
      .when(Boolean(ctxMeter(a.ctx_left)), (el) => el.child(ctxEdge(ctxMeter(a.ctx_left), t)))
      .when(canCompact(a), (el) => el.child(h_flex().pt(3).child(this.compactPill(a, t))))
      .when(this.hoverCard === a.address, (el) => el.child(h_flex().pt(3).gap(5).items_center().child(snoozeControls(t, `rail-zz-${a.address}`, a, (c) => snooze(a.address, c, a.status)))
        .when(Boolean(a.can_sleep) && !this.share, (r) => r.child(sleepPill(a, t)))))
      .when(current, (el) => el.child(hereBar(shared("kit.here"), t)))
      .child(this.flares.overlay(a.address));
    const out = outline(body, a.attention.kind, t);
    return hereOutline(out, current, a.attention.kind, shared("kit.here"), t, CARD_PAD);
  }

  /**
   * A space's heading on the rail: its name in the tray's accent, and a count
   * of its Claudes on the right. Click it to show that space (the current one
   * is marked ● and doesn't click).
   */
  spaceHeader(a, agents, current, t, look) {
    const here = a.space === current;
    const n = agents.filter((x) => x.space === a.space).length;
    return h_flex().id(`space-${a.space}`).pb(1).px(4).gap(5).items_center()
      .text_size(12.5).font_semibold().text_color(headingInk(t, here))
      .when(!here, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground))
        .tooltip(`Show ${a.space_name}`)
        .on_click(() => run("space.select", { id: a.space })))
      .when(here, (el) => el.child(div().flex_none().text_size(8).child("●")))
      .child(div().flex_1().min_w(0).truncate().child(a.space_name))
      .when(n > 1, (el) => el.child(div().flex_none().text_size(11).font_normal().text_color(t.muted).child(String(n))));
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
      .when(top, (el) => el.border_t(w).rounded_t(TRAY_RADIUS).pt(look.pad).child(this.spaceHeader(row.tray.a, agents, current, t, look)))
      .when(!top, (el) => el.pt(ROW_GAP))
      .when(bottom, (el) => el.border_b(w).rounded_b(TRAY_RADIUS).pb(look.pad))
      .child(draw(row.a));
    // Rows touch (the list has no gap), so the edges and fill run on without a seam; the spacer below the last row is the gap between trays.
    return div().w_full().when(bottom, (el) => el.pb(TRAY_GAP)).child(chrome);
  }

  /**
   * An add-on's `top` row, a card above the trays: its text, `side` on the right, a sub-line, and a click that presses it (or opens its link).
   * `lines` (lines.js linesFor) go under that, each a button of its own beside the card's, never inside it.
   * `needs` is the mark of a row that asks for the needs-you look: drawn before the text, in a card with a blocked agent's border.
   * The button is always `top-head-<id>` inside `top-<id>`: Herdr knows an element by its path, and one whose path changes loses the keyboard.
   */
  topRow(r, t, lines = [], here = null) {
    const go = r.press ? () => press(r.press) : r.url ? (_e, cx) => cx.open_url(r.url) : null;
    const edge = r.needs ? 2 : 1; // taken from the padding, so the words sit where they do in a plain row
    const card = outline(v_flex().id(`top-${r.id}`).w_full().rounded(8).bg(t.raised), r.needs ? "blocked" : null, t);
    const head = focusRing(v_flex().id(`top-head-${r.id}`).w_full().px(10 - edge).py(8 - edge).gap(3).rounded(8 - edge), t)
      .when(Boolean(go), (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(go)
        .role("button").accessibility_label([r.needs ? `${r.needs} ${r.text}` : r.text, r.sub, r.side].filter(Boolean).join(", ")).tab_index(0))
      .child(h_flex().gap(8).items_center()
        .when(Boolean(r.needs), (e) => e.child(div().flex_none().text_size(13).font_semibold().text_color(ORANGE).child(r.needs)))
        .child(div().flex_1().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(r.text))
        .when(Boolean(r.side), (e) => e.child(div().flex_none().text_size(11).text_color(t.muted).child(r.side))))
      .when(Boolean(r.sub), (e) => e.child(div().text_size(12).text_color(t.muted).child(r.sub)));
    if (!lines.length) return card.child(head);
    const tones = shared("kit.here");
    return card.child(head)
      .child(v_flex().w_full().px(3).pb(5).children(lines.map((l) => agentLine(l, t, { current: l.a.address === here, tones, open: (_e, cx) => click(l.a, cx, false, true) }))));
  }

  /**
   * An add-on's row for work no Claude is on: its text, a dim sub-line, and a click that presses it or opens its link.
   * One with a click is a Tab stop with the rail's focus border; that border's pixel comes out of its padding, so its words sit where a plain row's do.
   */
  looseRow(r, t) {
    const go = r.press ? () => press(r.press) : r.url ? (_e, cx) => cx.open_url(r.url) : null;
    const row = v_flex().id(`loose-${r.id}`).w_full().gap(1).rounded(6);
    const el = go
      ? focusRing(row.px(9).py(3), t).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(go)
        .role("button").accessibility_label([r.text, r.sub].filter(Boolean).join(", ")).tab_index(0)
      : row.px(10).py(4);
    return el
      .child(div().truncate().text_size(12).text_color(t.foreground).child(r.text))
      .when(Boolean(r.sub), (e) => e.child(div().truncate().text_size(11).text_color(t.dim).child(r.sub)));
  }

  chip(a, t, current) {
    const badge = asksFor(a);
    const glyph = a.snoozed ? snoozeGlyph(t.dim) : badge && a.attention.kind === "blocked" ? null : needMark(a) ?? statusGlyph(a, t);
    const el = h_flex().id(`chip-${a.address}`).relative().h(24).pl(CHIP_PAD.l).pr(CHIP_PAD.r).gap(6).flex_none().items_center().rounded(6)
      .bg(current ? hereFill(shared("kit.here"), t) : t.raised)
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => click(a, cx))
      .when(Boolean(glyph), (e) => e.child(glyph))
      .when(Boolean(a.card) && !a.stopped, (e) => e.child(cardMark(a.card, a.attention.kind === "blocked" ? ORANGE : BLUE)))
      .when(Boolean(badge), (e) => e.child(badge))
      .child(div().max_w(160).truncate().text_size(12).text_color(t.foreground).child(a.name))
      .child(modelChip(a.model ?? null, t, "letter"))
      .when(current, (e) => e.child(hereBar(shared("kit.here"), t)))
      .child(this.flares.overlay(a.address));
    const out = outline(el, a.attention.kind, t);
    return hereOutline(out, current, a.attention.kind, shared("kit.here"), t, CHIP_PAD);
  }

  /**
   * The flaring-Claude arrows for one view (arrow.js): `shown` in its order,
   * `rowOf` its address -> scroll-child index, `dirs` [before, after] glyph
   * directions, `skip` Claudes placed but never pointed at. A click scrolls,
   * flares and/or switches as config alert_arrow says.
   */
  arrows(shown, here, rowOf, t, dirs, skip = []) {
    const pick = alertArrows(shown, here, skip);
    const one = (target, dir) => target && arrowButton({
      dir, target, t, lit: Boolean(this.flares.lit[target.address]),
      onClick: (_e, cx) => {
        const act = arrowAction(shared("kit.alertArrow"), rowOf[target.address] ?? -1);
        if (act.scroll !== null) this.scroll.scroll_to_item(act.scroll);
        if (act.flash) this.flares.flash(target.address, cx);
        const a = act.switch ? (shared("herdr-kit")?.agents ?? []).find((x) => x.address === target.address) : null;
        if (a && switchVia(shared("kit.view")) === "card") click(a);
        else if (a) run("agent.focus", { terminal: a.address });
      },
    });
    return { before: one(pick.before, dirs[0]), after: one(pick.after, dirs[1]) };
  }

  /**
   * The rail's order button (order.js), above the list so it never scrolls away: the order shown,
   * as a glyph and a word, and a press asks herdr-signals for the other (kit.railOrderWant), which
   * keeps it across restarts. A Tab stop; Enter does what a click does.
   */
  orderRow(order, t) {
    const b = orderButton(order);
    const button = pill(t, "rail-order", b.text, () => setShared("kit.railOrderWant", nextOrder(order)), PILL_INK)
      .tooltip(b.tip).role("button").accessibility_label(b.label).tab_index(0)
      .focus((s) => s.border_color(t.foreground));
    return h_flex().id("rail-order-row").flex_none().w_full().justify_end().px(8).pt(6).child(button);
  }

  /** Scroll row `index` into view when the focused terminal has changed (here.js). */
  scrollTo(focus, index) {
    const step = scrollStep(this.lastFocus, focus ?? null, index);
    this.lastFocus = step.prev;
    if (step.index !== null) this.scroll.scroll_to_item(step.index);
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
    const here = focused()?.terminal;
    this.flares.update(agents.map((a) => ({ key: a.address, kind: a.attention.kind, since: a.attention.since, pulse: a.attention.pulse, snoozed: Boolean(a.snoozed) })), cx);
    if (model && !this.share) this.answer.sync(agents, cx);
    // A press anywhere on the rail means the person is working here: drop a pending keyboard landing
    // (a card click sets a new one on release, after this).
    const keys = (el) => el.on_mouse_down("left", () => { if (shared("kit.land")) setShared("kit.land", null); }).track_focus(this.handle).on_key_down((e, kcx) => { if (!this.multi.key(e, kcx, Boolean(this.answer.open))) this.answer.key(e, kcx); });

    if (props()?.strip) {
      const spot = shared("kit.grid")?.spotlight;
      const all = Boolean(shared("kit.gridAll"));
      const shown = agents.filter((a) => all || a.space === model?.current_space);
      const others = shown.filter((a) => a.address !== spot);
      this.scrollTo(here, others.findIndex((a) => a.address === here));
      // The spotlight has no card in the row but keeps its slot, so the arrows place around it.
      const ends = this.arrows(shown, here, Object.fromEntries(others.map((a, i) => [a.address, i])), t, ["left", "right"], spot ? [spot] : []);
      const list = h_flex().id("kit-cards-list").flex_1().min_w_0().h_full().gap(6).items_stretch()
        .overflow_x_scrollbar().track_scroll(this.scroll)
        .children(others.map((a) => div().w(220).flex_none().child(this.card(a, t, a.address === here))));
      return keys(h_flex().id("kit-cards")).size_full().px(8).py(6).gap(6).items_center().bg(t.chrome).border_t(1).border_color(t.border)
        .children([ends.before, list, ends.after].filter(Boolean));
    }

    if (props()?.compact) {
      const ends = this.arrows(agents, here, Object.fromEntries(agents.map((a, i) => [a.address, i])), t, ["left", "right"]);
      const list = h_flex().id("kit-chips-list").flex_1().min_w_0().h_full().gap(4).items_center()
        .overflow_x_scrollbar().track_scroll(this.scroll)
        .children(agents.map((a) => this.chip(a, t, a.address === here)));
      return keys(h_flex().id("kit-chips")).size_full().px(8).gap(4).items_center().bg(t.chrome)
        .children([ends.before, list, ends.after].filter(Boolean));
    }

    // The Claudes an add-on groups are its row's to show; the strip and chip row above still list them.
    const order = shared("kit.railOrder");
    // An open card keeps its row until its box closes, so Active first can't move it out of view (order.js holdFor).
    const open = this.share ? null : this.answer.open?.address ?? null;
    const ordered = orderRail(railAgents(agents, this.answer.open?.address), order);
    this.held = holdFor(this.held, open, ordered, order);
    const listed = holdPlace(ordered, this.held);
    this.lastListed = listed;
    if (!this.share) this.multi.sync(listed, cx);
    const bar = this.share ? null : this.multi.bar(t);
    const plan = railRows(listed, { bar: Boolean(bar), loose: model?.rows ?? [], resume: model?.resume ?? [] });
    const rowOf = plan.rowOf;
    const hereRow = rowOf[here] ?? -1;
    const drawClaude = (a) => {
      const current = a.address === here;
      if (!this.share && this.answer.open?.address === a.address) return this.expanded(a, t, current);
      return this.isQuiet(a) ? this.quiet(a, t, current) : this.card(a, t, current, !this.share);
    };
    const rows = plan.rows.map((r, n) => {
      if (r.kind === "bar") return div().pb(ROW_GAP).child(bar);
      if (r.kind === "claude") return this.trayRow(r, listed, model?.current_space, t, drawClaude);
      if (r.kind === "resume") return this.trayRow(r, listed, model?.current_space, t, (a) => resumeRow(a, t));
      if (r.kind === "top") return div().pb(plan.rows[n + 1]?.kind === "top" ? ROW_GAP : TRAY_GAP).child(this.topRow(r.r, t, linesFor(r.r, agents, listed), here));
      if (r.kind === "empty") return div().pb(ROW_GAP).child(div().p(8).text_size(12).text_color(t.dim).child(agents.length ? "No other agents" : "No agents yet"));
      if (r.kind === "looseHead") return div().pb(ROW_GAP).child(div().pt(["claude", "resume"].includes(plan.rows[n - 1]?.kind) ? LOOSE_HEAD_AFTER_TRAY : LOOSE_HEAD_PT).pb(2).px(2).text_size(10.5).font_semibold().text_color(t.muted).child("No agent on these"));
      return div().pb(ROW_GAP).child(this.looseRow(r.r, t));
    });
    this.scrollTo(here, hereRow);
    // Review in a batch's panel: its agent's card may be far down the list.
    if (this.reveal) {
      if (this.reveal in rowOf) this.scroll.scroll_to_item(rowOf[this.reveal]);
      this.reveal = null;
    }
    // The arrows sit outside the scrolling list, so they stay put while it scrolls;
    // the list is always its own element, so an arrow appearing keeps its scroll.
    const ends = this.arrows(listed, here, rowOf, t, ["up", "down"]);
    const list = v_flex().id("kit-rail-list").flex_1().min_h_0().w_full().p(8)
      .overflow_y_scrollbar().track_scroll(this.scroll).children(rows);
    const edge = (el, top) => el && div().flex_none().w_full().px(8).when(top, (d) => d.pt(8)).when(!top, (d) => d.pb(8)).child(el);
    // The rail's width picks each chip's word (fit.js); size is in window px, the zoom divides out.
    const fit = (el) => el.on_size_change((size, scx) => {
      const w = size.width / (settings()?.zoom || 1);
      if (Math.abs(w - (this.width ?? 0)) >= 1) { this.width = w; scx.notify(); }
    });
    return fit(keys(v_flex().id("kit-rail"))).size_full().bg(t.chrome).border_l(1).border_color(t.border)
      .children([this.orderRow(order, t), edge(ends.before, true), list, edge(ends.after, false)].filter(Boolean));
  }
}
