// A narrow grid tile keeps its "▶ N terminals · Open" button whole: the header gives up other items first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: KitPane } = await import("../herdr/mods/kit-pane/main.js");
const { tilePlan, tileNeed } = await import("../herdr/mods/kit-pane/fit.js");

function walk(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) walk(x, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  out.push(el);
  for (const [, ...args] of el.calls) for (const x of args) if (typeof x !== "function") walk(x, out);
  return out;
}
const call = (el, name) => el?.calls.filter(([k]) => k === name).at(-1)?.[1];
const words = (el) => walk(el).flatMap((e) => e.calls.filter(([k, v]) => k === "child" && typeof v === "string").map(([, v]) => v));
const byId = (el, id) => walk(el).find((e) => call(e, "id") === id);

const ME = { pane: "p1", terminal: "t1", tab: "tab1", cwd: "/home/test/some/deep/repo", title: "claude", name: null, status: "blocked", program: { name: "claude", agent: true, icon: "icons/claude.svg", tint: true } };
const RUN = { pane: "p2", terminal: "t2", tab: "tab1", title: "zsh", name: "▶ Build", status: null, program: { name: "zsh", shell: true } };
const SHELL = { pane: "p3", terminal: "t3", tab: "tab1", title: "zsh", name: null, status: null, program: { name: "zsh", shell: true } };
const card = (label, more = {}) => ({ id: label, label, command: "npm run build -- --prod", state: null, ...more });

function blocked(over = {}) {
  return {
    address: "t1", name: "alpha-repo-worker", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 80,
    attention: { kind: "blocked", since: 999_000, pulse: false }, card: "run", ask: "Run the build and tell me what it says?",
    ask_text: null, hint: "fix the flaky test", pr: null, snoozed: null,
    model: { family: "opus", label: "Opus 5.5", short: "Opus", letter: "O" },
    runs: [card("Build the production site bundle"), card("Deploy it")],
    ...over,
  };
}

const hasIcon = (el) => walk(el).some((e) => call(e, "svg_path") === "icons/claude.svg");
const hasFolder = (el) => words(el).some((w) => w.endsWith("/some/deep/repo"));

/** The tile drawn at `width` px, as Herdr reports it through on_size_change. */
function tileAt(width, agents = [blocked()]) {
  resetHost();
  host.themeJson = JSON.stringify({ colors: {} });
  host.props = "t1";
  host.panes = [ME, RUN, SHELL];
  host.shared["herdr-kit"] = { agents };
  host.shared["kit.view"] = "grid";
  const v = new KitPane();
  const cx = fakeCx();
  v.init({}, cx);
  const first = v.render(cx);
  if (width != null) call(first, "on_size_change")({ width, height: 28 }, { notify() {} });
  return { el: v.render(cx), view: v };
}

test("a 3-column tile (about 400 px) with a blocked agent, a Run card and two terminals behind still shows Open whole", () => {
  const { el, view } = tileAt(400);
  const b = byId(el, "kp-behind-p1");
  assert.ok(b, "the Open button is drawn");
  assert.ok(words(b).some((w) => w.endsWith("Open")), "it says Open");
  assert.equal(view.width, 400);
  assert.ok(view.plan.need <= 400, `the header needs ${view.plan.need} px of 400`);
  // What gave way: the repeats first, so the state, the Run button and the way out stay.
  assert.ok(words(el).includes("Needs you"), "the state keeps its word");
  assert.ok(byId(el, "kp-run-p1"), "the Run button stays");
  assert.equal(byId(el, "kp-cp-p1"), undefined, "Copy gave way");
  assert.ok(!words(el).some((w) => w.includes("on the rail")), "+N on the rail gave way");
});

test("a 4-column tile (about 300 px) gives up all it can, and Open keeps its glyph, count and word", () => {
  const { el, view } = tileAt(300);
  assert.ok(words(byId(el, "kp-behind-p1")).includes("▶ 2 · Open"));
  assert.equal(view.plan.behind, "short");
  // The floor: a short name, the state's glyph and word, Run and Open.
  assert.ok(view.plan.need <= 300, `the floor is ${view.plan.need} px`);
  assert.ok(words(el).includes("Needs you"), "the state keeps its word, even here");
  assert.ok(words(el).includes("alpha-repo-worker"), "the name stays, cut short");
  assert.ok(byId(el, "kp-run-p1"), "the Run button stays");
  assert.ok(!hasFolder(el), "the folder had no width left, so its gap goes too");
  assert.ok(!hasIcon(el), "the program's icon gives way before the name, the state or the buttons");
  // A few px wider, the icon still fits; the folder's empty gap is what goes first.
  const more = tileAt(305).el;
  assert.ok(hasIcon(more) && !hasFolder(more));
  assert.ok(hasIcon(tileAt(400).el) && hasFolder(tileAt(400).el));
});

test("a wide tile gives nothing up", () => {
  const { el, view } = tileAt(1600);
  assert.equal(view.plan.drop.size, 0);
  assert.ok(byId(el, "kp-cp-p1"), "Copy shows");
  assert.ok(words(el).includes("▶ 2 terminals · Open"));
  assert.ok(words(el).includes("+1 on the rail"));
});

test("before Herdr reports the width, the header is drawn as before", () => {
  const { el, view } = tileAt(null);
  assert.equal(view.plan, null);
  assert.ok(byId(el, "kp-cp-p1"));
});

test("tilePlan gives way in order: the repeats, then the extra buttons, then words get shorter", () => {
  const parts = {
    icon: true, pin: false, name: "alpha-repo-worker", hint: "fix the flaky test", folder: true,
    model: { full: "Opus 5.5", short: "Opus", letter: "O" }, spinner: false,
    blocked: { card: true, word: "Needs you", short: "Needs you", waited: "· 4m", ask: "Run the build and tell me what it says?" },
    run: { label: "▶ Build the production site bundle", notes: [], go: "▶ Run", all: null, log: false, copy: "Copy", x: true, more: "+1 on the rail" },
    behind: { full: "▶ 2 terminals · Open", short: "▶ 2 · Open" },
  };
  const wide = tilePlan(2000, parts);
  assert.equal(wide.drop.size, 0);
  assert.equal(wide.model, "full");
  assert.equal(wide.behind, "full");
  const mid = tilePlan(tileNeed(parts, wide) - 1, parts);
  assert.deepEqual([...mid.drop], ["more"], "the first thing to go is the count of cards on the rail");
  const narrow = tilePlan(400, parts);
  assert.ok(narrow.need <= 400);
  assert.ok(!narrow.drop.has("behind"), "Open is never dropped");
  assert.ok(!narrow.drop.has("go"), "the Run button is never dropped");
  assert.equal(tilePlan(undefined, parts), null, "no width, no plan");
});
