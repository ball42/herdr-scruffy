// The expanded rail card: the full question, the last lines of the Claude's
// screen, and the controls to answer it (a permission, a selection menu, or a
// question asked in text). OpenCard (at the end) holds the state and does the
// I/O; the functions above it only draw, from the OpenCard passed as `rail`.
import { div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, Scrollbar, Textarea, TextareaState, VirtualListScrollHandle, v_virtual_list } from "gpui-base";
import { checking, exec, focused, home, panes, readTextFile, run, setShared, settings, shared, terminalRows, terminals, writeTextFile } from "herdr";
import { BLUE, INK, ORANGE, PILL_INK, canCompact, compactPill, copyCommand, outline, pill, replyBlock, settleSet } from "./look.js";
import { stoppedPills } from "./stuck.js";
import { OPEN_PAD, hereFill, hereOutline, openFill } from "./here.js";
import { Ladder, fitSpan, onLadder, piece } from "./ladder.js";
import { isKey, keyAt } from "./rail-keys.js";
import { focusRing } from "./ring.js";
import { named, rowId, spoken, stateWords, stop as tabStop } from "./stops.js";
import {
  PERMISSION_READ_LINES, blockKind, canAnswer, canAutoOpen, dropEnter, farWhy, freshPicks, isRemote, kindLabel, menuSteps, nextToOpen,
  matchesAntigravityQuestion, parseAntigravityQuestion, sameAntigravityQuestion, sendAntigravityQuestion, parseCodexPermission, parsePermission, permOnScreen, permissionSteps, pickOption, promptKey, replySteps, saidLines, sendAnswer, sendCodexPermission, sendCompact, staleShown, tailLines,
} from "./answer.js";
import { decisionOf, recordDecision } from "./decisions.js";
import { COMPACT_WORDS, failWords, sentWords } from "./failed.js";
import { farLimit, farWords, machineOf, readNames } from "./far.js";
import { inView, screenText } from "./screen.js";

const TAIL_EVERY = 2000; // ms between screen reads while a card is open
const MENU_MAX = 4;      // the name hook keeps at most 4 questions
const TAIL_MISSES = 2;   // screen reads in a row that fail before the card says it can't be read

/** hc without HC_TERMINAL_ID, so a reply arrives as typed, not wrapped in <hc from=…>. For another machine it has a limit (far.js). Never rejects. */
export function hcPlain(args) {
  const limit = farLimit(args);
  return exec("env", ["-u", "HC_TERMINAL_ID", "hc", ...args], ...(limit === null ? [] : [{ timeout: limit }])).catch((e) => ({ code: -1, stdout: "", stderr: String(e) }));
}

/** What answer.js types and reads with. `lost`: the last call got no answer. */
export function hands(cx) {
  const h = {
    lost: false,
    hc: async (args) => { const r = await hcPlain(args); h.lost = r.code !== 0; return r; },
    names: async (a) => { const f = await readNames(a, exec); if (f === undefined) h.lost = true; return f; },
    sleep: (ms) => new Promise((done) => cx.timer.after(ms, () => done())),
  };
  return h;
}

/** Writes one answer the rail sent to the day's decisions log; not during a check. */
export function logDecision(d, name) {
  if (!d || checking()) return;
  recordDecision(d, name, Date.now(), { home: home(), exec, readTextFile, writeTextFile }).catch(() => {});
}

/** Herdr's status for the "same prompt" check: {state, kind, msg}, or null. */
function statusOf(r) {
  if (r.code !== 0) return null;
  try {
    const s = JSON.parse(r.stdout)?.status;
    return s && typeof s === "object" ? { app: s.app, state: s.state, kind: s.kind, msg: s.msg } : null;
  } catch { return null; }
}

/** How many rows its screen has, by the same answer, or null. */
function rowsOf(r) {
  try { return JSON.parse(r.stdout)?.rows ?? null; } catch { return null; }
}

/** The permission prompt on `a`'s screen, or null. */
const permOf = (a, screen) => (a.app === "codex" ? parseCodexPermission : parsePermission)(screen);

const PART_GAP = 2;  // px between the open card's parts
const BOX_MT = 6;    // px above a text box
const OPTS_MT = 9;   // px above a prompt's options
const OPT_GAP = 5;   // px between options
const Q_MT = 10;     // px above a menu's question
const TAIL_ROW = 15;  // px per tail line (10.5 px mono)
const TAIL_SHOW = 6;  // lines visible before it scrolls

const stop = (_e, cx) => cx.stop_propagation();
const mono = (el, font) => (font ? el.font_family(font) : el);

/** One answer row: its key (number or checkbox), label, description; blue border and ✓ when picked. `say` is its spoken name. */
function optRow(t, id, keys, label, desc, picked, strong, action, say = label) {
  return tabStop(h_flex().id(id), id, named([say, desc, picked ? "picked" : null].filter(Boolean).join(", "))).focus((s) => s.border_color(t.foreground))
    .gap(8).items_center().px(8).py(5).rounded(6).border(1)
    .border_color(picked ? BLUE : t.border).bg(picked ? `${BLUE}14` : t.background)
    .cursor_pointer().hover((s) => s.bg(t.hover))
    .on_mouse_down("left", stop)
    .on_click((e, cx) => { cx.stop_propagation(); action(e, cx); })
    .children(keys)
    .child(v_flex().flex_1().min_w(0)
      .child(div().text_size(12.5).text_color(t.foreground).when(strong, (el) => el.font_semibold()).child(label))
      .when(Boolean(desc), (el) => el.child(div().text_size(11).text_color(t.muted).child(desc))))
    .when(picked, (el) => el.child(div().flex_none().text_size(11).font_semibold().text_color(BLUE).child("✓")));
}

function numKey(t, n, font) {
  return mono(div().w(14).flex_none().text_size(11).text_color(t.muted), font).child(String(n));
}

function checkKey(on, font) {
  return mono(div().flex_none().text_size(12).text_color(BLUE), font).child(on ? "☑" : "☐");
}

/** A text box frame; blue while it has the keyboard. Presses stay inside it. */
function box(t, id, el, focused) {
  return div().id(id).w_full().mt(BOX_MT).px(8).py(6).rounded(6).border(1)
    .border_color(focused ? BLUE : t.border).bg(t.background).cursor_text()
    .on_mouse_down("left", stop).on_click(stop)
    .child(el.text_size(12.5).text_color(t.foreground));
}

function goButton(t, id, label, enabled, action) {
  // A Tab stop while there is nothing to send too, so Tab out of the text box has somewhere to go.
  return tabStop(div().id(id), id, named(enabled ? spoken(label).replace(/\s*⏎$/, "") : "Send: no answer yet"))
    .focus((s) => s.border(2).px(9).py(3).border_color(t.foreground))
    .flex_none().px(10).py(4).rounded(6).border(1).text_size(12).font_semibold()
    .border_color(enabled ? ORANGE : t.border).bg(enabled ? ORANGE : t.raised).text_color(enabled ? INK : t.dim)
    .when(enabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)))
    .on_mouse_down("left", stop)
    .on_click((e, cx) => { cx.stop_propagation(); if (enabled) action(e, cx); })
    .child(label);
}

/**
 * The button (or "sending…") and the key hint. `button` makes it, called only when it is drawn: a button made is a Tab stop. After a send that didn't go
 * through there is neither: failedPart has the buttons that fit what happened.
 * `more` are the card's other buttons, after the first. The hint sits at the right
 * of the buttons' line, or under them, wrapped, when a narrow rail has no room beside them.
 */
function actions(t, o, button, hint, more = []) {
  return h_flex().w_full().flex_wrap().mt(10).gap(6).items_center()
    .when(o.sending, (el) => el.child(div().text_size(11.5).text_color(t.muted).child("sending…")))
    .when(!o.sending && !o.error && Boolean(button), (el) => el.child(button()))
    .children(more)
    .when(!o.error, (el) => el.child(div().min_w(0).ml_auto().text_size(10.5).text_color(t.dim).child(hint)));
}

/**
 * What became of a send that didn't go through, or that the terminal can't be read (failed.js), and what to do
 * about it. Try again is there only where nothing can have been typed.
 */
function failedPart(rail, a, t) {
  const f = rail.open.error;
  const again = f.kind !== "stuck";
  const go = (first) => {
    const [id, label, act] = first === "again" ? [`fail-again-${a.address}`, "Try again", (_e, cx) => rail.again(cx)]
      : [`fail-open-${a.address}`, again ? "↗ Open" : "↗ Open to check", (_e, cx) => rail.jump(a, cx)];
    return { id, label, act };
  };
  const [one, two] = f.kind === "failed" ? [go("again"), go("open")] : [go("open"), again ? go("again") : null];
  return v_flex().mt(8).gap(6)
    .child(div().text_size(11.5).font_medium().text_color(t.needsInk ?? ORANGE).child(failWords(f, a.name)))
    .child(h_flex().id(`fail-acts-${a.address}`).w_full().flex_wrap().gap(6).items_center()
      .child(goButton(t, one.id, one.label, true, one.act))
      .when(Boolean(two), (el) => el.child(pill(t, two?.id, two?.label, two?.act))));
}

/** The last lines of the Claude's screen: open by default, ~6 lines tall, scrolled to the end. */
function tail(rail, a, t, font) {
  const o = rail.open;
  const lines = o.tail;
  const id = `tail-${a.address}`;
  const head = focusRing(tabStop(div().id(`${id}-h`), `${id}-h`, named(o.tailOpen ? "Hide the last lines of its screen" : "Show the last lines of its screen")), t).rounded(3).text_size(11).text_color(t.muted).cursor_pointer()
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => { cx.stop_propagation(); rail.toggleTail(cx); })
    .child(`${o.tailOpen ? "▾" : "▸"} last ${lines.length || 15} lines`);
  const el = v_flex().mt(8).pt(6).border_t(1).border_color(t.border).child(head);
  if (!o.tailOpen) return el;
  if (!lines.length) return el.child(div().mt(4).text_size(10.5).text_color(t.dim).child(o.read ? "(nothing on screen)" : o.lost ? failWords({ kind: "unread" }) : "reading…"));
  return el.child(div().relative().mt(4).h(Math.min(lines.length, TAIL_SHOW) * TAIL_ROW)
    .child(v_virtual_list(id, lines.length, TAIL_ROW, (i) => String(i),
      (range) => lines.slice(range.start, range.end).map((l) =>
        mono(div().h(TAIL_ROW).w_full().truncate().text_size(10.5).text_color(t.dim), font).child(l)))
      .track_scroll(rail.tailScroll).size_full())
    .child(Scrollbar.vertical(id).absolute().inset_0()));
}

function permControls(rail, a, t, font) {
  const o = rail.open;
  const p = o.perm;
  const codex = p.app === "codex";
  const pick = o.permPick;
  const current = () => rail.open === o && o.perm === p;
  const rows = () => p.options.map((opt) => {
    const deny = !codex && opt.n === p.deny;
    return piece(`opt${opt.n}`, () => optRow(t, `perm-${a.address}-${opt.n}`, [numKey(t, opt.n, font)], deny ? "Deny…" : opt.label, null,
      o.permPick === opt.n, opt.n === 1,
      (_e, cx) => {
        if (codex && !current()) return;
        if (deny) rail.openDeny(cx);
        else rail.permAnswer(opt.n, cx);
      }, `${opt.n}. ${deny ? "Deny, with a reason" : opt.label}`));
  });
  const out = [piece("options", () => v_flex().mt(OPTS_MT).gap(OPT_GAP).children(rows()), { pad: OPTS_MT, gap: OPT_GAP })];
  if (o.denyOpen) out.push(piece("deny", () => box(t, `deny-${a.address}`, Input.new(rail.inputs.deny), rail.typing === "deny")));
  const hint = `1–${p.options.length} pick · ⏎ send · Esc close`;
  const go = o.denyOpen || pick ? () => goButton(t, `perm-go-${a.address}`, pick === p.deny ? "Deny ⏎" : "Send ⏎", true, (_e, cx) => {
    if (!codex || (current() && o.permPick === pick)) rail.send(cx);
  }) : null;
  out.push(piece("send", () => actions(t, o, go, hint)));
  return out;
}

function antigravityControls(rail, a, t, font) {
  const o = rail.open;
  const question = o.agyQuestion;
  const rows = () => question.options.map((label, i) => piece(`opt${i + 1}`, () =>
    optRow(t, `agy-choice-${a.address}-${i}`, [numKey(t, i + 1, font)], label, null,
      o.agyPick === i, false, (_e, cx) => {
        if (rail.open !== o || o.sending || !sameAntigravityQuestion(question, o.agyQuestion)) return;
        o.agyPick = i;
        cx.notify();
      }, `${i + 1}. ${label}`)));
  const pick = o.agyPick;
  const button = () => goButton(t, `agy-go-${a.address}`, "Submit ⏎", pick !== null, (_e, cx) => {
    if (rail.open === o && o.agyPick === pick && sameAntigravityQuestion(question, o.agyQuestion)) rail.send(cx);
  });
  return [piece("options", () => v_flex().mt(OPTS_MT).gap(OPT_GAP).children(rows()), { pad: OPTS_MT, gap: OPT_GAP }),
    piece("send", () => actions(t, o, button, "numbers pick · ⏎ submit"))];
}

function menuControls(rail, a, t, font, ready) {
  const o = rail.open;
  const qs = a.menu.questions;
  const blocks = qs.map((q, qi) => {
    const ans = o.answers[qi] ?? { picks: [] };
    const otherN = q.options.length + 1;
    const here = o.q === qi && qs.length > 1;
    const row = (n, label, desc) => {
      const on = ans.picks.includes(n);
      const keys = q.multi ? [numKey(t, n, font), checkKey(on, font)] : [numKey(t, n, font)];
      return piece(`q${qi}-${n}`, () => optRow(t, `menu-${a.address}-${qi}-${n}`, keys, label, desc, on, false, (_e, cx) => rail.menuPick(qi, n, cx), `${n}. ${label}`));
    };
    return piece(`q${qi}`, () => v_flex().mt(Q_MT)
      .child(piece(`q${qi}-ask`, () => h_flex().gap(6).items_center()
        .when(here, (el) => el.child(div().flex_none().text_size(12).font_semibold().text_color(BLUE).child("›")))
        .child(div().flex_1().min_w(0).text_size(12.5).font_semibold().text_color(here || qs.length === 1 ? t.foreground : t.muted)
          .child(q.question || q.header))
        .when(q.multi, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child("pick any")))))
      .child(piece(`q${qi}-options`, () => v_flex().mt(OPT_GAP).gap(OPT_GAP)
        .children(q.options.map((op, i) => row(i + 1, op.label, op.description)))
        .child(row(otherN, "Other…", null)), { pad: OPT_GAP, gap: OPT_GAP }))
      .when(ans.picks.includes(otherN) && Boolean(rail.inputs.other[qi]), (el) => el.child(piece(`other${qi}`, () => box(t, `other-${a.address}-${qi}`, Input.new(rail.inputs.other[qi]), rail.typing === `other${qi}`)))), { pad: Q_MT });
  });
  const hint = qs.length > 1 ? "numbers pick · ↓ next question" : "numbers pick · ⏎ submit";
  return [...blocks, piece("send", () => actions(t, o, () => goButton(t, `menu-go-${a.address}`, "Submit ⏎", ready, (_e, cx) => rail.send(cx)), hint))];
}

function replyControls(rail, a, t, hasText) {
  const o = rail.open;
  return [
    piece("reply", () => box(t, `reply-${a.address}`, Textarea.new(rail.inputs.reply), rail.typing === "reply")),
    piece("send", () => actions(t, o, () => goButton(t, `reply-go-${a.address}`, "Send ⏎", hasText, (_e, cx) => rail.send(cx)), a.stopped ? "⇧⏎ new line" : "⇧⏎ new line · Esc close",
      a.stopped ? stoppedPills(a, t, { open: (_e, cx) => rail.jump(a, cx), leave: (_e, cx) => rail.leave(a, cx) }) : [])),
  ];
}

/** A menu the rail can't answer: its questions and options, read-only. */
function menuReadOnly(a, t) {
  return (a.menu?.questions ?? []).map((q, qi) => piece(`q${qi}`, () => v_flex().mt(8)
    .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(q.question || q.header))
    .children(q.options.map((op, i) => div().text_size(11.5).text_color(t.muted).child(`${i + 1}. ${op.label}`)))));
}

/**
 * The open card. `x` carries what main.js draws for every card: {glyph, mark,
 * chip, ctx, fit (fit.js openHead), edge, meta: [functions that draw one line], runs: a function that draws the Run cards' pieces, font, overlay}, plus ready (menu
 * answers complete) and hasText (a reply typed).
 */
function expandedCard(rail, agent, t, x) {
  const o = rail.open;
  const a = permOnScreen(agent, o.shown);
  const kind = blockKind(a, o.shown);
  const agy = kind === "menu" && o.agyQuestion;
  const can = agy || canAnswer(kind, a, o.perm, o.far);
  const tone = a.attention.kind === "done" ? t.doneInk ?? BLUE : t.needsInk ?? ORANGE;
  const label = kindLabel(kind, a, o.shown);
  const blocked = a.status === "blocked";

  let question = null; // a menu's own questions stand over their options
  if (kind === "permission") question = o.perm?.question ?? a.ask ?? o.shown?.msg ?? null;
  else if (kind === "menu" && !a.menu) question = a.ask ?? o.shown?.msg ?? null;
  else if (kind === "reply") question = a.ask_text;
  else if (blocked && kind !== "menu") question = a.ask ?? o.shown?.msg ?? null;
  const detail = kind === "permission" ? o.perm?.detail ?? a.perm?.detail ?? null : null;
  const said = saidLines(a).length ? () => replyBlock(t, a.address, saidLines(a), rail.copied, (key, text, cx) => copyCommand(rail, key, text, cx)) : null;

  // Drawn after the parts over them: a piece's place is worked out from the ones drawn before it (ladder.js).
  const answers = () => {
    if (can && kind === "permission") return permControls(rail, a, t, x.font);
    if (agy) return antigravityControls(rail, a, t, x.font);
    if (can && kind === "menu") return menuControls(rail, a, t, x.font, x.ready);
    if (can && kind === "reply") return replyControls(rail, a, t, x.hasText);
    const why = o.error?.kind !== "unread";
    return [...(kind === "menu" ? menuReadOnly(a, t) : []), why && piece("elsewhere", () => div().mt(9).text_size(11).text_color(t.dim)
      .child(isRemote(a.address) ? farWords(o.far, machineOf(a.address)) : "↗ open to answer in the terminal"))].filter(Boolean);
  };
  const asks = Boolean(can || kind || blocked);

  // The head is the open row's own Tab stop: it carries the row's handle, so the keyboard stays on it as the card opens and closes.
  const head = () => focusRing(tabStop(h_flex().id(`rail-head-${a.address}`), rowId(a.address), `${stateWords(a)}: card open, press to close it`), t).rounded(5).gap(7).items_center().cursor_pointer()
    .on_mouse_down("left", () => rail.remember())
    .on_click((e, cx) => rail.clicked(a, e, cx))
    .when(Boolean(x.glyph), (el) => el.child(x.glyph))
    .when(Boolean(x.mark), (el) => el.child(x.mark))
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(a.name))
    .when(!x.fit.own, (el) => el.child(x.chip).when(Boolean(x.ctx), (e) => e.child(x.ctx)))
    .child(pill(t, `open-${a.address}`, x.fit.open, (_e, cx) => rail.jump(a, cx), PILL_INK, "Open the terminal").tooltip("Open the terminal"))
    .child(pill(t, `fold-${a.address}`, "▴", (_e, cx) => rail.collapse(cx, true), PILL_INK, "Close the card"));

  // On a narrow rail the name comes first (fit.js openHead): the chip and the context figure go under it.
  const under = x.fit.own ? () => h_flex().gap(7).items_center().child(x.chip).when(Boolean(x.ctx), (el) => el.child(x.ctx)) : null;

  const top = [head, under, ...x.meta, said,
    label ? () => div().mt(8).text_size(11).font_semibold().text_color(tone).child(label) : null,
    question ? () => div().mt(3).text_size(13).text_color(t.foreground).child(question) : null,
    detail ? () => mono(div().mt(6).px(8).py(6).rounded(5).border(1).border_color(t.border)
      .bg(t.background).text_size(11.5).text_color(t.foreground), x.font).child(detail) : null,
    // The focused terminal is on screen already, and one that can't be read has the card's own line saying so.
    x.current || a.away || (o.tailOpen && !o.tail.length && o.error?.kind === "unread") ? null : () => tail(rail, a, t, x.font)].filter(Boolean);
  const border = a.attention.kind === "blocked" ? 2 : 1; // outline()'s, px
  rail.ladder.begin(border + OPEN_PAD.y, PART_GAP);
  onLadder(rail.ladder);
  try {
    // In the card's order: each piece's place comes from the ones drawn before it. What isn't a piece takes no room.
    const body = rail.measure(v_flex().id(`rail-${a.address}`), "card").relative().w_full().pl(OPEN_PAD.l).pr(OPEN_PAD.r).py(OPEN_PAD.y).gap(PART_GAP).rounded(7).bg(x.current ? hereFill(x.hereTones, t) : openFill(t))
      .children(top.map((make, i) => piece(`top${i}`, make)))
      .when(asks, (el) => el.child(piece("answers", () => v_flex().gap(PART_GAP).children(answers()), { gap: PART_GAP })))
      .when(Boolean(o.moved), (el) => el.child(piece("moved", () => div().mt(8).text_size(11).text_color(t.muted).child("↻ The prompt changed: check it and send again"))))
      .when(Boolean(o.error) && !a.away, (el) => el.child(piece("error", () => failedPart(rail, a, t))))
      .children(x.runs())
      .when(Boolean(x.edge), (el) => el.child(x.edge))
      // The focused card's bar, inside the outline (here.js).
      .when(Boolean(x.here), (el) => el.child(x.here))
      .child(x.overlay);
    return hereOutline(outline(body, a.attention.kind, t), x.current, a.attention.kind, x.hereTones, t, OPEN_PAD);
  } finally {
    onLadder(null);
  }
}

/**
 * The open card's state and actions, rail-private (never a shared key). One
 * card open at a time: {address, key, q, answers, perm, shown, tail, read,
 * far (whether an agent on another machine can be answered: "ok", or why not, far.js farWords), error (failed.js), misses, lost (its screen can't be read, said in the tail while `error` holds something else), moved, sending, denyOpen, permPick, tailOpen, gen, asked, tall}. Build it
 * in the view's init: it makes the text boxes, which need a live host call.
 * `handle` is the rail's focus handle; `jumpTo(a, cx)` spotlights a Claude
 * and puts the keyboard on its terminal.
 */
export class OpenCard {
  constructor(handle, jumpTo) {
    this.handle = handle;
    this.jumpTo = jumpTo;
    this.open = null;
    // The rail's side of the keyboard (main.js): current() the Tab stop that has it, toRow(address) puts it on a
    // session's row (false when there is none), byKeys() whether the rail was last driven by keys.
    this.nav = { current: () => null, toRow: () => false, byKeys: () => false };
    this.wentBack = 0; // when the keyboard last left for a terminal
    this.copied = null; // flash key for the reply's Copy pill
    this.compacting = new Set(); // addresses with a /compact in flight
    this.going = new Map(); // address -> the promptKey of the answer on its way there, whether or not its card is still open
    this.unsure = new Map(); // address -> {key, error}: an answer that may have arrived, until its prompt changes or you go and look
    this.compactSaid = new Map(); // address -> sendCompact's result, when it didn't go through
    this.back = null;   // the terminal to give the keyboard back to
    this.typing = null; // which text box has the keyboard: "deny", "reply", "other<qi>"
    this.tailTask = null;
    this.following = false; // whether the rail keeps a piece of the card in view (boxAt), so a new height needs a draw
    this.ladder = new Ladder((el, key) => this.measure(v_flex().id(`card-${key}-${this.open.address}`), key).w_full().child(el), {});
    this.replyPrev = "";
    this.replyNow = "";
    this.tailScroll = VirtualListScrollHandle.new();
    this.heights = {}; // address -> its screen's rows, from the last hc get
    this.inputs = {
      deny: InputState.new({ placeholder: "Deny: tell Claude what to do instead" }),
      reply: TextareaState.new({ placeholder: "Reply to the agent…", rows: 3 }),
      other: Array.from({ length: MENU_MAX }, () => InputState.new({ placeholder: "Your own answer…" })),
    };
    this.wireInputs();
  }

  wireInputs() {
    const watch = (name, st, changed) => {
      st.on("focus", (_e, cx) => { this.typing = name; cx.notify(); });
      st.on("blur", (_e, cx) => { if (this.typing === name) this.typing = null; cx.notify(); });
      st.on("change", (_e, cx) => { changed?.(st.value()); cx.notify(); });
    };
    const { deny, reply, other } = this.inputs;
    watch("deny", deny);
    deny.on("submit", (_e, cx) => this.send(cx));
    watch("reply", reply, (v) => { this.replyPrev = this.replyNow; this.replyNow = v; });
    // Enter sends; shift+enter keeps its new line.
    reply.on("submit", (e, cx) => { if (!e?.shift) this.send(cx); });
    other.forEach((st, qi) => {
      watch(`other${qi}`, st, (v) => this.otherTyped(qi, v));
      st.on("submit", (_e, cx) => this.send(cx));
    });
  }

  agent(address) {
    return (shared("herdr-kit")?.agents ?? []).find((a) => a.address === address) ?? null;
  }

  clearInputs() {
    const { deny, reply, other } = this.inputs;
    for (const s of [deny, reply, ...other]) s.set_value("");
    this.replyPrev = "";
    this.replyNow = "";
  }

  /** Typing an Other answer picks Other (ticks it, on a multi-select question). */
  otherTyped(qi, v) {
    const o = this.open;
    const menu = o && this.agent(o.address)?.menu;
    if (!menu?.questions[qi] || !o.answers[qi]) return;
    const otherN = menu.questions[qi].options.length + 1;
    if (v.trim() && !o.answers[qi].picks.includes(otherN)) o.answers = pickOption(o.answers, menu, qi, otherN);
    o.answers = o.answers.map((x, i) => (i === qi ? { ...x, other: v } : x));
  }

  /** Before the rail takes the keyboard, note which terminal had it. */
  remember() {
    if (this.handle.is_focused?.() || this.typing || (this.back && this.nav.current())) return;
    const f = focused();
    if (f?.terminal) this.back = { pane: f.pane, terminal: f.terminal };
  }

  /** Gives the keyboard back: to the terminal you're in, which a click on a tab may have changed since the card opened, else the saved one. */
  goBack() {
    const f = focused();
    const b = f?.terminal ? { pane: f.pane, terminal: f.terminal } : this.back;
    this.back = null;
    this.wentBack = Date.now();
    if (b?.pane) run("pane.focus", { pane: b.pane });
    else if (b?.terminal) run("pane.focus", { terminal: b.terminal });
  }

  /** A click toggles the card open; a double-click spotlights the Claude. */
  clicked(a, e, cx) {
    if ((e?.click_count ?? 1) >= 2) {
      if (this.open?.address === a.address) this.collapse(cx, false);
      this.jumpTo(a, cx);
      return;
    }
    if (this.open?.address === a.address) { this.collapse(cx, true); return; }
    this.remember();
    this.expand(a, cx);
  }

  /** Opens `a`'s card. `keys`: from the keyboard, so closing it puts the keyboard on its row and not in the terminal. */
  expand(a, cx, keys = this.nav.byKeys()) {
    this.stopTail();
    this.clearInputs();
    this.open = {
      address: a.address, key: promptKey(a), ...freshPicks(a.menu), perm: null, agyQuestion: null, agyPick: null, shown: null,
      keys, far: "wait", looking: false, held: false, tail: [], read: false, misses: 0, lost: false, error: null, moved: false, sending: false, tailOpen: saidLines(a).length === 0, gen: 0, asked: a.status,
      tall: {}, // each measured piece's height (measure)
    };
    this.open.error = this.doubt(a);
    this.open.sending = this.going.get(a.address) === this.open.key;
    this.ladder.tall = this.open.tall;
    // herdr-signals holds a due scene rotation while a card is open.
    this.flag = `${a.address} ${Date.now()}`;
    setShared("kit.railOpen", this.flag);
    this.handle.focus();
    if (canAnswer(blockKind(a, null), a, null) && blockKind(a, null) === "reply") this.inputs.reply.focus();
    this.reread(cx);
    this.tailTask = cx.timer.every(TAIL_EVERY, (acx) => this.readTail(acx));
    cx.notify();
  }

  /** The error of an answer to `a`'s prompt that may have arrived, or null. Another prompt forgets it; a machine out of reach doesn't. */
  doubt(a) {
    const unsure = this.unsure.get(a?.address);
    if (!unsure || a.away) return null;
    if (unsure.key === promptKey(a)) return unsure.error;
    this.unsure.delete(a.address);
    return null;
  }

  /**
   * Closes the card. With `refocus` the keyboard goes back where it came from: the session's row for a card
   * opened by keys, else the saved pane. Without, the saved pane is forgotten.
   */
  collapse(cx, refocus) {
    if (!this.open) return;
    const { address, keys } = this.open;
    this.close(cx);
    if (refocus) this.settle(address, keys);
    else this.back = null;
  }

  /** The keyboard's place after the card of `address` is done with. */
  settle(address, keys) {
    if (!keys || !this.nav.toRow(address)) this.goBack();
  }

  /** Closes the card and keeps the saved pane (a send may open the next card). */
  close(cx) {
    this.open = null;
    if (cx) this.release(); // null: from render, which releases after it
    this.stopTail();
    this.clearInputs();
    this.typing = null;
    cx?.notify();
  }

  /** Clears kit.railOpen only while it is this card's: another copy of the rail may have opened one. */
  release() {
    if (this.flag && shared("kit.railOpen") === this.flag) setShared("kit.railOpen", null);
    this.flag = null;
  }

  stopTail() {
    this.tailTask?.cancel();
    this.tailTask = null;
  }

  /** Reads Herdr's status (for the "same prompt" check) and the screen. */
  reread(cx) {
    const o = this.open;
    if (!o) return;
    if (this.agent(o.address)?.away) return; // read again when it is back: its prompt is a new one then
    const gen = ++o.gen;
    o.looking = true;
    cx.spawn(async (acx) => {
      const [g, r, names] = await this.look(o.address);
      if (this.open !== o || o.gen !== gen) return;
      o.looking = false;
      // `asked` stays: hc says "done" for good where Herdr says "idle" once someone has looked, so clearing
      // it here read the terminal again on every redraw, without end.
      const now = statusOf(g);
      o.shown = now ?? o.shown;
      this.takeScreen(o, r);
      const a = this.agent(o.address);
      const blind = !now || names === undefined || (r.code !== 0 && (!o.read || (a && blockKind(a, o.shown) === "permission" && !o.perm)));
      o.lost = r.code !== 0 && !o.read;
      // What may have been typed stays said until the prompt changes: a status read again is no proof it didn't arrive.
      if (!o.sending && o.error?.kind !== "stuck") o.error = blind ? this.unread(o) : null;
      if (isRemote(o.address) && a && !blind) this.takeFar(o, a, names, r);
      acx.notify();
    });
  }

  /** The error of a terminal that can't be read. */
  unread(o) {
    return { kind: "unread", machine: machineOf(o.address) };
  }

  /** Whether an agent on another machine can be answered, by what was just read there. */
  takeFar(o, a, names, r) {
    const kind = blockKind(a, o.shown);
    if (!kind) return;
    const was = o.far;
    o.far = farWhy(kind, a, o.shown, { names, screen: r.code === 0 ? r.stdout : "" }) ?? "ok";
    // As a local card's: the reply box takes the keyboard, once it is there, if it is still the rail's.
    if (was !== "ok" && o.far === "ok" && kind === "reply" && !this.typing && this.handle.is_focused?.()) this.inputs.reply.focus();
  }

  /**
   * Herdr's status and the screen of the terminal at `address`, as hc's two answers, and the names file of an
   * agent on another machine that has something to answer (far.js readNames), else null.
   */
  async look(address) {
    const a = this.agent(address);
    const names = isRemote(address) && a && (a.status === "blocked" || blockKind(a, null)) ? readNames(a, exec) : null;
    return [...await this.statusAndScreen(address), await names];
  }

  async statusAndScreen(address) {
    const status = hcPlain(["get", address, "--json"]);
    // With no view both are asked at once; with one, the status says how tall the screen is.
    if (!inView(address, { terminalRows })) return Promise.all([status, this.screen(address)]);
    const g = await status;
    this.heights = { [address]: rowsOf(g) }; // the open card's only
    return [g, await this.screen(address)];
  }

  /** The screen as hc read answers it: read inside Herdr while a view shows the terminal (screen.js), else by hc. */
  async screen(address) {
    const text = screenText(address, { terminalRows, terminals, panes }, this.heights[address] ?? null);
    return text === null ? hcPlain(["read", address, "--lines", PERMISSION_READ_LINES]) : { code: 0, stdout: text, stderr: "" };
  }

  readTail(cx) {
    const o = this.open;
    if (!o || o.sending) return;
    // Its own terminal has the focus, so it's on screen: following it would redraw the rail as the person
    // types there. A blocked agent's is still read, for the prompt's options.
    if (this.agent(o.address)?.away) return;
    const blind = o.error?.kind === "unread";
    const far = isRemote(o.address);
    if (far && o.looking) return; // a slow link: one look at a time
    const a = this.agent(o.address);
    const behind = far && a && o.far !== "ok" && blockKind(a, o.shown);
    if (!blind && !behind && focused()?.terminal === o.address && a?.status !== "blocked") return;
    if (blind || behind) { this.reread(cx); return; } // the card is itself again once this answers
    const gen = o.gen;
    o.looking = true;
    cx.spawn(async (acx) => {
      const r = await this.screen(o.address);
      if (this.open !== o || (far && o.gen !== gen)) return; // a whole look began meanwhile, and says more
      o.looking = false;
      o.misses = r.code === 0 ? 0 : o.misses + 1;
      const lost = o.misses >= TAIL_MISSES && !o.sending;
      const news = lost !== o.lost;
      o.lost = lost;
      if (lost && !o.error) o.error = this.unread(o);
      if (this.takeScreen(o, r) || news) acx.notify();
    });
  }

  /** Takes a screen read: the tail, and the permission options. True when either changed. */
  takeScreen(o, r) {
    if (r.code !== 0) return false;
    const lines = tailLines(r.stdout);
    const tailChanged = lines.join("\n") !== o.tail.join("\n");
    const a = this.agent(o.address);
    const perm = a && blockKind(a, o.shown) === "permission" ? permOf(a, r.stdout) : null;
    const parsed = a?.status === "blocked" && o.shown?.app === "antigravity" &&
      o.shown.kind === "question" ? parseAntigravityQuestion(r.stdout) : null;
    const agyQuestion = matchesAntigravityQuestion(parsed, o.shown) ? parsed : null;
    const agyChanged = JSON.stringify(agyQuestion) !== JSON.stringify(o.agyQuestion);
    if (agyChanged && !sameAntigravityQuestion(agyQuestion, o.agyQuestion)) o.agyPick = null;
    o.agyQuestion = agyQuestion;
    const permChanged = JSON.stringify(perm) !== JSON.stringify(o.perm);
    o.tail = lines;
    o.read = true;
    if (permChanged) {
      // Another prompt than the one picked for: the pick goes with it, wherever the keyboard is.
      if (o.perm) { this.offAnswers(o); o.permPick = null; o.denyOpen = false; if (perm) o.error = null; }
      o.perm = perm;
    }
    if (tailChanged) this.tailScroll.scroll_to_bottom();
    return tailChanged || permChanged || agyChanged;
  }

  /**
   * Model republishes keep the open card. Its Claude gone: collapse. Its
   * prompt changed (answered in the terminal, a new menu): drop the picks
   * and read it again.
   */
  sync(agents, cx) {
    const o = this.open;
    if (!o) return;
    const a = agents.find((x) => x.address === o.address);
    if (!a) {
      cx.timer.after(0, (acx) => { if (this.open === o) this.collapse(acx, true); });
      return;
    }
    if (o.sending) return;
    if (a.away) { o.held = true; return; } // its machine is out of reach: the picks and the text wait for it
    const key = promptKey(a);
    if (key === o.key) {
      if (o.held) { // back, and for all that is known here with the same prompt: look there before it can be answered
        Object.assign(o, { held: false, far: "wait", asked: a.status });
        cx.timer.after(0, (acx) => { if (this.open === o) this.reread(acx); });
        return;
      }
      // Same prompt, new status (done turned idle when someone looked): refresh
      // the "same prompt" check, keep what's typed.
      if (staleShown(a.status, o.shown, o.asked)) {
        o.asked = a.status;
        cx.timer.after(0, (acx) => { if (this.open === o) this.reread(acx); });
      }
      return;
    }
    o.key = key;
    this.refresh(o, a, cx);
  }

  /** The prompt changed: a keyboard on one of the old one's answers leaves it, so its next Enter can't answer the new one. */
  offAnswers(o) {
    const at = this.nav.current();
    if (this.typing === "deny" || (at?.row === o.address && /^(perm|agy|menu)-/.test(at.id))) this.handle.focus();
  }

  /** A new prompt: fresh picks, empty boxes, read it again. */
  refresh(o, a, cx) {
    Object.assign(o, { ...freshPicks(a?.menu), perm: null, agyQuestion: null, agyPick: null, moved: false, error: this.doubt(a), sending: this.going.get(o.address) === o.key, far: "wait", held: false, asked: a?.status ?? null });
    cx.timer.after(0, (acx) => {
      if (this.open !== o) return;
      this.offAnswers(o);
      this.clearInputs();
      this.reread(acx);
    });
  }

  jump(a, cx) {
    this.unsure.delete(a.address);
    this.collapse(cx, false);
    this.jumpTo(a, cx);
  }

  /** Leave it: puts an agent that stopped without finishing away until its next turn (kit.settle). */
  leave(a, cx) {
    if (this.open?.address === a.address) this.collapse(cx, true);
    const held = shared("kit.settle");
    if (!held?.[a.address]) setShared("kit.settle", settleSet(held, a.address, a.status));
  }

  /** Keeps the height `el` is laid out at as the open card's `name`: Herdr tells a mod how big an element is, never where. */
  measure(el, name) {
    const o = this.open;
    return el.on_size_change((size, cx) => {
      const h = size.height / (settings()?.zoom || 1);
      if (this.open !== o || Math.abs(h - (o.tall[name] ?? -1)) < 0.5) return;
      o.tall[name] = h;
      if (this.following) cx.notify();
    });
  }

  /**
   * What of the open card to keep in a view `view` px tall: {address, what, down, up, h}, its top edge's distance from
   * the card's top and bottom edges, and its height, never over `view`. That is the text box with the keyboard, else
   * the piece holding the button that has it, else, when keys opened the card and the rail itself has the keyboard, the
   * answers its numbers pick. Null for the mouse, and until the card's pieces have been measured.
   */
  boxAt(view) {
    const o = this.open;
    this.following = false;
    if (!o || !this.ladder.pieces.size) return null;
    const at = this.nav.current();
    const byKeys = this.nav.byKeys();
    const what = this.typing ?? (byKeys && at?.row === o.address ? at.part : byKeys && o.keys && this.handle.is_focused?.() ? "answers" : null);
    if (!what) return null;
    this.following = true; // the heights are told after the draw, which then has to come again
    const card = o.tall.card;
    const spot = (key) => { const p = this.ladder.place(key); return p && { from: p.down, to: p.down + p.h }; };
    const all = spot("answers");
    const spans = what !== "answers" ? [spot(what)] : this.ladder.pieces.has("answers")
      // The card down to its answers, else the answers, else the question the numbers are on.
      ? all && [{ from: 0, to: all.to }, all, spot(`q${o.q}`)] : [spot("card")];
    const fit = Number.isFinite(card) && spans ? fitSpan(spans, view > 0 ? view : Infinity) : null;
    return fit && { address: o.address, what, up: card - fit.down, ...fit };
  }

  openDeny(cx) {
    const o = this.open;
    if (!o?.perm || o.perm.app === "codex" || o.sending) return;
    o.denyOpen = true;
    o.permPick = o.perm.deny;
    this.inputs.deny.focus();
    cx.notify();
  }

  permAnswer(n, cx) {
    const o = this.open;
    if (!o || o.sending) return;
    o.permPick = n;
    o.denyOpen = false;
    if (o.perm?.app === "codex") cx.notify();
    else this.send(cx);
  }

  menuPick(qi, n, cx) {
    const o = this.open;
    const menu = o && this.agent(o.address)?.menu;
    const q = menu?.questions[qi];
    if (!q || o.sending || (isRemote(o.address) && o.far !== "ok")) return;
    o.answers = pickOption(o.answers, menu, qi, n);
    o.q = qi;
    const otherN = q.options.length + 1;
    if (n === otherN && o.answers[qi].picks.includes(otherN) && this.inputs.other[qi]) this.inputs.other[qi].focus();
    else {
      // From a text box or a click the rail takes the keys; on an option reached by Tab they stay there.
      if (!this.nav.current()) this.handle.focus();
      if (!q.multi && qi < menu.questions.length - 1) o.q = qi + 1;
    }
    cx.notify();
  }

  toggleTail(cx) {
    if (this.open) this.open.tailOpen = !this.open.tailOpen;
    cx.notify();
  }

  /** `]`: the next Claude that needs you, without sending anything. */
  openNext(cx) {
    const agents = shared("herdr-kit")?.agents ?? [];
    const next = this.open && nextToOpen(agents, this.open.address);
    const a = next && agents.find((x) => x.address === next);
    if (a) this.expand(a, cx, this.open.keys);
  }

  /** Keys while a card is open; true when it took the key. In a text box only Enter and Esc act on the card, and with the keyboard on a button Enter is that button's. */
  key(e, cx) {
    const o = this.open;
    if (!o) return false;
    const ks = e.keystroke;
    if (isKey("close", ks)) { this.collapse(cx, true); cx.stop_propagation(); return true; }
    if (isKey("send", ks)) {
      if (!this.typing && !this.handle.is_focused?.()) return false;
      if (!e.is_held) this.send(cx); // a held Enter is still the one that opened the card
      cx.stop_propagation();
      return true;
    }
    if (this.typing) return false;
    const a = this.agent(o.address);
    if (!a) return false;
    const onRail = this.handle.is_focused?.(); // not on a button or row of it, where the arrows move the keyboard
    const kind = blockKind(a, o.shown);
    const can = canAnswer(kind, a, o.perm, o.far);
    const digit = keyAt("pick", ks) + 1; // 0: not one of them
    let handled = true;
    if (isKey("next", ks)) this.openNext(cx);
    else if (digit && can && kind === "permission") {
      // The Deny number does what its row does: pick it and open the reason box.
      if (o.sending) { /* picks wait for the send */ }
      else if (digit === o.perm.deny && o.perm.app !== "codex") this.openDeny(cx);
      else if (o.perm.options.some((x) => x.n === digit)) {
        o.permPick = digit;
        o.denyOpen = false;
      }
    } else if (digit && kind === "menu" && o.agyQuestion) {
      if (!o.sending && o.agyQuestion.options[digit - 1]) o.agyPick = digit - 1;
    } else if (digit && can && kind === "menu") this.menuPick(o.q, digit, cx);
    else if (onRail && isKey("question", ks) && kind === "menu" && a.menu) {
      o.q = Math.max(0, Math.min(a.menu.questions.length - 1, o.q + (keyAt("question", ks) === 1 ? 1 : -1)));
    } else handled = false;
    if (handled) { cx.stop_propagation(); cx.notify(); }
    return handled;
  }

  /** The reply as typed, minus the new line a plain Enter just put in it. */
  replyText() {
    const v = this.inputs.reply.value();
    const before = v === this.replyNow ? this.replyPrev : this.replyNow;
    return dropEnter(before, v).trim();
  }

  /** Builds the answer's steps and sends them; nothing to send does nothing. */
  send(cx) {
    const o = this.open;
    if (!o || o.sending) return;
    if (o.error) { this.again(cx); return; }
    if (!o.shown) return;
    const a = permOnScreen(this.agent(o.address), o.shown);
    if (!a) return;
    const kind = blockKind(a, o.shown);
    const agyQuestion = kind === "menu" ? o.agyQuestion : null;
    const agyPick = o.agyPick;
    if (agyQuestion ? agyPick === null : !canAnswer(kind, a, o.perm, o.far)) return;
    const codexPermission = kind === "permission" && o.perm?.app === "codex" ? o.perm : null;
    const choice = o.permPick;
    let steps = null;
    let typed = "";
    if (kind === "permission") {
      if (o.permPick === null) return;
      typed = o.permPick === o.perm.deny && o.denyOpen ? this.inputs.deny.value() : "";
      if (!codexPermission) steps = o.permPick === o.perm.deny
        ? permissionSteps(o.perm, { deny: typed })
        : permissionSteps(o.perm, { n: o.permPick });
    } else if (kind === "menu" && !agyQuestion) steps = menuSteps(a.menu, o.answers);
    else if (kind === "reply") {
      typed = this.replyText();
      steps = typed ? replySteps(typed) : null;
    }
    if (!agyQuestion && !codexPermission && !steps?.length) return;
    // What was asked and answered, read now: the card moves on once it's sent.
    const decided = decisionOf(kind, a, o, typed);
    const who = a.name;
    o.sending = true;
    o.error = null;
    o.moved = false;
    cx.notify();
    const { address, shown, perm, key } = o;
    this.going.set(address, key);
    const sent = sentWords(kind, agyQuestion ? agyPick + 1 : kind === "permission" ? choice : null);
    cx.spawn(async (acx) => {
      const h = hands(acx);
      let res;
      try {
        res = agyQuestion
          ? await sendAntigravityQuestion(address, agyQuestion, agyPick, shown, h)
          : codexPermission
          ? await sendCodexPermission(address, codexPermission, choice, shown, h)
          : await sendAnswer(address, steps, shown, h, { kind, a, perm });
      } catch { res = "stuck"; } // it can't be told how far it got
      if (this.going.get(address) === key) this.going.delete(address); // a later prompt's answer may be on its way by now
      if (res === "sent") { logDecision(decided, who); }
      const error = { kind: res, sent, reply: kind === "reply", machine: h.lost ? machineOf(address) : null };
      if (res === "stuck") this.unsure.set(address, { key, error });
      // The card may have been closed meanwhile, and opened again on the same prompt.
      const now = this.open;
      if (now !== o && !(now?.address === address && now.key === key && now.sending)) return;
      now.sending = false;
      if (res === "sent") this.afterSent(address, acx);
      else if (res === "moved") this.changed(now, acx);
      else now.error = error;
      acx.notify();
    });
  }

  /** Another prompt than the one the card showed: it starts over, and says so. */
  changed(o, cx) {
    const a = this.agent(o.address);
    if (a) o.key = promptKey(a);
    this.refresh(o, a, cx);
    o.moved = true;
  }

  /**
   * Try again. A terminal that couldn't be read is read. An answer nothing was typed for is sent, once the
   * prompt has been read and is still the one it was picked for. One that may have arrived never is.
   */
  again(cx) {
    const o = this.open;
    if (!o?.error || o.sending || o.error.kind === "stuck" || this.agent(o.address)?.away) return;
    if (o.error.kind === "unread") {
      Object.assign(o, { error: null, read: false, misses: 0, lost: false });
      this.reread(cx);
      cx.notify();
      return;
    }
    o.sending = true;
    cx.notify();
    cx.spawn(async (acx) => {
      const [g, r, names] = await this.look(o.address);
      if (this.open !== o) return;
      o.sending = false;
      const now = statusOf(g);
      if (!now || r.code !== 0 || names === undefined) o.error = this.unread(o);
      else if (!this.samePrompt(o, now, r.stdout)) this.changed(o, acx);
      else {
        o.error = null;
        this.send(acx);
      }
      acx.notify();
    });
  }

  /** Whether the status and screen just read show the prompt the open card's answer is for. */
  samePrompt(o, now, screen) {
    const a = this.agent(o.address);
    if (!a || promptKey(a) !== o.key || !o.shown) return false;
    if (["state", "kind", "msg"].some((k) => now[k] !== o.shown[k])) return false;
    if (o.agyQuestion) return sameAntigravityQuestion(parseAntigravityQuestion(screen), o.agyQuestion);
    return !o.perm || JSON.stringify(permOf(a, screen)) === JSON.stringify(o.perm);
  }

  /** The "⟲ compact" pill: types /compact for a Claude at critical context. The card shows "sending…" until it moves on. */
  compact(a, cx) {
    if (!canCompact(a) || this.compacting.has(a.address)) return;
    this.compacting.add(a.address);
    this.compactSaid.delete(a.address);
    cx.notify();
    cx.spawn(async (acx) => {
      const h = hands(acx);
      let res;
      try { res = await sendCompact(a.address, h); } catch { res = "stuck"; }
      this.compacting.delete(a.address);
      if (COMPACT_WORDS[res]) this.compactSaid.set(a.address, res);
      acx.notify();
    });
  }

  /** The compact button and, when the last press didn't go through, what happened. One that may have arrived has Open in the button's place. `short`: a strip card. */
  compactRow(a, t, short) {
    const res = this.compactSaid.get(a.address);
    const button = compactPill(t, a, this.compacting.has(a.address), (_e, cx) => this.compact(a, cx));
    if (!res) return button;
    const [line, few] = COMPACT_WORDS[res];
    const open = (_e, cx) => { this.compactSaid.delete(a.address); this.jump(a, cx); };
    return h_flex().w_full().min_w(0).gap(6).items_center().when(!short, (el) => el.flex_wrap())
      .child(res === "stuck" ? pill(t, `compact-open-${a.address}`, short ? "↗ Open" : "↗ Open to check", open) : button)
      .child(div().id(`compact-said-${a.address}`).min_w(0).text_size(11).font_medium().text_color(t.needsInk ?? ORANGE).tooltip(line).when(short, (el) => el.truncate()).child(short ? few : line));
  }

  /** Forgets what became of a compact once its agent has gone, or gone on to something. */
  tidyCompact(agents) {
    for (const address of this.compactSaid.keys()) {
      const a = agents.find((x) => x.address === address);
      if (!a || !canCompact(a)) this.compactSaid.delete(address);
    }
  }

  /** Sent: the next Claude that needs you opens, or the keyboard goes back. */
  afterSent(address, cx) {
    const agents = shared("herdr-kit")?.agents ?? [];
    const keys = this.open?.keys;
    this.close(cx);
    const next = canAutoOpen(null) ? nextToOpen(agents, address) : null;
    const a = next && agents.find((x) => x.address === next);
    if (a) this.expand(a, cx, keys);
    else this.settle(address, keys);
  }

  /** The open card. `x`: {glyph, mark, ctx, edge, meta, runs, font, overlay} from main.js (expandedCard). */
  draw(a, t, x) {
    return expandedCard(this, a, t, {
      ...x,
      ready: Boolean(a.menu) && menuSteps(a.menu, this.open.answers) !== null,
      hasText: Boolean(this.replyNow.trim()),
    });
  }
}
