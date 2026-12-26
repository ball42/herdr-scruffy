// The controller behind the multi-reply bar: owns the selection (shared key
// kit.multi), the reply field and the batches sent from it (kit.multiBatches),
// each on the rail with its draft and results until dismissed. Pure parts: multi.js.
import { Input, InputState, v_flex } from "gpui-base";
import { setShared, shared } from "herdr";
import { hcPlain, logDecision } from "./expand.js";
import { decisionOf } from "./decisions.js";
import { promptKey } from "./answer.js";
import { copyCommand } from "./look.js";
import { isKey } from "./rail-keys.js";
import { BATCHES, batchPanel, buildQueue, canTick, multiBar, newBatch, pruneSelection, resultChip, retryOf, runQueue, sendDraft, settleStale, tally, tickBox, toggleSelection, withResults } from "./multi.js";

const SENT_FOR = 8000; // ms a card keeps its "sent" after a run; the other results stay as long as the batch does

export class MultiReply {
  /** @param review called with (agent, cx) to open an agent's card */
  constructor(review) {
    this.review = review;
    this.copied = null; // the batch whose draft was just copied
    this.field = InputState.new({ placeholder: "Reply to all selected…" });
    this.text = "";
    this.field.on("change", (_e, cx) => { this.text = this.field.value(); cx.notify(); });
    this.typing = false; // whether the field has the keyboard
    this.field.on("focus", () => { this.typing = true; });
    this.field.on("blur", () => { this.typing = false; });
    this.field.on("submit", (_e, cx) => this.send(null, cx));
  }

  agents() {
    return shared("herdr-kit")?.agents ?? [];
  }

  selected() {
    const s = shared("kit.multi");
    return Array.isArray(s) ? s : [];
  }

  /** {address: its promptKey when ticked}, shared beside the ticks so the check outlives a reload of the rail too. */
  keys() {
    const k = shared("kit.multiKeys");
    return k && typeof k === "object" ? k : {};
  }

  batches() {
    const b = shared(BATCHES);
    return Array.isArray(b) ? b : [];
  }

  batch(id) {
    return this.batches().find((b) => b.id === id) ?? null;
  }

  /** Puts `next` in place of the batch with its id. */
  put(next) {
    setShared(BATCHES, this.batches().map((b) => (b.id === next.id ? next : b)));
  }

  /** Whether a run is going, from this copy of the rail or another. */
  busy() {
    return this.batches().some((b) => b.doneAt === null);
  }

  has(address) {
    return this.selected().includes(address);
  }

  /** Whether a card shows its tick box: hovered or ticked, and only a card that can be ticked. */
  showTick(a, hovered) {
    return canTick(a) && (hovered === a.address || this.has(a.address));
  }

  tick(a, t) {
    return tickBox(t, a.address, this.has(a.address), (_addr, cx) => this.toggle(a, cx));
  }

  chip(a, t) {
    for (const b of this.batches()) {
      const state = b.items.find((i) => i.address === a.address)?.state;
      if (!state) continue;
      if (state === "queued" || (state === "sent" && b.doneAt !== null && Date.now() - b.doneAt >= SENT_FOR)) return null;
      return resultChip(t, a.address, state);
    }
    return null;
  }

  toggle(a, cx) {
    if (this.busy() || !canTick(a)) return;
    const sel = toggleSelection(this.selected(), a.address);
    this.tickOnly(sel, sel.includes(a.address) ? { ...this.keys(), [a.address]: promptKey(a) } : this.keys());
    cx.notify();
  }

  clear(cx) {
    if (this.busy()) return;
    if (this.selected().length) this.tickOnly([]);
    this.field.set_value("");
    this.text = "";
    cx.notify();
  }

  /** Ends a run that died with a reloaded rail, and drops ticked agents that left done or idle or vanished (not mid-run). */
  sync(agents, cx) {
    if (this.batches().some((b) => settleStale(b, Date.now()) !== b)) {
      cx.timer.after(0, (acx) => {
        setShared(BATCHES, this.batches().map((b) => settleStale(b, Date.now())));
        if (!this.busy()) this.tickOnly([]);
        acx.notify();
      });
      return;
    }
    if (this.busy()) return;
    const p = pruneSelection(shared("kit.multi"), agents);
    if (!p.changed) return;
    cx.timer.after(0, (acx) => {
      if (this.busy()) return;
      const again = pruneSelection(shared("kit.multi"), this.agents());
      if (again.changed) this.tickOnly(again.sel);
      acx.notify();
    });
  }

  /** Esc clears the selection. True when it did. */
  key(e, cx, cardOpen) {
    if (!isKey("close", e.keystroke) || cardOpen || this.busy() || !this.selected().length) return false;
    this.clear(cx);
    cx.stop_propagation();
    return true;
  }

  /** Makes `sel` the ticked addresses, with their keys from `keys` and no others. */
  tickOnly(sel, keys = this.keys()) {
    setShared("kit.multiKeys", Object.fromEntries(sel.filter((x) => x in keys).map((x) => [x, keys[x]])));
    setShared("kit.multi", sel);
  }

  /** Sends `quick` (a button's word) or the typed text to every ticked agent, one at a time. */
  send(quick, cx) {
    const text = String(quick ?? this.field.value()).trim();
    const sel = this.selected();
    if (this.busy() || sel.length < 2 || !text) return;
    const queue = buildQueue(sel, this.agents(), this.keys());
    const now = Date.now();
    const batch = newBatch(`b${now}-${this.batches().length}`, text, queue, now);
    // One that all went has nothing left to say; one that didn't waits for its ✕.
    setShared(BATCHES, [batch, ...this.batches().filter((b) => tally(b).sent < b.items.length)]);
    // The draft is the batch's now. The ticks stay until the run ends: they hold a due scene rotation, which reloads the rail.
    this.field.set_value("");
    this.text = "";
    this.go(batch, queue, cx);
  }

  /** Sends the batch's draft again to the recipients nothing was typed to. */
  retry(id, cx) {
    const old = this.batch(id);
    if (!old || this.busy()) return;
    const { batch, queue } = retryOf(old, Date.now());
    if (!queue.length) return;
    this.put(batch);
    this.go(batch, queue, cx);
  }

  dismiss(id, cx) {
    if (this.batch(id)?.doneAt === null) return;
    setShared(BATCHES, this.batches().filter((b) => b.id !== id));
    cx.notify();
  }

  go({ id, text, run }, queue, cx) {
    cx.notify();
    // False once a copy of the rail has given this run up for dead, even if a retry has started since.
    const alive = () => { const b = this.batch(id); return b?.doneAt === null && b.run === run; };
    cx.spawn(async (acx) => {
      const h = { hc: hcPlain, sleep: (ms) => new Promise((done) => acx.timer.after(ms, () => done())) };
      await runQueue({
        queue, text, alive, agents: () => this.agents(),
        send: async (address) => {
          // The question it answers, read before the send moves the agent on.
          const a = this.agents().find((x) => x.address === address);
          const res = await sendDraft(address, text, h);
          if (res === "sent" && a) logDecision(decisionOf("reply", a, {}, text), a.name);
          return res;
        },
        onResult: (r) => {
          if (!alive()) return;
          this.put(withResults(this.batch(id), r, Date.now()));
          acx.notify();
        },
      });
      if (!alive()) return;
      this.put({ ...this.batch(id), doneAt: Date.now() });
      this.tickOnly([]);
      acx.timer.after(SENT_FOR, (bcx) => bcx.notify());
      acx.notify();
    });
  }

  /** What the top of the rail shows: the bar while 2 or more are ticked, then each batch. Null for nothing. */
  bar(t) {
    const n = this.selected().length;
    const busy = this.busy();
    const out = [];
    if (n >= 2 && !busy) {
      out.push(multiBar(t, {
        n, field: Input.new(this.field), hasText: Boolean(this.text.trim()),
        send: (q, cx) => this.send(q, cx), clear: (cx) => this.clear(cx),
      }));
    }
    for (const b of this.batches()) {
      out.push(batchPanel(t, b, {
        agents: this.agents(), busy, copied: this.copied === b.id,
        retry: (cx) => this.retry(b.id, cx), review: (a, cx) => this.review(a, cx),
        copy: (cx) => copyCommand(this, b.id, b.text, cx), dismiss: (cx) => this.dismiss(b.id, cx),
      }));
    }
    return out.length ? v_flex().w_full().gap(6).children(out) : null;
  }
}
