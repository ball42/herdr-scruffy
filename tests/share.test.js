// Share mode (kit.share): look.js's masking functions, the strip button's text, the
// toasts' names, and herdr-signals' `share` command and its start-up value.
import { host, fakeCx } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buttonTexts, stripFit } from "../herdr/mods/herdr-signals/strip-fit.js";
import { focusDigest } from "../herdr/mods/herdr-signals/focus.js";
import { awayToast } from "../herdr/mods/herdr-signals/model.js";

const { MASK_FOLDER, maskModel, maskName, maskRow, maskSpace, maskTab, realRun, runKey } = await import("../herdr/mods/kit-rail/look.js");
const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const { jumpFilter, jumpRows } = await import("../herdr/mods/kit-jump/jump.js");

const row = (n, space, extra = {}) => ({
  address: `t${n}`, tab: `tab${n}`, space, space_name: `Client ${space}`, name: `acme-secret-${n}`,
  hint: "ACME-123 retry", rawHint: "ACME-123 retry", badge: { tone: "bright", url: "https://x/acme", action: { id: "a", tip: "t" } },
  pr: { number: 1645, url: "https://github.com/acme/x/pull/1645", state: "OPEN", draft: false, review: "APPROVED", checks: "pass" },
  session: "s", ask: "Drop acme_prod?", ask_text: "Ship to Acme?", said: "Fixed the Acme billing bug.\nMore.", asks: ["which acme box?"],
  menu: { questions: [{ header: "H", question: "Which client?", multi: false, options: [{ label: "Acme", description: "d" }] }] },
  perm: { tool: "mcp__acme__drop", detail: "rm -rf /acme" },
  runs: [{ label: "deploy acme", command: "ssh acme.example deploy", id: "r1", step: 1, of: 2, state: { state: "done", exit: 0 } }, { label: "no id", command: "ls /acme" }],
  tool: "Edit /acme/secret.js", plan_progress: { done: 1, total: 4, file: "acme-plan.md", next: "email Acme" },
  status: "blocked", attention: { kind: "blocked", since: 5, pulse: true }, ctx_left: 12, model: { family: "haiku", label: "Haiku 5.5", short: "Haiku", letter: "H", provider: null, known: true }, cold: 7, subagents: 2, card: "decide",
  ...extra,
});
const model = () => ({
  v: 1, current_space: "s1",
  agents: [row(1, "s1"), row(2, "s2"), row(3, "s1")],
  tabs: { tab1: { name: "acme-secret-1", kind: "blocked", pulse: true, since: 5 }, tab2: { name: null, kind: "done", pulse: false, since: 6 } },
  rows: [{ id: "x", text: "ACME-9 stuck", sub: "Acme board", url: "https://jira/acme" }],
});

test("placeholders: agents by rail order, spaces lettered, tabs numbered", () => {
  assert.equal(maskName(0), "Agent 1");
  assert.equal(maskName(11), "Agent 12");
  assert.equal(maskSpace(0), "space A");
  assert.equal(maskSpace(1), "space B");
  assert.equal(maskSpace(26), "space 27");
  assert.equal(maskTab(1), "Tab 2");
});

test("maskModel numbers agents in model order and letters spaces by first appearance, stably", () => {
  const m = model();
  const a = maskModel(m, true);
  assert.deepEqual(a.agents.map((x) => [x.name, x.space_name]), [["Agent 1", "space A"], ["Agent 2", "space B"], ["Agent 3", "space A"]]);
  assert.equal(maskModel(m, true), a, "the same model masks to the same object");
  assert.deepEqual(maskModel(JSON.parse(JSON.stringify(m)), true).agents.map((x) => x.name), a.agents.map((x) => x.name));
  assert.equal(maskModel(m, false), m, "off passes the model through");
  assert.equal(maskModel(null, true), null);
});

test("every text field of a row is masked", () => {
  const out = maskModel({ agents: [row(1, "s1")], tabs: {}, rows: [] }, true).agents[0];
  const text = JSON.stringify({ ...out, runs: out.runs.map(({ real, ...r }) => r) }).toLowerCase();
  for (const leak of ["acme", "1645", "github", "secret", "rm -rf", "billing", "/acme", "client", "ssh", "retry"]) assert.ok(!text.includes(leak), `leaked ${leak}`);
  assert.equal(out.session, null);
  assert.equal(out.rawHint, null);
  assert.deepEqual(out.badge, { tone: "bright" });
  assert.equal(out.pr.number, undefined);
  assert.equal(out.pr.url, null);
  assert.equal(out.pr.masked, true);
  assert.equal(out.plan_progress.file, "plan");
  assert.equal(out.plan_progress.next, "next task");
  assert.deepEqual(out.asks, ["Ask 1"]);
  assert.equal(out.menu.questions[0].options[0].label, "Option 1");
});

test("states, glyph-carrying fields, counts, timers and meters are untouched", () => {
  const a = row(1, "s1");
  const out = maskRow(a, 0, "space A");
  for (const k of ["address", "tab", "space", "status", "attention", "ctx_left", "model", "cold", "subagents", "card"]) assert.deepEqual(out[k], a[k], k);
  assert.deepEqual({ ...out.plan_progress, file: 0, next: 0 }, { ...a.plan_progress, file: 0, next: 0 });
  assert.equal(out.pr.state, "OPEN");
  assert.equal(out.pr.checks, "pass");
  assert.equal(out.runs[0].state.exit, 0);
  assert.equal(out.runs[0].step, 1);
  assert.equal(out.runs[0].of, 2);
  assert.equal(out.asks.length, a.asks.length);
  assert.equal(maskRow({ ...a, hint: null, ask: null, ask_text: null, said: null, pr: null, badge: null, tool: null, plan_progress: null }, 0, "space A").hint, null);
});

test("a masked Run card keeps its dismiss key and its real command", () => {
  const out = maskModel({ agents: [row(1, "s1")], tabs: {}, rows: [] }, true).agents[0];
  const real = row(1, "s1").runs;
  out.runs.forEach((r, i) => {
    assert.equal(runKey("t1", r), runKey("t1", real[i]), "same key, so a dismissal still hides it");
    assert.deepEqual(realRun(r), real[i]);
    assert.notEqual(r.command, real[i].command);
  });
  assert.deepEqual(realRun(real[0]), real[0]);
});

test("tabs and add-on rows are masked", () => {
  const out = maskModel(model(), true);
  assert.equal(out.tabs.tab1.name, "Agent 1");
  assert.equal(out.tabs.tab2.name, null, "a split tab stays unnamed (kit-tabs says Tab N)");
  assert.equal(out.tabs.tab1.kind, "blocked");
  assert.deepEqual(out.rows, [{ id: "x", text: "Item 1", sub: "hidden", url: null }]);
  assert.equal(MASK_FOLDER, "folder hidden");
});

test("the jump picker matches placeholders, never a real name", () => {
  const rows = jumpRows(maskModel(model(), true).agents, true);
  assert.deepEqual(jumpFilter(rows, "acme"), []);
  assert.deepEqual(jumpFilter(rows, "client"), []);
  assert.deepEqual(jumpFilter(rows, "agent 2").map((r) => r.address), ["t2"]);
  assert.deepEqual(jumpFilter(rows, "claude 2").map((r) => r.address), ["t2"], "the older placeholder");
  assert.deepEqual(jumpFilter(rows, "space b").map((r) => r.address), ["t2"]);
  assert.deepEqual(rows.map((r) => r.state), ["blocked", "blocked", "blocked"]);
});

test("the strip's share button: a word per level, and sharing always spells it out", () => {
  assert.equal(buttonTexts("full", "Hoth", false).share, "◍ share");
  assert.equal(buttonTexts("short", "Hoth", false).share, "◍");
  assert.equal(buttonTexts("icons", "Hoth", false).share, "◍");
  for (const level of ["full", "short", "icons"]) assert.equal(buttonTexts(level, "Hoth", false, null, [], true).share, "◍ sharing");
  // The button counts in the fit: it can cost words, never be clipped.
  assert.equal(stripFit(100000, 0, "Hoth", false), "full");
  assert.equal(stripFit(100000, 0, "Hoth", false, [], true), "full");
  assert.equal(stripFit(1, 0, "Hoth", false), "icons");
  const widest = (share) => ["full", "short", "icons"].map((lv) => Object.values(buttonTexts(lv, "Hoth", false, null, [], share)).flat().join("").length);
  assert.ok(widest(true)[2] > widest(false)[2]);
});

test("toasts name no one while sharing", () => {
  const report = { done: ["A", "B"], blocked: ["C"] };
  assert.equal(awayToast(report).body, "✓ 2 done: A, B · ✋ 1 waiting: C");
  assert.equal(awayToast(report, true).body, "✓ 2 done · ✋ 1 waiting");
  const rows = [{ address: "t1", name: "acme", status: "done", attention: { since: 10 } }];
  assert.match(focusDigest({ since: 0 }, rows, 60_000).text, /finished: acme$/);
  assert.equal(focusDigest({ since: 0 }, rows, 60_000, true).text, "While you focused (1m): 1 finished");
});

async function start(config, prior = {}) {
  host.shared = { ...prior };
  host.sets = [];
  host.runs = [];
  host.props = {};
  host.layout = null;
  host.layouts = [];
  host.files = config === undefined ? {} : { "/home/test/.config/herdr-kit/config.json": JSON.stringify(config) };
  const cx = fakeCx();
  const view = new Signals();
  const log = console.log;
  console.log = () => {};
  try {
    view.init({}, cx);
    for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r));
  } finally {
    console.log = log;
  }
  return { view, cx };
}

test("the share command toggles kit.share", async () => {
  const { view, cx } = await start();
  assert.equal(host.shared["kit.share"], false);
  view.command("share", cx);
  assert.equal(host.shared["kit.share"], true);
  view.command("share", cx);
  assert.equal(host.shared["kit.share"], false);
});

test("share mode starts off, even when shared state says on, unless config share_mode is true", async () => {
  await start(undefined, { "kit.share": true });
  assert.equal(host.shared["kit.share"], false);
  await start({ share_mode: true });
  assert.equal(host.shared["kit.share"], true);
  await start({ share_mode: "yes" });
  assert.equal(host.shared["kit.share"], false);
});

test("share_mode is documented: config.example.json, the Config table and the key", () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.equal(JSON.parse(read("config.example.json")).share_mode, false);
  assert.match(read("docs/settings.md"), /\| `share_mode` \| `false` \|/);
  assert.match(read("docs/keys.md"), /\| `cmd-shift-h` \|/);
});
