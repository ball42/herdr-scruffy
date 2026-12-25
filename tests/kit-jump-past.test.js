// kit-jump's main.js with past sessions on, under a stubbed Herdr. All names here are made up.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: KitJump } = await import("../herdr/mods/kit-jump/main.js");
const { SEARCH_PAUSE_MS } = await import("../herdr/mods/kit-jump/past.js");

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const session = (n, title, extra = {}) => ({
  title, project: "site", project_path: "/code/site", session_id: uuid(n), resume: `cd /code/site && claude --resume ${uuid(n)}`,
  turns: 41, last_at: "2026-12-01T15:00:01Z", fleet: false, transcript: true, ...extra,
});
const ok = (sessions) => ({ code: 0, stdout: JSON.stringify({ sessions }), stderr: "" });
const PAST = { past_sessions_command: ["~/bin/tool", "recent"], past_search_command: ["tool", "search", "{query}"], past_page_command: ["tool", "page", "{id}"] };
const AGENTS = [{ address: "t1", name: "login form", space: "s1", space_name: "Site", status: "working", settled: false, session: uuid(7) }];
const RECENT = [session(1, "Login page"), session(2, "Deploy script"), session(3, "Old login", { transcript: false }), session(7, "login form")];

/** Opens the picker. `answers` maps a command's first argument to its result, or a function of the arguments. */
async function start({ answers = {}, past = PAST, share = false, spaces = [{ id: "s1", folder: "/code/site", machine: null, active: true }] } = {}) {
  resetHost();
  host.props = { overlay: "ov1", ...(past ? { past } : {}) };
  host.shared["herdr-kit"] = { agents: AGENTS };
  host.shared["kit.share"] = share;
  host.spaces = spaces;
  const all = { recent: ok(RECENT), ...answers };
  host.exec = async (cmd, args) => {
    const a = cmd === "test" ? all.test ?? { code: 0, stdout: "", stderr: "" } : all[args[0]];
    const r = typeof a === "function" ? await a(args) : a;
    if (!r) throw new Error("no such command");
    return r;
  };
  const cx = fakeCx();
  cx.stop_propagation = () => {};
  const view = new KitJump();
  view.init({}, cx);
  await tick(cx);
  return { view, cx };
}
// The command loop never ends, so settle() can't be awaited whole: let the spawned work run instead.
const tick = async (cx) => { cx.settle(); for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const type = (view, cx, s) => { for (const ch of s) view.key({ keystroke: ch, key_char: ch }, cx); };
const enter = async (view, cx) => { view.key({ keystroke: "enter" }, cx); await tick(cx); };
const names = (view) => view.shown().rows.map((r) => r.name);
const ran = (word) => host.execs.filter(([, a]) => a[0] === word);
/** Every piece of text the picker draws: not what is only spoken (spoken-names.test.js). */
function texts(el, out = []) {
  for (const [k, ...args] of el.calls) if (k !== "accessibility_label") for (const a of args) if (typeof a === "string") out.push(a); else if (Array.isArray(a?.calls)) texts(a, out);
  return out;
}
const drawn = (view, cx) => texts(view.render(cx));

test("off by default: nothing runs, and the picker is as it was", async () => {
  const { view, cx } = await start({ past: null });
  assert.deepEqual(host.execs, []);
  assert.deepEqual(names(view), ["login form"]);
  type(view, cx, "login");
  cx.advance(SEARCH_PAUSE_MS);
  await tick(cx);
  assert.deepEqual(host.execs, []);
  assert.ok(!drawn(view, cx).some((s) => /past|Open now/i.test(s)));
});

test("lists past sessions under the open ones, without the one that is open, and says what each does", async () => {
  const { view, cx } = await start();
  assert.deepEqual(host.execs, [["/home/test/bin/tool", ["recent"]]]);
  assert.deepEqual(names(view), ["login form", "Login page", "Deploy script", "Old login"]);
  let t = drawn(view, cx);
  for (const s of ["Open now", "Past sessions", "↻", "☰", "too old to resume · enter opens the transcript"]) assert.ok(t.includes(s), s);
  assert.ok(t.some((s) => s.startsWith("site · ")));
  assert.ok(!t.some((s) => s.startsWith("41 turns")), "only the row under the cursor says its length");
  view.key({ keystroke: "down" }, cx);
  t = drawn(view, cx);
  assert.ok(t.includes("41 turns · enter reopens it in the right folder"));
});

test("the cursor stays on its row when the past sessions arrive late", async () => {
  let answer;
  const { view, cx } = await start({ answers: { recent: () => new Promise((r) => { answer = r; }) } });
  assert.ok(drawn(view, cx).includes("Past sessions · reading…"));
  assert.equal(view.shown().rows[view.state.index].name, "login form");
  answer(ok(RECENT));
  await tick(cx);
  assert.equal(view.shown().rows[view.state.index].name, "login form");
  assert.equal(names(view).length, 4);
});

test("Enter opens a tab in the session's folder, in that folder's space, with it resumed, and closes", async () => {
  const { view, cx } = await start({ spaces: [{ id: "s0", folder: "/other", machine: null, active: true }, { id: "s1", folder: "/code/site", machine: null }] });
  type(view, cx, "deploy");
  await enter(view, cx);
  assert.deepEqual(ran("-d"), [["test", ["-d", "/code/site"]]]);
  assert.deepEqual(host.runs, [["tab.new", { space: "s1", folder: "/code/site", argv: ["claude", "--resume", uuid(2)] }]]);
  assert.deepEqual(host.closed, ["ov1"]);
});

test("with no space on this computer, a new one is made", async () => {
  const { view, cx } = await start({ spaces: [{ id: "far", folder: "/code/site", machine: "box", active: true }] });
  type(view, cx, "deploy");
  await enter(view, cx);
  assert.deepEqual(host.runs, [["space.new", { folder: "/code/site", argv: ["claude", "--resume", uuid(2)] }]]);
});

test("a session whose transcript is gone opens its saved page, and a page that fails says so and stays", async () => {
  let code = 1;
  const { view, cx } = await start({ answers: { page: () => ({ code, stdout: "", stderr: "" }) } });
  type(view, cx, "old login");
  await enter(view, cx);
  assert.deepEqual(ran("page"), [["tool", ["page", uuid(3)]]]);
  assert.deepEqual([host.runs, host.closed], [[], []]);
  assert.ok(drawn(view, cx).includes("the transcript didn't open · enter tries again"));
  code = 0;
  await enter(view, cx);
  assert.deepEqual(host.closed, ["ov1"]);
});

test("a folder that is gone starts nothing, and the next Enter opens the transcript", async () => {
  const { view, cx } = await start({ answers: { test: { code: 1, stdout: "", stderr: "" }, page: { code: 0, stdout: "", stderr: "" } } });
  type(view, cx, "deploy");
  await enter(view, cx);
  assert.deepEqual([host.runs, host.closed], [[], []]);
  assert.ok(drawn(view, cx).includes("its folder is gone · enter opens the transcript"));
  await enter(view, cx);
  assert.deepEqual(ran("page"), [["tool", ["page", uuid(2)]]]);
  assert.deepEqual(host.closed, ["ov1"]);
});

test("a tab that can't open says so, and Esc while the folder is looked at opens nothing", async () => {
  const a = await start();
  host.onRun = () => { throw new Error("no"); };
  type(a.view, a.cx, "deploy");
  await enter(a.view, a.cx);
  assert.ok(drawn(a.view, a.cx).includes("no tab opened · enter tries again"));
  assert.deepEqual(host.closed, []);
  let answer;
  const b = await start({ answers: { test: () => new Promise((r) => { answer = r; }) } });
  type(b.view, b.cx, "deploy");
  await enter(b.view, b.cx);
  b.view.key({ keystroke: "escape" }, b.cx);
  answer({ code: 0, stdout: "", stderr: "" });
  await tick(b.cx);
  assert.deepEqual([host.runs, host.closed], [[], ["ov1"]]);
});

test("a full search runs once, after the typing pauses, and adds to the titles", async () => {
  const { view, cx } = await start({ answers: { search: ok([session(9, "Session cookies")]) } });
  type(view, cx, "login");
  assert.deepEqual(ran("search"), [], "no key press runs a search");
  cx.advance(SEARCH_PAUSE_MS - 1);
  await tick(cx);
  assert.deepEqual(ran("search"), []);
  cx.advance(1);
  await tick(cx);
  assert.deepEqual(ran("search"), [["tool", ["search", "login"]]]);
  assert.deepEqual(names(view), ["login form", "Login page", "Old login", "Session cookies"]);
  cx.advance(600_000);
  await tick(cx);
  assert.equal(host.execs.length, 2, "nothing runs again on a timer");
});

test("a late answer never replaces newer typing, and the newer words are searched next", async () => {
  const answers = [];
  const { view, cx } = await start({ answers: { search: () => new Promise((r) => answers.push(r)) } });
  type(view, cx, "login");
  cx.advance(SEARCH_PAUSE_MS);
  await tick(cx);
  assert.ok(drawn(view, cx).includes("Past sessions · searching…"));
  type(view, cx, " page");
  cx.advance(SEARCH_PAUSE_MS);
  await tick(cx);
  assert.equal(ran("search").length, 1, "one search at a time");
  answers[0](ok([session(9, "Session cookies")]));
  await tick(cx);
  assert.deepEqual(names(view).filter((n) => n === "Session cookies"), []);
  assert.deepEqual(ran("search").map(([, a]) => a[1]), ["login", "login page"]);
  answers[1](ok([session(8, "Print styles")]));
  await tick(cx);
  assert.deepEqual(names(view), ["Login page", "Print styles"]);
});

test("a command that fails is said in the heading, and open agents still work", async () => {
  const { view, cx } = await start({ answers: { recent: { code: 1, stdout: "", stderr: "x" }, search: { code: 0, stdout: "not json", stderr: "" } } });
  assert.ok(drawn(view, cx).includes("Past sessions · the command that lists them failed"));
  type(view, cx, "login");
  await enter(view, cx);
  assert.deepEqual(host.runs, [["agent.focus", { terminal: "t1" }]]);
  const b = await start({ answers: { search: { code: 1, stdout: "", stderr: "" } } });
  type(b.view, b.cx, "login");
  b.cx.advance(SEARCH_PAUSE_MS);
  await tick(b.cx);
  assert.ok(drawn(b.view, b.cx).includes("Past sessions · the full search failed, so only titles are matched"));
});

test("share mode: no title or project is drawn or matched, and nothing typed is searched", async () => {
  const { view, cx } = await start({ share: true, answers: { search: ok(RECENT) } });
  const t = drawn(view, cx).join("\n");
  assert.doesNotMatch(t, /login|deploy|site/i);
  assert.match(t, /Past session 1/);
  type(view, cx, "deploy");
  cx.advance(SEARCH_PAUSE_MS);
  await tick(cx);
  assert.deepEqual(names(view), []);
  assert.deepEqual(ran("search"), []);
});

test("a click on a past row first selects it, so its length shows, and a second one opens it", async () => {
  const { view, cx } = await start();
  const click = (name) => {
    const find = (el) => {
      for (const [, ...args] of el.calls) for (const a of args) if (Array.isArray(a?.calls)) { const hit = find(a); if (hit) return hit; }
      return el.calls.some(([k]) => k === "on_click") && texts(el).includes(name) ? el : null;
    };
    find(view.render(cx)).calls.find(([k]) => k === "on_click")[1]({}, cx);
  };
  click("Deploy script");
  await tick(cx);
  assert.deepEqual(host.runs, []);
  assert.ok(drawn(view, cx).includes("41 turns · enter reopens it in the right folder"));
  click("Deploy script");
  await tick(cx);
  assert.equal(host.runs[0][0], "tab.new");
});

test("typing stays cheap: with 2,000 past sessions a key filters once and draws at most 40 of them", async () => {
  const many = Array.from({ length: 2000 }, (_, i) => session(i + 100, `login job ${i}`));
  const { view, cx } = await start({ answers: { recent: ok(many) } });
  type(view, cx, "l");
  const first = view.shown();
  const t = drawn(view, cx);
  assert.equal(view.shown(), first, "drawing doesn't filter again");
  assert.equal(t.filter((s) => s.startsWith("login job")).length, 40);
  assert.ok(t.includes("1960 more · type to narrow"));
});
