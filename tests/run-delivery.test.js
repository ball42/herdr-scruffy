// A press on a Run card never looks like nothing happened, and a result that
// didn't reach its agent says so, with the text to copy. hc is a stub and every
// folder is a throwaway one.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const look = await import("../herdr/mods/kit-rail/look.js");
const { LAUNCH_KEEP, PANE_GONE, RUN_NOTE, REMOTE_START_FOR, RUN_START_FOR, SEND_FOR, AGAIN_ARMED_FOR, launchSet, launchStatus, runArgv, runCard, undelivered } = look;
const { readRunState } = await import("../herdr/mods/herdr-signals/model.js");
const L = await import("../herdr/mods/herdr-signals/launch.js");
const { REMOTE_HOLD_MS } = await import("../herdr/mods/herdr-signals/remote.js");
const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { default: Pane } = await import("../herdr/mods/kit-pane/main.js");
const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");

const HAS_ZSH = spawnSync("zsh", ["-c", "true"]).status === 0;
const zsh = { skip: !HAS_ZSH };
const realNow = Date.now;
const realLog = console.log;
Date.now = () => host.now;
const homes = [];
process.on("exit", () => { Date.now = realNow; console.log = realLog; for (const h of homes) rmSync(h, { recursive: true, force: true }); });

// --- the runner, under a real zsh ---

/** Runs the script once with `hc` as its hc (null: none on PATH). {sent, states, ran, home}: what hc was given, the state files, how often the command ran. */
function runWith(hc, { steps = [{ id: "k1", label: "build", command: "echo x >> ran" }], env = {} } = {}) {
  const home = mkdtempSync(join(tmpdir(), "kit-deliver-"));
  homes.push(home);
  mkdirSync(join(home, "bin"));
  if (hc !== null) writeFileSync(join(home, "bin", "hc"), `#!/bin/sh\nprintf '%s\\n' "$3" >> "$HOME/sent"\n${hc}\n`, { mode: 0o755 });
  const r = spawnSync("/bin/zsh", ["-fc", runArgv(steps, home, { claude: "t9" })[2]], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
    env: { HOME: home, PATH: `${join(home, "bin")}:/usr/bin:/bin`, HC_TERMINAL_ID: "t42", TMPDIR: home, ...env },
  });
  assert.equal(r.status, 0, r.stderr);
  const lines = (f) => (existsSync(join(home, f)) ? readFileSync(join(home, f), "utf8").trimEnd().split("\n") : []);
  const dir = join(home, ".config/herdr-kit/runstate");
  const states = Object.fromEntries(readdirSync(dir).map((f) => [f.replace(/^t9-|\.json$/g, ""), JSON.parse(readFileSync(join(dir, f), "utf8"))]));
  return { home, sent: lines("sent"), ran: lines("ran").length, states };
}

test("a delivered result leaves nothing to say", zsh, () => {
  const { sent, ran, states } = runWith("exit 0");
  assert.equal(ran, 1);
  assert.equal(sent.length, 1);
  assert.equal(states.k1.sent, "yes");
  const st = readRunState(states.k1);
  assert.deepEqual([st.exit, "note" in st], [0, false]);
  assert.ok(st.log);
});

test("a failed send keeps the exit code and log, and the message to copy; the command isn't run again", zsh, () => {
  for (const [why, hc, command, exit] of [["hc refuses", "exit 1", "echo x >> ran", 0], ["no hc", null, "echo x >> ran", 0], ["a failed command", "exit 1", "echo x >> ran\nfalse", 1]]) {
    const { sent, ran, states } = runWith(hc, { steps: [{ id: "k1", label: "build", command }] });
    assert.equal(ran, 1, why);
    assert.ok(sent.length <= 1, `${why}: one try`);
    const st = readRunState(states.k1);
    assert.deepEqual([st.state, st.exit], ["done", exit], why);
    assert.ok(st.log && existsSync(st.log), `${why}: the log is kept`);
    assert.deepEqual([st.note.sent, st.note.batch], ["no", 1], why);
    assert.equal(st.note.message, `${RUN_NOTE} finished: "build" exited ${exit}. Output: ${st.log}`, why);
    if (sent.length) assert.equal(st.note.message, sent[0], "what Copy gives is what was sent");
  }
});

test("the agent's pane closes while the command runs: the run ends once, with its result kept", zsh, () => {
  // The stub answers as hc does for a terminal that is gone, once the command has removed it.
  const { sent, ran, states } = runWith('[ -e "$HOME/gone" ] && exit 1; exit 0', { steps: [{ id: "k1", label: "long", command: "echo x >> ran\ntouch gone" }] });
  assert.equal(ran, 1);
  assert.equal(sent.length, 1);
  const st = readRunState(states.k1);
  assert.deepEqual([st.exit, st.note.sent], [0, "no"]);
});

test("Run all sends once and has one result, on each of its steps", zsh, () => {
  const steps = [1, 2, 3].map((n) => ({ id: `s${n}`, label: `s${n}`, command: n === 2 ? "echo x >> ran\nfalse" : "echo x >> ran", step: n, of: 3 }));
  const { sent, ran, states } = runWith("exit 1", { steps });
  assert.equal(ran, 2);
  assert.equal(sent.length, 1);
  const notes = ["s1", "s2", "s3"].map((k) => readRunState(states[k]).note);
  assert.deepEqual(notes, Array(3).fill({ sent: "no", message: sent[0], batch: 3 }));
  assert.deepEqual(["s1", "s2", "s3"].map((k) => [states[k].state, states[k].exit]), [["done", 0], ["done", 1], ["skipped", null]]);
});

test("a message of any characters survives the state file", zsh, () => {
  const label = 'say "hi" \\ back\\slash } ,"sent": $HOME `x` ▶ é\ttab';
  for (const env of [{}, { LC_ALL: "C" }, { LC_ALL: "en_US.UTF-8" }]) {
    const { sent, states } = runWith("exit 1", { steps: [{ id: "k1", label, command: "echo out" }], env });
    const st = readRunState(states.k1);
    assert.equal(st.note.message, sent[0].replace("\t", " "), JSON.stringify(env));
    assert.ok(st.log);
  }
});

test("a card that only opened something stays silent; one that failed to open says so", zsh, () => {
  const ok = runWith("exit 1", { steps: [{ id: "k1", label: "go", command: "cd ." }] });
  assert.deepEqual([ok.sent.length, readRunState(ok.states.k1).note], [0, undefined]);
  const bad = runWith("exit 1", { steps: [{ id: "k1", label: "go", command: "cd ./nowhere" }] });
  assert.equal(bad.sent.length, 1);
  assert.equal(readRunState(bad.states.k1).note.sent, "no");
});

test("the result is marked as on its way before the send, and a step started again since isn't touched", zsh, () => {
  const mid = runWith('cp "$HOME/.config/herdr-kit/runstate/t9-k1.json" "$HOME/mid"; exit 0');
  const st = readRunState(JSON.parse(readFileSync(join(mid.home, "mid"), "utf8")));
  assert.deepEqual([st.exit, st.note.sent], [0, "sending"]);
  assert.ok(st.log, "the log was in before the send");
  const again = runWith(`printf '{"state":"running","exit":null,"terminal":"t77","at":5}' > "$HOME/.config/herdr-kit/runstate/t9-k1.json"; exit 1`);
  assert.deepEqual(again.states.k1, { state: "running", exit: null, terminal: "t77", at: 5 });
});

// --- what a card says ---

const DONE = { state: "done", exit: 0, terminal: "t8", since: null, ended: 5_000, log: null };
const lostNote = (over = {}) => ({ sent: "no", message: `${RUN_NOTE} finished: "x" exited 0. No output.`, batch: 1, ...over });

test("undelivered: a failed send at once, one still on its way only when it has had its time", () => {
  assert.equal(undelivered(null), null);
  assert.equal(undelivered(DONE), null);
  assert.match(undelivered({ ...DONE, note: lostNote() }, 5_000).text, /^⚠ Result didn't reach the agent$/);
  const going = { ...DONE, note: lostNote({ sent: "sending" }) };
  assert.equal(undelivered(going, DONE.ended + SEND_FOR), null);
  assert.match(undelivered(going, DONE.ended + SEND_FOR + 1).text, /may not have arrived/);
  assert.equal(SEND_FOR, L.SEND_FOR, "both sides wait as long");
  assert.equal(RUN_START_FOR, L.LAUNCH_FOR, "a handed-over launch can't start once its button is back");
});

test("launchStatus: starting, then no sign of it, until the run's own state shows", () => {
  const r = { id: "k", label: "x", command: "ls", state: DONE };
  const set = launchSet({ old: { at: 0, was: "", n: 1 } }, "t1", [r], LAUNCH_KEEP);
  assert.deepEqual(Object.keys(set), ["t1:k"], "old presses go");
  const at = (ms, state = DONE) => launchStatus(set, "t1", { ...r, state }, LAUNCH_KEEP + ms);
  assert.deepEqual([at(0).text, at(0).held], ["starting…", true]);
  assert.equal(at(1, { ...DONE, log: "/l", note: lostNote() }).held, true, "the last run's late news isn't this run");
  assert.deepEqual([at(RUN_START_FOR).text, at(RUN_START_FOR).held], ["? no sign of it", false]);
  assert.equal(at(LAUNCH_KEEP), null);
  assert.equal(at(1, { ...DONE, terminal: "t9" }), null);
  assert.equal(at(1, { state: "running", exit: null, terminal: "t9", since: 1, ended: null }), null);
  assert.equal(launchStatus(null, "t1", r), null);
  const far = launchSet({}, "studio/t1", [r], 1000);
  assert.equal(launchStatus(far, "studio/t1", r, 1000 + RUN_START_FOR).held, true, "another machine gets longer");
  assert.equal(launchStatus(far, "studio/t1", r, 1000 + REMOTE_START_FOR).held, false);
});

// --- the rail and the pane header ---

const THEME = JSON.stringify({ colors: {}, foreground: "#fff", background: "#000", accent: "#8fbf6a", border: "#444", chrome: "#111", dim: "#888", muted: "#aaa", hover: "#333", raised: "#222", selected: "#555" });
const calls = (el, k) => el.calls.filter((c) => c[0] === k).map((c) => c[1]);
const last = (el, k) => calls(el, k).at(-1);
const kids = (el) => el.calls.flatMap(([k, a]) => (k === "child" ? [a] : k === "children" && Array.isArray(a) ? a : [])).filter((x) => x?.calls);
const walk = (el) => [el, ...kids(el).flatMap(walk)];
const words = (el) => walk(el).map((x) => last(x, "child")).filter((x) => typeof x === "string");
const byId = (el, id) => walk(el).find((x) => last(x, "id") === id);

/** A drawn view (the rail, or t1's pane header) over one agent with `runs`. */
function shown(runs, { View = Rail, address = "t1", open = true, view = "focus" } = {}) {
  resetHost();
  host.now = 1_797_000_000_000;
  host.themeJson = THEME;
  host.panes = open ? [{ pane: "p1", terminal: address, cwd: "/w" }] : [];
  host.shared["kit.view"] = view;
  host.props = View === Pane ? { pane: "p1" } : {};
  const agent = { address, name: "alpha", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80, attention: { kind: null }, card: "run", ask: null, ask_text: null, hint: null, pr: null, runs, snoozed: null, model: null };
  host.shared["herdr-kit"] = { agents: [agent], rows: [], tabs: {}, runOpen: null };
  const v = new View();
  const cx = fakeCx();
  const clip = [];
  Object.assign(cx, { stop_propagation() {}, write_to_clipboard(s) { clip.push(s); } });
  v.init({}, fakeCx()); // its own cx: the rail's init waits for key commands for good, which settle() would too
  const draw = () => v.render(cx);
  const press = (id) => {
    const el = byId(draw(), id);
    assert.ok(el, `${id} is drawn`);
    last(el, "on_click")({}, cx);
  };
  return { cx, clip, draw, press, agent, splits: () => host.runs.filter(([a]) => a === "pane.split") };
}
const card = (id, state = null, more = {}) => ({ id, label: `label-${id}`, command: `command-${id}`, state, ...more });
const steps = (...states) => states.map((s, i) => card(`s${i + 1}`, s, { step: i + 1, of: states.length }));

test("▶ Run with the pane gone: the card says nothing ran, a toast too, and Copy still works", () => {
  for (const address of ["t1", "studio/t12"]) {
    const r = shown([card("a")], { address, open: false });
    r.press(`run-go-${address}-a`);
    assert.deepEqual(r.splits(), []);
    const w = words(r.draw());
    assert.ok(w.includes("✗ didn't start") && w.includes(PANE_GONE), w.join(" | "));
    assert.ok(!w.some((x) => /starting|running/.test(x)), "it can't look like a running command");
    assert.deepEqual(host.notes.map((n) => [n.title, n.body]), [["Run didn't start", `"label-a": ${PANE_GONE}`]]);
    r.press(`run-cp-${address}-a`);
    assert.deepEqual(r.clip, ["command-a"]);
    r.press(`run-go-${address}-a`);
    assert.equal(host.notes.length, 2, "the button answers again at once");
  }
});

test("Herdr refuses the split: the card and a toast say nothing ran, direct and from the grid", () => {
  const r = shown([card("a")]);
  host.onRun = (a) => { if (a === "pane.split") throw new Error("no such pane"); };
  r.press("run-go-t1-a");
  assert.ok(words(r.draw()).includes("✗ didn't start"));
  assert.equal(host.notes.length, 1);
  assert.ok(byId(r.draw(), "run-go-t1-a"));
  const g = handoff({ refuse: true });
  assert.equal(g.status.text, "✗ didn't start");
  assert.equal(host.notes.length, 1);
});

test("▶ Run that starts says so at once, holds its button, and redraws once when it never shows up", async () => {
  const r = shown([card("a")]);
  r.press("run-go-t1-a");
  assert.equal(r.splits().length, 1);
  assert.ok(words(r.draw()).includes("starting…"));
  await r.cx.advance(5_000);
  assert.equal(byId(r.draw(), "run-go-t1-a"), undefined, "no second press while it may be starting");
  const n = r.cx.notifies;
  await r.cx.advance(RUN_START_FOR);
  assert.equal(r.cx.notifies - n, 1, "one redraw, no ticking");
  assert.ok(words(r.draw()).includes("? no sign of it"));
  assert.ok(byId(r.draw(), "run-go-t1-a"));
  r.agent.runs = [card("a", { state: "running", exit: null, terminal: "t8", since: host.now, ended: null })];
  assert.ok(words(r.draw()).some((x) => /^running 0:00$/.test(x)), "the run's own state takes over");
  assert.equal(r.splits().length, 1);
});

test("a clean card still asks before it runs again, also after a press that came to nothing", () => {
  const r = shown([card("a", DONE)], { open: false });
  r.press("run-go-t1-a");
  assert.equal(host.notes.length, 0, "the first press only arms it");
  r.press("run-again-t1-a");
  assert.equal(host.notes.length, 1);
  assert.ok(byId(r.draw(), "run-cp-t1-a"), "a folded card opens up, so its command can be copied");
  host.now += AGAIN_ARMED_FOR;
  r.press("run-go-t1-a");
  assert.equal(host.notes.length, 1, "and the next press arms it again");
  assert.ok(byId(r.draw(), "run-again-t1-a"));
});

test("Run all: its header says how the launch went, and every step's ▶ waits with it", () => {
  const r = shown(steps(null, null));
  r.press("run-all-t1-seq-s1");
  const el = r.draw();
  assert.equal(words(el).filter((x) => x === "starting…").length, 1);
  for (const id of ["run-all-t1-seq-s1", "run-go-t1-s1", "run-go-t1-s2"]) assert.equal(byId(el, id), undefined, id);
  const gone = shown(steps(null, null), { open: false });
  gone.press("run-all-t1-seq-s1");
  const w = words(gone.draw());
  assert.equal(w.filter((x) => x === "✗ didn't start").length, 1);
  assert.equal(w.filter((x) => x === PANE_GONE).length, 1);
});

test("an undelivered result has one line and one Copy, beside the run's own result", () => {
  const note = lostNote();
  const r = shown([card("a", { ...DONE, note }), card("b", { ...DONE, exit: 2, note })]);
  const w = words(r.draw());
  assert.equal(w.filter((x) => /didn't reach the agent/.test(x)).length, 2);
  assert.ok(w.includes("✗ exited 2") && w.includes("✓"), "the exit code still shows");
  r.press("run-note-cp-t1-a");
  assert.deepEqual(r.clip, [note.message]);
  assert.ok(words(r.draw()).includes("✓ Copied"));
  assert.deepEqual(r.splits(), [], "copying runs nothing");
  const whole = lostNote({ batch: 2, message: "all" });
  const seq = shown(steps({ ...DONE, note: whole }, { ...DONE, note: whole }));
  assert.equal(words(seq.draw()).filter((x) => /didn't reach the agent/.test(x)).length, 1, "a set says it once");
  seq.press("run-note-cp-t1-seq-s1");
  assert.deepEqual(seq.clip, ["all"]);
});

test("the pane header says it too: a press that failed or is starting, and a result to copy", () => {
  const r = shown([card("a")], { View: Pane });
  host.panes = [{ pane: "p1", terminal: "t1", cwd: "/w" }];
  r.press("kp-run-p1");
  assert.ok(words(r.draw()).includes("starting…"));
  assert.equal(byId(r.draw(), "kp-run-p1"), undefined);
  host.shared["kit.runLaunch"] = launchSet({}, "t1", [card("a")], host.now, PANE_GONE);
  assert.ok(words(r.draw()).includes("✗ didn't start"));
  assert.ok(byId(r.draw(), "kp-run-p1") && byId(r.draw(), "kp-cp-p1"));
  const lost = shown([card("a", { ...DONE, note: lostNote() })], { View: Pane });
  lost.press("kp-note-p1");
  assert.deepEqual(lost.clip, [lostNote().message]);
});

// --- the launch handed over from the grid ---

const FIRST = "◌ Opening in Focus…";
/** herdr-signals' handoff steps once the focus view shows: one a pass, until nothing waits. How many passes it took. */
function land(view = "focus") {
  host.shared["kit.viewWant"] = null;
  const s = new Signals();
  let n = 0;
  while (host.shared["kit.afterView"] && n < 20) { s.again = false; Signals.prototype.runAfter.call(s, view); n++; }
  return n;
}
/** The card each split was for, in order: its command, or "log". */
const ran = () => host.runs.filter(([a]) => a === "pane.split").map(([, o]) => (o.argv[0] === "less" ? "log" : /command-(\w+)/.exec(o.argv[2])[1]));

test("in the grid the press is handed over with its card, and its button says what it waits for", () => {
  const r = shown([card("a")], { view: "grid" });
  r.press("run-go-t1-a");
  assert.deepEqual(r.splits(), []);
  const { launch } = host.shared["kit.afterView"];
  assert.deepEqual(launch, { key: "t1:a", label: "label-a", at: host.now });
  const w = words(r.draw());
  assert.ok(w.includes(FIRST) && !w.includes("starting…"), w.join(" | "));
  assert.equal(byId(r.draw(), "run-go-t1-a"), undefined, "it can't be pressed again");
  land();
  assert.ok(words(r.draw()).includes("starting…"), "then it says so as any run does");
});

test("quick clicks on two cards line up: the second says 2nd, and each runs once, in order", () => {
  const r = shown([card("a"), card("b"), card("c")], { view: "grid" });
  for (const id of ["a", "b", "c"]) r.press(`run-go-t1-${id}`);
  const w = words(r.draw());
  for (const x of [FIRST, "2nd: Run", "3rd: Run"]) assert.equal(w.filter((y) => y === x).length, 1, `${x} in ${w.join(" | ")}`);
  assert.ok(!w.includes("✗ didn't start"));
  assert.equal(host.shared["kit.viewWant"], "focus");
  assert.deepEqual(ran(), [], "nothing runs before the focus view shows");
  land();
  assert.deepEqual(ran(), ["a", "b", "c"]);
  land();
  assert.deepEqual(ran(), ["a", "b", "c"], "and never again");
  assert.deepEqual(host.notes, []);
});

test("two agents' cards: each runs under its own agent", () => {
  const r = shown([card("a")], { view: "grid" });
  host.panes.push({ pane: "p2", terminal: "t2", cwd: "/x" });
  r.press("run-go-t1-a");
  runCard("t2", [card("b")], { panes: () => host.panes, shared: (k) => host.shared[k], setShared: (k, v) => { host.shared[k] = v; }, run() {}, notify() {} });
  land();
  assert.deepEqual(host.runs.map(([a, o]) => [a, o.terminal ?? o.pane]), [["agent.focus", "t1"], ["pane.split", "p1"], ["agent.focus", "t2"], ["pane.split", "p2"]]);
});

test("Run then Open log on one card, and the other way round: each once, in the order pressed", () => {
  const runs = [card("a", { ...DONE, exit: 2, log: "/r/x.log" })];
  for (const [ids, second, order] of [[["run-go-t1-a", "run-log-t1-a"], "2nd: log", ["a", "log"]], [["run-log-t1-a", "run-go-t1-a"], "2nd: Run", ["log", "a"]]]) {
    const r = shown(runs, { view: "grid" });
    for (const id of ids) r.press(id);
    const w = words(r.draw());
    assert.ok(w.includes(FIRST) && w.includes(second), w.join(" | "));
    for (const id of ids) assert.equal(byId(r.draw(), id), undefined, `${id} can't be pressed twice`);
    land();
    assert.deepEqual(ran(), order);
  }
});

test("the pane header says the same: Run, Open log and Open line up", () => {
  const r = shown([card("a", { ...DONE, exit: 2, log: "/r/x.log" })], { View: Pane, view: "grid" });
  host.props = "t1";
  host.panes = [{ pane: "p1", terminal: "t1", tab: "b", cwd: "/w" }, { pane: "p2", terminal: "t2", tab: "b", program: { name: "zsh", shell: true } }];
  for (const id of ["kp-run-p1", "kp-log-p1", "kp-behind-p1"]) r.press(id);
  const w = words(r.draw());
  assert.ok(w.includes(FIRST) && w.includes("2nd: Open log") && w.includes("3rd: Open"), w.join(" | "));
  for (const id of ["kp-run-p1", "kp-log-p1", "kp-behind-p1"]) assert.equal(byId(r.draw(), id), undefined, id);
  host.onRun = (a) => { if (a === "pane.split") host.panes.push({ pane: `n${host.panes.length}`, terminal: `x${host.panes.length}`, tab: "b" }); };
  land();
  assert.deepEqual(ran(), ["a", "log"]);
  assert.equal(host.runs.filter(([a]) => a === "agent.focus").length, 3, "Open only goes to it");
});

test("the same press twice before the button is redrawn is one request, with the later one's time", () => {
  const r = shown([card("a", { ...DONE, exit: 2, log: "/r/x.log" })], { view: "grid" });
  const click = last(byId(r.draw(), "run-log-t1-a"), "on_click");
  click({}, r.cx);
  click({}, r.cx);
  const h = { panes: () => host.panes, shared: (k) => host.shared[k], setShared: (k, v) => { host.shared[k] = v; }, run() {}, notify() {} };
  runCard("t1", [card("b")], h);
  host.now += RUN_START_FOR + 1;
  runCard("t1", [card("b")], h);
  land();
  assert.deepEqual(ran(), ["log", "b"]);
  assert.deepEqual(host.notes, []);
});

test("a first request that can't start says why, and the ones behind it still run", () => {
  const r = shown([card("a"), card("b")], { view: "grid" });
  r.press("run-go-t1-a");
  r.press("run-go-t1-b");
  let n = 0;
  host.onRun = (a) => { if (a === "pane.split" && n++ === 0) throw new Error("no such pane"); };
  land();
  assert.deepEqual(ran(), ["a", "b"], "each was tried once");
  assert.deepEqual(host.notes.map((x) => x.title), ["Run didn't start"]);
  const w = words(r.draw());
  assert.ok(w.includes("✗ didn't start") && w.includes("starting…"), w.join(" | "));
});

test("when the focus view doesn't open, every waiting request says so and none runs later", () => {
  const r = shown([card("a", { ...DONE, exit: 2, log: "/r/x.log" }), card("b")], { view: "grid" });
  for (const id of ["run-go-t1-a", "run-log-t1-a", "run-go-t1-b"]) r.press(id);
  land("grid");
  assert.deepEqual(ran(), []);
  assert.deepEqual(host.notes.map((x) => x.title), ["Run didn't start", "The log didn't open", "Run didn't start"]);
  land();
  assert.deepEqual(ran(), []);
});

test("a press in the focus view while one still waits its turn lines up behind it, and is named too", () => {
  const r = shown([card("a"), card("b"), card("c", { ...DONE, exit: 2, log: "/r/x.log" })], { view: "grid" });
  host.panes = [{ pane: "p1", terminal: "t1", tab: "b1", cwd: "/w" }];
  r.press("run-go-t1-a");
  r.press("run-go-t1-b");
  host.shared["kit.viewWant"] = null;
  const s = new Signals();
  Signals.prototype.runAfter.call(s, "focus");
  host.shared["kit.view"] = "focus";
  r.press("run-go-t1-c");
  r.press("run-log-t1-c");
  assert.deepEqual(ran(), ["a"], "none goes ahead of b");
  host.panes.push({ pane: "p2", terminal: "t2", tab: "b1" });
  host.terminals = [{ address: "t2", argv: host.runs.find(([a]) => a === "pane.split")[1].argv }];
  Signals.prototype.namePanes.call(s);
  host.onRun = (a) => { if (a === "pane.split") host.panes.push({ pane: `q${host.panes.length}`, terminal: `q${host.panes.length}`, tab: "b1" }); };
  land();
  assert.deepEqual(ran(), ["a", "b", "c", "log"]);
  assert.equal(host.runs.filter(([a]) => a === "pane.rename").length, 4);
  host.shared["kit.runLaunch"] = {}; // c's run has shown up
  r.press("run-log-t1-c");
  assert.equal(ran().length, 5, "with nothing waiting, the focus view opens it at once");
});

test("back in the grid before its turn: it says that, not that the focus view never opened", () => {
  const r = shown([card("a"), card("b", { ...DONE, exit: 2, log: "/r/x.log" })], { view: "grid" });
  for (const id of ["run-go-t1-a", "run-go-t1-b", "run-log-t1-b"]) r.press(id);
  host.shared["kit.viewWant"] = null;
  Signals.prototype.runAfter.call(new Signals(), "focus");
  land("grid");
  assert.deepEqual(ran(), ["a"]);
  assert.deepEqual(host.notes.map((x) => /You left the focus view before its turn/.test(x.body)), [true, true]);
});

test("one that waited its turn gets its full time to start: its card doesn't offer ▶ while it still may", () => {
  const r = shown([card("a"), card("b")], { view: "grid" });
  r.press("run-go-t1-a");
  r.press("run-go-t1-b");
  host.now += RUN_START_FOR - 1000;
  land();
  assert.deepEqual(ran(), ["a", "b"]);
  host.now += 2000;
  assert.equal(launchStatus(host.shared["kit.runLaunch"], "t1", card("b")).text, "starting…");
});

test("the second waits until the first one's terminal has its name, so both are named", () => {
  const r = shown([card("a"), card("b")], { view: "grid" });
  host.panes = [{ pane: "p1", terminal: "t1", tab: "b1", cwd: "/w" }];
  r.press("run-go-t1-a");
  r.press("run-go-t1-b");
  host.shared["kit.viewWant"] = null;
  const s = new Signals();
  for (let i = 0; i < 3; i++) Signals.prototype.runAfter.call(s, "focus");
  assert.deepEqual(ran(), ["a"], "Herdr hasn't listed its terminal yet");
  assert.ok(host.shared["kit.afterView"], "the second still waits");
  host.panes.push({ pane: "p2", terminal: "t2", tab: "b1" });
  host.terminals = [{ address: "t2", argv: host.runs.find(([a]) => a === "pane.split")[1].argv }];
  Signals.prototype.namePanes.call(s);
  host.onRun = (a) => { if (a === "pane.split") host.panes.push({ pane: "p3", terminal: "t3", tab: "b1" }); };
  Signals.prototype.runAfter.call(s, "focus");
  assert.deepEqual(ran(), ["a", "b"]);
  assert.deepEqual(host.runs.filter(([a]) => a === "pane.rename").map(([, o]) => [o.pane, o.name]), [["p2", "▶ label-a"], ["p3", "▶ label-b"]]);
});

/** herdr-signals at its handoff step, without starting it. */
function handoff({ open = true, late = 0, want = null, view = "focus", refuse = false } = {}) {
  resetHost();
  if (refuse) host.onRun = (a) => { if (a === "pane.split") throw new Error("no such pane"); };
  host.now = 1_797_000_000_000;
  const list = [{ pane: "p1", terminal: "t1", cwd: "/w" }];
  const c = card("a");
  runCard("t1", [c], { panes: () => list, shared: (k) => (k === "kit.view" ? "grid" : host.shared[k]), setShared: (k, v) => { host.shared[k] = v; }, run() {}, notify() {} });
  host.shared["kit.viewWant"] = want;
  host.panes = open ? list : [];
  host.now += late;
  Signals.prototype.runAfter.call(new Signals(), view);
  return { splits: host.runs.filter(([a]) => a === "pane.split").length, status: launchStatus(host.shared["kit.runLaunch"], "t1", c), after: host.shared["kit.afterView"] };
}

test("the handed-over launch starts once the grid has closed, and waits while it is closing", () => {
  const ok = handoff();
  assert.deepEqual([ok.splits, ok.status.text, host.notes.length, ok.after], [1, "starting…", 0, null]);
  const waiting = handoff({ want: "focus", view: "grid" });
  assert.deepEqual([waiting.splits, waiting.status.text], [0, "starting…"]);
  assert.ok(waiting.after);
});

test("a handed-over launch that can't start says why, on the card and in a toast, and never starts later", () => {
  for (const [o, why] of [[{ open: false }, /pane is gone/], [{ view: "grid" }, /didn't open/], [{ view: null }, /didn't open/], [{ late: RUN_START_FOR }, /too long/]]) {
    const r = handoff(o);
    assert.equal(r.splits, 0);
    assert.equal(r.status.text, "✗ didn't start");
    assert.match(r.status.tip, why);
    assert.equal(host.notes.length, 1);
    assert.match(host.notes[0].body, /^"label-a": /);
    assert.equal(r.after, null, "the handoff is spent");
  }
});

// --- the log button ---

const LOG = "/r/x.log";
const logNotes = () => host.notes.map((n) => [n.title, n.body, n.level]);

test("a log that can't open says so and where it is: the pane gone, or Herdr refusing the split", () => {
  for (const [View, id] of [[Rail, (a) => `run-log-${a}-a`], [Pane, () => "kp-log-p1"]]) {
    for (const address of View === Pane ? ["t1"] : ["t1", "studio/t12"]) {
      const state = { ...DONE, exit: 2, log: LOG };
      const r = shown([card("a", state)], { View, address });
      const el = byId(r.draw(), id(address));
      host.panes = [];
      last(el, "on_click")({}, r.cx);
      assert.deepEqual(r.splits(), []);
      const where = address.includes("/") ? `${LOG} on studio` : LOG;
      assert.deepEqual(logNotes(), [["The log didn't open", `The agent's pane is gone. The log is at ${where}`, "warning"]]);
      const no = shown([card("a", state)], { View, address });
      host.onRun = (a) => { if (a === "pane.split") throw new Error("no such pane"); };
      no.press(id(address));
      assert.equal(host.notes.length, 1);
      assert.ok(host.notes[0].body.includes(LOG));
    }
  }
});

test("a log handed over from the grid opens, or says why it didn't and where it is", () => {
  const go = ({ open = true, view = "focus", refuse = false } = {}) => {
    const r = shown([card("a", { ...DONE, exit: 2, log: LOG })], { view: "grid" });
    r.press("run-log-t1-a");
    assert.deepEqual([r.splits(), host.notes], [[], []]);
    host.shared["kit.viewWant"] = null;
    if (!open) host.panes = [];
    if (refuse) host.onRun = (a) => { if (a === "pane.split") throw new Error("no such pane"); };
    Signals.prototype.runAfter.call(new Signals(), view);
    assert.equal(host.shared["kit.afterView"], null);
    return r.splits();
  };
  assert.deepEqual(go()[0][1].argv, ["less", "-R", LOG]);
  assert.equal(host.notes.length, 0);
  for (const [o, why] of [[{ open: false }, /pane is gone/], [{ view: "grid" }, /focus view didn't open/], [{ refuse: true }, /couldn't open a terminal/]]) {
    go(o);
    assert.equal(host.notes.length, 1);
    assert.equal(host.notes[0].title, "The log didn't open");
    assert.match(host.notes[0].body, why);
    assert.ok(host.notes[0].body.endsWith(`The log is at ${LOG}`));
  }
});

test("a log waiting for the grid to close keeps its place when a Run is pressed after it", () => {
  const r = shown([card("a", { ...DONE, exit: 2, log: LOG }), card("b")], { view: "grid" });
  r.press("run-log-t1-a");
  r.press("run-go-t1-b");
  assert.deepEqual(host.notes, []);
  land();
  assert.deepEqual(ran(), ["log", "b"]);
});

// --- results whose agent is gone ---

test("lostResults: a new one with no card on the rail, once per run; old, shown and first-seen ones stay quiet", () => {
  const now = 1_000_000;
  const st = (over = {}, note = {}) => ({ state: "done", exit: 0, terminal: "t8", ended: now - 1000, note: lostNote({ message: "m", ...note }), ...over });
  const none = new Set();
  assert.deepEqual(L.lostResults({ "t1-a": st() }, none, null, now).lost, [], "the first look only takes stock");
  const two = L.lostResults({ "t1-a": st({}, { batch: 2 }), "t1-b": st({}, { batch: 2 }) }, none, [], now);
  assert.deepEqual(two.lost, ["m"]);
  assert.deepEqual(L.lostResults({ "t1-a": st() }, none, two.seen, now).lost, []);
  assert.deepEqual(L.lostResults({ "t1-a": st({ ended: now - L.LOST_FOR - 1 }) }, none, [], now).lost, []);
  assert.deepEqual(L.lostResults({ "t1-a": st({}, { sent: "sending" }) }, none, [], now).lost, [], "still on its way");
  // Shown on a card for a while: the agent leaving later is no news. Shown for a moment only: it is.
  const long = L.lostResults({ "t1-a": st({ ended: now - 6000 }) }, new Set(["t1-a"]), [], now);
  assert.deepEqual([long.lost, L.lostResults({ "t1-a": st({ ended: now - 6000 }) }, none, long.seen, now).lost], [[], []]);
  const brief = L.lostResults({ "t1-a": st() }, new Set(["t1-a"]), [], now);
  assert.deepEqual([brief.lost, L.lostResults({ "t1-a": st() }, none, brief.seen, now + 2000).lost], [[], ["m"]]);
});

test("lostToast: says what ran, but not while sharing", () => {
  const m = `${RUN_NOTE} all finished: 1/2 "a" exit 0; 2/2 "b" exit 1. Output: /tmp/x.log`;
  assert.match(L.lostToast([m]).body, /^1\/2 "a" exit 0; 2\/2 "b" exit 1\. Its card is gone/);
  assert.doesNotMatch(L.lostToast([m], true).body, /"a"|\/tmp/);
  assert.match(L.lostToast([m, m]).body, /^2 runs finished\./);
});

const agent = (address) => ({ address, status: "done", since: null, focused: false, tab: `tab-${address}`, tab_name: "x", tab_named: false, space: "s1", space_name: "S", pane: `p-${address}`, seq: 1, app: "claude-code", title: "x" });
const K = "/.config/herdr-kit";

/** A running herdr-signals; `state` is the JSON of the run t12-k1 (or t1-k1), here or on studio. */
async function signals(remote) {
  resetHost();
  host.now = 1_797_000_000_000;
  host.shared = { layout: "scruffy" };
  host.layouts = ["scruffy"];
  host.layout = { id: "root", type: "row", children: [] };
  host.machines = [{ name: null, layout: "ready" }, { name: "studio", layout: "ready" }];
  host.files[`/home/test${K}/config.json`] = JSON.stringify({ update_check: false, away_toast: false, run_cards: true });
  const address = remote ? "studio/t12" : "t12";
  const path = remote ? `studio:/far${K}/runstate/t12-k1.json` : `/home/test${K}/runstate/t12-k1.json`;
  let stamp = 1;
  const set = (o) => { host.files[path] = JSON.stringify(o); stamp++; };
  host.agents = [agent("t1"), agent(address)];
  let trips = 0;
  host.exec = async (cmd, args, o) => {
    if (o?.on === "studio") trips++;
    const out = o?.on === "studio" ? `@names /far${K}/names\n@runstate /far${K}/runstate\n1797000000.${stamp} 10 /far${K}/runstate/t12-k1.json\n@ctx /far${K}/ctx\n@model /far${K}/model\n`
      : cmd === "ls" && !remote ? "t12-k1.json\n" : "";
    return { code: 0, stdout: out, stderr: "" };
  };
  const at = () => Math.floor(host.now / 1000);
  set({ state: "running", exit: null, terminal: "t40", at: at() });
  const run = { pane: "pr", terminal: remote ? "studio/t40" : "t40" };
  host.panes = [run];
  console.log = () => {};
  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  const view = new Signals();
  host.props = { layout: "scruffy" };
  view.init({}, cx);
  await cx.settle();
  await cx.advance(12_000);
  return { cx, view, set, at, trips: () => trips, message: `${RUN_NOTE} finished: "x" exited 0. No output.` };
}
const lostNotes = () => host.notes.filter((n) => /no agent/.test(n.title));

for (const remote of [false, true]) {
  test(`the agent goes away mid-run (${remote ? "on another machine" : "here"}): one toast, and its click copies the result`, async () => {
    const s = await signals(remote);
    host.agents = [agent("t1")];
    await s.cx.advance(30_000);
    assert.equal(lostNotes().length, 0);
    s.set({ state: "done", exit: 0, terminal: "t40", at: s.at(), sent: "no", message: s.message, batch: 1 });
    host.panes = [];
    await s.cx.advance(60_000);
    assert.equal(lostNotes().length, 1);
    assert.match(lostNotes()[0].body, /^"x" exited 0\. Its card is gone/);
    assert.deepEqual(lostNotes()[0].action, { name: "herdr-signals.copy-run-result" });
    const clip = [];
    s.view.command("copy-run-result", { write_to_clipboard: (t) => clip.push(t) });
    assert.deepEqual(clip, [s.message]);
    assert.equal(host.runs.filter(([a]) => a === "pane.split").length, 0, "nothing was started");
    if (!remote) return;
    const n = s.trips();
    await s.cx.advance(REMOTE_HOLD_MS + 10_000);
    assert.equal(s.trips(), n, "a machine with no agent and no open run is left alone again");
  });
}

test("a second lost result keeps the first for the copy, until it has been copied", async () => {
  const s = await signals(false);
  host.agents = [agent("t1")];
  const clip = [];
  const click = () => s.view.command("copy-run-result", { write_to_clipboard: (t) => clip.push(t) });
  const lose = async (message) => { s.set({ state: "done", exit: 0, terminal: "t40", at: s.at(), sent: "no", message, batch: 1 }); await s.cx.advance(30_000); };
  await lose("one");
  await lose("two");
  click();
  await lose("three");
  click();
  assert.deepEqual(clip, ["one\ntwo", "three"]);
});

test("a delivered result raises no toast", async () => {
  const s = await signals(false);
  host.agents = [agent("t1")];
  s.set({ state: "done", exit: 0, terminal: "t40", at: s.at(), sent: "yes" });
  await s.cx.advance(30_000);
  assert.equal(lostNotes().length, 0);
});
