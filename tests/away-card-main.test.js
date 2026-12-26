// herdr-signals' main.js and the Discord away card: one copy posts, one card per stretch, turned to done on return.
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
process.on("exit", () => { Date.now = realNow; globalThis.fetch = realFetch; console.log = realLog; });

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
    sent.push([opts.method, url, opts.body ? JSON.parse(opts.body) : null]);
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

const methods = () => sent.map(([m]) => m);
/** One copy with t1 blocked past its grace: its first post has gone out. */
async function blockedCopy(more = []) {
  host.agents = [agent("t1", "working"), ...more];
  const c = await copy();
  await pass([c], 4);
  host.agents = [agent("t1", "blocked"), ...more];
  await pass([c], 66);
  return c;
}

test("a first post that hangs is sent again, and its late card is taken down", async () => {
  reset();
  const answers = [];
  reply = (m) => (m === "POST" ? new Promise((r) => answers.push(r)) : ok());
  const c = await blockedCopy();
  await pass([c], 70);
  assert.deepEqual(methods(), ["POST", "POST"]);
  answers[1](ok("m2"));
  await pass([c], 4);
  answers[0](ok("m1late"));
  await pass([c], 4);
  assert.deepEqual(sent.at(-1).slice(0, 2), ["DELETE", HOOK + "/messages/m1late"]);
  assert.equal(host.shared["kit.awayCard"].messageId, "m2");
  idle = 1;
  await pass([c], 4);
  assert.equal(sent.at(-1)[1], HOOK + "/messages/m2");
});

test("a hung post that fails late leaves the newer card's id alone", async () => {
  reset();
  const fails = [];
  let posts = 0;
  reply = (m) => (m === "POST" && posts++ === 0 ? new Promise((_, no) => fails.push(no)) : ok("m2"));
  const c = await blockedCopy();
  await pass([c], 70);
  fails[0](new Error("reset"));
  await pass([c], 4);
  assert.equal(host.shared["kit.awayCard"].messageId, "m2");
});

test("a hung post that lands after its question was answered is corrected", async () => {
  reset();
  let answer;
  reply = (m) => (m === "POST" ? new Promise((r) => { answer = r; }) : ok());
  const c = await blockedCopy();
  host.agents = [agent("t1", "working")];
  await pass([c], 70);
  answer(ok("late"));
  await pass([c], 6);
  assert.deepEqual(methods(), ["POST", "PATCH"]);
  assert.equal(sent[1][1], HOOK + "/messages/late");
  assert.equal(sent[1][2].embeds[0].title, "Nobody is waiting on you");
});

test("two copies and a long sleep, still away: the card stays open and takes the next question", async () => {
  reset();
  host.agents = [agent("t1", "working"), agent("t2", "working")];
  const copies = [await copy(), await copy()];
  await pass(copies, 4);
  host.agents = [agent("t1", "blocked"), agent("t2", "working")];
  await pass(copies, 86);
  assert.ok(host.now - host.shared["kit.awayCard"].at >= 8_000, "asleep several polls into one claim, not just after a renewal");
  const slept = host.now;
  for (const c of copies) { host.now = slept; c.cx.sleep(8 * 3_600_000); }
  const holder = copies.findIndex((c) => c.view.copyId === host.shared["kit.awayCard"].owner);
  const order = [copies[1 - holder], copies[holder]];
  await pass(order, 10);
  host.agents = [agent("t1", "blocked"), agent("t2", "blocked")];
  await pass(order, 70);
  assert.ok(!titles().some(([, t]) => t.startsWith("✓ Earlier")), JSON.stringify(titles()));
  assert.deepEqual(titles().at(-1), ["PATCH", "t1 and 1 other are waiting on you"]);
  assert.equal(methods().filter((m) => m === "POST").length, 1);
});

test("a slow post keeps its claim: a second live copy doesn't post too", async () => {
  reset();
  let answer;
  reply = (m) => (m === "POST" ? new Promise((r) => { answer = r; }) : ok());
  host.agents = [agent("t1", "working")];
  const copies = [await copy(), await copy()];
  await pass(copies, 4);
  host.agents = [agent("t1", "blocked")];
  await pass(copies, 64 + 54);
  answer(ok("m1"));
  await pass(copies, 10);
  assert.deepEqual(methods(), ["POST"]);
});

test("an empty card never buzzes: answered before it got out, or deleted in Discord", async () => {
  reset();
  reply = () => { throw new Error("offline"); };
  const c = await blockedCopy();
  reply = () => ok();
  host.agents = [agent("t1", "working")];
  await pass([c], 60);
  assert.deepEqual(methods(), ["POST"]);
  host.agents = [agent("t1", "blocked")];
  await pass([c], 70);
  assert.deepEqual(methods(), ["POST", "POST"], "the next question still buzzes");
  reply = () => no(404);
  host.agents = [agent("t1", "working")];
  await pass([c], 40);
  assert.deepEqual(methods(), ["POST", "POST", "PATCH"]);
});

test("a poll that finishes late never plays over a newer one", async () => {
  reset();
  idle = 1;
  const c = await blockedCopy();
  let release;
  const exec = host.exec;
  host.exec = (cmd, ...r) => (cmd === "ioreg" && !release ? new Promise((go) => { release = () => go({ code: 0, stdout: '"HIDIdleTime" = 1000000000', stderr: "" }); }) : exec(cmd, ...r));
  await pass([c], 2);
  idle = 999;
  await pass([c], 4);
  assert.deepEqual(methods(), ["POST"]);
  release();
  await pass([c], 10);
  assert.deepEqual(methods(), ["POST"], "neither shrunk nor posted again");
});

test("a shrink that hangs leaves the next stretch's card alone", async () => {
  reset();
  const c = await blockedCopy();
  let answer;
  reply = (m) => (m === "PATCH" ? new Promise((r) => { answer ??= r; }) : ok("m2"));
  idle = 1;
  await pass([c], 4);
  idle = 999;
  host.agents = [agent("t1", "working")];
  await pass([c], 4);
  host.agents = [agent("t1", "blocked")];
  await pass([c], 66);
  answer(ok());
  await pass([c], 6);
  assert.ok(sent.filter(([m]) => m === "PATCH").every(([, u]) => u === HOOK + "/messages/m1"));
  assert.equal(host.shared["kit.awayCard"].messageId, "m2");
});

test("a card left open hours ago is closed, and a new question gets its own buzz", async () => {
  reset();
  host.now = 100_000_000;
  host.shared["kit.awayCard"] = { owner: "gone", at: host.now - 36_000_000, since: host.now - 36_100_000, messageId: "old", waited: ["t7"], done: [] };
  await blockedCopy();
  assert.deepEqual(sent.map(([m, u]) => [m, u]), [["PATCH", HOOK + "/messages/old"], ["POST", HOOK + "?wait=true"]]);
  assert.equal(sent[0][2].embeds[0].title, "✓ Earlier · 1 waited on you");
});

test("the back card keeps who waited on what, and who finished where, with the first line of its reply", async () => {
  reset();
  const dir = "/home/test/.config/herdr-kit/names";
  const names = { t1: { name: "web-app", ask: { text: "Which page?" }, card: "decide" }, t2: { name: "docs" } };
  const exec = host.exec;
  host.exec = async (cmd, args) => (cmd === "find" && args[0] === dir
    ? { code: 0, stdout: Object.entries(names).map(([k, v]) => `1.0 ${JSON.stringify(v).length} ${dir}/${k}.json`).join("\n") + "\n", stderr: "" }
    : exec(cmd, args));
  const files = () => { for (const [k, v] of Object.entries(names)) host.files[`${dir}/${k}.json`] = JSON.stringify({ at: 1, ...v }); };
  files();
  host.panes = [{ pane: "pt2", branch: "feat/notes", cwd: "/home/test/docs" }, { pane: "pt1", branch: null, cwd: "/home/test/web" }];
  host.agents = [agent("t1", "working"), agent("t2", "working")];
  const c = await copy();
  await pass([c], 4);
  host.agents = [agent("t1", "blocked"), agent("t2", "working")];
  await pass([c], 200);
  names.t2.said = "Rewrote the install notes.\nThen ran the tests.";
  files();
  host.agents = [agent("t1", "blocked"), agent("t2", "done")];
  await pass([c], 70);
  const away = sent.at(-1)[2].embeds[0];
  assert.match(away.description, /◆ \*\*web-app\*\* · <t:\d+:R>\n> Which page\?/);
  assert.match(away.description, /✓ \*\*docs\*\* · \d+m · `feat\/notes`\n> Rewrote the install notes\.$/);
  idle = 1;
  await pass([c], 4);
  const [method, url, body] = sent.at(-1);
  assert.deepEqual([method, url], ["PATCH", HOOK + "/messages/m1"]);
  const back = body.embeds[0];
  assert.match(back.title, /^✓ Back at \d+:\d\d · 1 waited on you · 1 finished$/);
  assert.equal(back.color, 0x58a6ff, "done's colour: it asks for nobody");
  assert.match(back.description, /^◆ \*\*web-app\*\* · waited \d+m\n> Which page\?\n\n✓ \*\*docs\*\* · \d+m · `feat\/notes`\n> Rewrote the install notes\.$/);
  assert.ok(!/<t:/.test(back.description));
  assert.deepEqual(body.allowed_mentions, { parse: [] });
  assert.ok(!("username" in body));
  const claim = host.sets.filter(([k, v]) => k === "kit.awayCard" && v?.owner).at(-1)[1];
  assert.deepEqual(claim.waited.map((w) => [w.address, w.name, w.ask, w.card]), [["t1", "web-app", "Which page?", "decide"]]);
  assert.deepEqual(claim.done.map((d) => [d.address, d.place, d.said]), [["t2", "feat/notes", "Rewrote the install notes."]]);
});

test("a turn that ran between two polls doesn't put its reply on the finish before it", async () => {
  const dir = "/home/test/.config/herdr-kit/names";
  const told = async (promptAgain) => {
    reset();
    const put = (v) => { host.files[`${dir}/t1.json`] = JSON.stringify({ at: 1, name: "docs", ...v }); };
    const exec = host.exec;
    host.exec = async (cmd, args) => (cmd === "find" && args[0] === dir
      ? { code: 0, stdout: `1.0 ${host.files[`${dir}/t1.json`].length} ${dir}/t1.json\n`, stderr: "" }
      : exec(cmd, args));
    const began = host.now;
    put({ prompt_at: began });
    host.agents = [agent("t1", "working")];
    const c = await copy();
    await pass([c], 250);
    host.agents = [agent("t1", "done")];
    await pass([c], 4);
    put({ prompt_at: promptAgain ? host.now : began, said: "Wrote the notes." });
    await pass([c], 40); // the names files are read again within 30 s
    return sent.map(([m, , b]) => [m, b.embeds[0].description]);
  };
  const own = await told(false);
  assert.deepEqual(own.map(([m]) => m), ["POST", "PATCH"]);
  assert.match(own[1][1], /docs.*\n> Wrote the notes\.$/);
  const missed = await told(true);
  assert.deepEqual(missed.map(([m]) => m), ["POST"]);
  assert.doesNotMatch(missed[0][1], /Wrote/);
});

test("a copy that takes over keeps who waited from the dead copy's claim for its back card", async () => {
  reset();
  host.shared["kit.awayCard"] = {
    owner: "gone", at: host.now - 50_000, since: host.now - 600_000, messageId: "m0",
    waited: [{ address: "t9", name: "gone-one", ask: "Ship it?", card: "ask", since: host.now - 500_000, until: host.now - 380_000 }],
    done: [{ address: "t8", kind: "done", name: "builder", minutes: 12, place: "main", said: "Built." }],
  };
  host.agents = [agent("t1", "idle")];
  const c = await copy();
  await pass([c], 10);
  idle = 1;
  await pass([c], 4);
  const back = sent.at(-1)[2].embeds[0];
  assert.equal(sent.at(-1)[1], HOOK + "/messages/m0");
  assert.equal(back.description, "? **gone-one** · waited 2m\n> Ship it?\n\n✓ **builder** · 12m · `main`\n> Built.");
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
