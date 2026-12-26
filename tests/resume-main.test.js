// ↻ Resume through herdr-signals' main.js: the row it publishes, what a press types, and when it types nothing.
// Also how an agent an add-on says stopped without finishing reaches the model and the Discord card.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const realNow = Date.now;
const realLog = console.log;
const realFetch = globalThis.fetch;
Date.now = () => host.now;
console.log = () => {};
process.on("exit", () => { Date.now = realNow; console.log = realLog; globalThis.fetch = realFetch; });

const S1 = "11111111-2222-4333-8444-555555555555";
const KIT = "/home/test/.config/herdr-kit";
const agent = (status = "idle") => ({ address: "t1", status, since: null, focused: false, tab: "tab1", tab_name: "a", space: "s1", space_name: "S", pane: "p1", seq: 1, app: "claude-code", title: "a" });
const pane = (shell) => ({ pane: "p1", terminal: "t1", tab: "tab1", cwd: "/work", branch: null, status: null, program: { shell } });
const bare = { status: null, status_ms: null, foreground: { name: "zsh", argv: ["/bin/zsh", "-l"], cwd: "/work" } };
let terminal; // what hc get answers
let sendCode;
let screen; // what hc read answers
let hcDown;

async function start(config, names = { name: "alpha", session_id: S1, turns: 86, at: 1 }) {
  resetHost();
  terminal = bare;
  sendCode = 0;
  screen = "";
  hcDown = false;
  host.shared = { layout: "scruffy" };
  host.layouts = ["scruffy"];
  host.layout = { id: "root", type: "row", children: [] };
  host.props = { layout: "scruffy" };
  host.files = { [`${KIT}/config.json`]: JSON.stringify({ update_check: false, away_toast: false, ...config }), [`${KIT}/names/t1.json`]: JSON.stringify(names) };
  host.agents = [agent()];
  host.panes = [pane(false)];
  host.exec = async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    if (cmd === "find" && args[0].endsWith("/names")) return { code: 0, stdout: `1.0 10 ${KIT}/names/t1.json\n`, stderr: "" };
    if (cmd === "hc" && args[0] === "read") return { code: 0, stdout: screen, stderr: "" };
    if (cmd === "hc") return hcDown ? { code: 1, stdout: "", stderr: "no answer" } : { code: 0, stdout: JSON.stringify(terminal), stderr: "" };
    if (line.includes(" hc send ")) return { code: sendCode, stdout: "", stderr: "" };
    if (cmd === "ioreg") return { code: 0, stdout: '"HIDIdleTime" = 999000000000', stderr: "" };
    return { code: 0, stdout: "", stderr: "" };
  };
  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  new Signals().init({}, cx);
  await cx.settle();
  await cx.advance(4000);
  return cx;
}
const model = () => host.shared["herdr-kit"];
const hcs = (what) => host.execs.filter(([cmd, a]) => [cmd, ...a].join(" ").includes(`hc ${what}`));
const crash = async (cx) => { host.agents = []; host.panes = [pane(true)]; await cx.advance(126_000); };
const press = async (cx, over = {}) => { host.shared["kit.resumeWant"] = { address: "t1", at: host.now, ...over }; await cx.advance(4000); };

test("a crashed agent's terminal gets a row, and one press types its resume command there", async () => {
  const cx = await start({ resume_rows: true });
  assert.deepEqual(model().resume, []);
  await crash(cx);
  assert.deepEqual(model().resume.map((r) => [r.address, r.name, r.space, r.turns, r.starting]), [["t1", "alpha", "s1", 86, false]]);
  assert.equal(hcs("get").length, 1, "its terminal was looked at once");
  await press(cx);
  assert.deepEqual(hcs("send").map(([cmd, a]) => [cmd, ...a]), [["env", "-u", "HC_TERMINAL_ID", "hc", "send", "t1", `claude --resume '${S1}'`]]);
  assert.equal(hcs("get").length, 2, "and once more at the press");
  assert.equal(model().resume[0].starting, true);
  await press(cx);
  assert.equal(hcs("send").length, 1, "a second press while it starts types nothing");
  host.agents = [agent("working")];
  host.panes = [pane(false)];
  await cx.advance(4000);
  assert.deepEqual(model().resume, []);
  assert.equal(host.notes.length, 0);
});

test("a press types nothing once something runs in the terminal, and says so", async () => {
  const cx = await start({ resume_rows: true });
  await crash(cx);
  terminal = { status: null, foreground: { name: "vim", argv: ["vim"], cwd: "/work" } };
  await press(cx);
  assert.equal(hcs("send").length, 0);
  assert.equal(host.notes[0].title, "alpha wasn't resumed");
  assert.deepEqual(model().resume, []);
});

test("a command that couldn't be typed says so and leaves the row to press again", async () => {
  const cx = await start({ resume_rows: true });
  await crash(cx);
  sendCode = 1;
  await press(cx);
  assert.match(host.notes[0].body, /couldn't be typed/);
  assert.equal(model().resume[0].starting, false);
});

test("the ✕ drops the row for good, and looks at nothing", async () => {
  const cx = await start({ resume_rows: true });
  await crash(cx);
  await press(cx, { leave: true });
  assert.deepEqual(model().resume, []);
  await cx.advance(400_000);
  assert.deepEqual([model().resume, hcs("send").length, hcs("get").length], [[], 0, 1]);
});

test("an agent the user closed leaves no row, and without the config nothing is followed", async () => {
  let cx = await start({ resume_rows: true }, { name: "alpha", session_id: S1, at: 1, ended: 5 });
  await crash(cx);
  assert.deepEqual([model().resume, hcs("get").length], [[], 0]);
  cx = await start({});
  await crash(cx);
  assert.deepEqual([model().resume, hcs("get").length, host.shared["kit.resume"]], [[], 0, undefined]);
});

test("an agent an add-on says stopped waits on you in the model and on the away card, until it is left alone", async () => {
  const sent = [];
  globalThis.fetch = async (_url, opts) => { sent.push(JSON.parse(opts.body)); return { ok: true, status: 200, text: async () => '{"id":"m1"}' }; };
  const cx = await start({ addons: ["x"], discord_webhook: "https://discord.test/hook" }, { name: "alpha", session_id: S1, at: 1, said: "Built it.\nMay I push?" });
  host.agents = [agent("working")];
  await cx.advance(4000);
  host.agents = [agent("idle")];
  const since = host.now;
  await cx.advance(4000);
  const say = () => { host.shared["kit.addon.grouped"] = { at: host.now, items: { t1: "g" } }; host.shared["kit.addon.stopped"] = { at: host.now, items: { t1: { since } } }; };
  say();
  await cx.advance(90_000);
  const row = model().agents[0];
  assert.deepEqual([row.status, row.attention.kind, row.group, row.stopped], ["idle", "blocked", "g", { since, words: "May I push?" }]);
  assert.match(sent.at(-1).embeds[0].description, /^■ \*\*alpha\*\*.*\n> Stopped without finishing: May I push\?$/);
  host.shared["kit.settle"] = { t1: { at: host.now } };
  await cx.advance(4000);
  assert.deepEqual([model().agents[0].stopped, model().agents[0].settled], [null, true]);
  host.agents = [agent("working")];
  await cx.advance(4000);
  host.agents = [agent("idle")];
  say();
  await cx.advance(4000);
  assert.ok(model().agents[0].stopped, "it spoke again, so it can stop again");
});


test("hc not answering at the press types nothing and keeps the row; an old press does nothing", async () => {
  const cx = await start({ resume_rows: true });
  await crash(cx);
  await press(cx, { at: host.now - 60_000 });
  assert.equal(hcs("get").length, 1, "nobody waits for that press any more");
  hcDown = true;
  await press(cx);
  assert.equal(hcs("send").length, 0);
  assert.match(host.notes[0].body, /didn't say/);
  assert.deepEqual(model().resume.map((r) => r.starting), [false]);
});

test("a Codex the user quit said goodbye in its terminal and leaves no row; one that died does", async () => {
  const codex = async (text) => {
    const cx = await start({ resume_rows: true });
    host.agents = [{ ...agent(), app: "codex" }];
    await cx.advance(4000);
    screen = text;
    await crash(cx);
    return model().resume.map((r) => r.app);
  };
  assert.deepEqual(await codex(`Token usage: 12\nTo continue this session, run: codex resume ${S1}\n$ `), []);
  assert.deepEqual(hcs("send"), []);
  assert.deepEqual(await codex("thread 'main' panicked\n$ "), ["codex"]);
});
