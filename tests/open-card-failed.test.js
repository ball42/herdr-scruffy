// An answer from the open card that didn't go through: the card says which of three things happened, and
// offers to send again only where nothing can have been typed. hc is a fake throughout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { around, across, rowsIn } from "./support/across.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { failWords } = await import("../herdr/mods/kit-rail/failed.js");

const PROMPT = (cmd = "npm test") => ` Bash command\n   ${cmd}\n Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, and don't ask again\n   3. No\n`;
const agent = (over = {}) => ({
  address: "t1", name: "radar overlay", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 80,
  attention: { kind: "blocked", since: 1, pulse: false }, card: "decide", ask: "May I run the tests?", ask_text: null, said: null, hint: null, pr: null, runs: [], asks: [],
  menu: null, perm: { tool: "Bash", detail: "npm test" }, snoozed: null, model: null, ...over,
});
const last = (el, k) => el?.calls.filter(([n]) => n === k).at(-1)?.[1];
function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}

/** The rail with the card of `a` open. `hc.get()`, `hc.read()` and `hc.type(args)` answer; what was typed is in `typed`. */
async function open(a = agent(), over = {}) {
  resetHost();
  const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
  const u = {
    typed: [],
    hc: {
      get: () => ok(JSON.stringify({ status: { app: "claude-code", state: a.status, kind: a.status === "blocked" ? "permission" : "done", msg: a.status === "blocked" ? "approve Bash: npm test" : "" } })),
      read: () => ok(PROMPT()), type: () => ok(""), ...over,
    },
  };
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#333333", selected: "#444444", border: "#444444", accent: "#8fbf6a" });
  host.shared = { "herdr-kit": { agents: [a], current_space: "s1" } };
  host.exec = async (_c, args) => {
    const [what, ...rest] = args.slice(args.indexOf("hc") + 1);
    if (what === "get" || what === "read") return u.hc[what]();
    if (!args.includes("hc")) return ok(""); // the folder of the day's decisions
    u.typed.push([what, ...rest]);
    return u.hc.type([what, ...rest]);
  };
  const cx = fakeCx();
  cx.focus_handle = () => ({ focus() {}, is_focused: () => false, release() {} });
  cx.stop_propagation = () => {};
  const r = new Rail();
  const spawned = [];
  cx.spawn = () => {}; // init waits for commands for good
  r.init({}, cx);
  // A send waits on the clock, so a task runs by itself: settle() can't wait for its end.
  cx.spawn = (fn) => { spawned.push(fn(cx)); return { cancel() {} }; };
  cx.settle = async () => { for (let i = 0; i < 12; i++) await new Promise((done) => setImmediate(done)); };
  const box = () => ({ text: "", focus() {}, value() { return this.text; }, set_value(v) { this.text = v; } });
  r.answer.inputs = { deny: box(), reply: box(), other: [0, 1, 2, 3].map(box) };
  r.answer.remember = () => {};
  Object.assign(u, { r, cx, spawned });
  u.draw = () => { u.root = r.render(cx); return u.root; };
  u.byId = (id) => walk(u.draw()).find((e) => last(e, "id") === id);
  u.words = () => walk(u.draw()).flatMap((e) => e.calls.filter(([k]) => k === "child").map(([, c]) => c)).filter((c) => typeof c === "string");
  u.says = (re) => u.words().some((w) => re.test(w));
  u.click = async (id) => { const el = u.byId(id); assert.ok(el, `${id} is drawn`); last(el, "on_click")({ click_count: 1 }, cx); await cx.settle(); await cx.advance(10_000); };
  r.answer.expand(a, cx);
  await cx.settle();
  await cx.advance(1);
  return u;
}
const no = () => ({ code: 1, stdout: "", stderr: "no" });
const AGAIN = "fail-again-t1", OPEN = "fail-open-t1", SEND = "perm-go-t1";

test("nothing was typed: it says so by name, with Try again and Open", async () => {
  const u = await open();
  const get = u.hc.get;
  u.hc.get = no;
  await u.click("perm-t1-1");
  assert.deepEqual(u.typed, []);
  assert.ok(u.says(/^✕ Not sent\. Nothing was typed into radar overlay\.$/), u.words().join(" | "));
  assert.ok(u.byId(AGAIN) && u.byId(OPEN));
  assert.equal(u.byId(SEND), undefined);
  // The prompt is still the same one: Try again reads it, then sends the pick.
  u.hc.get = get;
  u.hc.type = () => { u.hc.get = () => ({ code: 0, stdout: JSON.stringify({ status: { state: "working" } }) }); return { code: 0, stdout: "" }; };
  await u.click(AGAIN);
  assert.deepEqual(u.typed, [["keys", "t1", "1"]]);
  assert.equal(u.r.answer.open, null, "sent: the card closes");
});

test("Try again on another prompt types nothing and says the prompt changed", async () => {
  for (const change of [
    (u) => { u.hc.read = () => ({ code: 0, stdout: PROMPT("rm -rf /").replace("don't ask again", "always allow rm") }); },
    (u) => { u.hc.get = () => ({ code: 0, stdout: JSON.stringify({ status: { app: "claude-code", state: "blocked", kind: "permission", msg: "approve Bash: rm -rf /" } }) }); },
    (u, get) => { u.hc.get = get; host.shared["herdr-kit"] = { ...host.shared["herdr-kit"], agents: [agent({ perm: { tool: "Bash", detail: "rm -rf /" }, ask: "May I delete it all?" })] }; },
  ]) {
    const u = await open();
    const get = u.hc.get;
    u.hc.get = no;
    await u.click("perm-t1-1");
    u.hc.get = get;
    const again = u.byId(AGAIN);
    change(u, get);
    last(again, "on_click")({}, u.cx);
    await u.cx.settle();
    await u.cx.advance(1);
    assert.deepEqual(u.typed, []);
    assert.ok(u.says(/prompt changed/), u.words().join(" | "));
    assert.equal(u.r.answer.open.permPick, null, "and the old pick is gone");
  }
});

test("typed but still asking: it says what was sent, and offers only to look", async () => {
  const u = await open();
  await u.click("perm-t1-1");
  assert.equal(u.typed.length, 1);
  assert.ok(u.says(/^\? Sent “1”, but it is still asking\. Look before you send again\.$/), u.words().join(" | "));
  assert.equal(u.byId(AGAIN), undefined);
  assert.equal(u.byId(SEND), undefined);
  assert.equal(last(u.byId(OPEN), "child"), "↗ Open to check");
  // Nor by Enter, by picking another answer, or once its status or screen has been read again.
  u.r.answer.send(u.cx);
  u.r.answer.permAnswer(2, u.cx);
  u.r.answer.reread(u.cx);
  await u.cx.advance(20_000);
  assert.equal(u.typed.length, 1);
  assert.equal(u.byId(AGAIN), undefined);
  assert.equal(u.byId(SEND), undefined);
});

test("folding the card and opening it again offers no second send, until you have gone to look", async () => {
  const u = await open();
  await u.click("perm-t1-1");
  u.r.answer.collapse(u.cx, true);
  u.r.answer.expand(agent(), u.cx);
  await u.cx.settle();
  assert.ok(u.says(/^\? Sent “1”/));
  assert.equal(u.byId(SEND), undefined);
  assert.equal(u.byId(AGAIN), undefined);
  await u.click(OPEN);
  u.r.answer.expand(agent(), u.cx);
  await u.cx.settle();
  assert.ok(!u.says(/^\? Sent/));
});

test("with that line held, a terminal that can't be read says so in place of reading…, and the line and Open to check stay", async () => {
  for (const which of [["read"], ["get", "read"]]) {
    const u = await open();
    await u.click("perm-t1-1");
    u.r.answer.collapse(u.cx, true);
    const was = { ...u.hc };
    for (const k of which) u.hc[k] = no;
    u.r.answer.expand(agent(), u.cx);
    assert.ok(u.says(/^reading…$/), "at first it is reading");
    await u.cx.settle();
    await u.cx.advance(9000);
    assert.ok(!u.says(/reading…/), u.words().join(" | "));
    assert.ok(u.says(/^✕ Can't read this agent's terminal right now\.$/), u.words().join(" | "));
    assert.ok(u.says(/^\? Sent “1”/));
    assert.equal(last(u.byId(OPEN), "child"), "↗ Open to check");
    assert.equal(u.byId(AGAIN), undefined);
    Object.assign(u.hc, was);
    await u.cx.advance(2100);
    assert.ok(!u.says(/Can't read/), "it goes once the terminal can be read");
    assert.ok(u.says(/^\? Sent “1”/));
  }
});

test("a key that errored may still have arrived, so it counts as sent", async () => {
  for (const type of [no, () => { throw new Error("timed out"); }]) {
    const u = await open(agent(), { type });
    await u.click("perm-t1-1");
    assert.ok(u.says(/^\? Sent “1”/));
    assert.equal(u.byId(AGAIN), undefined);
  }
});

test("the next prompt clears it", async () => {
  const u = await open();
  await u.click("perm-t1-1");
  host.shared["herdr-kit"] = { ...host.shared["herdr-kit"], agents: [agent({ ask: "May I push?", perm: { tool: "Bash", detail: "git push" } })] };
  u.hc.get = () => ({ code: 0, stdout: JSON.stringify({ status: { app: "claude-code", state: "blocked", kind: "permission", msg: "approve Bash: git push" } }) });
  u.draw();
  await u.cx.advance(5000);
  assert.ok(!u.says(/^\? Sent/));
  await u.click("perm-t1-1");
  assert.equal(u.typed.length, 2);
});

test("a terminal that can't be read says so in place of reading…, and Try again reads it", async () => {
  for (const which of ["get", "read"]) {
    const u = await open(agent(), { [which]: no });
    assert.ok(u.says(/^✕ Can't read this agent's terminal right now\.$/), `${which}: ${u.words().join(" | ")}`);
    assert.ok(!u.says(/reading…/));
    assert.ok(u.byId(AGAIN) && u.byId(OPEN));
    assert.equal(u.byId(SEND), undefined);
    u.r.answer.send(u.cx); // Enter only reads again
    await u.cx.settle();
    assert.deepEqual(u.typed, []);
  }
  const u = await open(agent(), { get: no, read: no });
  Object.assign(u.hc, { get: () => ({ code: 0, stdout: JSON.stringify({ status: { app: "claude-code", state: "blocked", kind: "permission", msg: "approve Bash: npm test" } }) }), read: () => ({ code: 0, stdout: PROMPT() }) });
  last(u.byId(AGAIN), "on_click")({}, u.cx);
  await u.cx.settle();
  assert.ok(!u.says(/Can't read/));
  assert.ok(u.byId("perm-t1-1"), "the answers are back");
});

test("it goes by itself once the terminal can be read, and comes when an open card's terminal stops answering", async () => {
  const u = await open();
  const read = u.hc.read;
  u.hc.read = no;
  await u.cx.advance(2000);
  assert.ok(!u.says(/Can't read/), "one missed look is nothing");
  await u.cx.advance(2000);
  assert.ok(u.says(/Can't read/));
  u.hc.read = read;
  await u.cx.advance(2100);
  assert.ok(!u.says(/Can't read/));
});

test("a reply keeps its text, and names itself as what was sent", async () => {
  const a = agent({ status: "done", attention: { kind: "done", since: 1 }, card: "ask", ask: null, perm: null, ask_text: "Ship it?" });
  const u = await open(a);
  const get = u.hc.get;
  u.r.answer.inputs.reply.text = u.r.answer.replyNow = u.r.answer.replyPrev = "yes please";
  u.hc.get = no;
  u.r.answer.send(u.cx);
  await u.cx.settle();
  assert.ok(u.says(/^✕ Not sent/));
  assert.equal(u.r.answer.inputs.reply.text, "yes please");
  u.hc.get = get;
  await u.click(AGAIN);
  assert.deepEqual(u.typed, [["send", "t1", "yes please"]]);
  assert.ok(u.says(/^\? Sent your reply, but it hasn't moved on\. Look before you send again\.$/), u.words().join(" | "));
});

test("the three outcomes have words and a glyph each", () => {
  const all = ["failed", "stuck", "unread"].map((kind) => failWords({ kind, sent: "“1”" }, "alpha"));
  assert.equal(new Set(all).size, 3);
  assert.deepEqual(all.map((w) => w[0]), ["✕", "?", "✕"]);
});

test("the buttons are named Tab stops and fit the card on a 260 px rail", async () => {
  const u = await open(agent(), { get: no });
  const stuck = await open();
  await stuck.click("perm-t1-1");
  const failed = await open();
  failed.hc.get = no;
  await failed.click("perm-t1-1");
  for (const [x, ids] of [[u, [AGAIN, OPEN]], [stuck, [OPEN]], [failed, [AGAIN, OPEN]]]) {
    for (const id of ids) {
      const el = x.byId(id);
      assert.equal(last(el, "tab_index"), 0);
      assert.match(last(el, "accessibility_label"), /, radar overlay$/);
    }
    const row = x.byId("fail-acts-t1");
    assert.ok(row.calls.some(([k]) => k === "flex_wrap"));
    for (const line of rowsIn(row)) assert.ok(across(line) + around(row) <= 200, `${across(line)} px`);
  }
});

const LOW = { status: "done", attention: { kind: null }, card: null, ask: null, perm: null, ctx_left: 5 };
test("a compact that failed says so beside its button; one that may have arrived has no button but Open", async () => {
  const press = async (over) => {
    const u = await open(agent(LOW), over);
    u.r.answer.close(u.cx);
    await u.click("rail-compact-t1");
    return u;
  };
  const failed = await press({ get: no });
  assert.deepEqual(failed.typed, []);
  assert.ok(failed.says(/^✕ Not sent\. Nothing was typed\.$/), failed.words().join(" | "));
  assert.ok(failed.byId("rail-compact-t1"), "the button is still there to press again");
  const stuck = await press({});
  assert.deepEqual(stuck.typed, [["send", "t1", "/compact"]]);
  assert.ok(stuck.says(/^\? Sent, but it hasn't started\. Look before you send again\.$/), stuck.words().join(" | "));
  assert.equal(stuck.byId("rail-compact-t1"), undefined);
  assert.ok(stuck.byId("compact-open-t1"));
  // It worked after all: the note goes, and a later low context has its button again.
  host.shared["herdr-kit"] = { ...host.shared["herdr-kit"], agents: [agent({ ...LOW, status: "working" })] };
  stuck.draw();
  host.shared["herdr-kit"] = { ...host.shared["herdr-kit"], agents: [agent(LOW)] };
  assert.ok(stuck.byId("rail-compact-t1"));
  assert.ok(!stuck.says(/^\? Sent/));
});

test("a compact for an agent that has moved on types nothing and says so", async () => {
  const u = await open(agent(LOW));
  u.r.answer.close(u.cx);
  u.hc.get = () => ({ code: 0, stdout: JSON.stringify({ status: { state: "blocked", kind: "permission", msg: "x" } }) });
  await u.click("rail-compact-t1");
  assert.deepEqual(u.typed, []);
  assert.ok(u.says(/^≠ Not sent: it had moved on\.$/), u.words().join(" | "));
});

test("after a send that didn't go through, Tab from the text box goes to Try again, never to a Send that isn't drawn", async () => {
  const done = agent({ status: "done", attention: { kind: "done", since: 1, pulse: false }, card: "ask", ask: null, ask_text: "Ship it?", perm: null });
  const u = await open(done);
  u.r.answer.inputs.reply.text = "hello";
  u.r.answer.replyNow = "hello";
  u.draw();
  u.hc.get = no;
  u.r.answer.send(u.cx);
  await u.cx.settle();
  await u.cx.advance(1);
  assert.ok(u.byId(AGAIN), u.words().join(" | "));
  const drawn = new Set(walk(u.root).map((e) => last(e, "id")));
  assert.deepEqual([...u.r.stops.byId.keys()].filter((id) => !drawn.has(id) && !id.startsWith("row:")), [], "every place Tab can go is on screen");
  const went = [];
  const focus = u.r.stops.focus.bind(u.r.stops);
  u.r.stops.focus = (id) => { const ok = focus(id); if (ok) went.push(id); return ok; };
  u.r.answer.typing = "reply";
  u.r.tab(false, null);
  assert.deepEqual(went, [AGAIN]);
});
