// The focus view's pane header (based on Herdr's shipped "pane" mod): icon,
// the Claude's herdr-kit name, folder, status, hover buttons. A Claude that
// needs you gets an orange underline, twin suns and "Needs you"; done gets ✓.
// Props from the app: { pane } or { terminal }. Click: focus the pane. As a
// grid tile header, click toggles the spotlight; hover adds spotlight and
// "open in focus view" buttons.
import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { notify, panes, props, run, settings, setShared, shared, theme, home } from "herdr";
import { behindCount, behindShort, behindText, behindTile, behindTip } from "./behind.js";
import { LABEL_MAX, METRICS, NAME_MAX, goText as goWords, noteText, tilePlan } from "./fit.js";
import { askText, BLUE, Flares, HEADER_INK, modelChip, MASK_FOLDER, ORANGE, maskModel, realRun, useTheme, RunGate, cardMark, copyCommand, dismissRun, goLabel, hiddenRuns, hiddenText, launchStatus, mark, openInFocus, OPENING, OPENING_SHORT, openRunLog, paneRun, pill, planRuns, pressRun, runCard, runKey, runStatus, runningText, runTick, showRuns, SNOOZE_CHOICES, snoozeLabel, snoozeSet, settleSet, undelivered, visibleRuns, waited, waitPill, withCard } from "./look.js";

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

/** The terminal a grid tile header is for: props is its address. Null on a pane. */
export function tileTerminal(pr) {
  return typeof pr === "string" && pr ? pr : null;
}

export default class KitPane extends View {
  init() { this.hovered = false; this.flares = new Flares(); this.copied = null; this.gate = new RunGate(); }

  // A grid tile's header gets its terminal address as the bare props string
  // (herdr-signals grid.js keeps the tile tree shallow); a pane gets {pane}.
  me() {
    const pr = props() ?? {};
    const term = tileTerminal(pr);
    return panes().find((p) => (pr.pane && p.pane === pr.pane) || (term && p.terminal === term));
  }

  button(t, id, ic, command, args) {
    return div().id(id).p(3).rounded(4).text_color(HEADER_INK)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); run(command, args); })
      .child(svg(`mods/pane/${ic}.svg`).size(14));
  }

  textButton(t, id, label, action) {
    return div().id(id).px(5).py(1).rounded(4).text_size(12).text_color(HEADER_INK)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); action(); })
      .child(label);
  }

  render(cx) {
    // "waiting 4m" is relative to now and the model doesn't change as time passes: redraw every 30 s.
    if (!this.clock) this.clock = cx.timer.every(30_000, (acx) => acx.notify());
    const t = theme();
    useTheme(t, shared("kit.scene"), shared("kit.tones"));
    const p = this.me();
    if (!p) return div();
    const tile = Boolean(tileTerminal(props())) && shared("kit.view") === "grid";
    const spot = shared("kit.grid")?.spotlight ?? null;
    const lit = tile && spot === p.terminal;
    const toggleSpot = () => setShared("kit.spotlight", lit ? null : p.terminal);
    const share = shared("kit.share") === true;
    const kit = (maskModel(shared("herdr-kit"), share)?.agents ?? []).find((a) => a.address === p.terminal);
    const snoozed = Boolean(kit?.snoozed);
    const snooze = (choice) => setShared("kit.snooze", snoozeSet(shared("kit.snooze"), p.terminal, choice));
    // The three choices, or "wake" while snoozed (same as the rail).
    const snoozeButtons = (el) => (snoozed && !kit?.snooze_focus
      ? el.child(this.textButton(t, `kp-zz-wake-${pane}`, "wake", () => (kit?.settled ? setShared("kit.settle", settleSet(shared("kit.settle"), p.terminal, kit.status)) : snooze(null))))
      : el.children(SNOOZE_CHOICES.map(([c, label]) => this.textButton(t, `kp-zz-${c}-${pane}`, label, () => snooze(c)))));
    const togglePin = () => {
      const pins = shared("kit.pins") ?? [];
      setShared("kit.pins", pins.includes(p.terminal) ? pins.filter((x) => x !== p.terminal) : [...pins, p.terminal]);
    };
    const pinned = Boolean(kit?.pinned);
    // In the grid: the terminals in this agent's tab the grid doesn't show, and one button to them.
    const viewKey = shared("kit.viewKey") ?? null;
    const openFocus = () => openInFocus(p.terminal, { shared, setShared });
    // What waits for the focus view says so where its button was, first in line or 2nd (look.js viewThen).
    const after = shared("kit.afterView");
    const short = (text) => (text === OPENING ? OPENING_SHORT : text.replace("Open log", "log"));
    const openText = tile ? askText(after, p.terminal, { what: "Open" }) : null;
    const shownHere = (shared("herdr-kit")?.agents ?? []).map((a) => a.address);
    const behind = tile ? behindTile(panes(), p, [p.terminal, ...shownHere, ...(shared("kit.grid")?.tiles ?? [])], kit?.runs ?? []) : null;
    const kind = kit?.attention.kind ?? null;
    // A pane title can hold a path or a command, so sharing shows only the program.
    const fallback = ((p.program?.agent || p.program?.shell) && p.program.name) || (share ? null : p.title) || p.program?.name || "shell";
    // A name someone gave the pane, or a Run or log terminal's own (look.js splitNamed), says more than its shell.
    const name = kit?.name ?? ((share ? null : p.name) || fallback);
    const pic = icon(p.program, 14, t.dim);
    const pane = p.pane;
    // The first Run card that hasn't finished gets its buttons here (and Run
    // all when it starts a whole set); the rail lists them all. A step whose
    // earlier step is missing or dismissed says so and offers only Copy.
    const runs = visibleRuns(kit, shared("kit.runsDismissed"));
    const pick = paneRun(planRuns(kit, shared("kit.runsDismissed")));
    const r0 = pick?.card ?? null;
    const st0 = r0 ? runStatus(r0.state) : null;
    const seq0 = pick?.all ?? null;
    const wait0 = pick?.wait ?? null;
    // Cards hidden with ✕ (here or on the rail) are counted, with Show, as on the rail.
    const hidden = hiddenRuns(kit, shared("kit.runsDismissed"));
    const showHidden = () => setShared("kit.runsDismissed", showRuns(shared("kit.runsDismissed"), p.terminal));
    const live = runs.find((r) => r.state?.state === "running");
    const launches = shared("kit.runLaunch");
    // A press that hasn't shown up as a run yet: on this card, or on the set it belongs to.
    const launch0 = r0 && !live ? launchStatus(launches, p.terminal, r0) : null;
    const held = runs.some((r) => r === r0 || (r0?.step && r.step && r.of === r0.of)
      ? launchStatus(launches, p.terminal, r)?.held : false);
    const going = Boolean(live) || held;
    const goText = launch0?.held ? askText(after, p.terminal, { launch: runKey(p.terminal, r0), what: launch0.n > 1 ? `Run all ${launch0.n}` : "Run" }) : null;
    const logText = r0?.state?.log ? askText(after, p.terminal, { log: r0.state.log, what: "Open log" }) : null;
    // While its Run waits, the last run's log is still the one to open.
    const logs = Boolean(r0?.state?.log) && (!going || Boolean(goText));
    const lost = runs.filter((r) => r.state?.state !== "running").map((r) => undelivered(r.state)).find(Boolean) ?? null;
    runTick(this, Boolean(live), cx);
    // The header only shows a card that hasn't run clean, so ▶ never needs a
    // confirm here; the gate still drops a second press while the run starts.
    const go = (gk, steps) => (_e, cx2) => pressRun(this.gate, gk, false, () => runCard(p.terminal, steps, { panes, shared, setShared, run, notify }), cx2);
    this.flares.update(kit ? [{ key: pane, kind, since: kit.attention.since, pulse: kit.attention.pulse, snoozed }] : [], cx);
    // A grid tile is narrow: what its header gives up so Open stays whole (fit.js). The focus view's header has room.
    const stopWord = kit?.stopped ? "■ Stopped without finishing" : "Needs you";
    const runLabel = r0 ? (r0.step ? `▶ ${r0.step}/${r0.of} ${r0.label}` : `▶ ${r0.label}`) : null;
    // What a run's note says: how it runs, how it went, why a press came to nothing, or the step it waits on.
    const liveNote = live ? { full: runningText(live.state), short: "▶ running" } : null;
    const stopNote = !going && !launch0 && st0?.tip ? { full: st0.text, onGo: wait0 == null } : null;
    const launchNote = launch0 && !goText ? { full: launch0.text, onGo: !going && wait0 == null } : null;
    const waitNote = !going && wait0 != null ? { full: `⚠ waits on step ${wait0}`, short: `⚠ step ${wait0}` } : null;
    const behindWords = openText ? { full: openText, short: short(openText), count: behind ? `◌ ${behindCount(behind)}` : "◌ Open" }
      : behind ? { full: behindText(behind), short: behindShort(behind), count: behindCount(behind) } : null;
    const goWord = { go: goText ?? (!going && wait0 == null ? goLabel(st0) : null), goShort: goText ? short(goText) : null, goLeast: goText ? "◌ Run" : null };
    this.plan = tile ? tilePlan(this.width, {
      icon: Boolean(pic), pin: pinned, name, hint: kit?.hint ?? null, folder: true,
      model: kit ? { full: kit.model?.label ?? "model ?", short: kit.model?.short ?? "?", letter: kit.model?.letter ?? "?" } : null,
      spinner: p.status === "working",
      blocked: kind === "blocked" ? {
        card: Boolean(kit.card) && !kit.stopped, word: stopWord, short: kit.stopped ? "■ Stopped" : stopWord,
        waited: kit.attention.since ? `· ${waited(kit.attention.since)}` : null, ask: kit.ask ? withCard(kit.card, kit.ask) : null,
      } : null,
      run: r0 ? {
        label: runLabel,
        notes: [liveNote, stopNote, launchNote, waitNote].filter(Boolean),
        ...goWord, all: !going && seq0 ? `▶ Run all ${seq0.length}` : null,
        log: logText ?? (logs ? "log" : null), logShort: logText ? short(logText) : null, copy: "Copy", x: true, more: runs.length > 1 ? `+${runs.length - 1} on the rail` : null,
      } : null,
      behind: behindWords,
    }) : null;
    const plan = this.plan;
    const keep = (k) => !plan?.drop.has(k);
    const note = (n) => noteText(n, plan);
    // A note with no room is in the Run button's tooltip, and spoken with it.
    const moved = [!keep("logwait") && `Log: ${logText}`, ...(keep("note") ? [] : [stopNote && `${st0.text}. ${st0.tip}`, launchNote?.onGo && `${launch0.text}. ${launch0.tip ?? ""}`])].filter(Boolean).join("\n").trim();
    const nameCut = !keep("name") || (plan?.nameMax ?? NAME_MAX) < NAME_MAX;
    const fit = (el) => el.on_size_change((size, scx) => {
      const w = size.width / (settings()?.zoom || 1);
      if (Math.abs(w - (this.width ?? 0)) >= 1) { this.width = w; scx.notify(); }
    });
    return fit(h_flex().id(`kit-pane-${pane}`)).relative().size_full().px(10).gap(8).items_center()
      .when(Boolean(plan?.small), (el) => el.px(METRICS.PAD_SMALL / 2).gap(METRICS.GAP_SMALL))
      .bg(t.background)
      .border_b(kind === "blocked" ? 2 : 1)
      .border_color(kind === "blocked" ? ORANGE : kind === "done" ? BLUE : t.border)
      .text_size(12)
      .on_hover((hovered, cx2) => { this.hovered = hovered; cx2.notify(); })
      .on_click(() => (tile ? toggleSpot() : run("pane.focus", { pane })))
      .when(Boolean(pic) && keep("icon"), (el) => el.child(pic))
      .when(tile && pinned, (el) => el.child(div().flex_none().text_color(t.dim).child("⚲")))
      .when(keep("name"), (el) => el.child(div().flex_none().truncate().max_w(plan?.nameMax ?? NAME_MAX).font_medium().text_color(t.foreground).child(name)))
      .when(Boolean(kit?.hint) && keep("hint"), (el) => el.child(div().flex_none().truncate().max_w(220).text_color(t.muted).child(kit.hint)))
      .when(keep("folder"), (el) => el.child(div().flex_1().truncate().text_color(t.dim).child(share ? MASK_FOLDER : folder(p.cwd))))
      .when(Boolean(kit) && keep("model"), (el) => el.child(modelChip(kit.model ?? null, t, plan?.model ?? "full")))
      .when(p.status === "working", (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(kind === "blocked", (el) => el
        .child(mark("blocked", kit.attention.pulse))
        .when(Boolean(kit.card) && !kit.stopped && keep("card"), (e) => e.child(cardMark(kit.card, ORANGE)))
        .child(div().id(`kp-need-${pane}`).flex_none().text_size(10.5).font_semibold().text_color(ORANGE).tooltip(nameCut ? `${name}\n${stopWord}` : stopWord).child(plan?.word === "short" && kit.stopped ? "■ Stopped" : stopWord))
        .when(Boolean(kit.attention.since) && keep("waited"), (e) => e.child(div().flex_none().text_size(10.5).text_color(t.muted).child(`· ${waited(kit.attention.since)}`)))
        .when(Boolean(kit.ask) && keep("ask"), (e) => e.child(div().truncate().max_w(320).text_size(11).text_color(ORANGE).child(withCard(kit.card, kit.ask)))))
      .when(Boolean(r0), (el) => el
        .when(keep("label"), (e) => e.child(div().id(`kp-lb-${pane}`).flex_none().truncate().max_w(plan?.labelMax ?? LABEL_MAX).text_size(11).text_color(t.foreground).tooltip(`${r0.label}\n\n${r0.command}`).child(runLabel)))
        .when(Boolean(live), (e) => e.child(div().id(`kp-live-${pane}`).flex_none().text_size(11).text_color(t.foreground).tooltip(`${liveNote.full}\n${runLabel}`).child(note(liveNote))))
        .when(Boolean(stopNote) && (keep("note") || !stopNote.onGo), (e) => e.child(div().id(`kp-stop-${pane}`).flex_none().text_size(11).text_color(ORANGE).tooltip(st0.tip).child(st0.text)))
        .when(Boolean(goText), (e) => e.child(waitPill(t, `kp-run-wait-${pane}`, goWords(goWord, plan)).tooltip(`${goText}\n${runLabel}`)))
        .when(Boolean(launchNote) && (keep("note") || !launchNote.onGo), (e) => e.child(div().id(`kp-st-${pane}`).flex_none().text_size(11).text_color(launch0.held ? t.foreground : ORANGE).tooltip(launch0.tip ?? launch0.text).child(launch0.text)))
        .when(!going && wait0 == null, (e) => e.child(pill(t, `kp-run-${pane}`, goLabel(st0), go(`${p.terminal}-${r0.id ?? r0.label}`, [r0]), ORANGE)
          .when(!keep("label") || Boolean(moved), (b) => b.tooltip([moved, r0.label, "", r0.command].filter((x, i) => x || i === 2).join("\n")))
          .when(Boolean(moved), (b) => b.role("button").accessibility_label(`${goLabel(st0).slice(2)} ${r0.label}. ${moved.replace("\n", " ")}`))))
        .when(!going && wait0 != null, (e) => e.child(div().id(`kp-wait-${pane}`).flex_none().text_size(11).text_color(ORANGE).tooltip(`${waitNote.full}\n${runLabel}`).child(note(waitNote))))
        .when(!going && Boolean(seq0) && keep("all"), (e) => e.child(pill(t, `kp-all-${pane}`, `▶ Run all ${seq0.length}`, go(`${p.terminal}-all`, seq0), ORANGE)))
        .when(Boolean(logText) && keep("logwait"), (e) => e.child(waitPill(t, `kp-log-wait-${pane}`, plan && plan.go !== "full" ? short(logText) : logText)))
        .when(logs && !logText && keep("log"), (e) => e.child(pill(t, `kp-log-${pane}`, "log", () => openRunLog(p.terminal, r0.state.log, { panes, shared, setShared, run, notify }, r0.label))))
        .when(keep("copy"), (e) => e.child(pill(t, `kp-cp-${pane}`, this.copied === pane ? "✓ Copied" : "Copy", (_e, cx2) => copyCommand(this, pane, realRun(r0).command, cx2))))
        .when(keep("x"), (e) => e.child(pill(t, `kp-x-run-${pane}`, "✕", () => setShared("kit.runsDismissed", dismissRun(shared("kit.runsDismissed"), shared("herdr-kit")?.agents, p.terminal, r0)), HEADER_INK)))
        .when(runs.length > 1 && keep("more"), (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child(`+${runs.length - 1} on the rail`))))
      .when(Boolean(openText), (el) => el.child(waitPill(t, `kp-open-wait-${pane}`, behindWords[plan?.behind ?? "full"]).tooltip([openText, behind ? behindText(behind).replace(/ · Open$/, " behind this tile") : null].filter(Boolean).join("\n"))))
      .when(Boolean(behind) && !openText, (el) => el.child(pill(t, `kp-behind-${pane}`, behindWords[plan?.behind ?? "full"], openFocus)
        .role("button").accessibility_label(keep("name") ? behindText(behind) : `${name}: ${behindText(behind)}`).tab_index(0)
        .focus((s) => s.border_color(t.foreground))
        .tooltip(behindTip(behind, name, viewKey, share))))
      .when(Boolean(lost), (el) => el.child(pill(t, `kp-note-${pane}`, this.copied === `note-${pane}` ? "✓ Copied" : "⚠ Copy result", (_e, cx2) => copyCommand(this, `note-${pane}`, lost.message, cx2), ORANGE).tooltip(`${lost.text}\n${lost.tip}`)))
      .when(hidden > 0, (el) => el
        .child(div().id(`kp-hidden-${pane}`).flex_none().text_size(11).text_color(t.dim).child(`▶ ${hiddenText(hidden)}`))
        .child(pill(t, `kp-show-${pane}`, "Show", showHidden, HEADER_INK)))
      .when(snoozed, (el) => el.child(div().flex_none().text_size(11).font_semibold().text_color(t.dim).child(snoozeLabel(kit))))
      .when(kind === "done", (el) => el.child(mark("done", false)).when(Boolean(kit.card), (e) => e.child(cardMark(kit.card, BLUE)))
        .when(Boolean(kit.attention.since), (e) => e.child(div().flex_none().text_size(10.5).text_color(t.muted).child(`done ${waited(kit.attention.since)} ago`))))
      // No Run card to show: the closing question it left, so the header says what it wants.
      .when(kind !== "blocked" && !r0 && Boolean(kit?.card) && Boolean(kit?.ask_text), (el) => el
        .child(div().id(`kp-ask-${pane}`).truncate().max_w(360).text_size(11).text_color(kind === "done" ? BLUE : t.foreground).tooltip(kit.ask_text).child(withCard(kit.card, kit.ask_text))))
      .when(this.hovered && tile, (el) => el
        .when(Boolean(kit), snoozeButtons)
        .child(this.textButton(t, `kp-p-${pane}`, pinned ? "unpin" : "⚲ pin", togglePin))
        .child(this.textButton(t, `kp-s-${pane}`, lit ? "▦ grid" : "⤢ spotlight", toggleSpot))
        .when(!openText, (e) => e.child(this.textButton(t, `kp-o-${pane}`, "↗ open", openFocus).tooltip(viewKey ? `Open in the focus view (${viewKey} switches views)` : "Open in the focus view"))))
      .when(this.hovered && !tile, (el) => el
        .when(Boolean(kit), snoozeButtons)
        .child(this.button(t, `kp-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
        .child(this.button(t, `kp-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
        .child(this.button(t, `kp-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
        .child(this.button(t, `kp-x-${pane}`, "close", "pane.close", { pane })))
      .child(this.flares.overlay(pane, !plan?.small ? { l: 8, r: 8, y: 2 } : { l: 4, r: 4, y: 2 })); // inside the header's side padding
  }
}
