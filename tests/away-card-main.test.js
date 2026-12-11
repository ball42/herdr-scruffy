// herdr-signals' main.js and the Discord away card: one copy posts, one card per stretch, shrunk on return.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const HOOK = "https://discord.test/hook";
const realNow = Date.now;
const realFetch = globalThis.fetch;
const realLog = console.log;
Date.now = () => host.now;
console.log = () => {};
test.after(() => { Date.now = realNow; globalThis.fetch = realFetch; console.log = realLog; });

let sent; // [method, url, body]
let reply; // (method, url) => response, or a throw
let idle; // seconds since the last input
const ok = (id = "m1") => ({ ok: true, status: 200, text: async () => JSON.stringify({ id }) });
const no = (status) => ({ ok: false, status, text: async () => "" });

const agent = (address, status, since = null) => ({ address, status, since, focused: false, tab: "tab" + address, tab_name: address, space: "s1", space_name: "S", pane: "p" + address, seq: 1, app: "claude-code", title: address });
const titles = () => sent.map(([m, , b]) => [m, b.embeds[0].title.replace("S · ", "")]);

function reset({ webhook = HOOK } = {}) {
  resetHost();
  host.shared = { layout: "scruffy" };
  host.layouts = ["scruffy"];
  host.layout = { id: "root", type: "row", children: [] };
  host.files = { "/home/test/.config/herdr-kit/config.json": JSON.stringify({ discord_webhook: webhook, away_toast: false, update_check: false }) };
  sent = [];
  idle = 999;
  reply = () => ok();
  host.exec = async (cmd) => ({ code: 0, stdout: cmd === "ioreg" ? `"HIDIdleTime" = ${idle * 1e9}` : "", stderr: "" });
  globalThis.fetch = async (url, opts) => {
    sent.push([opts.method, url, JSON.parse(opts.body)]);
    return reply(opts.method, url);
  };
}

/** One clock for every copy: cx.advance in the stub drives only its own copy's timers. */
async function copy() {
  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  const view = new Signals();
  host.props = { layout: "scruffy" };
  view.init({}, cx);
  await cx.settle();
  return { cx, view };
}
async function pass(copies, seconds) {
  for (let s = 0; s < seconds; s += 2) {
    const from = host.now;
    for (const c of copies) { host.now = from; await c.cx.advance(2_000); }
  }
}

test("two live copies post one card between them, and edit that one", async () => {
  reset();
  host.agents = [agent("t1", "working"), agent("t2", "working")];
  const copies = [await copy(), await copy()];
  await pass(copies, 4);
  host.agents = [agent("t1", "blocked"), agent("t2", "working")];
  await pass(copies, 70);
  assert.deepEqual(titles(), [["POST", "t1 is waiting on you"]]);
  assert.equal(sent[0][1], HOOK + "?wait=true");
  host.agents = [agent("t1", "blocked"), agent("t2", "blocked")];
  await pass(copies, 70);
  assert.deepEqual(titles().slice(1), [["PATCH", "t1 and 1 other are waiting on you"]]);
  assert.equal(sent[1][1], HOOK + "/messages/m1");
  idle = 1;
  await pass(copies, 10);
  assert.equal(sent.length, 3, "one closing edit");
  assert.equal(sent[2][0], "PATCH");
  assert.match(sent[2][2].embeds[0].title, /^✓ Back at \d+:\d\d · 2 waited on you$/);
  idle = 999;
  host.agents = [agent("t1", "working"), agent("t2", "blocked")];
  await pass(copies, 4);
  host.agents = [agent("t1", "blocked"), agent("t2", "blocked")];
  await pass(copies, 70);
  assert.equal(sent.filter(([m]) => m === "POST").length, 2, "the next stretch gets its own card");
});

test("a copy that replaces a dead one edits the same card, with everyone still waiting on it", async () => {
  reset();
  host.agents = [agent("t1", "working")];
  const first = await copy();
  await pass([first], 4);
  host.agents = [agent("t1", "blocked", host.now)];
  await pass([first], 70);
  const second = await copy(); // the first gets no more polls, as after a reload
  await pass([second], 130);
  assert.deepEqual(titles().map(([m]) => m), ["POST", "PATCH"]);
  assert.equal(titles()[1][1], "t1 is waiting on you");
  idle = 1;
  await pass([second], 4);
  assert.match(sent.at(-1)[2].embeds[0].title, /^✓ Back at .* 1 waited on you$/);
});

test("a card that couldn't be sent is sent again, not every poll", async () => {
  reset();
  reply = () => { throw new Error("offline"); };
  host.agents = [agent("t1", "working")];
  const c = await copy();
  await pass([c], 4);
  host.agents = [agent("t1", "blocked")];
  await pass([c], 84);
  assert.equal(sent.length, 1);
  reply = () => ok();
  await pass([c], 60);
  assert.deepEqual(sent.map(([m]) => m), ["POST", "POST"]);
});

test("an edit that fails on Discord's side never makes a second card; a deleted card is posted again", async () => {
  reset();
  host.agents = [agent("t1", "working"), agent("t2", "working"), agent("t3", "working")];
  const c = await copy();
  await pass([c], 4);
  host.agents = [agent("t1", "blocked"), agent("t2", "working"), agent("t3", "working")];
  await pass([c], 70);
  reply = () => no(500);
  host.agents = [agent("t1", "blocked"), agent("t2", "blocked"), agent("t3", "working")];
  await pass([c], 70);
  assert.equal(sent.filter(([m]) => m === "POST").length, 1);
  reply = (m) => (m === "PATCH" ? no(404) : ok("m2"));
  await pass([c], 40);
  assert.equal(sent.filter(([m]) => m === "POST").length, 2);
  reply = () => ok();
  host.agents = [agent("t1", "blocked"), agent("t2", "blocked"), agent("t3", "blocked")];
  await pass([c], 70);
  assert.equal(sent.at(-1)[1], HOOK + "/messages/m2");
});

test("a change made while the first post is in flight edits that card", async () => {
  reset();
  let answer;
  reply = (m) => (m === "POST" ? new Promise((r) => { answer = () => r(ok("slow")); }) : ok());
  host.agents = [agent("t1", "working")];
  const c = await copy();
  await pass([c], 4);
  host.agents = [agent("t1", "blocked")];
  await pass([c], 66);
  assert.equal(sent.length, 1);
  host.agents = [agent("t1", "working")];
  await pass([c], 6);
  assert.equal(sent.length, 1);
  answer();
  await pass([c], 4);
  assert.deepEqual(sent.slice(1).map(([m, u]) => [m, u]), [["PATCH", HOOK + "/messages/slow"]]);
  assert.equal(sent[1][2].embeds[0].title, "Nobody is waiting on you");
});

test("a card that couldn't be shrunk on return is tried again", async () => {
  reset();
  host.agents = [agent("t1", "working")];
  const c = await copy();
  await pass([c], 4);
  host.agents = [agent("t1", "blocked")];
  await pass([c], 70);
  reply = () => { throw new Error("just woke"); };
  idle = 1;
  await pass([c], 6);
  assert.equal(sent.length, 2);
  reply = () => ok();
  await pass([c], 120);
  assert.equal(sent.length, 3, "once it lands it isn't sent again");
  assert.match(sent[2][2].embeds[0].title, /^✓ Back at /);
});

test("no webhook: nothing is sent or claimed", async () => {
  reset({ webhook: "" });
  host.agents = [agent("t1", "working")];
  const c = await copy();
  await pass([c], 4);
  host.agents = [agent("t1", "blocked")];
  await pass([c], 70);
  assert.equal(sent.length, 0);
  assert.ok(!host.sets.some(([k]) => k === "kit.awayCard"));
});
