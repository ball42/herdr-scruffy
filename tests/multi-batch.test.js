// A reply to several agents, after it went: the batch that stays on the rail
// with each recipient's result, its retry and what a rail reload leaves behind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { MultiReply } = await import("../herdr/mods/kit-rail/multi-ui.js");
const { BATCHES, STALE_MS, batchPanel, newBatch, sendDraft, settleStale, tally, tallyText } = await import("../herdr/mods/kit-rail/multi.js");
const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");

const T = { muted: "#888", foreground: "#ccc", border: "#444", hover: "#333", dim: "#777", raised: "#222", background: "#111", chrome: "#000" };
const agent = (address, over = {}) => ({
  address, name: "name-" + address, space: "s1", space_name: "S", status: "done", tool: null, ctx_left: 80,
  attention: { kind: null }, card: null, ask: null, ask_text: "ok?", hint: null, pr: null, runs: [], snoozed: null, model: null, ...over,
});

// Every element under el that has an id, by id.
function byId(el, out = {}) {
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v?.calls) {
      const id = v.calls.find((c) => c[0] === "id")?.[1];
      if (id) out[id] = v;
      v.calls.forEach((c) => c.slice(1).forEach(walk));
    }
  };
  walk(el);
  return out;
}
function words(el) {
  const out = [];
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v?.calls) v.calls.filter((c) => c[0] === "child" || c[0] === "children").forEach((c) => { if (typeof c[1] === "string") out.push(c[1]); else walk(c[1]); });
  };
  walk(el);
  return out.join(" | ");
}
const press = (el, cx) => el.calls.find((c) => c[0] === "on_click")[1]({}, { ...cx, stop_propagation() {} });

/**
 * Stubbed terminals. mode[address]: "ok" (the reply moves it to working), "down" (hc get fails),
 * "error" (hc send fails), "still" (takes the text, its status never moves), "busy" (hc says working).
 */
function setup(addresses, mode = {}) {
  resetHost();
  const agents = addresses.map((a) => agent(a));
  host.shared["herdr-kit"] = { agents };
  const state = {};
  const sends = [];
  host.exec = async (_cmd, args) => {
    const [what, addr, text] = args.slice(args.indexOf("hc") + 1);
    const m = mode[addr] ?? "ok";
    if (what === "get") {
      if (m === "down") return { code: 1, stdout: "", stderr: "no" };
      return { code: 0, stderr: "", stdout: JSON.stringify({ status: { state: m === "busy" ? "working" : state[addr] ?? "done", msg: "m" } }) };
    }
    if (what === "send") {
      sends.push([addr, text]);
      if (m === "error") return { code: 1, stdout: "", stderr: "lost" };
      if (m === "ok") state[addr] = "working";
    }
    return { code: 0, stdout: "", stderr: "" };
  };
  const cx = fakeCx();
  cx.spawn = (fn) => { fn(cx); return { cancel() {} }; }; // a run sleeps on the fake clock, so settle() can't wait for it
  const reviewed = [];
  const multi = new MultiReply((a) => reviewed.push(a.address));
  const tick = () => { for (const a of agents) multi.toggle(a, cx); };
  const run = async () => { for (let i = 0; i < 40; i++) await cx.advance(500); };
  return { multi, cx, agents, mode, sends, reviewed, tick, run, batch: () => host.shared[BATCHES]?.[0] ?? null };
}
const states = (b) => Object.fromEntries(b.items.map((i) => [i.address, i.state]));

test("a mixed batch keeps its draft and each recipient's result until it's dismissed", async () => {
  const s = setup(["a", "b", "c", "d", "e"], { b: "down", c: "still", e: "error" });
  s.tick();
  s.agents[3].ask_text = "something else?"; // d asked something new since the tick
  s.multi.send("ship it", s.cx);
  await s.run();
  assert.deepEqual(states(s.batch()), { a: "sent", b: "failed", c: "stuck", d: "changed", e: "stuck" });
  assert.equal(s.batch().text, "ship it");
  await s.cx.advance(60_000);
  assert.equal(s.batch().text, "ship it", "still there a minute on");
  assert.deepEqual(host.shared["kit.multi"], [], "nobody stays ticked");
  s.multi.dismiss(s.batch().id, s.cx);
  assert.equal(s.batch(), null);
});

test("retry goes only to the ones that certainly didn't get it", async () => {
  const s = setup(["a", "b", "c", "d"], { b: "down", c: "still", d: "error" });
  s.tick();
  s.multi.send("continue", s.cx);
  await s.run();
  const before = s.sends.length;
  s.mode.b = "ok";
  s.multi.retry(s.batch().id, s.cx);
  await s.run();
  assert.deepEqual(s.sends.slice(before), [["b", "continue"]]);
  assert.deepEqual(states(s.batch()), { a: "sent", b: "sent", c: "stuck", d: "stuck" });
  s.multi.retry(s.batch().id, s.cx);
  await s.run();
  assert.equal(s.sends.length, before + 1, "nothing left to retry");
});

test("retry checks each prompt again: a new question, a new name or a closed agent gets nothing", async () => {
  const s = setup(["a", "b", "c"], { a: "down", b: "down", c: "down" });
  s.tick();
  s.multi.send("yes", s.cx);
  await s.run();
  assert.deepEqual(states(s.batch()), { a: "failed", b: "failed", c: "failed" });
  Object.assign(s.mode, { a: "ok", b: "ok", c: "ok" });
  host.shared["herdr-kit"] = { agents: [agent("a", { ask_text: "delete it?" }), agent("b", { name: "someone else" })] };
  s.multi.retry(s.batch().id, s.cx);
  await s.run();
  assert.deepEqual(s.sends, []);
  assert.deepEqual(states(s.batch()), { a: "changed", b: "changed", c: "changed" });
});

test("sendDraft: an error after typing began is uncertain, one before it is a failure, a busy agent is changed", async () => {
  const h = (get, send) => ({ sleep: async () => {}, hc: async (a) => (a[0] === "get" ? get() : send()) });
  const done = () => ({ code: 0, stdout: JSON.stringify({ status: { state: "done", msg: "m" } }) });
  const busy = () => ({ code: 0, stdout: JSON.stringify({ status: { state: "working", msg: "m" } }) });
  assert.equal(await sendDraft("a", "x", h(done, () => ({ code: 1 }))), "stuck");
  assert.equal(await sendDraft("a", "x", h(done, () => { throw new Error("timeout"); })), "stuck");
  assert.equal(await sendDraft("a", "x", h(() => ({ code: 1 }), () => assert.fail("typed"))), "failed");
  assert.equal(await sendDraft("a", "x", h(busy, () => assert.fail("typed"))), "moved");
});

test("a rail that reloads mid-run: the one being sent is uncertain, the rest weren't sent, and the old run stops", async () => {
  const b = newBatch("x", "go", [{ address: "a", name: "A", key: "k" }, { address: "b", name: "B", key: "k" }, { address: "c", name: "C", key: "k" }], 1000);
  b.items[0].state = "sent";
  b.items[1].state = "sending";
  assert.equal(settleStale(b, 1000 + STALE_MS - 1), b, "a slow send is left alone");
  const after = settleStale(b, 1000 + STALE_MS);
  assert.deepEqual(states(after), { a: "sent", b: "stuck", c: "failed" });
  assert.equal(settleStale(after, 1e12), after);

  const s = setup(["a", "b", "c"]);
  s.tick();
  let free;
  const exec = host.exec;
  host.exec = async (cmd, args) => { if (args.includes("send")) await new Promise((r) => { free = r; }); return exec(cmd, args); };
  s.multi.send("go", s.cx);
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  assert.deepEqual(states(s.batch()), { a: "sending", b: "queued", c: "queued" });
  const fresh = new MultiReply(() => {});
  assert.equal(fresh.busy(), true, "a second copy of the rail knows a run is going");
  host.shared[BATCHES] = host.shared[BATCHES].map((x) => ({ ...x, beat: x.beat - STALE_MS }));
  fresh.sync(s.agents, s.cx);
  await Promise.race([s.cx.advance(1), new Promise((r) => setTimeout(r, 20))]);
  assert.deepEqual(states(s.batch()), { a: "stuck", b: "failed", c: "failed" });
  assert.deepEqual(host.shared["kit.multi"], [], "the rest aren't left ticked for a second send");
  free();
  await s.run();
  assert.deepEqual(s.sends.map((x) => x[0]), ["a"], "the old run sends no more");
  assert.deepEqual(states(s.batch()), { a: "stuck", b: "failed", c: "failed" });
});

test("while a run goes on: progress in the panel, no bar, no retry or dismiss, and no new ticks", async () => {
  const s = setup(["a", "b", "c"]);
  s.multi.toggle(s.agents[0], s.cx);
  s.multi.toggle(s.agents[1], s.cx);
  s.multi.send("go", s.cx);
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  const ids = byId(s.multi.bar(T));
  const id = s.batch().id;
  assert.match(words(ids["multi-batch-" + id]), /sending… 0\/2/);
  assert.deepEqual(["multi-bar", "multi-retry-" + id, "multi-dismiss-" + id].filter((k) => ids[k]), []);
  s.multi.toggle(s.agents[2], s.cx);
  s.multi.dismiss(id, s.cx);
  assert.equal(s.multi.has("c"), false);
  assert.ok(s.batch(), "a running batch can't be dismissed");
  await s.run();
  assert.deepEqual(states(s.batch()), { a: "sent", b: "sent" });
});

test("a card's chip: sent goes after a while, the others stay with the batch", async () => {
  const s = setup(["a", "b"], { b: "still" });
  s.tick();
  s.multi.send("go", s.cx);
  await s.run();
  assert.equal(words(s.multi.chip(s.agents[0], T)), "sent");
  s.multi.put({ ...s.batch(), doneAt: Date.now() - 8000 });
  assert.equal(s.multi.chip(s.agents[0], T), null);
  assert.equal(words(s.multi.chip(s.agents[1], T)), "sent?");
});

test("a run given up for dead stays dead when its batch is retried: nobody is sent to twice", async () => {
  const s = setup(["a", "b", "c"]);
  s.tick();
  const frees = [];
  const exec = host.exec;
  host.exec = async (cmd, args) => { if (args.includes("send") && args.includes("a")) await new Promise((r) => frees.push(r)); return exec(cmd, args); };
  s.multi.send("go", s.cx);
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  host.shared[BATCHES] = [settleStale(s.batch(), s.batch().beat + STALE_MS)];
  s.multi.retry(s.batch().id, s.cx);
  frees[0](); // the old send answers while the retry is going
  await s.run();
  assert.deepEqual(s.sends.map((x) => x[0]).sort(), ["a", "b", "c"]);
  assert.deepEqual(states(s.batch()), { a: "stuck", b: "sent", c: "sent" }, "and the old run writes nothing");
});

test("a prompt that changed since its tick gets nothing, even when the rail reloaded in between", async () => {
  const s = setup(["a", "b"]);
  s.tick();
  s.agents[1].ask_text = "delete it?";
  const fresh = new MultiReply(() => {});
  fresh.send("yes", s.cx);
  await s.run();
  assert.deepEqual(s.sends.map((x) => x[0]), ["a"]);
  assert.deepEqual(states(s.batch()), { a: "sent", b: "changed" });
});

test("a new reply drops a batch that all went, and keeps one that didn't", async () => {
  const s = setup(["a", "b", "c", "d"], { b: "down" });
  const [a, b, c, d] = s.agents;
  const two = async (x, y, text) => { s.multi.toggle(x, s.cx); s.multi.toggle(y, s.cx); s.multi.send(text, s.cx); await s.run(); };
  await two(a, b, "one");
  await two(c, d, "two");
  assert.deepEqual(host.shared[BATCHES].map((x) => x.text), ["two", "one"]);
  for (const x of [c, d]) s.mode[x.address] = "down";
  await two(c, d, "three");
  assert.deepEqual(host.shared[BATCHES].map((x) => x.text), ["three", "one"]);
});

test("tallyText: each result with a mark and a word", () => {
  const b = newBatch("x", "go", ["a", "b", "c", "d", "e"].map((address) => ({ address, name: address, key: null })), 0);
  ["sent", "sent", "changed", "failed", "stuck"].forEach((st, i) => { b.items[i].state = st; });
  assert.deepEqual(tally(b), { sent: 2, changed: 1, failed: 1, stuck: 1, sending: 0, queued: 0 });
  assert.equal(tallyText(b), "✓ 2 sent · ✕ 1 not sent · ? 1 to check · ≠ 1 changed");
});

test("the panel names every recipient, and offers retry only for a failure and review only for a live agent", () => {
  const b = newBatch("x", "go on", ["a", "b", "c", "d", "e"].map((address) => ({ address, name: "name-" + address, key: null })), 0);
  ["sent", "failed", "stuck", "changed", "changed"].forEach((st, i) => { b.items[i].state = st; });
  b.doneAt = 1;
  const calls = [];
  const o = (over) => ({ agents: ["a", "b", "c", "d"].map((x) => agent(x)), retry: () => calls.push("retry"), review: (a) => calls.push(a.address), copy: () => calls.push("copy"), dismiss: () => calls.push("dismiss"), copied: false, busy: false, ...over });
  const el = batchPanel(T, b, o());
  const text = words(el);
  for (const x of ["a", "b", "c", "d", "e"]) assert.match(text, new RegExp("name-" + x));
  assert.match(text, /go on/);
  assert.match(text, /Retry 1 not sent/);
  assert.match(text, /closed/, "e is gone");
  const ids = byId(el);
  assert.deepEqual(Object.keys(ids).filter((k) => k.startsWith("multi-review-")).sort(), ["multi-review-x-c", "multi-review-x-d"]);
  const cx = fakeCx();
  for (const id of ["multi-retry-x", "multi-review-x-c", "multi-copy-x", "multi-dismiss-x"]) press(ids[id], cx);
  assert.deepEqual(calls, ["retry", "c", "copy", "dismiss"]);
  const busy = byId(batchPanel(T, b, o({ busy: true })));
  assert.equal(busy["multi-retry-x"], undefined, "no retry while a run is going");
});

test("on the rail: the panel shows, review opens that agent's card, share mode hides the draft", async () => {
  const s = setup(["a", "b"], { b: "still" });
  s.tick();
  s.multi.send("secret words", s.cx);
  await s.run();
  host.themeJson = JSON.stringify(T);
  const rail = new Rail();
  rail.init({}, fakeCx());
  rail.answer.remember = () => {};
  const cx = fakeCx();
  const el = rail.render(cx);
  assert.match(words(el), /secret words/);
  press(byId(el)["multi-review-" + s.batch().id + "-b"], cx);
  assert.equal(rail.answer.open?.address, "b");
  host.shared["kit.share"] = true;
  assert.doesNotMatch(words(rail.render(cx)), /secret words/);
});
