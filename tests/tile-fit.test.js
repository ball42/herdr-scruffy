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
  assert.ok(hasIcon(el), "the program's icon still fits; the folder's empty gap is what goes first");
  // Narrower still, the icon gives way before the name, the state or the buttons.
  const less = tileAt(285).el;
  assert.ok(!hasIcon(less) && !hasFolder(less) && byId(less, "kp-run-p1") && words(byId(less, "kp-behind-p1")).includes("▶ 2 · Open"));
  assert.ok(hasIcon(tileAt(400).el) && hasFolder(tileAt(400).el));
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
  const { el, view } = tileAt(400);
  assert.ok(words(el).includes("O"), "the model's letter is back once the Run card's words went");
  assert.ok(hasIcon(el) && words(el).includes("▶ 2 terminals · Open"));
  // Whatever is still left out has no room: adding it back alone would clip Open.
  const PX = { x: 30, card: 18, model: 26, waited: 28 };
  for (const width of [300, 340, 380, 400, 420, 460, 500, 560, 640]) {
    const { view: v } = tileAt(width);
    assert.ok(v.plan.need <= width, `${width}: needs ${v.plan.need}`);
    for (const k of v.plan.drop) if (PX[k]) assert.ok(v.plan.need + PX[k] > width - 1, `${width}: ${k} would fit in the ${width - v.plan.need} px left`);
  }
  assert.equal(view.width, 400);
});
