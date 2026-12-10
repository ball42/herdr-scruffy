// kit-update's main.js under a stubbed Herdr: what it runs and when, what each button does, and the picture.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";

const { default: KitUpdate } = await import("../herdr/mods/kit-update/main.js");

const realNow = Date.now;
Date.now = () => host.now;
test.after(() => { Date.now = realNow; });

const SHA = "a".repeat(40);
const SH = "/kit dir/scripts/update.sh";
const STATE = "/home/test/.config/herdr-kit/update-state";
const LOG = "/home/test/.config/herdr-kit/logs/update.log";
const READY = `root=/home/test/kit\nfrom=v0.1.59\nto=v0.1.60\ntarget=${SHA}\ntotal=25\nchange=An update button (#80)\nchange=Plain\n`;
const NONE = "root=/home/test/kit\nnone=1\n";
const st = (step, extra = "") => `step=${step}\ntarget=${SHA}\nfrom=v0.1.59\nto=v0.1.60\ntotal=25\nlog=${LOG}\n${extra}`;
const THEME = { background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", accent: "#b9a0f0", raised: "#181818" };
const out = (stdout, code = 0, stderr = "") => ({ code, stdout, stderr });
const env = (...args) => ["env", ["HERDR_APP_HOME=/app", "bash", SH, ...args]];

/**
 * Gives `cx` Herdr's task owners (gpui-kit.d.ts, TaskOptions): a task is the running view's unless it names an owner.
 * Once the dialog has closed, its own tasks and timers never go on; one with owner null does, and has no view to redraw.
 */
function ownTasks(cx, view) {
  const tasks = new AsyncLocalStorage();
  const owner = () => (tasks.getStore() ? tasks.getStore().owner : view);
  const dead = (who = owner()) => who !== null && host.closed.length > 0;
  const own = (opts) => (opts?.owner === undefined ? owner() : opts.owner);
  const { spawn, notify } = cx;
  const { after, every } = cx.timer;
  cx.spawn = (fn, opts) => tasks.run({ owner: own(opts) }, () => spawn(fn));
  const timer = (arm) => (ms, fn, opts) => { const who = own(opts); cx.timerOwners.push(who); cx.timerNamed.push(opts?.owner !== undefined); return arm(ms, (tcx) => { if (!dead(who)) tasks.run({ owner: who }, () => fn(tcx)); }); };
  cx.timerOwners = [];
  cx.timerNamed = [];
  cx.timer = { after: timer(after), every: timer(every) };
  cx.notify = () => { assert.notEqual(owner(), null, "a task of no view has nothing to redraw"); notify(); };
  const { exec } = host;
  host.exec = async (...a) => { try { return await exec(...a); } finally { if (dead()) await new Promise(() => {}); } };
  host.holdRead = () => (dead() ? new Promise(() => {}) : null);
}

/**
 * Opens the dialog over a fake update.sh: `show` is its answer, `apply()` plays an apply, and state prints the
 * state file, after `asked()`.
 */
async function open({ show = READY, state = null, apply = () => { host.files[STATE] = st("download"); return out(""); }, asked = () => {}, props = { root: "/home/test/kit", script: SH }, checking = false, shared = {} } = {}) {
  resetHost();
  host.checking = checking;
  host.themeJson = JSON.stringify(THEME);
  host.props = { overlay: "ov1", ...props };
  Object.assign(host.shared, shared);
  if (state) host.files[STATE] = state;
  const sh = { show, apply };
  host.exec = async (_cmd, args) => {
    const mode = args[3];
    if (mode === "show") return typeof sh.show === "function" ? sh.show() : out(sh.show);
    if (mode === "state") { asked(); return out(host.files[STATE] ?? ""); }
    return sh.apply();
  };
  const cx = fakeCx();
  // The command loop never ends, so let the rest finish without waiting for it.
  const flush = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
  cx.settle = flush;
  const view = new KitUpdate();
  ownTasks(cx, view);
  view.init({}, cx);
  await flush();
  const render = () => view.render(cx);
  const key = (keystroke, over = {}) => view.key({ keystroke, ...over }, { ...cx, stop_propagation() {} });
  const press = async (id) => { const el = byId(render(), id); assert.ok(el, `${id} is there`); call(el, "on_click")[1]({}, cx); await flush(); };
  return { cx, view, sh, render, key, press, flush, words: () => texts(render()) };
}

function walk(el, seen = []) {
  if (!el || typeof el !== "object" || !Array.isArray(el.calls) || seen.includes(el)) return seen;
  seen.push(el);
  for (const [, ...args] of el.calls) for (const a of args.flat()) walk(a, seen);
  return seen;
}
const call = (el, name) => el.calls.find(([k]) => k === name);
const byId = (root, id) => walk(root).find((e) => call(e, "id")?.[1] === id);
const texts = (root) => walk(root).flatMap((e) => e.calls.filter(([k]) => k === "child").map(([, c]) => c)).filter((c) => typeof c === "string");
const ran = (mode) => host.execs.filter(([, a]) => a[3] === mode);

test("kit-update: it asks show and state once at start, and lists the changes", async () => {
  const { words } = await open();
  assert.deepEqual(host.execs.map(([c, a]) => [c, a]).sort((a, b) => a[1][3].localeCompare(b[1][3])), [env("show"), env("state")]);
  const w = words();
  for (const t of ["A newer version is ready", "v0.1.59", "→", "v0.1.60", "An update button", "#80", "Plain", "and 23 more", "~/kit", "Not now", "Update"]) assert.ok(w.includes(t), t);
});

test("kit-update: Update applies the version shown, once, however often it is pressed", async () => {
  let answer;
  const { cx, key, flush, words } = await open({ apply: () => new Promise((r) => { answer = r; }) });
  await cx.advance(600);
  key("enter");
  await cx.advance(600);
  key("enter", { is_held: true });
  await flush();
  assert.deepEqual(host.closed, [], "a held Enter doesn't go on to press Hide");
  assert.deepEqual(ran("apply"), [env("apply", SHA)]);
  assert.ok(words().includes("Updating"), "before apply has answered");
  host.files[STATE] = st("download");
  answer(out(""));
  await flush();
  assert.ok(words().includes("Downloading"));
  assert.equal(ran("apply").length, 1);
});

test("kit-update: two clicks on one drawn Update button apply once", async () => {
  const { cx, render, flush } = await open();
  const click = call(byId(render(), "update-update"), "on_click")[1];
  click({}, cx);
  click({}, cx);
  await flush();
  assert.equal(ran("apply").length, 1);
});

test("kit-update: it follows the state file to done, and asks show again at the end", async () => {
  const { cx, sh, press, words } = await open();
  await press("update-update");
  host.files[STATE] = st("install");
  await cx.advance(500);
  assert.ok(words().includes("Installing"));
  sh.show = NONE;
  host.files[STATE] = st("done");
  await cx.advance(500);
  const w = words();
  for (const t of ["You're up to date", "Installed", "Ready", "Done", "Show the log"]) assert.ok(w.includes(t), t);
  assert.equal(ran("show").length, 2);
  const n = cx.notifies;
  await cx.advance(20_000);
  assert.equal(cx.notifies, n, "nothing is watched any more");
  assert.equal(ran("state").length, 1);
});

test("kit-update: Updating stays up until show has answered at the end", async () => {
  const { cx, sh, flush, words } = await open({ state: st("install") });
  let answer;
  sh.show = () => new Promise((r) => { answer = r; });
  host.files[STATE] = st("done");
  await cx.advance(500);
  assert.ok(words().includes("Updating"), "never a flash of the old offer");
  answer(out(NONE));
  await flush();
  assert.ok(words().includes("You're up to date"));
});

test("kit-update: a copy that starts during an install shows Updating without a click, and follows it", async () => {
  const { cx, sh, words } = await open({ state: st("install") });
  assert.ok(words().includes("Updating"));
  assert.equal(ran("apply").length, 0);
  sh.show = NONE;
  host.files[STATE] = st("done", "restart=restart Herdr to load the new mods: kit-x\n");
  await cx.advance(500);
  assert.ok(words().includes("Restart Herdr when you like"));
});

test("kit-update: a first show that answers after the update has ended doesn't bring the old offer back", async () => {
  let slow;
  const { cx, sh, flush, words } = await open({ state: st("install"), show: () => new Promise((r) => { slow = r; }) });
  const first = slow;
  sh.show = NONE;
  host.files[STATE] = st("done");
  await cx.advance(500);
  first(out(READY));
  await flush();
  assert.ok(words().includes("You're up to date"));
});

test("kit-update: 10 s without a change asks update.sh, which can tell a dead update", async () => {
  const { cx, words } = await open({ state: st("install") });
  assert.equal(ran("state").length, 1);
  await cx.advance(10_000); // the first read is the last change it sees
  assert.equal(ran("state").length, 1);
  const exec = host.exec;
  host.exec = async (c, a) => {
    if (a[3] === "state") host.files[STATE] = st("failed", "reason=The update stopped before it finished.\n");
    return exec(c, a);
  };
  const n = cx.notifies;
  await cx.advance(500);
  assert.equal(ran("state").length, 2);
  assert.ok(cx.notifies > n);
  for (const t of ["The update didn't finish", "The update stopped before it finished.", "Try again"]) assert.ok(words().includes(t), t);
});

test("kit-update: a state file that can't be read for a moment doesn't end the update", async () => {
  const { cx, words } = await open({ state: st("install") });
  const text = host.files[STATE];
  delete host.files[STATE];
  await cx.advance(500);
  assert.ok(words().includes("Updating"));
  host.files[STATE] = text;
  await cx.advance(500);
  assert.ok(words().includes("Updating"));
});

test("kit-update: an old ended update doesn't hide a newer version", async () => {
  for (const step of ["done", "failed"]) {
    const { words } = await open({ state: st(step).replace(SHA, "b".repeat(40)) });
    assert.ok(words().includes("A newer version is ready"), step);
  }
});

test("kit-update: busy with an update running shows that one", async () => {
  const { press, words } = await open({ apply: () => { host.files[STATE] = st("install"); return out("busy\n"); } });
  await press("update-update");
  assert.ok(words().includes("Installing"));
  assert.equal(ran("apply").length, 1);
});

test("kit-update: busy with nothing running tries once more, then says so", async () => {
  const { cx, press, words } = await open({ apply: () => out("busy\n") });
  await press("update-update");
  assert.equal(ran("apply").length, 1);
  assert.ok(words().includes("Updating"));
  await cx.advance(1_500);
  assert.equal(ran("apply").length, 2);
  assert.ok(words().includes("Another update is running, or waiting in a terminal tab."));
  await cx.advance(5_000);
  assert.equal(ran("apply").length, 2);
});

test("kit-update: an apply that can't start says why instead of staying on Updating", async () => {
  const cases = {
    "exit 1": [() => out("", 1, "mkdir: no\nupdate.sh: Permission denied\n"), "The update could not start: update.sh: Permission denied"],
    "exit 2, silent": [() => out("", 2), "The update could not start."],
    "no bash": [() => { throw new Error("not found"); }, "The update could not start: not found"],
    "no state left": [() => out(""), "The update could not start."],
  };
  for (const [why, [apply, reason]] of Object.entries(cases)) {
    const { press, words } = await open({ apply });
    await press("update-update");
    assert.ok(words().includes(reason), `${why}: ${words().join(" | ")}`);
    assert.ok(words().includes("Try again"), why);
    assert.ok(!words().includes("Show the log"), `${why}: it has no log`);
  }
});

test("kit-update: Try again asks show afresh and applies the same version", async () => {
  const { press, words } = await open({ state: st("failed", "reason=Update failed: install.\n") });
  assert.ok(words().includes("Update failed: install."));
  await press("update-again");
  assert.equal(ran("show").length, 2);
  assert.deepEqual(ran("apply"), [env("apply", SHA)]);
  assert.ok(words().includes("Updating"));
});

test("kit-update: Try again never applies a version nobody has seen: a newer one is shown and waits for Update", async () => {
  const next = "c".repeat(40);
  const { sh, press, words } = await open({ state: st("failed", "reason=Update failed: install.\n") });
  sh.show = READY.replace(SHA, next).replace("v0.1.60", "v0.1.61");
  await press("update-again");
  assert.equal(ran("apply").length, 0);
  for (const w of ["A newer version is ready", "v0.1.61", "Update"]) assert.ok(words().includes(w), w);
  await press("update-update");
  assert.deepEqual(ran("apply"), [env("apply", next)]);
});

test("kit-update: Try again on a failure that names no version applies nothing", async () => {
  for (const [show, title] of [["root=/k\nrefuse=Not on main.\n", "Can't update yet"], [READY, "A newer version is ready"]]) {
    const { view, sh, press, words } = await open();
    view.state = { step: "failed", reason: "No." };
    view.followed = true;
    sh.show = show;
    await press("update-again");
    assert.equal(ran("apply").length, 0);
    assert.ok(words().includes(title), title);
  }
});

test("kit-update: closing while Try again looks doesn't drop the update, nor start one for another version", async () => {
  for (const [show, applies] of [[READY, [env("apply", SHA)]], [READY.replace(SHA, "c".repeat(40)), []]]) {
    const { sh, key, press, flush, words } = await open({ state: st("failed") });
    let answer;
    sh.show = () => new Promise((r) => { answer = r; });
    await press("update-again");
    assert.ok(words().includes("Keeps going if you close this"));
    key("escape");
    assert.deepEqual(host.closed, ["ov1"]);
    answer(out(show));
    await flush();
    assert.deepEqual(ran("apply"), applies);
  }
});

test("kit-update: closing between two tries at a held lock doesn't drop the second", async () => {
  const { cx, sh, key, press } = await open({ apply: () => out("busy\n") });
  await press("update-update");
  key("escape");
  sh.apply = () => { host.files[STATE] = st("download"); return out(""); };
  await cx.advance(1_500);
  assert.equal(ran("apply").length, 2);
  const n = host.execs.length;
  await cx.advance(20_000);
  assert.equal(host.execs.length, n, "and nothing follows it");
});

test("kit-update: the timer that follows an update belongs to this dialog by name", async () => {
  const { cx, view } = await open({ state: st("install") });
  assert.equal(cx.timerOwners.length, 1);
  assert.ok(cx.timerOwners[0] === view && cx.timerNamed[0], "named, not left to the default");
});

test("kit-update: a copy that starts as an install finishes doesn't offer what was just installed", async () => {
  let recorded = false;
  const { words } = await open({ state: st("install"), show: () => out(recorded ? NONE : READY), asked: () => { recorded = true; host.files[STATE] = st("done"); } });
  assert.ok(words().includes("You're up to date"), words().join(" | "));
});

test("kit-update: Try again with nothing left to apply shows what show says", async () => {
  for (const [show, title] of [[NONE, "You're up to date"], ["root=/k\nrefuse=Not on main.\n", "Can't update yet"]]) {
    const { sh, press, words } = await open({ state: st("failed") });
    sh.show = show;
    await press("update-again");
    assert.ok(words().includes(title), title);
    assert.equal(ran("apply").length, 0);
  }
});

test("kit-update: a show that can't run is a reason, not a blank dialog", async () => {
  for (const show of [() => { throw new Error("no"); }, () => out("", 127), "what\n"]) {
    const { words } = await open({ show });
    assert.ok(words().includes("Can't update yet"));
    assert.ok(words().includes("The checkout could not be read."));
  }
  const none = await open({ props: {} });
  assert.deepEqual(host.execs, []);
  assert.ok(none.words().includes("Can't update yet"));
});

test("kit-update: Restart Herdr restarts it; Later and Esc only close", async () => {
  const done = { show: NONE, state: st("done", "restart=restart Herdr to load x\n") };
  const a = await open(done);
  const again = call(byId(a.render(), "update-restart"), "on_click")[1];
  await a.press("update-restart");
  again({}, a.cx); // a second click before the dialog has gone
  assert.deepEqual(host.runs, [["app.restart", undefined]]);
  const b = await open(done);
  await b.press("update-close");
  assert.deepEqual(host.closed, ["ov1"]);
  assert.deepEqual(host.runs, []);
  const c = await open(done);
  c.key("escape");
  assert.deepEqual(host.closed, ["ov1"]);
  assert.deepEqual(host.runs, []);
});

test("kit-update: Hide only closes: the update is left alone and nothing is read after", async () => {
  const { cx, press } = await open({ state: st("install") });
  const n = host.execs.length;
  await press("update-close");
  assert.deepEqual(host.closed, ["ov1"]);
  assert.deepEqual(host.runs, []);
  await cx.advance(20_000);
  assert.equal(host.execs.length, n);
});

test("kit-update: Show the log opens it in less and closes, from the grid by way of focus", async () => {
  for (const grid of [false, true]) {
    const { press } = await open({ state: st("failed"), shared: { "kit.view": grid ? "grid" : "focus" } });
    await press("update-log");
    assert.deepEqual(host.runs, [["terminal.open", { argv: ["less", "-R", LOG], place: "tab", name: "update log" }]]);
    assert.deepEqual(host.closed, ["ov1"]);
    assert.equal(host.shared["kit.viewWant"] ?? null, grid ? "focus" : null);
  }
});

test("kit-update: every clickable element is a named button, a Tab stop with a focus ring", async () => {
  const cases = [{}, { state: st("install") }, { state: st("failed") }, { show: NONE }, { show: NONE, state: st("done", "restart=r\n") }, { show: "root=/k\nrefuse=No.\n" }, { props: {} }];
  for (const o of cases) {
    const { render } = await open(o);
    const hits = walk(render()).filter((e) => call(e, "on_click"));
    assert.ok(hits.length > 0);
    for (const el of hits) {
      assert.ok(call(el, "id"));
      assert.equal(call(el, "role")?.[1], "button");
      assert.ok(call(el, "accessibility_label")?.[1]);
      assert.equal(call(el, "tab_index")?.[1], 0);
      assert.ok(call(el, "focus"));
    }
  }
});

test("kit-update: Enter presses the main button, but is the focused button's own after Tab, and nothing while loading", async () => {
  const a = await open({ show: NONE });
  await a.cx.advance(600);
  a.key("enter");
  assert.deepEqual(host.closed, ["ov1"]);
  const b = await open();
  await b.cx.advance(600);
  b.view.handle.is_focused = () => false;
  b.key("enter");
  await b.flush();
  assert.equal(ran("apply").length, 0);
  const c = await open({ show: () => new Promise(() => {}) });
  await c.cx.advance(600);
  c.key("enter");
  assert.deepEqual(host.closed, []);
});

test("kit-update: Enter waits 600 ms after the buttons change; a click and Esc don't", async () => {
  const a = await open();
  await a.cx.advance(600);
  a.key("enter");
  await a.cx.advance(300);
  a.key("enter");
  assert.deepEqual(host.closed, [], "a quick second Enter isn't for Hide");
  await a.cx.advance(300);
  a.key("enter");
  assert.deepEqual(host.closed, ["ov1"], "a later one is");

  const b = await open({ state: st("install") });
  await b.cx.advance(600);
  b.sh.show = NONE;
  host.files[STATE] = st("done", "restart=restart Herdr to load x\n");
  await b.cx.advance(500);
  assert.ok(b.words().includes("Restart Herdr"));
  b.key("enter");
  assert.deepEqual([host.runs, host.closed], [[], []], "an Enter meant for Hide doesn't restart Herdr");
  await b.press("update-restart");
  assert.deepEqual(host.runs, [["app.restart", undefined]]);

  const c = await open();
  c.key("escape");
  assert.deepEqual(host.closed, ["ov1"]);
});

test("kit-update: when the buttons change the keys come back to the dialog", async () => {
  const { view, press } = await open();
  view.handle.focused = false; // Tab went to Update, which is about to go
  await press("update-update");
  assert.equal(view.handle.focused, true);
});

const SCENES = [{ key: "a", walls: { dark: "backgrounds/a.jpg", light: "backgrounds/a-day.jpg" } }];
const pics = (root) => walk(root).flatMap((e) => e.calls.filter(([k]) => k === "image_path").map(([, p]) => p));

test("kit-update: the header is the shown scene's picture in the look on screen, or plain without one", async () => {
  const { render } = await open({ shared: { "kit.scenes": SCENES, "kit.scene": "a" } });
  assert.deepEqual(pics(render()), ["backgrounds/a.jpg"]);
  host.themeJson = JSON.stringify({ ...THEME, background: "#fafafa" });
  assert.deepEqual(pics(render()), ["backgrounds/a-day.jpg"]);
  host.shared["kit.scene"] = "gone";
  assert.deepEqual(pics(render()), []);
  host.shared["kit.scenes"] = null;
  assert.deepEqual(pics(render()), []);
});

test("kit-update: share mode hides the checkout's path, in a reason too", async () => {
  const { words } = await open({ show: "root=/home/test/kit\nrefuse=The checkout at /home/test/kit is gone.\n", shared: { "kit.share": true } });
  assert.ok(words().includes("folder hidden"));
  assert.ok(!words().some((w) => w.includes("kit is gone") || w.includes("~/kit")), words().join(" | "));
});

test("kit-update: share mode hides a path written for a shell too, and ~ keeps such a command right", async () => {
  const props = { state: st("failed", "reason=Run this: bash /home/test/my\\ kit\\'s/scripts/update.sh run\n"), show: READY.replace("/home/test/kit", "/home/test/my kit's") };
  assert.ok((await open(props)).words().includes("Run this: bash ~/my\\ kit\\'s/scripts/update.sh run"));
  const w = (await open({ ...props, shared: { "kit.share": true } })).words();
  assert.ok(w.includes("Run this: bash folder hidden/scripts/update.sh run"), w.join(" | "));
});

test("kit-update: nothing runs while Herdr is checking", async () => {
  const waits = host.commandWaits ?? 0;
  const { cx, key } = await open({ checking: true });
  await cx.advance(20_000);
  key("enter");
  assert.deepEqual([host.execs, host.runs, host.sets], [[], [], []]);
  assert.equal(host.commandWaits ?? 0, waits, "no command loop");
});

test("kit-update: closed by Herdr, it stops watching", async () => {
  const { cx, view } = await open({ state: st("install") });
  const n = host.execs.length;
  await view.close();
  await cx.advance(20_000);
  assert.equal(host.execs.length, n);
});
