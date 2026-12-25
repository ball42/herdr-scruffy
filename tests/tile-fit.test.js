// A narrow grid tile keeps its "▶ N terminals · Open" button whole: the header gives up other items first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: KitPane } = await import("../herdr/mods/kit-pane/main.js");
const { METRICS, tilePlan, tileNeed, textPx } = await import("../herdr/mods/kit-pane/fit.js");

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
const folderIn = (el) => words(el).find((w) => /(^|\/)repo$/.test(w));
const hasFolder = (el) => Boolean(folderIn(el));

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
  assert.ok(hasIcon(el), "the program's icon still fits; the folder's empty gap is what goes first");
  // Narrower still, the icon gives way before the name, the state or the buttons.
  const less = tileAt(285).el;
  assert.ok(!hasIcon(less) && !hasFolder(less) && byId(less, "kp-run-p1") && words(byId(less, "kp-behind-p1")).includes("▶ 2 · Open"));
  assert.ok(hasIcon(tileAt(400).el) && hasFolder(tileAt(1100).el));
});

test("a narrow tile whose Run and Open wait for the focus view keeps both, in shorter words", () => {
  const now = Date.now();
  const at = (width) => {
    const { view } = tileAt(null);
    host.shared["kit.runLaunch"] = { "t1:Build the production site bundle": { at: now, was: "", n: 1 } };
    host.shared["kit.afterView"] = { view: "focus", address: "t1", argv: ["zsh"], launch: { key: "t1:Build the production site bundle", label: "x", at: now }, next: [{ view: "focus", address: "t1" }] };
    call(view.render(fakeCx()), "on_size_change")({ width, height: 28 }, { notify() {} });
    const el = view.render(fakeCx());
    assert.ok(view.plan.need <= width, `${view.plan.need} px of ${width}`);
    assert.equal(byId(el, "kp-run-p1"), undefined);
    assert.equal(byId(el, "kp-behind-p1"), undefined);
    return words(el);
  };
  assert.ok(at(1600).includes("◌ Opening in Focus…"));
  const w = at(300);
  assert.ok(w.includes("◌ Focus…") && w.includes("2nd: Open"), w.join(" | "));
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
    icon: true, pin: false, name: "alpha-repo-worker", hint: "fix the flaky test", folder: "~/code/repo",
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

// What a Herdr window drew on 2026-12-22 (0.1.23, its own UI font, 12 px text at zoom 2, read off the picture to the half px).
const MEASURED = {
  12: { "alpha-repo-worker": 103, "tide tables": 58.5, "recipe import": 73, "Harbour Wall Watcher": 120, "illilliill": 30, "MWMWMWMW": 86, "fix the flaky test": 89.5, "rework the login form validation": 173.5, "⚲": 8.5, "◆": 9 },
  11: { "▶ Build the production site bundle": 172, "▶ 2/3 Deploy it to the test server": 167.5, "+1 on the rail": 63, "⚠ waits on step 1": 88, "✗ exit 1 · 4m ago": 80, "◆ Which version should this release be?": 200 },
  10.5: { "Needs you": 51, "■ Stopped without finishing": 132, "■ Stopped": 49, "· 4m": 20.5, "· 1h 25m": 40 },
};

test("a header's text is estimated from measured widths: never narrower than Herdr draws it, and barely wider", () => {
  for (const [px, list] of Object.entries(MEASURED)) {
    for (const [s, w] of Object.entries(list)) {
      const est = textPx(s, Number(px));
      assert.ok(est >= w - 0.5, `"${s}" at ${px} px: ${est} is under the ${w} drawn`);
      assert.ok(est <= w * 1.08 + 2, `"${s}" at ${px} px: ${est} is far over the ${w} drawn`);
    }
  }
  // A pill and a chip, border and padding included.
  for (const [s, w] of [["▶ Run", 46.5], ["Copy", 40.5], ["✕", 22.5], ["▶ 2 terminals · Open", 118], ["▶ 2 · Open", 68]]) {
    const est = textPx(s, 11) + METRICS.PILL;
    assert.ok(est >= w - 0.5 && est <= w * 1.08 + 2, `the "${s}" button: ${est} for ${w}`);
  }
  for (const [s, w] of [["Opus 5.5", 53.5], ["Sonnet 5.5", 62.5], ["Haiku", 37.5], ["O", 18]]) {
    const est = textPx(s, 10.5) + METRICS.CHIP;
    assert.ok(est >= w - 0.5 && est <= w * 1.08 + 2, `the "${s}" chip: ${est} for ${w}`);
  }
  // A character nobody measured counts as the widest, so Open is never the one to clip.
  assert.equal(textPx("船", 12), 12);
  assert.equal(textPx(null, 12), 0);
});

test("a tile gives up no more than it must: a part given up early comes back when a later one made the room", () => {
  const { el, view } = tileAt(430);
  assert.ok(words(el).includes("O"), "the model's letter is back once the Run card's words went");
  assert.ok(hasIcon(el) && words(el).includes("▶ 2 terminals · Open"));
  // Whatever is still left out has no room: adding it back alone would clip Open.
  const PX = { x: 30, card: 18, model: 26, waited: 28 };
  for (const width of [300, 340, 380, 400, 420, 460, 500, 560, 640]) {
    const { view: v } = tileAt(width);
    assert.ok(v.plan.need <= width, `${width}: needs ${v.plan.need}`);
    for (const k of v.plan.drop) if (PX[k]) assert.ok(v.plan.need + PX[k] > width - 1, `${width}: ${k} would fit in the ${width - v.plan.need} px left`);
  }
  assert.equal(view.width, 430);
});

const NOW = 1_000_000;
/** A blocked agent's tile whose Run card is in `state`, or waits on a step that is missing. */
function withRun(width, state, over = {}) {
  const real = Date.now;
  Date.now = () => NOW;
  try {
    const run = { ...card("Build the production site bundle"), state, ...over };
    return { ...tileAt(width, [blocked({ runs: [run] })]), run };
  } finally { Date.now = real; }
}
const HELD = [
  ["was stopped", { state: "stopped", ended: NOW - 1000, log: "/x" }, {}, "kp-run-p1", ["✗ stopped", "Its terminal closed before it finished."]],
  ["is running", { state: "running", since: NOW - 754_000 }, {}, "kp-live-p1", ["running 12:34"]],
  ["waits on a step", null, { step: 2, of: 2 }, "kp-wait-p1", ["⚠ waits on step 1"]],
];

test("a 300 px tile whose Run card was stopped, is running or waits on a step needs no more than 300 px", () => {
  for (const [what, state, over, id, tip] of HELD) {
    const { el, view } = withRun(300, state, over);
    assert.ok(view.plan.need <= 300, `${what}: needs ${view.plan.need} px`);
    assert.ok(words(byId(el, "kp-behind-p1")).includes("▶ 2 · Open"), `${what}: Open keeps its word`);
    const at = byId(el, id);
    assert.ok(at, `${what}: ${id} is drawn`);
    for (const w of tip) assert.ok(call(at, "tooltip").includes(w), `${what}: "${w}" in its tooltip`);
    assert.match(words(at)[0], /^[▶⚠◌✗] \S/, `${what}: a glyph and a word`);
    assert.ok(words(el).includes("Needs you"), what);
  }
});

test("at 190 px a blocked tile keeps its state, its Run and a glyph and a count to its terminals", () => {
  for (const [what, state, over, id] of [["is new", null, {}, "kp-run-p1"], ...HELD]) for (const width of [190, 193, 220, 250, 276]) {
    const { el, view } = withRun(width, state, over);
    const where = `${what}, ${width} px`;
    assert.ok(view.plan.need <= width, `${where}: needs ${view.plan.need} px`);
    const b = byId(el, "kp-behind-p1");
    assert.ok(words(b).some((w) => w.startsWith("▶ 2")), `${where}: ${words(b)}`);
    assert.match(call(b, "accessibility_label"), /2 terminals.* · Open$/);
    assert.ok(call(b, "tooltip").includes("2 terminals"));
    assert.ok(byId(el, id), `${where}: ${id}`);
    assert.ok(words(el).includes("Needs you"), `${where}: the state keeps its word`);
    // Whatever the header left out, the name can still be read and heard.
    if (!words(el).includes("alpha-repo-worker")) {
      assert.ok(call(byId(el, "kp-need-p1"), "tooltip").includes("alpha-repo-worker"), where);
      assert.ok(call(b, "accessibility_label").includes("alpha-repo-worker"), where);
    }
  }
});

test("at 190 px it holds for a stopped agent, a pinned one, and requests that wait for the focus view", () => {
  for (const a of [blocked({ stopped: { since: 1, words: "x" } }), blocked({ pinned: true }), blocked({ pinned: true, runs: [{ ...card("Build"), state: { state: "stopped", ended: 1, log: "/x" } }] })]) {
    const { el, view } = tileAt(190, [a]);
    assert.ok(view.plan.need <= 190, `needs ${view.plan.need}`);
    assert.ok(words(el).includes(a.stopped ? "■ Stopped" : "Needs you"));
  }
  const now = Date.now();
  const { view } = tileAt(null);
  host.shared["kit.runLaunch"] = { "t1:Build the production site bundle": { at: now, was: "", n: 1 } };
  host.shared["kit.afterView"] = { view: "focus", address: "t1", argv: ["zsh"], launch: { key: "t1:Build the production site bundle", label: "x", at: now }, next: [{ view: "focus", address: "t1" }] };
  call(view.render(fakeCx()), "on_size_change")({ width: 190, height: 28 }, { notify() {} });
  const el = view.render(fakeCx());
  assert.ok(view.plan.need <= 190, `needs ${view.plan.need}`);
  const w = words(byId(el, "kp-open-wait-p1"));
  assert.deepEqual(w, ["◌ 2"]);
  assert.ok(call(byId(el, "kp-open-wait-p1"), "tooltip").includes("2nd: Open"));
  assert.deepEqual(words(byId(el, "kp-run-wait-p1")), ["◌ Run"]);
  assert.ok(call(byId(el, "kp-run-wait-p1"), "tooltip").includes("◌ Opening in Focus…"));
});

test("at 190 px a log that waits for the focus view gives its room to Retry, which says so", () => {
  const run = { ...card("Build"), state: { state: "stopped", ended: 1, log: "/x" } };
  const { view } = tileAt(null, [blocked({ runs: [run] })]);
  host.shared["kit.afterView"] = { view: "focus", address: "t1", argv: ["less", "-R", "/x"], log: "/x" };
  call(view.render(fakeCx()), "on_size_change")({ width: 190, height: 28 }, { notify() {} });
  const el = view.render(fakeCx());
  assert.ok(view.plan.need <= 190, `needs ${view.plan.need}`);
  const go = byId(el, "kp-run-p1");
  assert.deepEqual(words(go), ["▶ Retry"]);
  for (const w of ["Opening in Focus", "✗ stopped"]) assert.ok(call(go, "tooltip").includes(w) && call(go, "accessibility_label").includes(w), w);
});

test("the flare stays inside the narrowest tile's smaller side padding, off its words", () => {
  for (const [width, small] of [[190, true], [400, false]]) {
    const { el } = tileAt(width);
    const px = call(el, "px");
    const flare = walk(el).find((e) => e !== el && call(e, "border_l") !== undefined);
    assert.equal(px, small ? 6 : 10);
    assert.ok(call(flare, "border_l") < px && call(flare, "border_r") < px, `${width}`);
  }
});

test("the Run row's own words never outgrow what the plan counted: the header is drawn no wider than its tile", async () => {
  const { across, around } = await import("./support/across.js");
  const { kidsOf } = await import("./support/layout.js");
  for (const [what, state, over] of [["is new", null, {}], ...HELD]) for (const width of [190, 230, 300, 340, 400]) {
    const { el, view } = withRun(width, state, over);
    // The bar's words are in a part of their own that gives way; its children and the ⋯ are what must fit.
    const [said, dots] = kidsOf(el);
    const wide = around(el) + kidsOf(said).reduce((s, k) => s + across(k) + call(el, "gap"), 0) + across(dots);
    assert.ok(wide <= width + 1, `${what} at ${width}: drawn ${wide}, planned ${view.plan.need}`);
    assert.equal(call(dots, "id"), "kp-menu-p1");
  }
});

const calm = (over = {}) => blocked({ name: "alpha", status: "idle", attention: { kind: null }, card: null, ask: null, hint: null, runs: [], ...over });
test("a title bar draws the folder with its last part readable, or not at all", async () => {
  const { across, around } = await import("./support/across.js");
  const { kidsOf } = await import("./support/layout.js");
  const seen = new Set();
  const KINDS = {
    calm: calm(), "with a hint": calm({ hint: "fix the flaky test" }), working: calm({ status: "working" }), snoozed: calm({ snoozed: true, snooze_until: Date.now() + 3e6 }),
    done: calm({ status: "done", attention: { kind: "done", since: 1 }, card: "ask", ask_text: "Shall I go on and publish it?" }),
    hidden: calm({ runs: [card("Build")] }), blocked: blocked({ runs: [] }),
  };
  for (const [what, a] of Object.entries(KINDS)) for (let width = 190; width <= 900; width += 7) {
    const { view } = tileAt(width, [a]);
    if (what === "hidden") host.shared["kit.runsDismissed"] = { "t1:Build": true };
    const el = view.render(fakeCx());
    const [said] = kidsOf(el);
    const kids = kidsOf(said);
    const said1 = folderIn(el) ?? words(el).find((w) => w.includes("…") && !/Waking|Opening/.test(w));
    seen.add(said1);
    if (!said1) continue;
    const at = kids.findIndex((k) => words(k)[0] === said1);
    assert.ok(/(^~|^…)\/.*repo$|^repo$/.test(said1), `${what}, ${width}: "${said1}"`);
    const others = kids.filter((_, i) => i !== at).reduce((s, k) => s + across(k) + call(el, "gap"), 0);
    const room = width - around(el) - others - across(kidsOf(el)[1]) - call(el, "gap");
    assert.ok(room >= textPx(said1, 12) - 1, `${what}, ${width}: "${said1}" needs ${textPx(said1, 12)}, has ${room}`);
  }
  assert.ok(seen.has("~/some/deep/repo") && seen.has("…/deep/repo") && seen.has("…/repo") && seen.has(undefined), [...seen].join(" | "));
});

test("the folder's last part, when it alone is too long, is cut at its end and never under 40 px", async () => {
  const { FOLDER_LEAST, folderText } = await import("../herdr/mods/kit-pane/fit.js");
  assert.equal(FOLDER_LEAST, 40);
  assert.equal(folderText("~/code/a-very-long-repository-name", 39), null);
  assert.equal(folderText("~/code/a-very-long-repository-name", 90), "a-very-long-repository-name", "the title bar cuts it");
  assert.equal(folderText("~/code/kit", 12), null, "a short one with no room for it isn't cut to a mark");
  assert.equal(folderText("~/code/kit", 30), "…/kit");
  assert.equal(folderText("~", 9), "~");
  assert.equal(folderText("/", 9), "/");
  assert.equal(folderText("", 200), null);
  assert.equal(folderText("folder hidden", 200), "folder hidden");
});

test("two tiles of 338 and 227 px with a short name show the folder's name or none", () => {
  for (const width of [338, 227]) {
    const { el } = tileAt(width, [calm()]);
    assert.ok(!words(el).some((w) => w === "…" || w === "…/"), words(el).join(" | "));
  }
  assert.ok(hasFolder(tileAt(338, [calm()]).el));
});
