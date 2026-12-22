// Replying to several done or idle agents at once from the rail. This file is
// the pure part (who can be ticked, pruning, the send queue, the batch a send
// leaves behind) and the drawing of the tick box, the result chip, the bar and
// the batch's panel. No herdr I/O; the controller that owns the state is multi-ui.js.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { BLUE, INK, ORANGE, PILL_INK, pill } from "./look.js";
import { focusRing } from "./ring.js";
import { named, stop } from "./stops.js";
import { isRemote, promptKey, readStatus, replySteps, sendAnswer } from "./answer.js";

export const QUICK = ["continue", "yes"];

/** Whether a Claude can be ticked: done or idle, and on this machine. Blocked menus differ, so they are left out. */
export function canTick(a) {
  return Boolean(a) && (a.status === "done" || a.status === "idle") && !isRemote(a.address);
}

/** The selection without addresses that are gone or no longer done or idle. */
export function pruneSelection(sel, agents) {
  const list = Array.isArray(sel) ? sel : [];
  const live = new Set((agents ?? []).filter(canTick).map((a) => a.address));
  const out = [];
  for (const addr of list) if (live.has(addr) && !out.includes(addr)) out.push(addr);
  return { sel: out, changed: out.length !== list.length };
}

/** The selection with `address` added or removed. */
export function toggleSelection(sel, address) {
  const list = Array.isArray(sel) ? sel : [];
  return list.includes(address) ? list.filter((x) => x !== address) : [...list, address];
}

/** The send queue, in tick order: each address with its name and the prompt key it had when ticked. */
export function buildQueue(sel, agents, keys = {}) {
  return (Array.isArray(sel) ? sel : []).map((address) => {
    const a = (agents ?? []).find((x) => x.address === address);
    return { address, name: a?.name ?? address, key: keys[address] ?? (a ? promptKey(a) : null) };
  });
}

/**
 * Types `text` into a done or idle agent's terminal. Resolves as sendAnswer
 * does, but "failed" only when nothing was typed: once `hc send` has been
 * tried, an error means the text may still have arrived, so that is "stuck".
 * An agent hc finds busy or blocked is "moved", whatever the model said.
 */
export async function sendDraft(address, text, h) {
  const shown = await readStatus(address, h);
  if (!shown) return "failed";
  if (shown.state !== "done" && shown.state !== "idle") return "moved";
  let typed = false;
  const hc = (args) => { if (args[0] !== "get") typed = true; return h.hc(args); };
  const res = await sendAnswer(address, replySteps(text), shown, { ...h, hc });
  return res === "failed" && typed ? "stuck" : res;
}

/** sendAnswer's result as the card shows it: "sent", "changed", "stuck" or "failed". */
export function resultOf(res) {
  if (res === "sent") return "sent";
  if (res === "moved") return "changed";
  // Keys went in but the Claude didn't move on yet: say so, so nobody sends twice.
  if (res === "stuck") return "stuck";
  return "failed";
}

/**
 * Sends `text` to each queued agent one after another with `send(address)`.
 * An agent that is no longer done or idle, or whose prompt key differs from
 * the one it had when ticked, is skipped as "changed"; so is one whose name
 * differs from a queue item's `name`, for a retry (the address may be another
 * agent's by then). `agents()` is read fresh for each; `onResult(results)`
 * gets a copy after each change. Stops before the next send once `alive()` is
 * false. Resolves to {address: "sent" | "changed" | "stuck" | "failed"}.
 */
export async function runQueue({ queue, text, agents, send, onResult, alive = () => true }) {
  const results = {};
  if (!String(text ?? "").trim()) return results;
  const note = () => onResult?.({ ...results });
  for (const item of queue) {
    if (!alive()) break;
    const cur = (agents() ?? []).find((x) => x.address === item.address);
    if (!canTick(cur) || (item.key !== null && promptKey(cur) !== item.key) || (item.retry && cur.name !== item.name)) {
      results[item.address] = "changed";
      note();
      continue;
    }
    results[item.address] = "sending";
    note();
    let res;
    try { res = await send(item.address); } catch { res = "failed"; }
    results[item.address] = resultOf(res);
    note();
  }
  return results;
}

// ---- The batch a send leaves on the rail until it's dismissed. ----
//
// Shared key kit.multiBatches, newest first, so it outlives a reload of the
// rail (a jump to another space reloads it and strands its timers):
//   {id, text, at, run, beat, doneAt, items: [{address, name, key, state}]}
// `beat` moves with every result and `doneAt` is null while its run goes on.
// `run` counts up when a retry starts or a run is given up for dead, so an old
// run that wakes later can tell the batch is no longer its own.
// An item's state: "queued", "sending", "sent", "changed" (nothing typed: the
// prompt or the agent isn't the one that was ticked), "failed" (nothing typed:
// it couldn't be reached) or "stuck" (typed, or may have been; not confirmed).

export const BATCHES = "kit.multiBatches";

/** A run with no result for this long is dead. One send can take 70 s: hc waits up to 60 for a person's draft, then the reply has 8 to show. */
export const STALE_MS = 90_000;

export function newBatch(id, text, queue, now) {
  return { id, text, at: now, run: 0, beat: now, doneAt: null, items: queue.map(({ address, name, key }) => ({ address, name, key, state: "queued" })) };
}

/** The batch with runQueue's `results` in, beating at `now`. */
export function withResults(batch, results, now) {
  return { ...batch, beat: now, items: batch.items.map((i) => (results[i.address] ? { ...i, state: results[i.address] } : i)) };
}

/** The batch with every failed recipient queued again, and the queue to send: never one that got it or may have. */
export function retryOf(batch, now) {
  const queue = batch.items.filter((i) => i.state === "failed").map((i) => ({ ...i, retry: true }));
  return { queue, batch: { ...batch, run: batch.run + 1, beat: now, doneAt: null, items: batch.items.map((i) => (i.state === "failed" ? { ...i, state: "queued" } : i)) } };
}

/** A batch whose run died (STALE_MS without a result): the one being sent may have arrived, the rest were never tried. Else the batch itself. */
export function settleStale(batch, now) {
  if (batch.doneAt !== null || now - batch.beat < STALE_MS) return batch;
  const end = { sending: "stuck", queued: "failed" };
  return { ...batch, run: batch.run + 1, doneAt: now, items: batch.items.map((i) => ({ ...i, state: end[i.state] ?? i.state })) };
}

/** How many recipients are in each state. */
export function tally(batch) {
  const n = { sent: 0, changed: 0, failed: 0, stuck: 0, sending: 0, queued: 0 };
  for (const i of batch.items) n[i.state]++;
  return n;
}

const MARK = { sent: "✓", failed: "✕", stuck: "?", changed: "≠", sending: "…", queued: "·" };

/** "✓ 2 sent · ✕ 1 not sent · ? 1 to check · ≠ 1 changed". */
export function tallyText(batch) {
  const n = tally(batch);
  return [["sent", "sent"], ["failed", "not sent"], ["stuck", "to check"], ["changed", "changed"]]
    .filter(([k]) => n[k]).map(([k, word]) => `${MARK[k]} ${n[k]} ${word}`).join(" · ");
}

/** The words on a card for a result. */
export const RESULT_TEXT = { sending: "sending…", sent: "sent", failed: "didn't send", stuck: "sent?", changed: "changed" };

/** "sending…", "sent", "didn't send" or "changed" at the end of a card's first row. */
export function resultChip(t, address, state) {
  const color = state === "failed" ? t.needsInk ?? ORANGE : state === "sent" ? t.doneInk ?? BLUE : t.muted;
  return div().id(`multi-res-${address}`).flex_none().text_size(11).font_medium().text_color(color).child(RESULT_TEXT[state] ?? state);
}

/** The small tick box on a card; the click ticks it and doesn't reach the card. */
export function tickBox(t, address, ticked, toggle) {
  return focusRing(stop(div().id(`multi-tick-${address}`), `multi-tick-${address}`, named(ticked ? "Selected for one reply" : "Select for one reply"), "check_box"), t).rounded(3)
    .flex_none().text_size(13).cursor_pointer()
    .text_color(ticked ? BLUE : PILL_INK)
    .hover((s) => s.text_color(BLUE))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); toggle(address, cx); })
    .child(ticked ? "☑" : "☐");
}

// What a recipient's row says, and its tooltip.
const ROW = {
  failed: ["not sent", "It couldn't be reached and nothing was typed. Retry sends it the same reply if its prompt is still the same."],
  stuck: ["check it", "The reply may have arrived. Open its card and look before you send anything again."],
  changed: ["changed", "It moved on or asked something else before its turn, so nothing was typed."],
  gone: ["closed", "Its terminal closed before its turn, so nothing was typed."],
  sending: ["sending…", null],
  queued: ["waiting", null],
};

/**
 * A batch on the rail: its draft, every recipient's result, and what can be
 * done about each. `o`: {agents (the live ones), busy (a run is going),
 * copied, retry(cx), review(agent, cx), copy(cx), dismiss(cx)}. Retry is only
 * for recipients nothing was typed to; a changed or uncertain one gets Review.
 */
export function batchPanel(t, b, o) {
  const n = tally(b);
  const going = b.doneAt === null;
  const open = b.items.filter((i) => i.state !== "sent");
  const sent = b.items.filter((i) => i.state === "sent").map((i) => i.name);
  const row = (i) => {
    const live = (o.agents ?? []).find((a) => a.address === i.address);
    const [word, tip] = ROW[i.state === "changed" && !live ? "gone" : i.state];
    const look = live && (i.state === "changed" || i.state === "stuck");
    const warn = i.state === "failed" || i.state === "stuck";
    return h_flex().id(`multi-row-${b.id}-${i.address}`).mt(4).gap(6).items_center()
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .child(div().flex_none().w(10).text_size(11).font_semibold().text_color(warn ? ORANGE : t.muted).child(MARK[i.state]))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.foreground).child(i.name))
      .child(div().flex_none().text_size(11).text_color(warn ? t.needsInk ?? ORANGE : t.muted).child(word))
      .when(Boolean(look), (el) => el.child(pill(t, `multi-review-${b.id}-${i.address}`, "Review", (_e, cx) => o.review(live, cx), null, `Review ${i.name}`)));
  };
  return div().id(`multi-batch-${b.id}`).w_full().px(10).py(8).rounded(6).border(1).border_color(n.failed || n.stuck ? ORANGE : t.border).bg(t.raised)
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().min_w(0).text_size(12).font_semibold().text_color(t.foreground)
        .child(going ? `sending… ${b.items.length - n.sending - n.queued}/${b.items.length}` : tallyText(b)))
      .when(!going, (el) => el.child(pill(t, `multi-dismiss-${b.id}`, "✕", (_e, cx) => o.dismiss(cx), PILL_INK, "Dismiss this reply's results"))))
    .child(h_flex().mt(4).gap(6).items_center()
      .child(div().id(`multi-draft-${b.id}`).flex_1().min_w(0).truncate().text_size(11.5).italic().text_color(t.muted).tooltip(b.text).child(`“${b.text}”`))
      .child(pill(t, `multi-copy-${b.id}`, o.copied ? "✓ Copied" : "Copy", (_e, cx) => o.copy(cx), null, "Copy the reply")))
    .children(open.map(row))
    .when(sent.length > 0, (el) => el.child(div().id(`multi-sent-${b.id}`).mt(4).truncate().text_size(11).text_color(t.doneInk ?? BLUE).tooltip(sent.join("\n")).child(`✓ sent to ${sent.join(", ")}`)))
    .when(n.failed > 0 && !going && !o.busy, (el) => el.child(h_flex().mt(6)
      .child(pill(t, `multi-retry-${b.id}`, `Retry ${n.failed} not sent`, (_e, cx) => o.retry(cx), t.needsInk ?? ORANGE))));
}

/**
 * The bar at the top of the rail once 2 or more are ticked. `o`: {n, field
 * (the reply input element), hasText, send(text, cx), clear(cx)}.
 */
export function multiBar(t, o) {
  const quick = QUICK.map((q) => pill(t, `multi-q-${q}`, q, (_e, cx) => o.send(q, cx), null, `Send ${q} to ${o.n}`));
  const go = stop(div().id("multi-send"), "multi-send", o.hasText ? `Send to ${o.n}` : `Send to ${o.n}: type a reply first`)
    .focus((s) => s.border(2).px(9).py(3).border_color(t.foreground)).flex_none().px(10).py(4).rounded(6).border(1).text_size(12).font_semibold()
    .border_color(o.hasText ? ORANGE : t.border).bg(o.hasText ? ORANGE : t.raised).text_color(o.hasText ? INK : t.dim)
    .when(o.hasText, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); if (o.hasText) o.send(null, cx); })
    .child(`send to ${o.n}`);
  return div().id("multi-bar").w_full().px(10).py(8).rounded(6).border(1).border_color(BLUE).bg(t.raised)
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().text_size(12).font_semibold().text_color(t.foreground).child(`${o.n} selected`))
      .child(pill(t, "multi-clear", "clear", (_e, cx) => o.clear(cx), PILL_INK, "Clear the selection")))
    .child(div().id("multi-field").w_full().mt(6).px(8).py(6).rounded(6).border(1).border_color(t.border).bg(t.background)
      .cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => cx.stop_propagation())
      .child(o.field.text_size(12.5).text_color(t.foreground)))
    .child(h_flex().mt(6).gap(6).items_center().children(quick).child(div().flex_1()).child(go));
}
