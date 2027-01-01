// kit-update's main.js under a stubbed Herdr: what it runs and when, what each button does, and the picture.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: KitUpdate } = await import("../herdr/mods/kit-update/main.js");
const { DEPART_MS, OUT_MS, REST, lookAt } = await import("../herdr/mods/kit-update/motion.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const SHA = "a".repeat(40);
const SH = "/kit dir/scripts/update.sh";
const STATE = "/home/test/.config/herdr-kit/update-state";
const LOG = "/home/test/.config/herdr-kit/logs/update.log";
const LONG = "A change that takes far more than one line of the dialog to say, " + "and goes on ".repeat(20) + "to the end.";
const READY = `root=/home/test/kit\nfrom=v0.1.59\nto=v0.1.60\ntarget=${SHA}\ntotal=3\ngroup=v0.1.60\nchange=An update button (#80)\nchange=${LONG}\ngroup=Your kit's own changes\nchange=Plain\n`;
const NONE = "root=/home/test/kit\nnone=1\n";
const st = (step, extra = "") => `step=${step}\ntarget=${SHA}\nfrom=v0.1.59\nto=v0.1.60\ntotal=3\nlog=${LOG}\ngroup=v0.1.60\nchange=An update button (#80)\nchange=${LONG}\n${extra}`;
const THEME = { background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", accent: "#b9a0f0", raised: "#181818" };
const out = (stdout, code = 0, stderr = "") => ({ code, stdout, stderr });
const env = (...args) => ["env", ["HERDR_APP_HOME=/app", "bash", SH, ...args]];

/**
 * Ends the dialog's work when it closes, as Herdr does: its tasks and timers never go on, whoever owns them, and no
 * answer reaches them. An exec that has begun runs to its end.
 */
function endOnClose(cx) {
  const closed = () => host.closed.length > 0;
  const never = new Promise(() => {});
  const { spawn } = cx;
  const { after, every } = cx.timer;
  cx.spawn = (fn, opts) => spawn((tcx) => (closed() ? never : fn(tcx)), opts);
  const timer = (arm) => (ms, fn, opts) => arm(ms, (tcx) => { if (!closed()) fn(tcx); }, opts);
  cx.timer = { after: timer(after), every: timer(every) };
  const { exec } = host;
  host.exec = async (...a) => { try { return await exec(...a); } finally { if (closed()) await never; } };
  host.holdRead = () => (closed() ? never : null);
}

/**
 * Opens the dialog over a fake update.sh: `show` is its answer, `apply()` plays an apply, and state prints the
 * state file, after `asked()`. The Mac asks for Reduce motion unless `reduce` says otherwise, so an update's end
 * shows at once: the trip, which holds it back, has its own tests at the end.
 */
async function open({ show = READY, state = null, apply = () => { host.files[STATE] = st("download"); return out(""); }, asked = () => {}, props = { root: "/home/test/kit", script: SH }, checking = false, shared = {}, reduce = () => out("1\n") } = {}) {
  resetHost();
  host.checking = checking;
  host.themeJson = JSON.stringify(THEME);
  host.props = { overlay: "ov1", ...props };
  Object.assign(host.shared, shared);
  if (state) host.files[STATE] = state;
  const sh = { show, apply };
  host.exec = async (cmd, args) => {
    if (cmd === "sh") return reduce(); // the Mac's Reduce motion setting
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
  endOnClose(cx);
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
/** What it ran of the kit's scripts: not its one look at the Mac's Reduce motion. */
const scripts = () => host.execs.filter(([c]) => c !== "sh");
const ran = (mode) => host.execs.filter(([, a]) => a[3] === mode);

test("kit-update: it asks show and state once at start, and lists the changes", async () => {
  const { words } = await open();
  assert.equal(host.execs.length, 3);
  assert.deepEqual(scripts().map(([c, a]) => [c, a]).sort((a, b) => a[1][3].localeCompare(b[1][3])), [env("show"), env("state")]);
  const w = words();
  for (const t of ["A newer version is ready", "v0.1.59", "→", "v0.1.60", "An update button", "#80", LONG, "Your kit's own changes", "Plain", "~/kit", "Not now", "Update"]) assert.ok(w.includes(t), t);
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
  for (const t of ["You're up to date", "v0.1.59", "v0.1.60", "Installed", "An update button", LONG, "Done", "Show the log"]) assert.ok(w.includes(t), t);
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

test("kit-update: busy with nothing running says so, after one apply: update.sh has done the waiting", async () => {
  const { cx, press, words } = await open({ apply: () => out("busy\n") });
  await press("update-update");
  assert.ok(words().includes("Another update is running, or waiting in a terminal tab."));
  await cx.advance(5_000);
  assert.equal(ran("apply").length, 1);
});

test("kit-update: busy with an update that has just ended shows it done, if it was for the same version", async () => {
  for (const [text, title] of [[st("done"), "You're up to date"], [st("done").replace(SHA, "b".repeat(40)), "The update didn't finish"], [st("failed"), "The update didn't finish"]]) {
    const { sh, press, words } = await open({ apply: () => { host.files[STATE] = text; return out("busy\n"); } });
    sh.show = NONE;
    await press("update-update");
    assert.ok(words().includes(title), words().join(" | "));
    assert.equal(words().includes("Another update is running, or waiting in a terminal tab."), title !== "You're up to date");
  }
});

test("kit-update: busy with an old done state for the version show still offers is another update, not up to date", async () => {
  // A done left by an earlier install of this version (since put back by hand), while a terminal's update.sh run waits at its prompt.
  const { press, words } = await open({ state: st("done"), apply: () => out("busy\n") });
  assert.ok(words().includes("A newer version is ready"));
  await press("update-update");
  assert.equal(words().includes("You're up to date"), false, words().join(" | "));
  assert.ok(words().includes("Another update is running, or waiting in a terminal tab."), words().join(" | "));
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

test("kit-update: Try again applies the same version if it is still the latest, in one exec", async () => {
  const { press, words } = await open({ state: st("failed", "reason=Update failed: install.\n") });
  assert.ok(words().includes("Update failed: install."));
  const n = host.execs.length;
  await press("update-again");
  assert.deepEqual(host.execs.slice(n), [env("apply", SHA, "latest")]);
  assert.ok(words().includes("Updating"));
});

test("kit-update: Try again never installs a version nobody has seen: a newer one is shown and waits for Update", async () => {
  const next = "c".repeat(40);
  const { sh, press, words } = await open({ state: st("failed", "reason=Update failed: install.\n"), apply: () => out("changed\n") });
  sh.show = READY.replace(SHA, next).replace("v0.1.60", "v0.1.61");
  await press("update-again");
  assert.deepEqual(ran("apply"), [env("apply", SHA, "latest")]);
  assert.equal(ran("show").length, 2);
  for (const w of ["A newer version is ready", "v0.1.61", "Update"]) assert.ok(words().includes(w), w);
  await press("update-update");
  assert.deepEqual(ran("apply").slice(1), [env("apply", next)]);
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

// Closing ends all that the dialog has yet to do, so the press itself must have begun the whole update.
test("kit-update: closed right after Update or Try again, it has begun its one exec, and nothing follows", async () => {
  for (const [id, state, args] of [["update-update", null, ["apply", SHA]], ["update-again", st("failed"), ["apply", SHA, "latest"]]]) {
    for (const answer of ["", "busy\n", "changed\n"]) {
      const { cx, render, key, flush } = await open({ state, apply: () => out(answer) });
      const n = host.execs.length;
      call(byId(render(), id), "on_click")[1]({}, cx);
      key("escape");
      assert.deepEqual(host.closed, ["ov1"]);
      await flush();
      await cx.advance(20_000);
      assert.deepEqual(host.execs.slice(n), [env(...args)], `${id}, ${JSON.stringify(answer)}`);
    }
  }
});

test("kit-update: a copy that starts as an install finishes doesn't offer what was just installed", async () => {
  let recorded = false;
  const { words } = await open({ state: st("install"), show: () => out(recorded ? NONE : READY), asked: () => { recorded = true; host.files[STATE] = st("done"); } });
  assert.ok(words().includes("You're up to date"), words().join(" | "));
});

test("kit-update: Try again with nothing left to apply shows what show says", async () => {
  for (const [show, title] of [[NONE, "You're up to date"], ["root=/k\nrefuse=Not on main.\n", "Can't update yet"]]) {
    const { sh, press, words } = await open({ state: st("failed"), apply: () => out("changed\n") });
    sh.show = show;
    await press("update-again");
    assert.ok(words().includes(title), title);
    assert.equal(ran("apply").length, 1);
  }
});

test("kit-update: a show that can't run is a reason, not a blank dialog", async () => {
  for (const show of [() => { throw new Error("no"); }, () => out("", 127), "what\n"]) {
    const { words } = await open({ show });
    assert.ok(words().includes("Can't update yet"));
    assert.ok(words().includes("The checkout could not be read."));
  }
  const none = await open({ props: {} });
  assert.deepEqual(scripts(), []);
  assert.ok(none.words().includes("Can't update yet"));
});

// The check key: herdr-signals runs a fresh check and publishes kit.updateCheck; the dialog says
// Checking… until that answer for its own ask is in, and only then reads show.
const ASKED = 5_000;
const CHECK_PROPS = { root: "/home/test/kit", script: SH, check: ASKED };
test("kit-update: a check says Checking… until herdr-signals answers, then up to date with the version", async () => {
  const { words, cx, key } = await open({ show: NONE + "current=v0.1.74\n", props: CHECK_PROPS, shared: { "kit.updateCheck": { asked: ASKED - 1, state: "done", offline: false, problem: null } } });
  assert.ok(words().includes("Checking for updates…"), words().join(" | "));
  assert.equal(ran("show").length, 0, "show waits for the fresh fetch");
  key("enter");
  assert.equal(host.closed.length, 0, "Enter presses nothing while checking");
  host.shared["kit.updateCheck"] = { asked: ASKED, state: "done", offline: false, problem: null };
  await cx.advance(1_000);
  assert.ok(words().includes("You're up to date (v0.1.74)"), words().join(" | "));
  assert.equal(ran("show").length, 1);
});

test("kit-update: a check that couldn't fetch says so; one with no record says why; one that never answers gives up", async () => {
  const off = await open({ show: NONE + "current=v0.1.74\n", props: CHECK_PROPS });
  host.shared["kit.updateCheck"] = { asked: ASKED, state: "done", offline: true, problem: null };
  await off.cx.advance(1_000);
  assert.ok(off.words().includes("Couldn't check for updates"), off.words().join(" | "));

  const none = await open({ props: { check: ASKED } });
  host.shared["kit.updateCheck"] = { asked: ASKED, state: "done", offline: false, problem: "No install record yet. Run ./install.sh in the checkout first." };
  await none.cx.advance(1_000);
  assert.ok(none.words().includes("No install record yet. Run ./install.sh in the checkout first."), none.words().join(" | "));
  assert.deepEqual(scripts(), [], "nothing to run without a record");

  const hung = await open({ show: NONE, props: CHECK_PROPS });
  await hung.cx.advance(120_000);
  assert.ok(hung.words().includes("Couldn't check for updates"), hung.words().join(" | "));
});

// A press that lands on a hung run is answered by the next one, about 130 s later.
test("kit-update: a late answer to this dialog's own check replaces the one that said it hadn't answered", async () => {
  const { words, cx } = await open({ show: NONE + "current=v0.1.75\n", props: CHECK_PROPS, shared: { "kit.updateCheck": { asked: ASKED, state: "checking" } } });
  await cx.advance(95_000);
  assert.ok(words().includes("Couldn't check for updates"), words().join(" | "));
  assert.ok(words().some((w) => /hasn't answered yet/.test(w)), "it doesn't call the check dead while one can still answer");
  host.shared["kit.updateCheck"] = { asked: ASKED + 1, state: "done", offline: false, problem: null };
  await cx.advance(5_000);
  assert.ok(words().includes("Couldn't check for updates"), "another ask's answer isn't this one's");
  host.shared["kit.updateCheck"] = { asked: ASKED, state: "done", offline: false, problem: null };
  await cx.advance(1_000);
  assert.ok(words().includes("You're up to date (v0.1.75)"), words().join(" | "));
  const n = ran("show").length;
  await cx.advance(10_000);
  assert.equal(ran("show").length, n, "nothing is watched once it has answered");
});

test("kit-update: after a late answer, the update it found can be installed", async () => {
  const { words, cx, press, sh } = await open({ show: NONE, props: CHECK_PROPS });
  await cx.advance(95_000);
  sh.show = READY;
  host.shared["kit.updateCheck"] = { asked: ASKED, state: "done", offline: false, problem: null };
  await cx.advance(1_000);
  assert.ok(words().includes("A newer version is ready"), words().join(" | "));
  await press("update-update");
  assert.deepEqual(ran("apply"), [env("apply", SHA)]);
});

test("kit-update: closing the dialog ends the wait for a late answer", async () => {
  const { cx, key } = await open({ show: NONE, props: CHECK_PROPS });
  await cx.advance(95_000);
  key("escape");
  const n = host.execs.length;
  host.shared["kit.updateCheck"] = { asked: ASKED, state: "done", offline: false, problem: null };
  await cx.advance(5_000);
  assert.equal(host.execs.length, n);
});

const RESTART = { show: NONE, state: st("done", "restart=restart Herdr to load x\n") };
const ASKED_FOR = [["herdr-signals.restart", undefined]];

test("kit-update: Restart Herdr asks the kit's one restart command, which closes the dialog; Esc before that calls it off", async () => {
  const d = await open(RESTART);
  await d.press("update-restart");
  assert.deepEqual([host.runs, host.closed], [ASKED_FOR, []]);
  assert.deepEqual(host.shared["kit.restartWant"], { at: host.now, overlay: "ov1" });
  d.key("escape");
  assert.deepEqual(host.closed, ["ov1"]);
  assert.equal(host.shared["kit.restartWant"], null);
});

test("kit-update: a restart nothing answered can be pressed again", async () => {
  const d = await open(RESTART);
  await d.press("update-restart");
  await d.press("update-restart");
  assert.deepEqual(host.runs, ASKED_FOR);
  await d.cx.advance(8_000);
  assert.equal(host.shared["kit.restartWant"], null, "a late answer starts nothing");
  await d.press("update-restart");
  assert.deepEqual(host.runs, [...ASKED_FOR, ...ASKED_FOR]);
});

test("kit-update: opened by a notice it asks first, says what happens to the agents, and runs none of the kit's scripts", async () => {
  const ask = () => open({ props: { ask: true } });
  const a = await ask();
  assert.deepEqual(scripts(), []);
  for (const t of ["Restart Herdr?", "↻", "The new parts load then. Your agents keep running.", "Later", "Restart Herdr"]) assert.ok(a.words().includes(t), t);
  a.key("enter");
  assert.deepEqual(host.runs, [], "an Enter typed as it opened isn't for it");
  await a.press("update-close");
  assert.deepEqual([host.runs, host.closed], [[], ["ov1"]]);
  const b = await ask();
  await b.cx.advance(600);
  b.key("enter");
  assert.deepEqual(host.runs, ASKED_FOR);
  const c = await ask();
  await c.cx.advance(20_000);
  assert.deepEqual(scripts(), []);
  c.key("escape");
  assert.deepEqual([host.runs, host.closed], [[], ["ov1"]]);
});

// Installing reloads every mod, so a new copy of the dialog starts in the middle of the update.
const NEVER = () => new Promise(() => {});
const half = async (o = {}) => {
  const old = await open({ state: st("download"), ...o });
  host.files[STATE] = st("install");
  await old.cx.advance(500);
  return JSON.parse(JSON.stringify(host.shared));
};
const HEADER = ["Updating", "v0.1.59", "→", "v0.1.60", "Downloaded", "3 changes", "Installing", "Your agents keep running", "Ready", LONG];

test("kit-update: a copy started by a reload mid-update draws the update from its first draw", async () => {
  for (const props of [undefined, CHECK_PROPS]) {
    const shared = await half(props ? { props } : {});
    const d = await open({ shared, state: st("install"), show: NEVER, asked: () => { throw new Error("no answer"); }, ...(props ? { props } : {}) });
    const w = d.words();
    for (const t of HEADER) assert.ok(w.includes(t), t);
    assert.ok(!w.includes("Looking for changes"));
    const title = walk(d.render()).find((e) => e.calls.some(([k, c]) => k === "child" && c === "Updating"));
    assert.equal(call(title, "text_size")[1], 13);
  }
});

test("kit-update: that copy follows the update to its end, or finds it over, without another word in between", async () => {
  const shared = await half();
  const d = await open({ shared, state: st("install"), show: NONE });
  assert.ok(d.words().includes("Installing"));
  host.files[STATE] = st("done");
  await d.cx.advance(500);
  assert.ok(d.words().includes("You're up to date"));
  assert.equal(host.shared["kit.updateNow"], null, "nothing is left for another copy");

  let answer;
  const late = await open({ shared, state: st("done"), show: () => new Promise((r) => { answer = r; }) });
  assert.ok(late.words().includes("Updating"), "until show has answered too");
  answer(out(NONE));
  await late.flush();
  assert.ok(late.words().includes("You're up to date"));
});

test("kit-update: only the same dialog's update is taken up, and closing it leaves none", async () => {
  const shared = await half();
  shared["kit.updateNow"].overlay = "ov0";
  const d = await open({ shared, show: NEVER });
  assert.ok(d.words().includes("Looking for changes"));
  await half();
  const e = await open({ state: st("install") });
  assert.ok(host.shared["kit.updateNow"]);
  await e.press("update-close");
  assert.equal(host.shared["kit.updateNow"], null);
});

test("kit-update: Restart Herdr restarts it; Later and Esc only close", async () => {
  const done = { show: NONE, state: st("done", "restart=restart Herdr to load x\n") };
  const a = await open(done);
  const again = call(byId(a.render(), "update-restart"), "on_click")[1];
  await a.press("update-restart");
  again({}, a.cx); // a second click before the dialog has gone
  assert.deepEqual(host.runs, [["herdr-signals.restart", undefined]]);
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

test("kit-update: Show the log has room inside its focus ring on every side", async () => {
  const { render } = await open({ state: st("failed") });
  const el = byId(render(), "update-log");
  const pad = (k) => call(el, k)?.[1] ?? 0;
  assert.ok(pad("px") >= 6, "side padding: " + pad("px"));
  assert.ok(pad("py") >= 4, "top and bottom padding: " + pad("py"));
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
  assert.deepEqual(host.runs, [["herdr-signals.restart", undefined]]);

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

test("kit-update: every change is drawn whole: its text wraps, and the list scrolls inside the dialog", async () => {
  for (const o of [{}, { show: NONE, state: st("done") }]) {
    const { render } = await open(o);
    const el = walk(render()).find((e) => e.calls.some(([k, c]) => k === "child" && c === LONG));
    assert.ok(el, "the whole text");
    assert.equal(Boolean(call(el, "truncate") ?? call(el, "line_clamp")), false, "not cut to a line");
    const body = byId(render(), "update-body");
    for (const k of ["overflow_y_scrollbar", "track_scroll", "min_h"]) assert.ok(call(body, k), k);
  }
});

test("kit-update: the done list is there again in a new copy, after a reload or a reopen", async () => {
  const { words } = await open({ show: NONE + `commit=${SHA}\n`, state: st("done") });
  for (const t of ["You're up to date", "v0.1.60", "An update button", LONG]) assert.ok(words().includes(t), t);
});

test("kit-update: arrow, page, home and end keys scroll the list, with Tab on a button too, and press nothing", async () => {
  const { view, key } = await open();
  const sc = view.scroll;
  sc.size = 600;
  sc.scrolled.length = 0;
  key("end");
  key("home");
  view.handle.is_focused = () => false;
  key("down");
  assert.deepEqual(sc.scrolled.slice(0, 2), [4, 0]);
  assert.equal(sc.scrolled.length, 3);
  assert.equal(ran("apply").length, 0);
  key("escape");
  await view.close();
  assert.equal(sc.released, true);
  key("down"); // after the handle is gone
});

test("kit-update: a newer version out since is offered from the done screen, and shown before it can be installed", async () => {
  const next = "c".repeat(40);
  const { cx, sh, press, words } = await open({ state: st("install") });
  sh.show = READY.replace(SHA, next).replace("to=v0.1.60", "to=v0.1.61");
  host.files[STATE] = st("done");
  await cx.advance(500);
  assert.ok(words().includes("Update installed"), words().join(" | "));
  assert.equal(words().some((w) => w.includes("up to date")), false);
  await press("update-next");
  assert.ok(words().includes("A newer version is ready"));
  assert.equal(ran("apply").length, 0);
  await press("update-update");
  assert.deepEqual(ran("apply"), [env("apply", next)]);
});

// The header's trip (motion.js): a Mac that lets things move.
const GO = { shared: { "kit.scenes": SCENES, "kit.scene": "a" }, reduce: () => out("", 1) };
const KEPT = "kit.updateTrip";
const px = (el) => Object.fromEntries(["left", "top", "width", "height"].map((k) => [k, call(el, { left: "left", top: "top", width: "w", height: "h" }[k])?.[1]]));
const frame = (root) => px(byId(root, "update-scene"));
const moves = (el) => el.calls.filter(([k]) => k === "transition").map(([, side, policy]) => [side, policy]);
const clear = (root, id) => call(byId(root, id), "opacity")[1];
const dark = (o) => clear(o.render(), "update-dark");
/** How many stars are drawn. */
const flying = (o) => walk(byId(o.render(), "update-stars")).flatMap((e) => e.calls.filter(([k]) => k === "add_polygon")).length;
const copy = (v) => JSON.parse(JSON.stringify(v));
const ended = (text) => () => { host.files[STATE] = text; };

test("kit-update: the scene rushes past on Update, and the tunnel runs for as long as the update does", async () => {
  const o = await open(GO);
  assert.deepEqual(frame(o.render()), REST);
  assert.deepEqual([dark(o), flying(o)], [0, 0]);
  await o.press("update-update");
  await o.cx.advance(DEPART_MS * 0.7);
  assert.ok(frame(o.render()).width > 1.4 * REST.width);
  assert.ok(dark(o) < 0.7 && flying(o) > 0);
  await o.cx.advance(DEPART_MS);
  for (let s = 0; s < 90; s++) {
    await o.cx.advance(1_000);
    assert.equal(dark(o), 1, `${s} s`);
    assert.ok(flying(o) >= 50, `${s} s`);
  }
});

test("kit-update: a trip is drawn every frame, only while it runs", async () => {
  const o = await open(GO);
  await o.cx.advance(5_000);
  const before = o.cx.notifies;
  await o.cx.advance(20_000);
  assert.equal(o.cx.notifies, before, "nothing is drawn while the offer shows");
  await o.press("update-update");
  await o.cx.advance(1_000);
  let n = o.cx.notifies;
  await o.cx.advance(1_000);
  assert.ok(o.cx.notifies - n >= 60, `${o.cx.notifies - n} in a second: one for each of a screen's frames`);
  host.window = { visible: false };
  n = o.cx.notifies;
  await o.cx.advance(5_000);
  assert.ok(o.cx.notifies - n <= 1, "none while the window can't be seen");
  host.window = null;
  ended(st("done"))();
  await o.cx.advance(5_000);
  const after = o.cx.notifies;
  await o.cx.advance(60_000);
  assert.equal(o.cx.notifies, after);
  assert.equal(host.shared[KEPT], null);
  assert.equal(o.view.beat, null);
});

test("kit-update: one timer draws the trip, however often the dialog redraws, and it goes with the dialog", async () => {
  const o = await open(GO);
  await o.press("update-update");
  await o.cx.advance(1_000);
  const { beat } = o.view;
  assert.ok(beat);
  for (let i = 0; i < 5; i++) o.view.redraw(o.cx);
  assert.equal(o.view.beat, beat);
  await o.view.close();
  const n = o.cx.notifies;
  await o.cx.advance(5_000);
  assert.equal(o.cx.notifies, n);
});

test("kit-update: a very quick update still shows the whole trip, and only then says it is done", async () => {
  const o = await open({ ...GO, apply: () => { host.files[STATE] = st("done"); return out(""); } });
  o.sh.show = NONE;
  await o.press("update-update");
  assert.ok(o.words().includes("Updating"));
  await o.cx.advance(OUT_MS - 100);
  assert.ok(o.words().includes("Updating"));
  assert.equal(dark(o), 1);
  await o.cx.advance(200);
  assert.ok(o.words().includes("You're up to date"), o.words().join(" | "));
  await o.cx.advance(300);
  assert.equal(dark(o), 0);
});

test("kit-update: it lands on the same scene in the look on screen, bounces once, and the new version hops once", async () => {
  const o = await open(GO);
  await o.press("update-update");
  await o.cx.advance(4_000);
  host.themeJson = JSON.stringify({ ...THEME, background: "#fafafa" });
  o.sh.show = NONE;
  ended(st("done"))();
  const widths = [];
  const hops = [];
  for (let i = 0; i < 150; i++) {
    await o.cx.advance(10);
    const root = o.render();
    if (clear(root, "update-dark") === 1) continue;
    widths.push(frame(root).width);
    hops.push(call(byId(root, "update-to"), "top")[1]);
  }
  /** Which ways it goes, in turn. */
  const ways = (of) => of.slice(1).map((v, i) => Math.sign(v - of[i])).filter((v, i, all) => v && v !== all.slice(0, i).findLast(Boolean));
  assert.deepEqual([ways(widths), ways(hops)], [[-1, 1, -1], [-1, 1]]);
  assert.equal(hops.at(-1), 0);
  assert.deepEqual(frame(o.render()), REST);
  assert.ok(pics(o.render()).includes("backgrounds/a-day.jpg"));
});

test("kit-update: an update that failed or died leaves the tunnel quietly", async () => {
  for (const how of ["failed", "died"]) {
    let dead = false;
    const o = await open({ ...GO, asked: () => { if (dead) ended(st("failed"))(); } });
    await o.press("update-update");
    await o.cx.advance(3_000);
    if (how === "died") dead = true; else ended(st("failed"))();
    let flash = 0;
    const seen = new Set();
    for (let i = 0; i < 1_200; i++) {
      await o.cx.advance(10);
      const root = o.render();
      flash = Math.max(flash, clear(root, "update-flash"));
      if (clear(root, "update-dark") === 0) seen.add(frame(root).width);
    }
    assert.ok(o.words().includes("The update didn't finish"), how);
    assert.equal(flash, 0, how);
    assert.deepEqual([...seen], [REST.width], `${how}: no bounce`);
  }
});

test("kit-update: Try again is a trip from the scene again", async () => {
  const o = await open({ ...GO, state: st("failed") });
  await o.press("update-again");
  assert.ok(frame(o.render()).width < 1.1 * REST.width);
  await o.cx.advance(DEPART_MS * 0.7);
  assert.ok(frame(o.render()).width > 1.4 * REST.width);
});

test("kit-update: the copy a reload starts is in the tunnel from its first draw, and lands from there", async () => {
  const old = await open(GO);
  await old.press("update-update");
  ended(st("install"))();
  await old.cx.advance(5_000);
  const kept = copy(host.shared);
  const o = await open({ ...GO, shared: kept, state: st("install"), show: NEVER, asked: () => { throw new Error("no answer"); }, reduce: NEVER });
  assert.equal(dark(o), 1);
  assert.equal(clear(o.render(), "update-flash"), 0);
  assert.ok(o.words().includes("Installing"));
  assert.ok(flying(o) >= 50);
  const n = o.cx.notifies;
  await o.cx.advance(100);
  assert.ok(o.cx.notifies - n >= 6, "and flies on");
  o.sh.show = NONE;
  ended(st("done"))();
  await o.cx.advance(700);
  assert.ok(o.words().includes("You're up to date"));
  assert.equal(dark(o), 0);
});

test("kit-update: a copy that takes up a trip but finds no update running lets it fade", async () => {
  const trip = { at: 995_000, end: null };
  for (const state of [null, st("done"), st("failed")]) {
    const o = await open({ ...GO, shared: { ...GO.shared, [KEPT]: { overlay: "ov1", trip } }, state });
    await o.cx.advance(1_000);
    assert.deepEqual([dark(o), flying(o), host.shared[KEPT]], [0, 0, null]);
    const n = o.cx.notifies;
    await o.cx.advance(20_000);
    assert.equal(o.cx.notifies, n);
  }
});

test("kit-update: another dialog's trip isn't taken up", async () => {
  const o = await open({ ...GO, shared: { ...GO.shared, [KEPT]: { overlay: "ov0", trip: { at: 990_000, end: null } } } });
  assert.deepEqual([dark(o), flying(o)], [0, 0]);
});

test("kit-update: hidden and opened again mid-update, it is in the tunnel; closing leaves nothing behind", async () => {
  const a = await open(GO);
  await a.press("update-update");
  await a.press("update-close");
  assert.equal(host.shared[KEPT], null);
  const n = a.cx.notifies;
  await a.cx.advance(10_000);
  assert.equal(a.cx.notifies, n);
  const b = await open({ ...GO, state: st("install"), props: { overlay: "ov2", root: "/home/test/kit", script: SH } });
  assert.equal(dark(b), 1, "not the scene rushing past again");
  assert.ok(flying(b) >= 50);
});

test("kit-update: nothing moves under Reduce motion, or before the Mac has answered", async () => {
  for (const reduce of [() => out("1\n"), () => out("0\n1\n"), NEVER]) {
    const o = await open({ ...GO, reduce });
    await o.press("update-update");
    await o.cx.advance(3_000);
    const els = walk(o.render());
    assert.deepEqual(els.filter((e) => ["transition", "spin", "loop"].some((k) => call(e, k))), []);
    assert.deepEqual(frame(o.render()), REST);
    assert.equal(byId(o.render(), "update-dark"), undefined);
    assert.equal(host.shared[KEPT], undefined);
    o.sh.show = NONE;
    ended(st("done"))();
    await o.cx.advance(500);
    assert.ok(o.words().includes("You're up to date"), "and nothing is held back");
  }
});

test("kit-update: a finished step's ✓ comes up and its line fills; the last ✓ comes with the landing", async () => {
  const o = await open(GO);
  await o.press("update-update");
  const tick = (id) => clear(o.render(), `update-tick-${id}`);
  const line = (id) => call(byId(o.render(), `update-line-${id}`), "h")[1];
  assert.deepEqual([tick("run-0"), line("run-0")], [0, 0]);
  assert.ok(!o.words().includes("✓"));
  ended(st("install"))();
  await o.cx.advance(2_000);
  assert.deepEqual([tick("run-0"), line("run-0"), tick("run-1"), line("run-1")], [1, 36, 0, 0]);
  assert.ok(moves(byId(o.render(), "update-line-run-0")).some(([side]) => side === "height"));
  o.sh.show = NONE;
  ended(st("done"))();
  const seen = [];
  for (let i = 0; i < 100; i++) {
    await o.cx.advance(10);
    if (byId(o.render(), "update-tick-end-0") && seen.at(-1) !== tick("end-0")) seen.push(tick("end-0"));
  }
  assert.deepEqual(seen, [0, 1]);
});

test("kit-update: a rehearsal plays the whole trip, says so, and touches nothing", async () => {
  const o = await open({ ...GO, props: { rehearse: true } });
  const sets = host.sets.length;
  const seen = [];
  const titles = new Set();
  for (let i = 0; i < 1_000; i++) {
    const look = lookAt(o.view.trip, host.now).phase;
    if (seen.at(-1) !== look) seen.push(look);
    titles.add(o.words()[0]);
    await o.cx.advance(10);
  }
  assert.deepEqual(seen, ["rest", "depart", "tunnel", "land", "rest"]);
  assert.equal(o.view.beat, null);
  assert.deepEqual([...titles], ["Rehearsal"]);
  for (const w of ["Landed", "Nothing was installed", "Nothing is installed", "Play again"]) assert.ok(o.words().includes(w), w);
  assert.deepEqual([scripts(), host.writes, host.runs, host.sets.length], [[], [], [], sets]);
  await o.press("update-again");
  await o.cx.advance(700);
  assert.equal(lookAt(o.view.trip, host.now).phase, "depart");
  o.key("escape");
  const n = o.cx.notifies;
  await o.cx.advance(10_000);
  assert.equal(o.cx.notifies, n);
  assert.deepEqual([scripts(), host.sets.length], [[], sets]);
});

test("kit-update: a rehearsal under Reduce motion says why nothing moves", async () => {
  const o = await open({ props: { rehearse: true } });
  await o.cx.advance(10_000);
  assert.ok(o.words().includes("Reduce motion is on, so nothing moves"));
  assert.ok(o.words().includes("Landed"));
});

test("kit-update: the dialog that asks for a restart has no trip in it", async () => {
  const o = await open({ ...GO, props: { ask: true } });
  assert.equal(byId(o.render(), "update-dark"), undefined);
});
