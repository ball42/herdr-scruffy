// The rail by keyboard: reaching a session, opening and closing its card, its buttons, and where the
// keyboard is while rows come, go and move. The window here is a small stand-in for GPUI's: one handle
// has the focus, Tab steps through the drawn Tab stops in order, and Enter clicks the focused one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { boundKey } from "./support/keymap.js";
import { Port, layout } from "./support/layout.js";
import { contrast } from "../herdr/mods/herdr-signals/colour.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { kitKeys } = await import("../scripts/merge-config.js");
const { KIT_LABELS } = await import("../herdr/mods/kit-keys/keys.js");
const { RAIL_KEYS } = await import("../herdr/mods/kit-rail/rail-keys.js");
const { Stops, stepRow } = await import("../herdr/mods/kit-rail/stops.js");
const PANELS = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const agent = (address, over = {}) => ({
  address, name: `n-${address}`, space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 80,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], snoozed: null, model: null, ...over,
});
const RUN = { id: "r1", label: "Build", command: "make", state: null };

function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const call = (el, name) => el?.calls.filter(([k]) => k === name).at(-1)?.[1];
/** The style calls an element's focus makes. */
function focusStyle(el) {
  const calls = {};
  const s = new Proxy({}, { get: (_, k) => (...a) => { calls[k] = a[0] ?? true; return s; } });
  call(el, "focus")?.(s);
  return calls;
}

/** A rail with the keyboard's own window. */
function rail(agents, { shared = {}, props = {}, theme = "tatooine-night", focused = { terminal: "t1", pane: "p1" } } = {}) {
  resetHost();
  host.props = props;
  host.themeJson = JSON.stringify({ working: "#00aaff", ...PANELS[theme] });
  host.focused = focused;
  Object.assign(host.shared, { "kit.scene": theme.replace(/-(night|day)$/, ""), "herdr-kit": { agents, current_space: "s1" }, ...shared });
  const win = { on: null };
  const handle = () => ({ focus() { win.on = this; }, is_focused() { return win.on === this; }, release() {} });
  const cx = fakeCx();
  cx.focus_handle = handle;
  cx.stop_propagation = () => {};
  const r = new Rail();
  const spawn = cx.spawn;
  cx.spawn = () => {}; // init waits for commands for good
  r.init({}, cx);
  cx.spawn = spawn;
  // The text boxes take the keyboard too, and the card knows which one has it.
  const box = (typing) => ({ typing, text: "", focus() { win.on = this; }, value() { return this.text; }, set_value(v) { this.text = v; } });
  r.answer.inputs = { deny: box("deny"), reply: box("reply"), other: [0, 1, 2, 3].map((i) => box(`other${i}`)) };
  Object.defineProperty(r.answer, "typing", { get: () => win.on?.typing ?? null, set() {} });
  const u = { r, cx, win, root: null };
  u.draw = () => { u.root = r.render(cx); return u.root; };
  u.stops = () => walk(u.root).filter((e) => call(e, "tab_index") === 0);
  u.byId = (id) => walk(u.root).find((e) => call(e, "id") === id);
  /** The element with the keyboard. */
  u.el = () => walk(u.root).find((e) => win.on && call(e, "track_focus") === win.on && call(e, "tab_index") === 0);
  u.at = () => (u.el() ? call(u.el(), "accessibility_label") : win.on === r.handle ? "(rail)" : null);
  const step = (d) => () => { const s = u.stops().filter((e) => call(e, "track_focus")); const i = Math.max(0, s.findIndex((e) => call(e, "track_focus") === win.on)); call(s[(i + d + s.length) % s.length], "track_focus").focus(); };
  Object.assign(globalThis.window, { focus_next: step(1), focus_prev: step(-1) });
  u.key = async (ks) => {
    const el = u.el();
    if (ks !== "tab" && ks !== "shift-tab") call(u.root, "on_key_down")({ keystroke: ks }, cx);
    else if (!boundKey(u.root, ks, cx, Boolean(win.on?.typing))) { if (win.on?.typing) win.on.text += "\t"; else step(ks === "tab" ? 1 : -1)(); }
    if (ks === "enter" && el) call(el, "on_click")?.({ click_count: 1 }, cx);
    u.draw(); // a press asks for a redraw
    await cx.advance(1);
    u.draw();
  };
  /** Tabs until the focused element's name matches. */
  u.tabTo = async (re) => { for (let i = 0; i < 60; i++) { if (re.test(u.at() ?? "")) return u.at(); await u.key("tab"); } assert.fail(`Tab never reached ${re}`); };
  u.publish = (next, more = {}) => { host.shared["herdr-kit"] = { ...host.shared["herdr-kit"], agents: next }; Object.assign(host.shared, more); };
  u.draw();
  return u;
}
const enter = (u) => { u.r.command("reach", u.cx); u.draw(); };
const acts = () => host.sets.filter(([k]) => !["kit.railOpen", "kit.land"].includes(k));

test("cmd-shift-r is the kit's, named on the key sheet and in the docs, and clashes with none of the kit's keys", () => {
  assert.equal(kitKeys()["layout:scruffy"]["cmd-shift-r"], "herdr-signals.reach");
  assert.equal(kitKeys().global["cmd-shift-r"], undefined);
  assert.equal(KIT_LABELS["herdr-signals.reach"], "Put the keyboard on the rail, or back in the terminal");
  assert.match(readFileSync(new URL("../docs/keys.md", import.meta.url), "utf8"), /\| `cmd-shift-r` \|[^\n]*hidden/);
  assert.ok(RAIL_KEYS.some((r) => r.keys.includes("tab") && /buttons/.test(r.label)));
  assert.ok(RAIL_KEYS.some((r) => r.keys.includes("up") && /agents/.test(r.label)));
});

test("the key puts the keyboard on the row of the agent you're in, and again gives it back to its terminal", async () => {
  const u = rail([agent("t0"), agent("t1"), agent("t2")]);
  enter(u);
  assert.match(u.at(), /^n-t1, idle/);
  u.r.command("reach", u.cx);
  assert.deepEqual(host.runs.at(-1), ["pane.focus", { pane: "p1" }]);
});

test("a rail brought back by the key takes the keyboard once, on the row of the agent you're in; the grid's extra copies, and an old ask, don't", async () => {
  const list = [agent("t0"), agent("t1")];
  const ask = (at = host.now) => ({ shared: { "kit.railReach": { at } } });
  const u = rail(list, { shared: { "kit.railReach": { at: Date.now() } } });
  await u.cx.advance(100);
  u.draw();
  assert.match(u.at(), /^n-t1/);
  assert.equal(host.shared["kit.railReach"], null);
  await u.key("down"); // it was there first already: a second ask leaves the keyboard where it is
  host.shared["kit.railReach"] = { at: host.now };
  const at = u.at();
  u.draw(); await u.cx.advance(100); u.draw();
  assert.equal(u.at(), at);
  for (const o of [{ ...ask(), props: { compact: true } }, { ...ask(), props: { strip: true } }, ask(host.now - 60_000)]) {
    const v = rail(list, o);
    await v.cx.advance(100);
    v.draw();
    assert.equal(v.win.on, null, JSON.stringify(o));
  }
});

test("after esc the row drops its snooze buttons, though Herdr moves the keyboard only after the rail has redrawn, and tells it nothing", async () => {
  for (const leave of [(u) => u.key("escape"), async (u) => { u.r.command("reach", u.cx); u.draw(); }, async () => {}]) {
    const u = rail([agent("t0"), agent("t1"), agent("t2")]);
    enter(u);
    await u.key("down");
    assert.ok(u.byId("rail-zz-t2-15m"));
    await leave(u);
    await u.cx.advance(100); // the redraw esc asked for has come and gone, the row still focused
    u.draw();
    u.win.on = { terminal: "t1" }; // now the terminal has it (a click there comes to this alone)
    const before = u.cx.notifies;
    await u.cx.advance(900);
    assert.ok(u.cx.notifies > before, "the rail asks for a redraw by itself, within a second");
    u.draw();
    assert.ok(!u.byId("rail-zz-t2-15m"));
    const after = u.cx.notifies;
    await u.cx.advance(5000);
    assert.equal(u.cx.notifies, after, "and then leaves it be");
  }
});

test("in a terminal that isn't on the rail, the key goes to the first row; the grid's extra copies ignore it", () => {
  const u = rail([agent("t0"), agent("t1")], { focused: { terminal: "zz", pane: "p9" } });
  enter(u);
  assert.match(u.at(), /^n-t0/);
  const chips = rail([agent("t0")], { props: { compact: true } });
  enter(chips);
  assert.equal(chips.win.on, null);
});

test("up and down move between sessions, stop at the ends, and scroll the row into view", async () => {
  const u = rail([agent("t0"), agent("t1"), agent("t2")]);
  enter(u);
  await u.key("down");
  assert.match(u.at(), /^n-t2/);
  assert.equal(u.r.scroll.scrolled.at(-1), 2);
  await u.key("down");
  assert.match(u.at(), /^n-t2/);
  await u.key("up"); await u.key("up"); await u.key("up");
  assert.match(u.at(), /^n-t0/);
  assert.equal(u.r.scroll.scrolled.at(-1), 0);
  assert.deepEqual(acts(), [], "moving does nothing else");
  assert.deepEqual(host.runs, []);
});

test("the hover-only buttons show on the row with the keyboard, on it alone, and stay while Tab is among them", async () => {
  const u = rail([agent("t0"), agent("t1", { status: "done", attention: { kind: "done", since: 1, pulse: false }, can_sleep: true }), agent("t2")]);
  assert.ok(!u.byId("rail-zz-t1-15m"));
  enter(u);
  assert.ok(u.byId("rail-zz-t1-15m") && u.byId("rail-sleep-t1") && u.byId("multi-tick-t1"));
  assert.ok(!u.byId("rail-zz-t0-15m") && !u.byId("rail-zz-t2-15m"));
  await u.tabTo(/^Snooze for 15 minutes, n-t1$/);
  assert.ok(u.byId("rail-zz-t1-1h"), "the rest are still there to Tab to");
  await u.key("down");
  assert.ok(!u.byId("rail-zz-t1-15m") && u.byId("rail-zz-t2-15m"));
});

test("Snooze, Run and Copy are reached by Tab with the action's and the session's names, and act only on Enter", async () => {
  const u = rail([agent("t1", { runs: [RUN] }), agent("t2")]);
  let copied = null;
  u.cx.write_to_clipboard = (s) => { copied = s; };
  enter(u);
  await u.tabTo(/^Run Build, n-t1$/);
  await u.tabTo(/^Copy the command of Build, n-t1$/);
  await u.tabTo(/^Snooze for 1 hour, n-t1$/);
  assert.deepEqual([acts(), host.runs, copied], [[], [], null], "nothing ran, copied or snoozed on the way");
  await u.key("enter");
  assert.equal(host.shared["kit.snooze"].t1, host.now + 3_600_000 - 1);
  await u.tabTo(/^Copy the command of Build, n-t1$/);
  await u.key("enter");
  assert.equal(copied, "make");
  assert.ok(!host.sets.some(([k]) => k === "kit.runLaunch"));
});

test("Enter opens the session's card and Esc closes it onto its row, then Esc again goes back to the terminal", async () => {
  const u = rail([agent("t1"), agent("t2")]);
  enter(u);
  await u.key("down");
  assert.match(u.at(), /^n-t2, idle.*[Oo]pen/);
  await u.key("enter");
  assert.equal(u.r.answer.open.address, "t2");
  await u.key("escape");
  assert.equal(u.r.answer.open, null);
  assert.match(u.at(), /^n-t2/);
  assert.deepEqual(host.runs, []);
  await u.key("escape");
  assert.deepEqual(host.runs.at(-1), ["pane.focus", { pane: "p1" }]);
});

test("▴ and Enter on the open card's head close it onto its row too; a card opened with the mouse gives the keyboard back to the terminal", async () => {
  for (const re of [/^Close the card, n-t1$/, /^n-t1, idle.*close/]) {
    const u = rail([agent("t1"), agent("t2")]);
    enter(u);
    await u.key("enter");
    await u.tabTo(re);
    await u.key("enter");
    assert.equal(u.r.answer.open, null);
    assert.match(u.at(), /^n-t1, idle/);
    assert.deepEqual(host.runs, []);
  }
  const u = rail([agent("t1"), agent("t2")]);
  enter(u);
  const card = u.byId("rail-t2");
  u.win.on = null;
  call(u.root, "on_mouse_down");
  for (const e of [card, u.root]) for (const [k, b, fn] of e.calls) if (k === "on_mouse_down" && b === "left") fn({}, u.cx);
  call(card, "on_click")({ click_count: 1 }, u.cx);
  u.draw();
  await u.key("escape");
  assert.deepEqual(host.runs.at(-1), ["pane.focus", { pane: "p1" }]);
});

test("the keyboard stays on its session while the others reorder, change and leave", async () => {
  const a = ["t0", "t1", "t2"].map((x) => agent(x));
  const u = rail(a, { shared: { "kit.railOrder": "active", "kit.railList": ["t0", "t1", "t2"] } });
  enter(u);
  const h = u.win.on;
  u.publish([a[0], a[1], { ...a[2], status: "working" }], { "kit.railList": ["t2", "t0", "t1"] });
  u.draw();
  assert.match(u.at(), /^n-t1/);
  assert.equal(u.r.scroll.scrolled.at(-1), 2, "and its row is kept in view");
  u.publish([a[1], a[2]], { "kit.railList": ["t1", "t2"] });
  u.draw();
  assert.equal(u.win.on, h);
  // Its own row changing shape, from a quiet line to a card, keeps it too.
  u.publish([agent("t1", { status: "blocked", attention: { kind: "blocked", since: 1, pulse: true }, ask: "ok?" }), a[2]]);
  u.draw();
  assert.match(u.at(), /^n-t1, needs you, ok\?/);
});

test("a button in a row keeps the keyboard while rows reorder", async () => {
  const a = [agent("t1", { runs: [RUN] }), agent("t2")];
  const u = rail(a, { shared: { "kit.railList": ["t1", "t2"] } });
  enter(u);
  await u.tabTo(/^Copy the command of Build, n-t1$/);
  u.publish(a, { "kit.railList": ["t2", "t1"] });
  u.draw();
  assert.match(u.at(), /^Copy the command of Build, n-t1$/);
});

test("a button that goes leaves the keyboard on its session; a session that goes, on the one in its place", async () => {
  const u = rail([agent("t1", { runs: [RUN] }), agent("t2"), agent("t3")]);
  enter(u);
  await u.tabTo(/^Hide Build, n-t1$/);
  await u.key("enter");
  assert.ok(Object.keys(host.shared["kit.runsDismissed"]).length, "the card is hidden");
  assert.match(u.at(), /^n-t1, idle/);
  await u.key("down");
  u.publish([agent("t1"), agent("t3")]);
  u.draw(); await u.cx.advance(1); u.draw();
  assert.match(u.at(), /^n-t3/);
  u.publish([]);
  u.draw(); await u.cx.advance(1); u.draw();
  assert.equal(u.at(), "(rail)");
});

test("a button that goes while the keyboard is elsewhere takes nothing", async () => {
  const u = rail([agent("t1", { runs: [RUN] })]);
  u.win.on = null;
  u.publish([agent("t1")]);
  u.draw(); await u.cx.advance(1);
  assert.equal(u.win.on, null);
});

/** t1 blocked on a Claude permission prompt, its card open from the keyboard. */
async function permission() {
  const SCREEN = "Bash command\n\n  rm x\n\nDo you want to proceed?\n❯ 1. Yes\n  2. Yes, and don't ask again\n  3. No, and tell Claude what to do differently (esc)\n";
  const blocked = agent("t1", { app: "claude-code", status: "blocked", attention: { kind: "blocked", since: 1, pulse: false }, ask: "Do you want to proceed?", perm: { tool: "Bash", detail: "rm x" } });
  const u = rail([blocked, agent("t2")]);
  host.exec = async (_c, args) => ({ code: 0, stderr: "", stdout: args.includes("get") ? JSON.stringify({ status: { app: "claude-code", state: "blocked", kind: "permission", msg: "p" } }) : SCREEN });
  enter(u);
  await u.key("enter");
  await u.cx.settle(); u.draw();
  assert.ok(u.r.answer.open.perm, "the prompt was read");
  // A send sleeps on the fake clock, so count its start and let none run.
  const sends = [];
  u.sent = () => sends;
  const spawn = u.cx.spawn;
  u.cx.spawn = (fn, o) => (u.r.answer.open?.sending ? (sends.push(u.r.answer.open.permPick), { cancel() {} }) : spawn(fn, o));
  return u;
}

test("an open permission: no key that moves the keyboard answers it, and Enter on another button is that button's", async () => {
  const u = await permission();
  for (let i = 0; i < 25; i++) await u.key(i % 7 === 6 ? "shift-tab" : "tab");
  await u.key("down"); await u.key("up");
  await u.cx.settle();
  assert.deepEqual(u.sent(), []);
  const v = await permission();
  await v.key("1"); // picked, not sent
  await v.tabTo(/^Close the card, n-t1$/);
  await v.key("enter");
  await v.cx.settle();
  assert.deepEqual(v.sent(), [], "Enter closed the card; the picked answer wasn't sent");
  assert.equal(v.r.answer.open, null);
});

test("Tab in an open permission picks nothing: Deny with a reason is its number's and its row's", async () => {
  const u = await permission();
  await u.key("tab");
  assert.match(u.at(), /^n-t1, needs you/, "the card's head first");
  assert.deepEqual([u.r.answer.open.permPick, u.r.answer.open.denyOpen], [null, false]);
  u.r.handle.focus();
  await u.key("3");
  assert.equal(u.r.answer.typing, "deny");
  await u.key("tab");
  assert.match(u.at(), /^Deny, n-t1$/);
});

test("a pick doesn't outlive its prompt: another permission on screen clears it, under Send too", async () => {
  const u = await permission();
  await u.key("1");
  assert.equal(u.r.answer.open.permPick, 1);
  await u.tabTo(/^Send, n-t1$/);
  const was = host.exec;
  host.exec = async (c, args) => { const r = await was(c, args); return { ...r, stdout: r.stdout.replace("don't ask again", "don't ask again for rm") }; };
  await u.cx.advance(2100);
  u.draw(); await u.cx.advance(1); u.draw();
  assert.match(u.r.answer.open.perm.options[1].label, /for rm/);
  assert.equal(u.r.answer.open.permPick, null);
  await u.key("enter");
  await u.cx.settle();
  assert.deepEqual(u.sent(), []);
});

test("Enter from the card itself sends the picked answer, once", async () => {
  const u = await permission();
  await u.key("1");
  await u.key("enter");
  assert.deepEqual(u.sent(), [1]);
});

test("a held Enter that opened a card sends nothing from it", async () => {
  const u = await permission();
  await u.key("1");
  call(u.root, "on_key_down")({ keystroke: "enter", is_held: true }, u.cx);
  await u.cx.settle();
  assert.deepEqual(u.sent(), []);
});

test("after keys, a card opened with the mouse from its Reply box still gives the keyboard back to the terminal", async () => {
  const u = rail([agent("t1", { stopped: { since: 1, words: "x" }, attention: { kind: "blocked", since: 1 } }), agent("t2")]);
  enter(u);
  await u.key("down");
  u.win.on = null;
  call(u.root, "on_mouse_move")({}, u.cx);
  call(u.byId("stuck-reply-t1"), "on_click")({ click_count: 1 }, u.cx);
  u.draw();
  await u.key("escape");
  assert.deepEqual(host.runs.at(-1), ["pane.focus", { pane: "p1" }]);
});

test("an open permission's options have names, and a new prompt takes the keyboard off them", async () => {
  const u = await permission();
  await u.tabTo(/^1\. Yes, n-t1$/);
  u.publish([{ ...host.shared["herdr-kit"].agents[0], ask: "Delete everything?", attention: { kind: "blocked", since: 99, pulse: true }, perm: { tool: "Bash", detail: "rm -rf /" } }, agent("t2")]);
  u.draw(); await u.cx.advance(1); u.draw();
  assert.equal(u.at(), "(rail)", "an Enter meant for the old prompt can't answer the new one");
});

test("from a reply box Tab goes on to Send and Shift-Tab to the card's head, so the box is no trap", async () => {
  const u = rail([agent("t1", { status: "done", attention: { kind: "done", since: 1 }, ask_text: "Shall I?", card: "ask" })]);
  enter(u);
  await u.key("enter");
  assert.equal(u.r.answer.typing, "reply", "the box has the keyboard as the card opens");
  u.r.answer.inputs.reply.text = "yes";
  await u.key("tab");
  assert.match(u.at(), /^Send.*n-t1$/);
  assert.equal(u.r.answer.inputs.reply.value(), "yes", "the box didn't type the Tab");
  u.r.answer.inputs.reply.focus();
  await u.key("shift-tab");
  assert.match(u.at(), /^n-t1, done/);
});

test("everything clickable on the rail is a Tab stop with a name", async () => {
  const full = agent("t1", {
    status: "done", attention: { kind: "done", since: 1 }, ask_text: "Shall I?", card: "ask", can_sleep: true, said: "All done.", ctx_left: 9, hint: "HX-1 · To do",
    badge: { url: "https://example.com/1", action: { id: "move:1", tip: "Move to Doing" } }, pr: { url: "https://example.com/pr", number: 3, state: "OPEN" },
    runs: [RUN, { id: "r2", label: "Ship", command: "make ship", state: { state: "done", exit: 0, log: "/l", ended: 1 } }],
  });
  const u = rail([full, agent("t2", { stopped: { since: 1, words: "x" }, attention: { kind: "blocked", since: 1 } }), agent("t3", { space: "s2", space_name: "Two" })]);
  const check = (what) => {
    for (const e of walk(u.root)) {
      if (!e.calls.some(([k]) => k === "on_click")) continue;
      const id = call(e, "id");
      if (/^(reply|deny|other)-|^multi-field$/.test(id)) continue; // a text box's frame: the box itself takes the keyboard
      assert.equal(call(e, "tab_index"), 0, `${what}: ${id} is a Tab stop`);
      const name = call(e, "accessibility_label");
      assert.match(name ?? "", /^[\p{L}\p{N}]/u, `${what}: ${id} has a spoken name, not "${name}"`);
      assert.ok(call(e, "role"), `${what}: ${id} has a role`);
      assert.ok(Object.values(focusStyle(e)).includes(PANELS["tatooine-night"].foreground), `${what}: ${id} shows its focus`);
    }
  };
  enter(u);
  check("closed");
  assert.ok(u.byId("hint-act-t1"), "the badge's right-click action is a button here");
  await u.key("enter");
  check("open");
});

test("the focused row's ring is 2 px of the foreground, reads 3:1 on every fill of every theme, and moves nothing", () => {
  const kinds = { quiet: {}, needs: { status: "blocked", attention: { kind: "blocked", since: 1 } }, done: { status: "done", attention: { kind: "done", since: 1 } }, card: { hint: "x" } };
  for (const theme of Object.keys(PANELS)) {
    const t = PANELS[theme];
    for (const bg of ["raised", "chrome"]) assert.ok(contrast(t.foreground, t[bg]) >= 3, `${theme} on ${bg}`);
    if (!/^(tatooine|hoth)/.test(theme)) continue;
    for (const [name, over] of Object.entries(kinds)) for (const here of ["t1", "t9"]) {
      const u = rail([agent("t1", over)], { theme, focused: { terminal: here } });
      const el = u.byId("rail-t1");
      const f = focusStyle(el);
      assert.deepEqual([f.border, f.border_color], [2, t.foreground]);
      for (const p of ["pl", "pr", "py"]) assert.equal(f.border + f[p], call(el, "border") + call(el, p), `${theme} ${name} ${here} ${p}`);
    }
  }
});

test("share mode: a row is named by its placeholder, and Enter goes to the agent as a click does", async () => {
  const u = rail([agent("t1"), agent("t2")], { shared: { "kit.share": true } });
  enter(u);
  assert.match(u.at(), /^Agent 1, idle/);
  assert.ok(!u.stops().some((e) => /n-t\d/.test(call(e, "accessibility_label"))));
  await u.key("enter");
  assert.equal(u.r.answer.open, null);
  assert.equal(host.shared["kit.gridFocus"].address, "t1");
});

test("a handle that still has the keyboard is never lent to another button, and a rail with none left still draws", () => {
  let on = null;
  const s = new Stops(() => ({ focus() { on = this; }, is_focused() { return on === this; } }), 1);
  s.begin();
  const h = s.take("yes");
  assert.equal(s.take("more"), null);
  s.end();
  h.focus();
  s.begin();
  assert.equal(s.take("other"), null);
  assert.equal(s.end().id, "yes", "the button that went with the keyboard");
  s.begin();
  assert.equal(s.take("other"), null, "still focused, so still held back");
  s.end();
  on = null;
  s.begin();
  assert.equal(s.take("other"), h);
});

test("stepRow: from an add-on's row or a button above the list, the nearest session that way", () => {
  const rowOf = { a: 1, b: 2, c: 4 };
  const list = ["a", "b", "c"];
  assert.equal(stepRow(list, { row: "loose:x", n: 3 }, 1, rowOf), "c");
  assert.equal(stepRow(list, { row: "loose:x", n: 3 }, -1, rowOf), "b");
  assert.equal(stepRow(list, { row: null, n: -1 }, 1, rowOf), "a");
  assert.equal(stepRow(list, { row: "loose:y", n: 9 }, 1, rowOf), "c");
  assert.equal(stepRow([], null, 1), null);
});

/** The rail in a window `view` px tall: each draw is laid out, its size changes told, and its scrolling done. */
function windowed(u, view, zoom = 1) {
  const port = new Port(view);
  const told = new Map(); // id -> the height last told
  const draw = u.draw;
  let asked = 0;
  host.settings = { zoom };
  u.r.scroll.view = view;
  u.draw = () => {
    for (let i = 0; i < 9; i++) {
      draw();
      const area = u.byId("kit-rail-list");
      port.draw(area, u.r.scroll.scrolled.slice(asked));
      asked = u.r.scroll.scrolled.length;
      let more = false;
      const here = new Set();
      for (const el of walk(area)) {
        const fn = call(el, "on_size_change");
        const id = call(el, "id");
        if (!fn) continue;
        assert.ok(id && !here.has(id), `a measured element has an id of its own: ${id}`);
        here.add(id);
        const { h } = port.at.get(el);
        if (told.get(id) === h) continue;
        told.set(id, h);
        const before = u.cx.notifies;
        fn({ width: 300, height: h * zoom }, u.cx);
        more ||= u.cx.notifies > before;
      }
      for (const id of told.keys()) if (!here.has(id)) told.delete(id); // drawn anew, it is told its size again
      if (!more) return u.root;
    }
    return assert.fail("the rail never settles");
  };
  return port;
}
const CLAUDE = "Bash command\n\n  rm x\n\nDo you want to proceed?\n❯ 1. Yes\n  2. Yes, and don't ask again\n  3. No, and tell Claude what to do differently (esc)\n";
const ASKS = { app: "claude-code", status: "blocked", attention: { kind: "blocked", since: 1, pulse: false } };
const CARDS = [1, 2, 3, 4, 5, 6].map((n) => ({ ...RUN, id: `r${n}`, label: `Step ${n}` }));
const question = (question, n) => ({ question, multi: false, options: Array.from({ length: n }, (_, i) => ({ label: `Choice ${i + 1}`, description: "What it does" })) });
const PICKS = {
  Deny: { over: { ...ASKS, ask: "Do you want to proceed?", perm: { tool: "Bash", detail: "rm x" } }, kind: "permission", keys: ["3"], box: "deny" },
  Other: { over: { ...ASKS, ask: "Which?", menu: { questions: [question("Which?", 2)] } }, kind: "question", keys: ["3"], box: "other", typing: "other0" },
  "Other on a later question": { over: { ...ASKS, ask: "Which?", menu: { questions: [question("Which?", 3), question("And?", 3), question("Last?", 4)] } }, kind: "question", keys: ["1", "4"], box: "other", typing: "other1" },
};

for (const [what, p] of Object.entries(PICKS)) {
  test(`${what} from the keyboard leaves its whole text box on screen, for every row of the rail, and it takes the words typed`, async () => {
    for (const runs of [[], CARDS]) for (const view of [320, 480, 900]) for (const zoom of [1, 1.25]) for (let i = 0; i < 7; i++) {
      const where = `row ${i + 1} of 7, ${runs.length} Run cards, ${view} px, zoom ${zoom}`;
      const list = Array.from({ length: 7 }, (_, n) => agent(`t${n}`, { ...(n === i ? { ...p.over, runs } : {}), space: n < 3 ? "s1" : "s2", space_name: n < 3 ? "S" : "Two" }));
      const u = rail(list, { focused: { terminal: "t0", pane: "p0" } });
      host.exec = async (_c, args) => ({ code: 0, stderr: "", stdout: args.includes("get") ? JSON.stringify({ status: { app: "claude-code", state: "blocked", kind: p.kind, msg: "p" } }) : CLAUDE });
      const port = windowed(u, view, zoom);
      u.draw();
      enter(u);
      for (let n = 0; n < i; n++) await u.key("down");
      await u.key("enter");
      await u.cx.settle(); u.draw();
      for (const k of p.keys) await u.key(k);
      const box = u.byId(`${p.box}-t${i}${p.typing ? `-${p.typing.slice(5)}` : ""}`);
      assert.ok(box, `${where}: the box is drawn`);
      assert.equal(u.r.answer.typing, p.typing ?? "deny", `${where}: what is typed goes into it`);
      assert.ok(port.shows(box), `${where}: the box is at ${JSON.stringify(port.at.get(box))}, the window at ${port.top}`);
      // The screen's last lines come in every 2 s and move it.
      const longer = host.exec;
      host.exec = async (c, args) => { const r = await longer(c, args); return { ...r, stdout: r.stdout.replace("  rm x\n", "  rm x\n  a\n  b\n  c\n") }; };
      await u.cx.advance(2100); u.draw();
      assert.ok(port.shows(u.byId(call(box, "id"))), `${where}: still, once more of the screen shows`);
    }
  });
}

test("a reply box that opens with its card is on screen too, for every row", async () => {
  for (const runs of [[], CARDS]) for (let i = 0; i < 7; i++) {
    const u = rail(Array.from({ length: 7 }, (_, n) => agent(`t${n}`, n === i ? { status: "done", attention: { kind: "done", since: 1 }, ask_text: "Shall I?", card: "ask", runs } : {})), { focused: { terminal: "t0", pane: "p0" } });
    const port = windowed(u, 320);
    u.draw();
    enter(u);
    for (let n = 0; n < i; n++) await u.key("down");
    await u.key("enter");
    assert.equal(u.r.answer.typing, "reply");
    assert.ok(port.shows(u.byId(`reply-t${i}`)), `row ${i + 1}, ${runs.length} Run cards`);
  }
});

test("a text box stays on screen as the card grows over it: its screen comes in late, or a row goes over it", async () => {
  const LINES = Array.from({ length: 9 }, (_, n) => `line ${n}`).join("\n");
  for (const what of ["Deny", "reply"]) for (const view of [320, 480]) for (let i = 0; i < 7; i++) {
    const over = what === "Deny" ? PICKS.Deny.over : { status: "done", attention: { kind: "done", since: 1 }, ask_text: "Shall I?", card: "ask" };
    const u = rail(Array.from({ length: 7 }, (_, n) => agent(`t${n}`, n === i ? { ...over, runs: CARDS } : {})), { focused: { terminal: "t0", pane: "p0" } });
    let screen = what === "Deny" ? CLAUDE.split("\n\n").at(-1) : "";
    host.exec = async (_c, args) => ({ code: 0, stderr: "", stdout: args.includes("get") ? JSON.stringify({ status: { app: "claude-code", state: what === "Deny" ? "blocked" : "idle", kind: "permission", msg: "p" } }) : screen });
    const port = windowed(u, view);
    u.draw();
    enter(u);
    for (let n = 0; n < i; n++) await u.key("down");
    await u.key("enter");
    await u.cx.settle(); u.draw();
    if (what === "Deny") await u.key("3");
    const id = what === "Deny" ? `deny-t${i}` : `reply-t${i}`;
    const was = port.at.get(u.byId(id)).y;
    screen = `${LINES}\n${screen}`;
    await u.cx.advance(2100); u.draw();
    if (i > 0) assert.ok(port.at.get(u.byId(id)).y > was + 10, `${what}: the box moves down`); // t0's terminal is in front: no last lines
    assert.ok(port.shows(u.byId(id)), `${what}, row ${i + 1}, ${view} px`);
    host.shared["herdr-kit"].agents.unshift(agent("new", { space: "s0", space_name: "New", runs: CARDS }));
    u.draw();
    assert.ok(port.shows(u.byId(id)), `${what}, row ${i + 1}, ${view} px, an agent more above it`);
  }
});

test("scrolling to a text box moves no row, and with it open the other rows are still scrolled to by their own place", async () => {
  const list = Array.from({ length: 7 }, (_, n) => agent(`t${n}`, n === 2 ? PICKS.Deny.over : {}));
  const u = rail(list, { focused: { terminal: "t0", pane: "p0" } });
  host.exec = async (_c, args) => ({ code: 0, stderr: "", stdout: args.includes("get") ? JSON.stringify({ status: { app: "claude-code", state: "blocked", kind: "permission", msg: "p" } }) : CLAUDE });
  const port = windowed(u, 320);
  u.draw();
  enter(u);
  await u.key("down"); await u.key("down"); await u.key("enter");
  await u.cx.settle(); u.draw();
  await u.key("3");
  const kids = (el) => el.calls.flatMap(([k, ...a]) => (k === "children" || k === "child" ? a.flat() : []));
  const area = u.byId("kit-rail-list");
  assert.equal(kids(area).length, 8, "one more child than there are rows");
  const rows = kids(area).filter((e) => call(e, "id")).map((e) => port.at.get(e));
  for (let n = 1; n < rows.length; n++) assert.ok(Math.abs(rows[n].y - rows[n - 1].y - rows[n - 1].h) < 0.01, "the rows still touch");
  // The terminal in front changes while the box is open: its row, further down, comes in.
  host.focused = { terminal: "t6", pane: "p6" };
  u.draw();
  assert.ok(port.shows(u.byId("row-t6")));
});

/** A rail 320 px tall by default, seven agents, the `i`th one `over`; its card opened with `key` from the keyboard. */
async function opened(i, over, { view = 320, zoom = 1, key = "enter" } = {}) {
  const u = rail(Array.from({ length: 7 }, (_, n) => agent(`t${n}`, n === i ? over : {})), { focused: { terminal: "zz", pane: "p9" } });
  const kind = over.menu ? "question" : "permission";
  host.exec = async (_c, args) => ({ code: 0, stderr: "", stdout: args.includes("get") ? JSON.stringify({ status: { app: "claude-code", state: over.status, kind, msg: "p" } }) : over.perm ? CLAUDE : "" });
  const port = windowed(u, view, zoom);
  u.draw();
  enter(u);
  for (let n = 0; n < i; n++) await u.key("down");
  await u.key(key);
  await u.cx.settle(); u.draw();
  return { u, port };
}
const optionsOf = (u, i) => walk(u.root).filter((e) => new RegExp(`^(perm|menu)-t${i}-[\\d-]+$`).test(call(e, "id") ?? ""));

test("a card opened from the keyboard shows its options, on the first, a middle and the last row", async () => {
  for (const [what, over, n] of [["permission", PICKS.Deny.over, 3], ["menu", PICKS.Other.over, 3]]) for (const runs of [[], CARDS]) for (const zoom of [1, 1.25]) for (const i of [0, 3, 6]) {
    const { u, port } = await opened(i, { ...over, runs }, { zoom });
    assert.equal(u.at(), "(rail)");
    const opts = optionsOf(u, i);
    assert.equal(opts.length, n);
    for (const el of opts) assert.ok(port.shows(el), `${what}, row ${i + 1}, ${runs.length} Run cards: ${call(el, "id")} is at ${JSON.stringify(port.at.get(el))}, the window at ${port.top}`);
  }
});

test("] brings the next card's options into view too, and a card with no options shows from its head", async () => {
  const list = Array.from({ length: 7 }, (_, n) => agent(`t${n}`, n === 1 || n === 6 ? PICKS.Other.over : {}));
  const u = rail(list, { focused: { terminal: "zz", pane: "p9" } });
  host.exec = async (_c, args) => ({ code: 0, stderr: "", stdout: args.includes("get") ? JSON.stringify({ status: { app: "claude-code", state: "blocked", kind: "question", msg: "p" } }) : "" });
  const port = windowed(u, 320);
  u.draw(); enter(u);
  await u.key("down"); await u.key("enter"); await u.cx.settle(); u.draw();
  await u.key("]"); await u.cx.settle(); u.draw();
  assert.equal(u.r.answer.open.address, "t6");
  for (const el of optionsOf(u, 6)) assert.ok(port.shows(el), call(el, "id"));
  const tall = await opened(5, { runs: CARDS, status: "working", tool: "Bash" });
  assert.ok(tall.port.shows(tall.u.byId("rail-head-t5")));
});

test("a menu taller than the rail shows the question the numbers answer, and the arrows bring the next one", async () => {
  const over = PICKS["Other on a later question"].over;
  const { u, port } = await opened(3, over);
  for (let q = 0; q < 3; q++) {
    const own = optionsOf(u, 3).filter((e) => call(e, "id").startsWith(`menu-t3-${q}-`));
    assert.ok(own.length > 3);
    for (const el of own) assert.ok(port.shows(el), `question ${q + 1}: ${call(el, "id")}`);
    await u.key("down");
  }
});

const LONG = { ...RUN, id: "long", label: "Long", command: Array.from({ length: 30 }, (_, n) => `echo ${n}`).join("\n") };
const DEEP = {
  permission: PICKS.Deny.over,
  menu: PICKS["Other on a later question"].over,
  "six Run cards": { status: "done", attention: { kind: "done", since: 1 }, pr: { state: "OPEN", number: 4, url: "https://example.com" }, said: "• one\n• two", runs: CARDS },
  "a set of six": { status: "working", tool: "Bash", runs: CARDS.map((r, n) => ({ ...r, step: n + 1, of: 6 })) },
  "a run that failed and one unfolded": { status: "working", tool: "Bash", runs: [{ ...RUN, state: { state: "done", code: 1, log: "/l", at: 1 } }, LONG] },
};
for (const [what, over] of Object.entries(DEEP)) {
  test(`Tab and Shift-Tab through an open card with ${what} never leave the keyboard off screen`, async () => {
    for (const zoom of [1, 1.25]) for (const i of [0, 3, 6]) {
      const { u, port } = await opened(i, over, { zoom });
      if (over.runs?.includes(LONG)) { await u.tabTo(/^Show the whole command of Long/); await u.key("enter"); }
      const inside = new Set();
      for (const key of ["tab", "shift-tab"]) for (let n = 0; n < 45; n++) {
        await u.key(key);
        const box = u.r.answer.typing ? walk(u.root).find((e) => /^(deny|reply|other)-/.test(call(e, "id") ?? "") && call(e, "cursor_text") !== undefined) : null;
        const el = u.el() ?? box;
        if (!el || !port.at.has(el) || u.r.stops.current()?.row !== `t${i}`) continue;
        inside.add(call(el, "id"));
        assert.ok(port.shows(el), `${what}, row ${i + 1}, ${key}: ${call(el, "id")} is at ${JSON.stringify(port.at.get(el))}, the window at ${port.top}`);
      }
      assert.ok(inside.size > 5, `Tab went through the card: ${[...inside]}`);
      assert.ok(inside.has(`open-t${i}`) && inside.has(`fold-t${i}`));
    }
  });
}

test("the mouse is left alone: a card opened by a click, or the pointer moving over the rail, scrolls nothing", async () => {
  const { u } = await opened(3, PICKS.Deny.over);
  await u.key("escape");
  call(u.root, "on_mouse_move")({}, u.cx);
  const before = u.r.scroll.scrolled.length;
  call(u.byId("rail-t3"), "on_click")({ click_count: 1 }, u.cx);
  u.draw(); await u.cx.settle(); u.draw();
  assert.equal(u.r.answer.open.address, "t3");
  assert.equal(u.r.scroll.scrolled.length, before);
});

const CLOSED = {
  "six Run cards": { status: "done", attention: { kind: "done", since: 1 }, card: "ask", ask_text: "Ship it?", said: "All set.", pr: { state: "OPEN", number: 4, url: "https://example.com" }, hint: "HX-1", ctx_left: 9, can_sleep: true, runs: CARDS },
  "a set of six": { status: "blocked", attention: { kind: "blocked", since: 1 }, ask: "Proceed?", runs: CARDS.map((r, n) => ({ ...r, step: n + 1, of: 6 })) },
  "a stop without finishing": { stopped: { since: 1, words: "It went quiet." }, attention: { kind: "blocked", since: 1 }, hint: "HX-1", runs: CARDS },
};
for (const [what, over] of Object.entries(CLOSED)) {
  test(`Tab and Shift-Tab bring each button of a closed card with ${what} into a rail shorter than the card`, async () => {
    for (const view of [150, 260]) for (const zoom of [1, 1.25]) for (const i of [0, 3, 6]) {
      const u = rail(Array.from({ length: 7 }, (_, n) => agent(`t${n}`, n === i ? over : {})), { focused: { terminal: "zz", pane: "p9" } });
      const port = windowed(u, view, zoom);
      u.draw();
      enter(u);
      for (let n = 0; n < i; n++) await u.key("down");
      const card = u.byId(`rail-t${i}`);
      assert.ok(port.at.get(card).h > view, `the card is ${port.at.get(card).h} px in ${view}`);
      assert.ok(port.at.get(card).y >= port.top - 0.5 && port.at.get(card).y < port.top + 20, `row ${i + 1}: arriving on it shows its top`);
      const inside = new Set();
      for (const key of ["tab", "shift-tab"]) for (let n = 0; n < 45; n++) {
        await u.key(key);
        const el = u.el();
        const at = u.r.stops.current();
        if (!el || !port.at.has(el) || at?.row !== `t${i}` || el === u.byId(`rail-t${i}`)) continue;
        inside.add(call(el, "id"));
        assert.ok(port.shows(el), `row ${i + 1}, ${view} px, ${key}: ${call(el, "id")} is at ${JSON.stringify(port.at.get(el))}, the window at ${port.top}`);
      }
      for (const id of [`rail-zz-t${i}-15m`, ...CARDS.map((r) => `run-go-t${i}-${r.id}`), ...CARDS.map((r) => `run-cp-t${i}-${r.id}`)]) assert.ok(inside.has(id), `Tab went to ${id}: ${[...inside]}`);
      assert.equal(u.r.answer.open, null);
    }
  });
}

test("a closed card the rail has the room for is still brought into view whole", async () => {
  const u = rail(Array.from({ length: 7 }, (_, n) => agent(`t${n}`, n === 6 ? { hint: "x", runs: [RUN] } : {})), { focused: { terminal: "zz", pane: "p9" } });
  const port = windowed(u, 320);
  u.draw(); enter(u);
  for (let n = 0; n < 6; n++) await u.key("down");
  await u.tabTo(/^Copy the command of Build/);
  assert.ok(port.shows(u.byId("rail-t6")));
  assert.equal(u.r.markAt, null);
});
