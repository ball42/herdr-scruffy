// ☾ Sleep and ☾ Wake through herdr-signals' main.js: the Sleep a press types, the refusals, the Wake row, and a wake after a restart.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const realNow = Date.now;
const realLog = console.log;
Date.now = () => host.now;
console.log = () => {};
process.on("exit", () => { Date.now = realNow; console.log = realLog; });

const S1 = "11111111-2222-4333-8444-555555555555";
const KIT = "/home/test/.config/herdr-kit";
const SLEEPING = `${KIT}/sleeping.json`;
const RULE = "─".repeat(40);
const prompt = (text = "") => ["⏺ Done.", RULE, `❯ ${text}`, RULE, "  Opus ~/work"].join("\n");
const agent = (status = "done") => ({ address: "t1", status, since: null, focused: false, tab: "tab1", tab_name: "a", space: "s1", space_name: "S", pane: "p1", seq: 1, app: "claude-code", title: "a", cwd: "/work" });
const pane = (shell) => ({ pane: "p1", terminal: "t1", tab: "tab1", cwd: "/work", branch: null, status: null, program: { shell } });
const bare = { status: null, status_ms: null, foreground: { name: "zsh", argv: ["/bin/zsh", "-l"], cwd: "/work" } };
const busy = { status: null, status_ms: null, foreground: { name: "vim", argv: ["vim", "notes.md"], cwd: "/work" } };
let terminal;
let screen;

async function start(config, { files = {}, shared = {}, gone = false } = {}) {
  resetHost();
  terminal = bare;
  screen = prompt();
  host.shared = { layout: "scruffy", ...shared };
  host.layouts = ["scruffy"];
  host.layout = { id: "root", type: "row", children: [] };
  host.props = { layout: "scruffy" };
  host.files = {
    [`${KIT}/config.json`]: JSON.stringify({ update_check: false, away_toast: false, ...config }),
    [`${KIT}/names/t1.json`]: JSON.stringify({ name: "alpha", session_id: S1, turns: 86, at: 1 }),
    ...files,
  };
  host.agents = gone ? [] : [agent()];
  host.panes = [pane(gone)];
  host.exec = async (cmd, args) => {
    const line = [cmd, ...args].join(" ");
    if (cmd === "find" && args[0].endsWith("/names")) return { code: 0, stdout: `1.0 10 ${KIT}/names/t1.json\n`, stderr: "" };
    if (cmd === "hc" && args[0] === "read") return { code: 0, stdout: screen, stderr: "" };
    if (cmd === "hc") return { code: 0, stdout: JSON.stringify(terminal), stderr: "" };
    if (line.includes(" hc send ")) return { code: 0, stdout: "", stderr: "" };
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
const sends = () => host.execs.filter(([cmd, a]) => [cmd, ...a].join(" ").includes("hc send")).map(([, a]) => a.at(-1));
const sleepPress = async (cx) => { host.shared["kit.sleepWant"] = { address: "t1", at: host.now }; await cx.advance(4000); };
const wakePress = async (cx, over = {}) => { host.shared["kit.resumeWant"] = { address: "t1", at: host.now, ...over }; await cx.advance(4000); };
const exited = async (cx) => { host.agents = []; host.panes = [pane(true)]; await cx.advance(4000); };

test("off by default: no Sleep is offered and a press does nothing", async () => {
  const cx = await start({});
  assert.equal(model().agents[0].can_sleep, undefined);
  await sleepPress(cx);
  assert.deepEqual(sends(), []);
});

test("Sleep types /exit, leaves a Wake row in place of a Resume row, and Wake brings the same session back", async () => {
  const cx = await start({ sleep_wake: true, resume_rows: true });
  assert.equal(model().agents[0].can_sleep, true);
  await sleepPress(cx);
  assert.deepEqual(sends(), ["/exit"]);
  assert.equal(host.shared["kit.sleep"].t1.session, S1);
  // The clean exit's SessionEnd marks the names file ended, as a user's own /exit does.
  host.files[`${KIT}/names/t1.json`] = JSON.stringify({ name: "alpha", session_id: S1, turns: 86, at: 2, ended: host.now });
  await exited(cx);
  const row = () => model().resume.find((r) => r.address === "t1");
  assert.equal(row()?.asleep, true);
  assert.equal(model().resume.filter((r) => r.address === "t1").length, 1, "one row: no Resume row beside it");
  assert.match(host.files[SLEEPING], new RegExp(S1), "kept on disk for a restart");
  await wakePress(cx);
  assert.deepEqual(sends(), ["/exit", `claude --resume '${S1}'`]);
  assert.equal(row().starting, true);
  host.agents = [agent("idle")];
  host.panes = [pane(false)];
  await cx.advance(4000);
  assert.equal(row(), undefined);
  assert.deepEqual(host.shared["kit.sleep"], {});
  assert.equal(host.notes.length, 0);
});

test("refusals type nothing and say why", async () => {
  const cases = [
    [() => { screen = prompt("half a thought"); }, "Something is typed in its prompt. Send it or clear it first."],
    [() => { screen = "no prompt here"; }, "Its prompt couldn't be read, so it was left running."],
    [() => { host.agents = [agent("working")]; }, "It's working."],
    [() => { host.agents = [agent("blocked")]; }, "It's waiting on you."],
  ];
  for (const [set, why] of cases) {
    const cx = await start({ sleep_wake: true });
    set();
    await cx.advance(4000);
    await sleepPress(cx);
    assert.deepEqual(sends(), [], why);
    assert.equal(host.notes.at(-1)?.body, why);
    assert.deepEqual(host.shared["kit.sleep"] ?? {}, {});
  }
});

test("background work and open cards refuse too", async () => {
  const files = { [`${KIT}/names/t1.json`]: JSON.stringify({ name: "alpha", session_id: S1, turns: 86, at: 1, background: 1 }) };
  let cx = await start({ sleep_wake: true }, { files });
  await sleepPress(cx);
  assert.deepEqual(sends(), []);
  assert.equal(host.notes.at(-1)?.body, "It left work running in the background.");
  cx = await start({ sleep_wake: true, addons: ["kit-group"] });
  host.shared["kit.addon.grouped"] = { at: host.now, items: { t1: "r-1" } };
  await cx.advance(4000);
  await sleepPress(cx);
  assert.deepEqual(sends(), []);
  assert.equal(host.notes.at(-1)?.body, "It's part of a group an add-on is running.");
});

test("a wake whose terminal is no longer a bare shell types nothing, says so, and keeps the row", async () => {
  const cx = await start({ sleep_wake: true });
  await sleepPress(cx);
  await exited(cx);
  terminal = busy;
  await wakePress(cx);
  assert.deepEqual(sends(), ["/exit"]);
  assert.match(host.notes.at(-1)?.body ?? "", /running something else/);
  assert.equal(model().resume[0]?.asleep, true);
  assert.equal(model().resume[0]?.starting, false);
});

test("after a restart the Wake row comes back from sleeping.json and wakes the same session", async () => {
  const saved = { t1: { session: S1, name: "alpha", cwd: "/work", space: "s1", space_name: "S", at: 1, asleep: 2, lost: null } };
  const cx = await start({ sleep_wake: true }, { files: { [SLEEPING]: JSON.stringify(saved) }, gone: true });
  assert.equal(model().resume[0]?.asleep, true);
  assert.equal(model().resume[0]?.name, "alpha");
  await wakePress(cx);
  assert.deepEqual(sends(), [`claude --resume '${S1}'`]);
});

test("its ✕ drops the Wake row and types nothing", async () => {
  const cx = await start({ sleep_wake: true });
  await sleepPress(cx);
  await exited(cx);
  await wakePress(cx, { leave: true });
  assert.deepEqual(model().resume, []);
  assert.deepEqual(sends(), ["/exit"]);
});

test("a prompt showing only Claude Code's suggestion sleeps; one with typed text is refused", async () => {
  const TAP = "/home/test/.cache/herdr-chat/prompt/t1.json";
  const record = (typed) => JSON.stringify({ v: 1, session: S1, typed, suggestion: "post the release notes", at: 1 });
  let cx = await start({ sleep_wake: true }, { files: { [TAP]: record(false) } });
  screen = prompt("post the release notes");
  await sleepPress(cx);
  assert.deepEqual(sends(), ["/exit"], "the dim suggestion is no draft");
  cx = await start({ sleep_wake: true }, { files: { [TAP]: record(true) } });
  screen = prompt("post the release notes");
  await sleepPress(cx);
  assert.deepEqual(sends(), [], "the same words, typed");
  assert.equal(host.notes.at(-1)?.body, "Something is typed in its prompt. Send it or clear it first.");
  cx = await start({ sleep_wake: true });
  screen = prompt("post the release notes");
  await sleepPress(cx);
  assert.deepEqual(sends(), [], "no record: it can't be told, so it is refused as before");
});
