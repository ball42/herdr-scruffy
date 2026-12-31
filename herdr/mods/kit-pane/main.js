// The focus view's pane header (based on Herdr's shipped "pane" mod): icon,
// the Claude's herdr-kit name, folder, status, and ⋯ at its right end. A Claude that
// needs you gets an orange underline, twin suns and "Needs you"; done gets ✓.
// Props from the app: { pane } or { terminal }. Click: focus the pane. As a
// grid tile header, click toggles the spotlight. Pointing at the header changes
// nothing on it: its other actions are in the menu ⋯ opens (menu.js), a popup
// that is a copy of this mod with { menu, pane, terminal }.
import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { notify as post, openOverlay, panes, props, run, settings, setShared, shared, theme, home } from "herdr";
import { behindCount, behindShort, behindText, behindTile, behindTip } from "./behind.js";
import { LABEL_MAX, METRICS, NAME_MAX, goText as goWords, noteText, textPx, tilePlan } from "./fit.js";
import { pillPx } from "./text-px.js";
import { menuGroups, menuSpec, shareGroups } from "./menu.js";
import { HeaderMenu } from "./menu-view.js";
import { headerTheme, needsInk, programFill, programTheme, ratio, wordInk } from "./program.js";
import { askText, awayText, awayTip, BLUE, Flares, HEADER_INK, modelChip, MASK_FOLDER, ORANGE, maskModel, realRun, useTheme, RunGate, cardMark, copyCommand, dismissRun, goLabel, hiddenRuns, hiddenText, launchStatus, mark, openInFocus, OPENING, OPENING_SHORT, openRunLog, paneRun, pill, planRuns, pressRun, runCard, sayToast, runKey, runStatus, runningText, runTick, showRuns, snoozeLabel, snoozeSet, settleSet, undelivered, visibleRuns, waited, waitPill, withCard } from "./look.js";

/** Every notification goes through here, so kit-toast can show the kit's own words while sharing. */
const notify = (n) => sayToast(n, { shared, setShared, notify: post });

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

const ASK_MAX = 360; // px: a finished agent's question

/** The terminal a grid tile header is for: props is its address. Null on a pane. */
export function tileTerminal(pr) {
  return typeof pr === "string" && pr ? pr : null;
}

export default class KitPane extends View {
  init(_props, cx) {
    if (props()?.menu) { this.menu = new HeaderMenu(cx); return; }
    this.dots = null; // where the ⋯ is in the window, while known: Herdr tells a mod only with the pointer's events
    this.flares = new Flares(); this.copied = null; this.gate = new RunGate();
  }

  // A grid tile's header gets its terminal address as the bare props string
  // (herdr-signals grid.js keeps the tile tree shallow); a pane gets {pane}.
  me() {
    const pr = props() ?? {};
    const term = tileTerminal(pr);
    return panes().find((p) => (pr.pane && p.pane === pr.pane) || (term && p.terminal === term));
  }

  /** What the ⋯ menu says for this pane, or this tile. */
  groups(p, kit, { tile, lit, opening }) {
    return menuGroups({
      tile, lit, opening, agent: Boolean(kit), snoozed: Boolean(kit?.snoozed), settled: Boolean(kit?.settled), focused: Boolean(kit?.snooze_focus), pinned: Boolean(kit?.pinned),
      zoomed: Boolean(p.zoomed), viewKey: shared("kit.viewKey") ?? null,
    });
  }

  /** Does what the menu's row `id` says. */
  act(id, p, kit, lit) {
    const pane = p.pane;
    const snooze = (choice) => setShared("kit.snooze", snoozeSet(shared("kit.snooze"), p.terminal, choice));
    if (id.startsWith("snooze-")) snooze(id.slice(7));
    else if (id === "unsettle") setShared("kit.settle", settleSet(shared("kit.settle"), p.terminal, kit?.status));
    else if (id === "end-snooze") snooze(null);
    else if (id === "pin") {
      const pins = shared("kit.pins") ?? [];
      setShared("kit.pins", pins.includes(p.terminal) ? pins.filter((x) => x !== p.terminal) : [...pins, p.terminal]);
    } else if (id === "spotlight") setShared("kit.spotlight", lit ? null : p.terminal);
    else if (id === "open") openInFocus(p.terminal, { shared, setShared });
    else if (id === "split-right" || id === "split-down") run("pane.split", { direction: id.slice(6), pane });
    else if (id === "zoom") run("pane.zoom", { pane });
    else if (id === "close") run("pane.close", { pane });
  }

  /** The popup's copy: the menu for its pane. It goes when the pane does, or when the view it was opened in does. */
  drawMenu(t, p, cx) {
    if (["tab", "space"].includes(props().menu)) return this.drawShareMenu(t, cx);
    const tile = props().menu === "tile";
    if (!p || tile !== (shared("kit.view") === "grid")) {
      cx.timer.after(0, () => this.menu.close());
      return div();
    }
    const kit = this.kit(p);
    const lit = tile && (shared("kit.grid")?.spotlight ?? null) === p.terminal;
    const opening = tile && Boolean(askText(shared("kit.afterView"), p.terminal, { what: "Open" }));
    return this.menu.draw(t, cx, this.groups(p, kit, { tile, lit, opening }), this.name(p, kit), (id) => this.act(id, p, kit, lit));
  }

  /** A tab's or a space's menu while sharing, in place of Herdr's (look.js shareMenu). It goes when sharing does. */
  drawShareMenu(t, cx) {
    const { menu: kind, target } = props();
    if (shared("kit.share") !== true) {
      cx.timer.after(0, () => this.menu.close());
      return div();
    }
    return this.menu.draw(t, cx, shareGroups(kind), `this ${kind}`, (id) => (id === "new-tab" ? run("tab.new", { space: target.space }) : run(`${kind}.close`, { id: target.id })));
  }

  /** The model's row for this pane's agent, masked while sharing; undefined for a plain terminal. */
  kit(p) {
    return (maskModel(shared("herdr-kit"), shared("kit.share") === true)?.agents ?? []).find((a) => a.address === p.terminal);
  }

  /** What this pane is called. */
  name(p, kit) {
    const share = shared("kit.share") === true;
    // A pane title can hold a path or a command, so sharing shows only the program.
    const fallback = ((p.program?.agent || p.program?.shell) && p.program.name) || (share ? null : p.title) || p.program?.name || "shell";
    // A name someone gave the pane, or a Run or log terminal's own (look.js splitNamed), says more than its shell.
    return kit?.name ?? ((share ? null : p.name) || fallback);
  }

  /** The ⋯: always there, `size` px wide (fit.js counts it), at the header's right end. `note` is what the header had no room to say. */
  dotsButton(t, p, name, kind, groups, { size, note }) {
    const open = () => {
      try {
        openOverlay(menuSpec(this.dots, groups, { menu: kind, pane: p.pane, terminal: p.terminal }, settings()?.zoom || 1));
      } catch (e) {
        console.log(`kit-pane: the ⋯ menu failed to open (${e})`);
        notify({ title: "The menu can't be shown yet", body: "Restart Herdr to load it (kit-pane). Click here.", level: "warning", action: { name: "herdr-signals.ask-restart" } });
      }
    };
    const el = h_flex().id(`kp-menu-${p.pane}`).flex_none().w(size).h(METRICS.MENU).items_center().justify_center().rounded(4)
      .border(1).border_color("#00000000").text_size(14).text_color(HEADER_INK).cursor_pointer()
      .role("button").accessibility_label([`More actions for ${name}`, note].filter(Boolean).join(", ")).tab_index(0)
      .tooltip([note, kind === "tile" ? "More: snooze, pin, spotlight, open" : "More: snooze, split, zoom, close"].filter(Boolean).join("\n"))
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).focus((s) => s.border_color(t.foreground))
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.dots = e?.bounds ?? this.dots; })
      .on_click((_e, cx) => { cx.stop_propagation(); open(); })
      .child("⋯");
    // For the keyboard, which has no place to tell: the pointer's next move says where the ⋯ is.
    return this.dots ? el : el.on_window_mouse_move((e) => { this.dots ??= e.bounds ?? null; });
  }

  render(cx) {
    // "waiting 4m" is relative to now and the model doesn't change as time passes: redraw every 30 s.
    if (!this.clock && !this.menu) this.clock = cx.timer.every(30_000, (acx) => { this.dots = null; acx.notify(); });
    const plain = theme();
    const p = this.me();
    // Over a full-screen program the header takes the program's own background, and every colour here is worked out for it.
    const fill = this.menu ? null : programFill(p);
    const t = this.menu ? plain : fill ? programTheme(plain, fill) : headerTheme(plain);
    useTheme(t, shared("kit.scene"), shared("kit.tones"));
    if (this.menu) return this.drawMenu(t, p, cx);
    if (!p) return div();
    // The state colours as words. The line under the usual header keeps the scene's own: a line needs only 3:1.
    const [needs, done] = [fill ? wordInk(t, ORANGE) : needsInk(t, ORANGE), wordInk(t, BLUE)];
    const [needsLine, doneLine] = fill ? [needs, done] : [ORANGE, BLUE];
    // The needs-you glyph keeps its scene's colours: on a program's colour that would swallow them it gets a plate.
    const glyph = (pulse) => (!fill || ratio(ORANGE, fill) >= 3 ? mark("blocked", pulse)
      : div().id(`kp-plate-${p.pane}`).flex_none().rounded(3).bg(ratio(ORANGE, "#000000") > ratio(ORANGE, "#ffffff") ? "#000000" : "#ffffff").child(mark("blocked", pulse)));
    const tile = Boolean(tileTerminal(props())) && shared("kit.view") === "grid";
    const spot = shared("kit.grid")?.spotlight ?? null;
    const lit = tile && spot === p.terminal;
    const toggleSpot = () => setShared("kit.spotlight", lit ? null : p.terminal);
    const share = shared("kit.share") === true;
    const kit = this.kit(p);
    const snoozed = Boolean(kit?.snoozed);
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
    const hint = kit?.away ? awayText(kit.away).slice(2) : kit?.hint ?? null; // the ⊘ is drawn beside it, and stays when the words have no room
    const name = this.name(p, kit);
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
    const going = Boolean(live) || held || Boolean(kit?.away);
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
    // A tile is narrow, and so is a split pane: what the header gives up so Open and Run stay whole (fit.js).
    const stopWord = kit?.stopped ? "■ Stopped without finishing" : "Needs you";
    const runLabel = r0 ? (r0.step ? `▶ ${r0.step}/${r0.of} ${r0.label}` : `▶ ${r0.label}`) : null;
    // What a run's note says: how it runs, how it went, why a press came to nothing, or the step it waits on.
    const liveNote = live ? { full: runningText(live.state), short: "▶ running" } : null;
    const stopNote = !going && !launch0 && st0?.tip ? { full: st0.text, onGo: wait0 == null } : null;
    const launchNote = launch0 && !goText ? { full: launch0.text, onGo: !going && wait0 == null } : null;
    const waitNote = !going && wait0 != null ? { full: `⚠ waits on step ${wait0}`, short: `⚠ step ${wait0}` } : null;
    const behindWords = openText ? { full: openText, short: short(openText), count: behind ? `◌ ${behind.count}` : "◌ Open" }
      : behind ? { full: behindText(behind), short: behindShort(behind), count: behindCount(behind) } : null;
    const goWord = { go: goText ?? (!going && wait0 == null ? goLabel(st0) : null), goShort: goText ? short(goText) : null, goLeast: goText ? "◌ Run" : null };
    const path = share ? MASK_FOLDER : folder(p.cwd);
    const doneSince = kind === "done" && kit.attention.since ? `done ${waited(kit.attention.since)} ago` : null;
    const asked = kind !== "blocked" && !r0 && kit?.card && kit?.ask_text ? withCard(kit.card, kit.ask_text) : null;
    // What is drawn after Open, in px: the folder has what they leave.
    const later = [
      lost && pillPx(this.copied === `note-${pane}` ? "✓ Copied" : "⚠ Copy result"),
      hidden > 0 && textPx(`▶ ${hiddenText(hidden)}`, METRICS.SMALL), hidden > 0 && pillPx("Show"),
      snoozed && textPx(snoozeLabel(kit), METRICS.SMALL) * 1.06,
      kind === "done" && METRICS.MARK, kind === "done" && kit.card && textPx("▶", METRICS.TEXT), doneSince && textPx(doneSince, METRICS.TINY),
      asked && Math.min(ASK_MAX, textPx(asked, METRICS.SMALL)),
    ].filter(Boolean);
    this.plan = tilePlan(this.width, {
      icon: Boolean(pic), pin: tile && pinned, name, hint, folder: path, after: later,
      model: kit ? { full: kit.model?.label ?? "model ?", short: kit.model?.short ?? "?", letter: kit.model?.letter ?? "?" } : null,
      spinner: p.status === "working" || Boolean(kit?.away),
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
    });
    const plan = this.plan;
    const small = Boolean(plan?.small);
    const gap = !small ? METRICS.GAP : plan.tight ? METRICS.GAP_TIGHT : METRICS.GAP_SMALL;
    const snug = (el) => (plan?.tight ? el.px(METRICS.PILL_TIGHT) : el);
    const keep = (k) => !plan?.drop.has(k);
    const note = (n) => noteText(n, plan);
    // A note with no room is in the Run button's tooltip, and spoken with it.
    const moved = [!keep("logwait") && `Log: ${logText}`, ...(keep("note") ? [] : [stopNote && `${st0.text}. ${st0.tip}`, launchNote?.onGo && `${launch0.text}. ${launch0.tip ?? ""}`])].filter(Boolean).join("\n").trim();
    const nameCut = !keep("name") || (plan?.nameMax ?? NAME_MAX) < NAME_MAX;
    const fit = (el) => el.on_size_change((size, scx) => {
      const w = size.width / (settings()?.zoom || 1);
      if (Math.abs(w - (this.width ?? 0)) >= 1) { this.width = w; this.dots = null; scx.notify(); }
    });
    return fit(h_flex().id(`kit-pane-${pane}`)).relative().size_full().px(10).gap(gap).items_center()
      .when(small, (el) => el.px(METRICS.PAD_SMALL / 2))
      .bg(t.background)
      .border_b(kind === "blocked" ? 2 : 1)
      .border_color(kind === "blocked" ? needsLine : kind === "done" ? doneLine : fill ?? t.border)
      .text_size(12)
      .on_click(() => (tile ? toggleSpot() : run("pane.focus", { pane })))
      // What the bar says, cut at its end when there is no room; the ⋯ after it is never cut.
      .child(h_flex().flex_1().min_w(0).h_full().overflow_hidden().gap(gap).items_center()
      .when(Boolean(pic) && keep("icon"), (el) => el.child(pic))
      .when(tile && pinned && keep("pin"), (el) => el.child(div().flex_none().text_color(t.dim).child("⚲")))
      .when(keep("name"), (el) => el.child(div().flex_none().truncate().max_w(plan?.nameMax ?? NAME_MAX).font_medium().text_color(t.foreground).child(name)))
      .when(Boolean(hint) && keep("hint"), (el) => el.child(div().flex_none().truncate().max_w(220).text_color(t.muted).child(hint)))
      .when(Boolean(plan ? plan.folder : path), (el) => el.child(div().flex_1().truncate().text_color(t.dim).child(plan?.folder ?? path)))
      .when(Boolean(kit) && keep("model"), (el) => el.child(modelChip(kit.model ?? null, t, plan?.model ?? "full")))
      .when(Boolean(kit?.away), (el) => el.child(div().id(`kp-away-${pane}`).w(12).flex_none().text_center().text_color(t.muted).tooltip(awayTip(kit.away)).child("⊘")))
      .when(p.status === "working" && !kit?.away, (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(kind === "blocked", (el) => el
        .child(glyph(kit.attention.pulse))
        .when(Boolean(kit.card) && !kit.stopped && keep("card"), (e) => e.child(cardMark(kit.card, needs)))
        .child(div().id(`kp-need-${pane}`).flex_none().text_size(10.5).font_semibold().text_color(needs).tooltip(nameCut ? `${name}\n${stopWord}` : stopWord).child(plan?.word === "short" && kit.stopped ? "■ Stopped" : stopWord))
        .when(Boolean(kit.attention.since) && keep("waited"), (e) => e.child(div().flex_none().text_size(10.5).text_color(t.muted).child(`· ${waited(kit.attention.since)}`)))
        .when(Boolean(kit.ask) && keep("ask"), (e) => e.child(div().truncate().max_w(320).text_size(11).text_color(needs).child(withCard(kit.card, kit.ask)))))
      .when(Boolean(r0), (el) => el
        .when(keep("label"), (e) => e.child(div().id(`kp-lb-${pane}`).flex_none().truncate().max_w(plan?.labelMax ?? LABEL_MAX).text_size(11).text_color(t.foreground).tooltip(`${r0.label}\n\n${r0.command}`).child(runLabel)))
        .when(Boolean(live), (e) => e.child(div().id(`kp-live-${pane}`).flex_none().text_size(11).text_color(t.foreground).tooltip(`${liveNote.full}\n${runLabel}`).child(note(liveNote))))
        .when(Boolean(stopNote) && (keep("note") || !stopNote.onGo), (e) => e.child(div().id(`kp-stop-${pane}`).flex_none().text_size(11).text_color(needs).tooltip(st0.tip).child(st0.text)))
        .when(Boolean(goText), (e) => e.child(snug(waitPill(t, `kp-run-wait-${pane}`, goWords(goWord, plan))).tooltip(`${goText}\n${runLabel}`)))
        .when(Boolean(launchNote) && (keep("note") || !launchNote.onGo), (e) => e.child(div().id(`kp-st-${pane}`).flex_none().text_size(11).text_color(launch0.held ? t.foreground : needs).tooltip(launch0.tip ?? launch0.text).child(launch0.text)))
        .when(!going && wait0 == null, (e) => e.child(snug(pill(t, `kp-run-${pane}`, goLabel(st0), go(`${p.terminal}-${r0.id ?? r0.label}`, [r0]), needs))
          .when(!keep("label") || Boolean(moved), (b) => b.tooltip([moved, r0.label, "", r0.command].filter((x, i) => x || i === 2).join("\n")))
          .when(Boolean(moved), (b) => b.role("button").accessibility_label(`${goLabel(st0).slice(2)} ${r0.label}. ${moved.replace("\n", " ")}`))))
        .when(!going && wait0 != null, (e) => e.child(div().id(`kp-wait-${pane}`).flex_none().text_size(11).text_color(needs).tooltip(`${waitNote.full}\n${runLabel}`).child(note(waitNote))))
        .when(!going && Boolean(seq0) && keep("all"), (e) => e.child(pill(t, `kp-all-${pane}`, `▶ Run all ${seq0.length}`, go(`${p.terminal}-all`, seq0), needs)))
        .when(Boolean(logText) && keep("logwait"), (e) => e.child(waitPill(t, `kp-log-wait-${pane}`, plan && plan.go !== "full" ? short(logText) : logText)))
        .when(logs && !logText && keep("log"), (e) => e.child(pill(t, `kp-log-${pane}`, "log", () => openRunLog(p.terminal, r0.state.log, { panes, shared, setShared, run, notify }, r0.label))))
        .when(keep("copy"), (e) => e.child(pill(t, `kp-cp-${pane}`, this.copied === pane ? "✓ Copied" : "Copy", (_e, cx2) => copyCommand(this, pane, realRun(r0).command, cx2))))
        .when(keep("x"), (e) => e.child(pill(t, `kp-x-run-${pane}`, "✕", () => setShared("kit.runsDismissed", dismissRun(shared("kit.runsDismissed"), shared("herdr-kit")?.agents, p.terminal, r0)), HEADER_INK)))
        .when(runs.length > 1 && keep("more"), (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child(`+${runs.length - 1} on the rail`))))
      .when(Boolean(openText), (el) => el.child(snug(waitPill(t, `kp-open-wait-${pane}`, behindWords[plan?.behind ?? "full"])).tooltip([openText, behind ? behindText(behind).replace(/ · Open$/, " behind this tile") : null].filter(Boolean).join("\n"))))
      .when(Boolean(behind) && !openText, (el) => el.child(snug(pill(t, `kp-behind-${pane}`, behindWords[plan?.behind ?? "full"], openFocus))
        .role("button").accessibility_label(keep("name") ? behindText(behind) : `${name}: ${behindText(behind)}`).tab_index(0)
        .focus((s) => s.border_color(t.foreground))
        .tooltip(behindTip(behind, name, viewKey, share))))
      .when(Boolean(lost), (el) => el.child(pill(t, `kp-note-${pane}`, this.copied === `note-${pane}` ? "✓ Copied" : "⚠ Copy result", (_e, cx2) => copyCommand(this, `note-${pane}`, lost.message, cx2), needs).tooltip(`${lost.text}\n${lost.tip}`)))
      .when(hidden > 0, (el) => el
        .child(div().id(`kp-hidden-${pane}`).flex_none().text_size(11).text_color(t.dim).child(`▶ ${hiddenText(hidden)}`))
        .child(pill(t, `kp-show-${pane}`, "Show", showHidden, HEADER_INK)))
      .when(snoozed, (el) => el.child(div().flex_none().text_size(11).font_semibold().text_color(t.dim).child(snoozeLabel(kit))))
      .when(kind === "done", (el) => el.child(div().flex_none().text_size(12).font_semibold().text_color(done).child("✓")).when(Boolean(kit.card), (e) => e.child(cardMark(kit.card, done)))
        .when(Boolean(doneSince), (e) => e.child(div().flex_none().text_size(10.5).text_color(t.muted).child(doneSince))))
      // No Run card to show: the closing question it left, so the header says what it wants.
      .when(Boolean(asked), (el) => el
        .child(div().id(`kp-ask-${pane}`).truncate().max_w(ASK_MAX).text_size(11).text_color(kind === "done" ? done : t.foreground).tooltip(kit.ask_text).child(asked))))
      .child(this.dotsButton(t, p, name, tile ? "tile" : "pane", this.groups(p, kit, { tile, lit, opening: Boolean(openText) }), { size: plan?.tight ? METRICS.MENU_TIGHT : METRICS.MENU, note: keep("pin") ? null : "Pinned" }))
      .child(this.flares.overlay(pane, !small ? { l: 8, r: 8, y: 2 } : { l: 4, r: 4, y: 2 })); // inside the header's side padding
  }
}
