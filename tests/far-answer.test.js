// Answering an agent on another machine from its open card: the same controls as a local one, and nothing typed
// unless the prompt read there just before is the one on the card. hc and the other machine are fakes throughout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { hcPlain } = await import("../herdr/mods/kit-rail/expand.js");
const { canAnswer, farWhy, nextToOpen, promptKey, sendAnswer, sendReply } = await import("../herdr/mods/kit-rail/answer.js");
const { FAR_CONFIRM_MS, FAR_LIMIT_MS, FAR_SEND_MS, NAMES_SH, farLimit, onScreen, readNames } = await import("../herdr/mods/kit-rail/far.js");
const { canTick, runQueue } = await import("../herdr/mods/kit-rail/multi.js");
const { buildModel } = await import("../herdr/mods/herdr-signals/model.js");

const opt = (label) => ({ label, description: "" });
const Q = (question, ...labels) => ({ header: "H", question, multi: false, options: labels.map(opt) });
const ONE = { questions: [Q("What should an hour of play earn you?", "Power", "Tricks", "Both")] };
const TWO = { questions: [Q("What should an hour earn?", "Power", "Tricks"), Q("Which map comes first?", "Cave", "Forest")] };
const PERM = { tool: "Bash", detail: "npm test" };
const PERM_SCREEN = " Bash command\n   npm test\n Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, and don't ask again\n   3. No\n";
const menuScreen = (m, i = 0) => ` ☐ H\n\n${m.questions[i].question}\n\n${m.questions[i].options.map((o, n) => `${n ? " " : "❯"} ${n + 1}. ${o.label}`).join("\n")}\n`;

const agent = (over = {}) => ({
  address: "studio/t7", name: "level design", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 80, app: "claude-code",
  attention: { kind: "blocked", since: 1, pulse: false }, card: "decide", ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], asks: [],
  menu: null, perm: null, snoozed: null, model: null, ...over,
});
const asking = (menu = ONE, over = {}) => agent({ menu, ask: menu.questions[0].question, ...over });
const allowing = (over = {}) => agent({ perm: PERM, ask: "Bash: npm test", ...over });
const closing = (over = {}) => agent({ status: "done", attention: { kind: "done", since: 1 }, card: "ask", ask_text: "Ship it?", said: "All green.\nShip it?", ...over });

/** The other machine as its own files and terminal have it while `a`'s prompt is up. */
const there = (a) => ({
  status: { app: a.app, state: a.status, ...(a.menu ? { kind: "question", msg: a.menu.questions[0].question } : a.perm ? { kind: "permission", msg: `approve ${a.perm.tool}: ${a.perm.detail}` } : { msg: "" }) },
  names: { menu: a.menu, perm: a.perm, perms: a.perm ? [{ id: "p", at: 1, perm: a.perm }] : [], ask_text: a.ask_text, said: a.said },
  screen: a.menu ? menuScreen(a.menu) : a.perm ? PERM_SCREEN : "$ ",
});

const last = (el, k) => el?.calls.filter(([n]) => n === k).at(-1)?.[1];
function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}

/** The rail with `a`'s card open. `far` is the other machine: {status, names, screen, down, type(args)}; what reached it is in `typed`. */
async function open(a, over = {}) {
  resetHost();
  const u = { typed: [], limits: [], far: { ...there(a), down: false, type: null, ...over } };
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#333333", selected: "#444444", border: "#444444", accent: "#8fbf6a" });
  u.model = (...agents) => { host.shared["herdr-kit"] = { agents, current_space: "s1" }; };
  u.model(a);
  const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
  host.exec = async (cmd, args, options) => {
    if (options?.on || args.includes("hc")) u.limits.push(options?.timeout);
    if (options?.on) {
      assert.equal(options.on, "studio");
      if (u.far.down) throw new Error("the machine is unreachable");
      return u.far.names === null ? { code: 3, stdout: "", stderr: "" } : ok(typeof u.far.names === "string" ? u.far.names : JSON.stringify(u.far.names));
    }
    if (!args.includes("hc")) return ok("");
    const [what, ...rest] = args.slice(args.indexOf("hc") + 1);
    if (u.far.down) throw new Error("timed out");
    if (what === "get") return ok(JSON.stringify({ status: u.far.status }));
    if (what === "read") return ok(u.far.screen);
    u.typed.push([what, ...rest]);
    return u.far.type ? u.far.type([what, ...rest], u) : ok("");
  };
  const cx = fakeCx();
  cx.focus_handle = () => ({ focus() {}, is_focused: () => false, release() {} });
  cx.stop_propagation = () => {};
  const r = new Rail();
  cx.spawn = () => {}; // init waits for commands for good
  r.init({}, cx);
  // A send waits on the clock, so a task runs by itself: settle() can't wait for its end.
  cx.spawn = (fn) => { fn(cx); return { cancel() {} }; };
  cx.settle = async () => { for (let i = 0; i < 12; i++) await new Promise((done) => setImmediate(done)); };
  const box = () => ({ text: "", focused: 0, focus() { this.focused++; }, value() { return this.text; }, set_value(v) { this.text = v; } });
  r.answer.inputs = { deny: box(), reply: box(), other: [0, 1, 2, 3].map(box) };
  r.answer.remember = () => {};
  Object.assign(u, { r, cx });
  u.draw = () => r.render(cx);
  u.byId = (id) => walk(u.draw()).find((e) => last(e, "id") === id);
  u.words = () => walk(u.draw()).flatMap((e) => e.calls.filter(([k]) => k === "child").map(([, c]) => c)).filter((c) => typeof c === "string");
  u.says = (re) => u.words().some((w) => re.test(w));
  u.press = async (id) => { const el = u.byId(id); assert.ok(el, `${id} is drawn: ${u.words().join(" | ")}`); last(el, "on_click")({ click_count: 1 }, cx); await cx.settle(); };
  u.pass = async (ms) => { await cx.advance(ms); await cx.settle(); };
  u.reply = (text) => { r.answer.inputs.reply.text = r.answer.replyNow = r.answer.replyPrev = text; };
  r.answer.expand(a, cx);
  await cx.settle();
  await cx.advance(1);
  return u;
}
/** The other machine's agent moves on once it gets a key. */
const goes = (_args, u) => { u.far.status = { app: "claude-code", state: "working" }; return { code: 0, stdout: "", stderr: "" }; };
const AGAIN = "fail-again-studio/t7", OPEN = "fail-open-studio/t7", GO = "menu-go-studio/t7";

// ---- The question, once (local and far, with controls and without). ----

for (const [where, address] of [["on this machine", "t7"], ["on another machine", "studio/t7"]]) {
  for (const menu of [ONE, TWO]) {
    test(`a decision ${where} shows each of its ${menu.questions.length} questions once, with controls and without`, async () => {
      const a = asking(menu, { address });
      const u = await open(a);
      const count = () => menu.questions.map(({ question }) => u.words().filter((w) => w === question).length);
      assert.ok(u.byId(`menu-${address}-0-1`), "it has its controls");
      assert.deepEqual(count(), menu.questions.map(() => 1));
      if (address === "t7") return;
      u.r.answer.open.far = "nodata";
      assert.equal(u.byId(`menu-${address}-0-1`), undefined, "now read-only");
      assert.deepEqual(count(), menu.questions.map(() => 1));
    });
  }
}

test("a decision whose questions didn't get here still says what is asked", async () => {
  const u = await open(agent({ ask: "Pick a map?" }), { status: { app: "claude-code", state: "blocked", kind: "question", msg: "Pick a map?" } });
  assert.equal(u.words().filter((w) => w === "Pick a map?").length, 1);
});

// ---- Sent, moved, failed and stuck. ----

test("sent: a decision, a permission and a closing question go to the other machine's terminal, and the card closes", async () => {
  const menu = await open(asking(), { type: goes });
  await menu.press("menu-studio/t7-0-2");
  await menu.press(GO);
  await menu.pass(1000);
  assert.deepEqual(menu.typed, [["keys", "studio/t7", "2"]]);
  assert.equal(menu.r.answer.open, null);

  const perm = await open(allowing(), { type: goes });
  await perm.press("perm-studio/t7-1");
  await perm.pass(1000);
  assert.deepEqual(perm.typed, [["keys", "studio/t7", "1"]]);
  assert.equal(perm.r.answer.open, null);

  const reply = await open(closing(), { type: goes });
  assert.equal(reply.r.answer.inputs.reply.focused, 0, "the box takes the keyboard only from the rail itself");
  reply.reply("yes, ship it");
  await reply.press("reply-go-studio/t7");
  await reply.pass(1000);
  assert.deepEqual(reply.typed, [["send", "studio/t7", "yes, ship it"]]);
  assert.equal(reply.r.answer.open, null);
});

test("moved: anything else there than what the card shows types nothing", async () => {
  const other = { questions: [Q("Delete the save files?", "Yes", "No")] };
  for (const [what, change] of [
    ["another question in its file, before the status or the card know", (f) => { f.names = { ...f.names, menu: other }; }],
    ["the same question with other choices", (f) => { f.names = { ...f.names, menu: { questions: [Q(ONE.questions[0].question, "Tricks", "Power", "Both")] } }; }],
    ["answered: no question any more", (f) => { f.names = { ...f.names, menu: null }; }],
    ["a permission prompt over it", (f) => { f.status = { app: "claude-code", state: "blocked", kind: "permission", msg: "approve Bash: ls" }; }],
    ["at work again", (f) => { f.status = { app: "claude-code", state: "working" }; }],
    ["a screen without the question", (f) => { f.screen = menuScreen(other); }],
  ]) {
    const u = await open(asking());
    await u.press("menu-studio/t7-0-1");
    change(u.far);
    await u.press(GO);
    await u.pass(500);
    assert.deepEqual(u.typed, [], what);
    assert.equal(u.r.answer.open.moved, true, what);
  }
  const u = await open(allowing());
  u.far.names = { ...u.far.names, perms: [{ id: "z", at: 9, perm: { tool: "Bash", detail: "rm -rf /" } }] };
  await u.press("perm-studio/t7-1");
  await u.pass(500);
  assert.deepEqual(u.typed, [], "another command");
  const r = await open(closing());
  r.reply("yes");
  r.far.names = { ...r.far.names, ask_text: "Delete it all?" };
  await r.press("reply-go-studio/t7");
  await r.pass(500);
  assert.deepEqual(r.typed, [], "another closing question");
});

test("a decision half answered in its own terminal gets no keys", async () => {
  const u = await open(asking(TWO));
  await u.press("menu-studio/t7-0-1");
  await u.press("menu-studio/t7-1-1");
  u.far.screen = menuScreen(TWO, 1); // someone there is on the second question
  await u.press(GO);
  await u.pass(500);
  assert.deepEqual(u.typed, []);
});

test("failed: no answer from the machine types nothing, says so, and keeps the picks and the typed text", async () => {
  const u = await open(asking());
  await u.press("menu-studio/t7-0-3");
  u.far.down = true;
  await u.press(GO);
  assert.deepEqual(u.typed, []);
  assert.ok(u.says(/^✕ Not sent: no answer from studio\. Nothing was typed into level design\.$/), u.words().join(" | "));
  assert.deepEqual(u.r.answer.open.answers[0].picks, [3]);
  u.far.down = false;
  u.far.type = goes;
  await u.press(AGAIN);
  await u.pass(1000);
  assert.deepEqual(u.typed, [["keys", "studio/t7", "3"]], "Try again sends the pick");

  const r = await open(closing());
  r.reply("a long thought");
  r.far.down = true;
  await r.press("reply-go-studio/t7");
  assert.ok(r.says(/^✕ Not sent/));
  assert.equal(r.r.answer.inputs.reply.text, "a long thought");
});

test("stuck: a link that drops between two keys sends no more, and never again by itself", async () => {
  const u = await open(asking(TWO), { type: (_args, v) => { v.far.down = true; return { code: 0, stdout: "", stderr: "" }; } });
  await u.press("menu-studio/t7-0-1");
  await u.press("menu-studio/t7-1-2");
  await u.press(GO);
  await u.pass(2000);
  assert.deepEqual(u.typed, [["keys", "studio/t7", "1"]], "the second key never left");
  assert.ok(u.says(/^\? studio stopped answering\. Your answers may have arrived\. Look before you send again\.$/), u.words().join(" | "));
  assert.equal(u.byId(AGAIN), undefined);
  assert.equal(u.byId(GO), undefined);
  assert.equal(last(u.byId(OPEN), "child"), "↗ Open to check");
  u.far.down = false;
  u.r.answer.send(u.cx);
  await u.pass(30_000);
  assert.equal(u.typed.length, 1);
  assert.deepEqual(u.r.answer.open.answers.map((x) => x.picks), [[1], [2]], "the picks stay");
});

test("stuck: a key that errors may have arrived, and an agent still asking after it isn't sent another", async () => {
  const lost = await open(allowing(), { type: () => { throw new Error("timed out"); } });
  await lost.press("perm-studio/t7-1");
  await lost.pass(FAR_CONFIRM_MS + 2000);
  assert.ok(lost.says(/^\? studio stopped answering\. “1” may have arrived/), lost.words().join(" | "));
  const still = await open(allowing());
  await still.press("perm-studio/t7-1");
  await still.pass(FAR_CONFIRM_MS + 2000);
  assert.ok(still.says(/^\? Sent “1”, but it is still asking/), still.words().join(" | "));
  for (const u of [lost, still]) { u.r.answer.send(u.cx); await u.pass(5000); assert.equal(u.typed.length, 1); }
});

test("a link that goes quiet once the key is out ends the wait at the second missed look", async () => {
  const u = await open(allowing(), { type: (_args, v) => { v.far.down = true; return { code: 0, stdout: "", stderr: "" }; } });
  await u.press("perm-studio/t7-1");
  await u.pass(1000);
  assert.ok(u.says(/^\? studio stopped answering\. “1” may have arrived/), u.words().join(" | "));
  assert.equal(u.typed.length, 1);
});

test("the keys of one answer go in order, each only once the one before has answered", async () => {
  const waiting = [];
  const u = await open(asking(TWO), { type: () => new Promise((done) => waiting.push(() => done({ code: 0, stdout: "", stderr: "" }))) });
  await u.press("menu-studio/t7-0-2");
  await u.press("menu-studio/t7-1-1");
  await u.press(GO);
  for (let n = 1; n <= 3; n++) {
    await u.pass(5000); // however long the link takes
    assert.equal(u.typed.length, n);
    if (n === 3) u.far.status = { app: "claude-code", state: "working" };
    waiting.shift()();
    await u.cx.settle();
  }
  await u.pass(1000);
  assert.deepEqual(u.typed.map((x) => x[2]), ["2", "1", "1"]);
  assert.equal(u.r.answer.open, null);
});

test("every call to another machine has a limit, and a local one keeps Herdr's own", async () => {
  const u = await open(asking(), { type: goes });
  await u.press("menu-studio/t7-0-1");
  await u.press(GO);
  await u.pass(5000);
  assert.ok(u.limits.length > 6 && u.limits.every((ms) => ms > 0 && ms <= FAR_SEND_MS), JSON.stringify(u.limits));
  assert.equal(farLimit(["get", "studio/t7", "--json"]), FAR_LIMIT_MS);
  assert.equal(farLimit(["send", "--force", "studio/t7", "a/b"]), FAR_LIMIT_MS);
  assert.equal(farLimit(["send", "studio/t7", "hi"]), FAR_SEND_MS, "a reply may wait for a draft there");
  assert.equal(farLimit(["send", "t7", "a/b"]), null, "a slash in the words is no machine");
  let seen;
  host.exec = async (_c, _a, options) => { seen = options; return { code: 0, stdout: "", stderr: "" }; };
  await hcPlain(["get", "t7", "--json"]);
  assert.equal(seen, undefined);
});

test("a link that answers slowly can't keep the card on sending: the wait counts the calls too", async () => {
  let clock = 0, gets = 0;
  const h = {
    now: () => clock, sleep: async (ms) => { clock += ms; }, names: async () => there(allowing()).names,
    hc: async (args) => { if (args[0] === "get") { gets++; if (gets > 1) clock += 9000; } return { code: 0, stdout: args[0] === "get" ? JSON.stringify({ status: there(allowing()).status }) : PERM_SCREEN }; },
  };
  const options = [{ n: 1, label: "Yes" }, { n: 2, label: "Yes, and don't ask again" }, { n: 3, label: "No" }];
  assert.equal(await sendAnswer("studio/t7", [{ keys: ["1"] }], there(allowing()).status, h, { kind: "permission", a: allowing(), perm: { options, deny: 3 } }), "stuck");
  assert.ok(clock <= FAR_CONFIRM_MS + 9400, String(clock));
});

test("a card closed while its answer is on the way and opened again is still sending, then has the answer's end", async () => {
  for (const address of ["studio/t7", "t7"]) {
    let answer;
    const u = await open(allowing({ address }), { type: () => new Promise((done) => { answer = done; }) });
    await u.press(`perm-${address}-1`);
    u.r.answer.collapse(u.cx, true);
    u.r.answer.expand(allowing({ address }), u.cx);
    await u.cx.settle();
    assert.ok(u.says(/^sending…$/), u.words().join(" | "));
    u.r.answer.permAnswer(1, u.cx);
    await u.cx.settle();
    assert.equal(u.typed.length, 1, "not a second time");
    answer({ code: 1, stdout: "", stderr: "" });
    await u.cx.settle();
    assert.ok(u.says(/^\? /) && !u.says(/^sending…$/), u.words().join(" | "));
    u.r.answer.send(u.cx);
    await u.cx.settle();
    assert.equal(u.typed.length, 1);
  }
});

test("an earlier answer that ends doesn't lose the one on its way to the next prompt", async () => {
  const waiting = [];
  const u = await open(allowing(), { type: () => new Promise((done) => waiting.push(done)) });
  await u.press("perm-studio/t7-1");
  u.r.answer.collapse(u.cx, true);
  const next = allowing({ perm: { tool: "Bash", detail: "git push" }, ask: "Bash: git push" });
  Object.assign(u.far, there(next));
  u.model(next);
  u.r.answer.expand(next, u.cx);
  await u.cx.settle();
  await u.press("perm-studio/t7-1");
  assert.equal(u.typed.length, 2);
  waiting[0]({ code: 1, stdout: "", stderr: "" });
  await u.cx.settle();
  u.r.answer.collapse(u.cx, true);
  u.r.answer.expand(next, u.cx);
  await u.cx.settle();
  assert.ok(u.says(/^sending…$/), u.words().join(" | "));
});

test("an answer that got stuck with its card closed isn't offered again", async () => {
  let answer;
  const u = await open(allowing(), { type: () => new Promise((done) => { answer = done; }) });
  await u.press("perm-studio/t7-1");
  u.r.answer.collapse(u.cx, true);
  answer({ code: 1, stdout: "", stderr: "" });
  await u.cx.settle();
  u.r.answer.expand(allowing(), u.cx);
  await u.cx.settle();
  assert.ok(u.says(/^\? studio stopped answering/), u.words().join(" | "));
  u.r.answer.permAnswer(1, u.cx);
  await u.cx.settle();
  assert.equal(u.typed.length, 1);
});

test("an allowed command that still runs there isn't taken for the one asked about now", async () => {
  const push = { tool: "Bash", detail: "git push --force" };
  const status = { app: "claude-code", state: "blocked", kind: "permission", msg: "approve Bash: git push" };
  const u = await open(allowing({ perm: push }), { status, names: { perms: [{ id: "a", at: 1, perm: push }, { id: "b", at: 2, perm: { tool: "Bash", detail: "git push" } }] } });
  assert.equal(u.byId("perm-studio/t7-1"), undefined);
  const s = { ...status, msg: "approve Bash: npm test" };
  const both = { names: { perms: [{ perm: push }, { perm: PERM }] }, screen: PERM_SCREEN };
  assert.equal(farWhy("permission", allowing(), s, both), null, "Herdr's words name this one alone");
  assert.equal(farWhy("permission", allowing(), { ...s, msg: "" }, both), "other", "and without them it can't be told");
});

test("a names file that went or was cut short keeps the typed reply: nothing is typed, and nothing is said to have changed", async () => {
  for (const names of [null, '{"ask_te']) {
    const u = await open(closing());
    u.reply("a long thought");
    u.far.names = names;
    await u.press("reply-go-studio/t7");
    await u.pass(500);
    assert.deepEqual(u.typed, []);
    assert.equal(u.r.answer.open.moved, false);
    assert.equal(u.r.answer.inputs.reply.text, "a long thought");
  }
});

test("a command longer than the model keeps is still known by Herdr's words", () => {
  const long = `echo ${"x".repeat(500)}`;
  const a = allowing({ perm: { tool: "Bash", detail: long.slice(0, 300) } });
  const got = { names: { perms: [{ perm: { tool: "Bash", detail: long } }] }, screen: "" };
  for (const msg of [long, long.slice(0, 80) + "…", long.slice(0, 350) + "…"]) assert.equal(farWhy("permission", a, { msg: `approve Bash: ${msg}` }, got), null);
  assert.equal(farWhy("permission", a, { msg: `approve Bash: rm ${long}` }, got), "other");
});

test("a card that is behind catches up though you are in that terminal", async () => {
  const u = await open(closing(), { names: { ...there(closing()).names, ask_text: null } });
  assert.equal(u.byId("reply-studio/t7"), undefined);
  host.focused = { terminal: "studio/t7" };
  u.far.names = there(closing()).names;
  await u.pass(2100);
  assert.ok(u.byId("reply-studio/t7"));
  host.focused = null;
});

// ---- What didn't come over the link. ----

test("no data, an older kit or a cut-short file: read-only, and it says so", async () => {
  for (const [what, names] of [["no file", null], ["an older kit", { name: "x", at: 1 }], ["cut short", '{"menu":{"questi'], ["a question without its choices", { menu: { questions: [{ question: ONE.questions[0].question }] } }]]) {
    const u = await open(asking(), { names });
    assert.equal(u.byId("menu-studio/t7-0-1"), undefined, what);
    assert.ok(u.says(/^⊘ studio's kit didn't send the whole prompt/), `${what}: ${u.words().join(" | ")}`);
    u.r.answer.menuPick(0, 1, u.cx);
    u.r.answer.send(u.cx);
    await u.pass(500);
    assert.deepEqual(u.typed, []);
  }
  const perm = await open(allowing({ perm: null }), { names: { name: "x" }, status: { app: "claude-code", state: "blocked", kind: "permission", msg: "approve Bash: npm test" } });
  assert.equal(perm.byId("perm-studio/t7-1"), undefined);
  assert.ok(perm.says(/^⊘ studio's kit/));
});

test("its file is ahead of the card: read-only until the card has caught up, then the controls come", async () => {
  const next = { questions: [Q("And after that?", "Rest", "Fight")] };
  const u = await open(asking(), there(asking(next)));
  assert.equal(u.byId("menu-studio/t7-0-1"), undefined);
  assert.ok(u.says(/^↻ /), u.words().join(" | "));
  u.model(asking(next));
  u.draw();
  await u.pass(10);
  assert.ok(u.byId("menu-studio/t7-0-1"));
  // The other way round: the card is right, and the file comes a moment later.
  const late = await open(asking(), { names: { ...there(asking()).names, menu: null } });
  assert.equal(late.byId("menu-studio/t7-0-1"), undefined);
  late.far.names = there(asking()).names;
  await late.pass(2100);
  assert.ok(late.byId("menu-studio/t7-0-1"));
});

test("a terminal there that can't be read says which machine, and has no answer to send", async () => {
  const u = await open(allowing(), { down: true });
  assert.ok(u.says(/^✕ Can't read this agent's terminal on studio right now\.$/), u.words().join(" | "));
  assert.equal(u.byId("perm-studio/t7-1"), undefined);
});

// ---- A machine that is away. ----

const awayOf = (a) => ({ ...a, status: "away", away: { machine: "studio", since: 1, when: "3:40p", why: null, wanted: true }, attention: { kind: null }, menu: null, perm: null, ask: null, ask_text: null, stopped: null });

test("while the machine is away there are no buttons; back again, the picks and the text are still there", async () => {
  const u = await open(asking());
  await u.press("menu-studio/t7-0-2");
  u.model(awayOf(asking()));
  assert.equal(u.byId("menu-studio/t7-0-1"), undefined);
  assert.equal(u.byId(GO), undefined);
  u.r.answer.send(u.cx);
  await u.pass(5000);
  assert.deepEqual(u.typed, []);
  u.model(asking());
  u.draw();
  await u.pass(10);
  assert.ok(u.byId(GO));
  assert.deepEqual(u.r.answer.open.answers[0].picks, [2]);
  const r = await open(closing());
  r.reply("half a thought");
  r.model(awayOf(closing()));
  r.draw();
  await r.pass(10);
  r.model(closing());
  r.draw();
  await r.pass(10);
  assert.equal(r.r.answer.inputs.reply.text, "half a thought");
});

test("an answer that may have arrived isn't offered again after the machine was away, even on a card opened meanwhile", async () => {
  const u = await open(asking());
  await u.press("menu-studio/t7-0-1");
  await u.press(GO);
  await u.pass(FAR_CONFIRM_MS + 2000);
  assert.ok(u.says(/^\? Sent/));
  u.r.answer.collapse(u.cx, true);
  u.model(awayOf(asking()));
  u.r.answer.expand(awayOf(asking()), u.cx);
  await u.pass(10);
  u.model(asking());
  u.draw();
  await u.pass(10);
  assert.ok(u.says(/^\? Sent/), u.words().join(" | "));
  assert.equal(u.byId(GO), undefined);
  // It went to work and asked the same again: that is another prompt.
  u.model(asking(ONE, { status: "working", menu: null, ask: null }));
  u.draw();
  await u.pass(10);
  u.model(asking());
  u.draw();
  await u.pass(10);
  assert.ok(u.byId(GO));
});

// ---- The other uses. ----

test("Codex's prompt there is read again on its screen before its key goes", async () => {
  const CODEX = "\n  Would you like to run the following command?\n\n  $ pwd\n\n› 1. Yes, proceed (y)\n  2. No, and tell Codex what to do differently (esc)\n\n  Press enter to confirm or esc to cancel\n";
  const a = agent({ app: "codex" });
  const over = { status: { app: "codex", state: "blocked", kind: "permission", msg: "approval" }, screen: CODEX, names: null };
  const u = await open(a, { ...over, type: goes });
  await u.press("perm-studio/t7-1");
  u.r.answer.send(u.cx);
  await u.pass(1000);
  assert.deepEqual(u.typed, [["keys", "studio/t7", "y"]]);
  const moved = await open(a, over);
  await moved.press("perm-studio/t7-1");
  moved.far.screen = CODEX.replace("$ pwd", "$ rm x");
  moved.r.answer.send(moved.cx);
  await moved.pass(1000);
  assert.deepEqual(moved.typed, []);
  const net = await open(a, { ...over, screen: CODEX.replace("run the following command", "grant these permissions") });
  assert.ok(net.says(/^↗ open to answer in the terminal on studio$/), net.words().join(" | "));
});

test("Antigravity's question there goes the same way", async () => {
  const AGY = "Question 1/1: Which fruit?\n\n> 1. Apple\n  2. Pear\n  3. Write-in...\n\n  ↑/↓ Navigate · enter Select · esc Skip\n";
  const u = await open(agent({ app: "antigravity" }), { status: { app: "antigravity", state: "blocked", kind: "question", msg: "Which fruit?" }, screen: AGY, names: null, type: goes });
  await u.press("agy-choice-studio/t7-1");
  await u.press("agy-go-studio/t7");
  await u.pass(1000);
  assert.deepEqual(u.typed, [["keys", "studio/t7", "down", "enter"]]);
});

test("the next card to open can be another machine's, never one that is away", () => {
  const b = asking();
  assert.equal(nextToOpen([b], "t1"), "studio/t7");
  assert.equal(nextToOpen([awayOf(b), closing({ address: "studio/t8" })], "t1"), "studio/t8");
});

test("one reply to several takes another machine's agents, checks each there, and calls an away one not sent", async () => {
  const a = closing();
  assert.equal(canTick(a), true);
  assert.equal(canTick(awayOf(a)), false);
  const typed = [];
  let names = there(a).names;
  const h = {
    now: () => 0, sleep: async () => {}, names: async () => names,
    hc: async (args) => { if (args[0] === "send") typed.push(args); return { code: 0, stdout: JSON.stringify({ status: { state: typed.length ? "working" : "done", msg: "" } }) }; },
  };
  assert.equal(await sendReply("studio/t7", "continue", h), "failed", "without its agent there is nothing to check against");
  assert.equal(await sendReply("studio/t7", "continue", h, a), "sent");
  assert.deepEqual(typed, [["send", "studio/t7", "continue"]]);
  typed.length = 0;
  names = { ...names, ask_text: "Delete it?" };
  assert.equal(await sendReply("studio/t7", "continue", h, a), "moved");
  names = undefined;
  assert.equal(await sendReply("studio/t7", "continue", h, a), "failed");
  assert.deepEqual(typed, []);
  const out = await runQueue({ queue: [{ address: a.address, name: a.name, key: promptKey(a) }], text: "yes", agents: () => [awayOf(a)], send: () => assert.fail("no") });
  assert.deepEqual(out, { "studio/t7": "failed" });
});

test("a stopped agent on another machine has its reply box", async () => {
  const a = agent({ status: "done", stopped: { since: 1, words: "May I push?" } });
  const u = await open(a);
  u.r.answer.collapse(u.cx, true);
  await u.press("stuck-reply-studio/t7");
  assert.equal(u.r.answer.open.address, "studio/t7");
});

// ---- The parts. ----

test("without what was read there, another machine's agent can't be answered", async () => {
  assert.equal(canAnswer("menu", asking(), null), false);
  assert.equal(canAnswer("menu", asking(), null, "wait"), false);
  assert.equal(canAnswer("menu", asking(), null, "ok"), true);
  assert.equal(await sendAnswer("studio/t7", [{ keys: ["1"] }], there(asking()).status, { hc: () => assert.fail("nothing is asked") }), "failed");
});

test("onScreen finds a question through wrapping, frames and markdown, and not one that isn't there", () => {
  assert.ok(onScreen("│ When you have spent an │\n│ hour, what do you keep? │", "When you have spent an hour, what do you **keep**?"));
  assert.ok(onScreen("Use foo_bar or baz?", "Use `foo_bar` or baz?"));
  assert.ok(!onScreen("What do you keep?", "What do you lose?"));
  assert.ok(!onScreen("", "What?"));
  assert.ok(!onScreen("anything", ""));
});

test("farWhy: a permission needs its words from that machine, whichever kit wrote them", () => {
  const a = allowing(), s = there(a).status;
  const got = (names, screen = PERM_SCREEN) => ({ names, screen });
  assert.equal(farWhy("permission", a, s, got({ perms: [{ perm: { tool: "Bash", detail: "ls" } }, { perm: PERM }] })), null);
  assert.equal(farWhy("permission", a, s, got({ perm: PERM })), null, "a kit from before the list");
  assert.equal(farWhy("permission", a, s, got({ perms: [] })), "other");
  assert.equal(farWhy("permission", a, { ...s, msg: "approve Bash: rm x" }, got({ perms: [{ perm: PERM }] })), "other");
  const long = "x".repeat(400);
  assert.equal(farWhy("permission", allowing({ perm: { tool: "Bash", detail: long.slice(0, 300) } }), {}, got({ perms: [{ perm: { tool: "Bash", detail: long } }] })), null, "the model keeps 300 characters");
});

test("readNames: the file as data, null when there is none, undefined when the machine didn't answer", async () => {
  const calls = [];
  const exec = (r) => async (...args) => { calls.push(args); if (r instanceof Error) throw r; return r; };
  assert.deepEqual(await readNames(asking(), exec({ code: 0, stdout: '{"menu":null}' })), { menu: null });
  assert.deepEqual(calls[0], ["sh", ["-c", NAMES_SH, "sh", "t7"], { on: "studio", timeout: FAR_LIMIT_MS }]);
  assert.equal(await readNames(asking(), exec({ code: 3, stdout: "" })), null);
  assert.equal(await readNames(asking(), exec({ code: 0, stdout: "{" })), null);
  assert.equal(await readNames(asking(), exec({ code: 1, stdout: "" })), undefined);
  assert.equal(await readNames(asking(), exec(new Error("unreachable"))), undefined);
  await readNames(asking(ONE, { names_key: "bg-abc" }), exec({ code: 3 }));
  assert.equal(calls.at(-1)[1][3], "bg-abc");
  const n = calls.length;
  assert.equal(await readNames(asking(ONE, { names_key: "../../x" }), exec({ code: 0, stdout: "{}" })), null);
  assert.equal(calls.length, n, "an odd key is never asked for");
});

test("the script that reads the file works under a real sh", () => {
  const home = mkdtempSync(join(tmpdir(), "far-names-"));
  try {
    mkdirSync(join(home, ".config/herdr-kit/names"), { recursive: true });
    writeFileSync(join(home, ".config/herdr-kit/names/t7.json"), '{"menu":null}');
    const sh = (key) => spawnSync("sh", ["-c", NAMES_SH, "sh", key], { env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8" });
    assert.equal(sh("t7").stdout, '{"menu":null}');
    assert.equal(sh("t8").status, 3);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the model says which names file a background session's prompt is in", () => {
  const row = (n) => buildModel([{ address: "studio/t7", tab: "a", space: "s", status: "blocked" }], { "studio/t7": { name: "x", ...n } }, {}, "s").agents[0];
  assert.equal(row({ names_key: "bg-abc" }).names_key, "bg-abc");
  assert.ok(!("names_key" in row({})));
});
