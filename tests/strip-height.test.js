// The spotlight's card strip is as tall as its cards need: herdr-signals/grid.js gives it a height, kit-rail
// draws the cards, and a mod can't measure text, so this adds up what the rail draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { across } from "./support/across.js";
import { kidsOf, layout } from "./support/layout.js";
import { STRIP, gridLayout, gridSignature, gridSpec, stripHeight } from "../herdr/mods/herdr-signals/grid.js";
import { shownRuns } from "../herdr/mods/herdr-signals/launch.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");

const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const num = (v) => (typeof v === "number" ? v : 0);

const RUN = { id: "a", label: "Build the site", command: "npm run build", state: null };
const waiting = (over = {}) => ({
  address: "t2", name: "bravo", space: "s1", space_name: "S", status: "blocked", tool: null, ctx_left: 80,
  attention: { kind: "blocked", since: 1, pulse: true }, card: "decide", ask: "Proceed?", ask_text: null, hint: null, pr: null, runs: [RUN], asks: [], snoozed: null, model: null, ...over,
});
const spot = { ...waiting(), address: "t1", name: "alpha", runs: [] };

/** The px the pointer's buttons take past one line: they wrap where the card has no room, which layout() doesn't play. */
function wraps(card) {
  const acts = kidsOf(card).find((k) => String(last(k, "id")).startsWith("rail-acts-"));
  if (!acts) return 0;
  let [lines, x] = [1, 0];
  for (const w of kidsOf(acts).map((k) => across(k))) { if (x && x + 5 + w > 192) { lines++; x = w; } else x += (x ? 5 : 0) + w; }
  return (lines - 1) * (11 * 1.3 + 4 + 5);
}

/** How much of the strip block a card needs: the card, with the strip's own padding and border around it. */
function needs(a, { hover = false, dismissed = null, more = {}, tall = null } = {}) {
  resetHost();
  host.props = { strip: true };
  host.themeJson = JSON.stringify({ foreground: "#ffffff", background: "#000000", raised: "#222222", chrome: "#111111", muted: "#aaaaaa", dim: "#888888", hover: "#ffffff0e", selected: "#ffffff17", border: "#444444", accent: "#8fbf6a" });
  host.panes = [{ pane: "p2", terminal: "t2", cwd: "/x" }];
  host.shared = { "herdr-kit": { agents: [spot, a], current_space: "s1" }, "kit.grid": { spotlight: "t1" }, "kit.view": "grid", ...more, ...(dismissed ? { "kit.runsDismissed": dismissed } : {}) };
  const cx = { ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }) };
  const r = new Rail();
  r.init({}, cx);
  if (hover) r.hoverCard = a.address;
  let root = r.render(cx);
  if (tall) { last(root, "on_size_change")({ width: 700, height: tall }, cx); root = r.render(cx); }
  host.props = {};
  const find = (el) => {
    if (Array.isArray(el)) return el.map(find).find(Boolean);
    if (!Array.isArray(el?.calls)) return null;
    if (last(el, "id") === `rail-${a.address}`) return el;
    return el.calls.flatMap(([, ...x]) => x).map((x) => (typeof x === "function" ? null : find(x))).find(Boolean) ?? null;
  };
  const card = find(root);
  needs.card = card;
  assert.ok(card, "the card is drawn in the strip");
  assert.equal(typeof last(card, "line_height"), "number", "its line height is the kit's own, so its height is known");
  return layout(card) + wraps(card) + num(last(root, "py")) * 2 + num(last(root, "border_t"));
}
const block = (cards, dismissed) => {
  const spec = gridSpec([spot, ...cards], "s1", [], "t1");
  spec.strip = stripHeight(spec.cards, shownRuns(spec.cards, dismissed));
  const base = { id: "root", type: "row", children: [{ id: "main", type: "block" }] };
  const find = (n) => (n.id === "grid-cards" ? n : (n.children ?? []).map(find).find(Boolean));
  return { px: find(gridLayout(base, spec)).size.px, sig: gridSignature(spec) };
};

test("a waiting agent's card with one Run card fits the strip whole, its bottom border too", () => {
  const a = waiting();
  const need = needs(a);
  assert.ok(need > STRIP.plain, `it needs ${need} px, more than the old 104`);
  assert.ok(need <= block([a]).px, `${need} px in ${block([a]).px}`);
});

test("so it does with an add-on's hint line, and with the buttons the pointer adds", () => {
  for (const [what, a, o] of [["a hint", waiting({ hint: "ABC-1 in review" }), {}], ["the pointer on it", waiting(), { hover: true }]]) {
    const need = needs(a, o);
    assert.ok(need <= block([a]).px, `${what}: ${need} px in ${block([a]).px}`);
  }
});

test("a waiting card without a Run fits the short strip, so the terminal above keeps its room", () => {
  const a = waiting({ runs: [], hint: "ABC-1 in review" });
  assert.equal(block([a]).px, STRIP.plain);
  assert.ok(needs(a) <= STRIP.plain, `${needs(a)} px`);
});

const RUN2 = { id: "b", label: "Ship it", command: "npm run ship", state: null };
const SET = [1, 2, 3].map((step) => ({ id: `s${step}`, label: `Step ${step}`, command: `make ${step}`, step, of: 3, state: null }));
const clean = { state: "done", exit: 0, ended: 1 };
const words = (el, out = []) => {
  if (typeof el === "string") out.push(el);
  else if (Array.isArray(el)) for (const x of el) words(x, out);
  else for (const [k, ...a] of el?.calls ?? []) if (k === "child" || k === "children") words(a, out);
  return out;
};

test("two Run cards, or a set of three, fit the strip: what fits is whole, and the card says how many more there are", () => {
  for (const [what, a, want, not] of [
    ["two cards", waiting({ runs: [RUN, RUN2] }), ["▶ Build the site", "▶ Run", "Copy", "✕", "+1 more on the rail"], ["▶ Ship it"]],
    ["two cards, the first ran clean", waiting({ runs: [{ ...RUN, state: clean }, RUN2] }), ["▶ Ship it", "▶ Run", "+1 more on the rail"], []],
    ["five cards", waiting({ runs: [RUN, RUN2, ...[3, 4, 5].map((n) => ({ ...RUN, id: `r${n}` }))] }), ["+4 more on the rail"], ["▶ Ship it"]],
    ["a set of three", waiting({ runs: SET }), ["In order · 3 steps", "▶ Run all 3", "1/3 Step 1", "▶ Run", "+2 more on the rail"], ["2/3 Step 2"]],
    ["a set whose first step ran", waiting({ runs: [{ ...SET[0], state: clean }, SET[1], SET[2]] }), ["2/3 Step 2", "+2 more on the rail"], ["3/3 Step 3"]],
    ["a set with a step missing", waiting({ runs: SET.slice(1) }), ["⚠ step 1 missing", "2/3 Step 2", "+1 more on the rail"], []],
    ["a set and a card", waiting({ runs: [...SET, RUN] }), ["1/3 Step 1", "+3 more on the rail"], ["▶ Build the site"]],
  ]) for (const extra of [{}, { hint: "ABC-1 in review" }, { hint: "ABC-1", pr: { state: "OPEN", number: 4, url: "https://example.com/4" } }]) for (const hover of [false, true]) {
    const card = { ...a, ...extra };
    const need = needs(card, { hover });
    const where = `${what} ${JSON.stringify(Object.keys(extra))}${hover ? ", the pointer on it" : ""}`;
    assert.ok(need <= block([card]).px, `${where}: ${need} px in ${block([card]).px}`);
    const drawn = words(needs.card);
    for (const w of want) assert.ok(drawn.includes(w), `${where}: "${w}" in ${drawn.join(" | ")}`);
    for (const w of not) assert.ok(!drawn.includes(w), `${where}: no "${w}"`);
  }
});

test("one Run card with a hint line and the pointer on it fits whole", () => {
  const a = waiting({ hint: "ABC-1 in review" });
  assert.ok(needs(a, { hover: true }) <= block([a]).px, `${needs(a, { hover: true })} px in ${block([a]).px}`);
});

test("a finished agent's card with its question, last words and two Run cards fits too", () => {
  const a = waiting({ status: "done", attention: { kind: "done", since: 1, pulse: true }, card: "ask", ask: null, ask_text: "Ship it?", said: "All set.", runs: [RUN, RUN2], hint: "ABC-1" });
  assert.ok(needs(a, { hover: true }) <= block([a]).px, `${needs(a, { hover: true })} px in ${block([a]).px}`);
});

test("the rows a card adds when something went wrong fit too, with the pointer on it", () => {
  const lost = { state: "done", exit: 1, ended: 1, note: { sent: "no", message: "m" } };
  const stopped = { status: "done", attention: { kind: "blocked", since: 1, pulse: true }, card: null, ask: null, stopped: { since: 1, words: "x".repeat(170) } };
  for (const [what, a] of [
    ["stopped without finishing", waiting(stopped)],
    ["stopped, with a hint and two Run cards", waiting({ ...stopped, hint: "ABC-1", runs: [RUN, RUN2] })],
    ["a run whose terminal closed", waiting({ runs: [{ ...RUN, state: { state: "stopped" } }] })],
    ["a run that failed", waiting({ runs: [{ ...RUN, state: { state: "done", exit: 1, ended: 1, log: "/x" } }] })],
    ["a result that didn't arrive", waiting({ runs: [{ ...RUN, state: lost }] })],
    ["a set with a result that didn't arrive", waiting({ runs: [{ ...SET[0], state: lost }, SET[1], SET[2]] })],
    ["a machine out of reach", waiting({ status: "away", away: { machine: "studio", since: 1, when: "3:40p", why: null, wanted: true }, attention: { kind: null }, card: null, ask: null, said: "May I?", hint: "ABC-1", runs: [{ ...RUN, state: { state: "away" } }, RUN2] })],
    ["little context left", waiting({ status: "done", attention: { kind: "done", since: 1, pulse: true }, ask: null, ctx_left: 9, hint: "ABC-1", runs: [RUN] })],
  ]) for (const hover of [false, true]) {
    const need = needs(a, { hover });
    assert.ok(need <= block([a]).px, `${what}${hover ? ", hovered" : ""}: ${need} px in ${block([a]).px}`);
  }
});

test("a set that all ran clean doesn't hide the Run card still to run", () => {
  const a = waiting({ runs: [...SET.map((r) => ({ ...r, state: clean })), RUN] });
  assert.ok(needs(a, { hover: true }) <= block([a]).px);
  const drawn = words(needs.card);
  assert.ok(drawn.includes("▶ Build the site") && drawn.includes("+3 more on the rail"), drawn.join(" | "));
});

test("hidden Run cards keep their Show button beside the count of the rest", () => {
  const a = waiting({ runs: [RUN, RUN2, { ...RUN, id: "c" }] });
  const dismissed = { "t2:c": true };
  const need = needs(a, { hover: true, dismissed });
  assert.ok(need <= block([a], dismissed).px, `${need} px in ${block([a], dismissed).px}`);
  const drawn = words(needs.card);
  assert.ok(drawn.includes("+1 more on the rail · 1 hidden") && drawn.includes("Show"), drawn.join(" | "));
});

test("Run cards waiting for the focus view fit too, and their words fit the card's width", async () => {
  const { textPx, METRICS } = await import("../herdr/mods/kit-pane/fit.js");
  const failed = { state: "done", exit: 1, ended: 1, log: "/x" };
  const ask = (o) => ({ view: "focus", address: "t2", argv: ["zsh"], ...o });
  const log = ask({ argv: ["less", "-R", "/x"], log: "/x" });
  for (const [runs, n, key, wide] of [[[{ ...RUN, state: failed }], 1, "t2:a", ["◌ Opening in Focus…", "2nd: log"]], [SET, 3, "t2:s1", ["◌ Opening in Focus…"]]]) {
    const a = waiting({ runs });
    const run = ask({ launch: { key, label: "x", at: Date.now() } });
    const more = { "kit.runLaunch": { [key]: { at: Date.now(), was: n === 1 ? ["done", 1, undefined, undefined, 1].join("|") : "", n } }, "kit.afterView": { ...run, next: [log] } };
    const need = needs(a, { hover: true, more });
    assert.ok(need <= block([a]).px, `${need} px in ${block([a]).px}`);
    const drawn = words(needs.card);
    for (const w of wide) assert.ok(drawn.includes(w), `"${w}" in ${drawn.join(" | ")}`);
    const px = wide.reduce((s, w) => s + textPx(w, METRICS.SMALL) + METRICS.PILL + 5, 0);
    assert.ok(px <= 200, `the buttons need ${px} px of the card's 200`);
  }
});

const STOPPED = { status: "done", attention: { kind: "blocked", since: 1, pulse: true }, card: null, ask: null, stopped: { since: 1, words: "x".repeat(170) } };
const ENDED = { status: "done", attention: { kind: "done", since: 1, pulse: true }, card: "ask", ask: null, ask_text: "Ship it?", said: "All set." };

test("a card with nearly every line, a set and the pointer on it fits the strip whole", () => {
  for (const [what, a] of [
    ["stopped, a hint, a PR and a set", waiting({ ...STOPPED, hint: "ABC-1", pr: PR, runs: SET })],
    ["finished, a question, last words, a hint, a PR, little context and a set", waiting({ ...ENDED, hint: "ABC-1", pr: PR, ctx_left: 9, runs: SET })],
  ]) for (const hover of [false, true]) {
    const need = needs(a, { hover });
    assert.ok(need <= block([a]).px, `${what}${hover ? ", hovered" : ""}: ${need} px in ${block([a]).px}`);
  }
});

test("every mix of lines, Run cards and lost results fits, and the strip's limit is no taller than the tallest needs", () => {
  const lost = (batch) => ({ state: "done", exit: 1, ended: 1, log: "/x", note: { sent: "no", message: "m", batch } });
  const as = (state, runs = SET) => runs.map((r) => ({ ...r, state }));
  const mixes = [[RUN], [RUN, RUN2], SET, SET.slice(1), as(lost(1)), as(lost(3)), as(lost(1), SET.slice(1)), as(lost(3), SET.slice(1)), [{ ...RUN, state: lost(1) }, RUN2], as(clean, [RUN])];
  let tallest = 0;
  for (const runs of mixes) for (const over of [{}, STOPPED, ENDED, { ...ENDED, can_sleep: true }]) for (const hint of [null, "ABC-1"]) for (const pr of [null, PR]) for (const ctx_left of [80, 9]) {
    const a = waiting({ ...over, runs, hint, pr, ctx_left });
    const need = needs(a, { hover: true });
    const { px } = block([a]);
    assert.ok(need <= px, `${need} px in ${px}: ${words(needs.card).join(" | ")}`);
    tallest = Math.max(tallest, px);
  }
  assert.equal(tallest, STRIP.most);
});

test("only a card that needs the room makes the strip tall: one Run card still takes 148 px", () => {
  assert.equal(block([waiting()]).px, 148);
  assert.ok(block([waiting({ hint: "x", runs: SET })]).px <= 240);
});

test("the strip grows when a Run card comes and shrinks when the last one is dismissed, and the grid is laid out again", () => {
  const before = block([waiting({ runs: [] })]);
  const after = block([waiting()]);
  const gone = block([waiting()], { "t2:a": true });
  assert.equal(before.px, STRIP.plain);
  assert.equal(after.px, STRIP.runs);
  assert.ok(gone.px < after.px);
  assert.notEqual(before.sig, after.sig);
});

test("the spotlighted agent's own Run cards don't make the strip taller: it has no card there", () => {
  const spec = gridSpec([{ ...spot, runs: [RUN] }, waiting({ runs: [] })], "s1", [], "t1");
  assert.equal(stripHeight(spec.cards), STRIP.plain);
});

const finished = (over = {}) => waiting({ status: "done", attention: { kind: "done", since: 1, pulse: false }, card: "ask", ask: null, ask_text: "Ship it?", said: "All set.", runs: [], ...over });
const PR = { state: "OPEN", number: 4, url: "https://example.com/4" };
const LINK = { hint: "ABC-1 in review", badge: { url: "https://example.com/1" } };
const NO_RUN = {
  "a finished agent with a question and last words": finished(),
  "and an open PR": finished({ pr: PR }),
  "and little context": finished({ pr: PR, ctx_left: 9 }),
  "and a badge": finished({ pr: PR, ctx_left: 9, hint: "ABC-1 in review" }),
  "and a badge that is a link": finished({ pr: PR, ctx_left: 9, ...LINK }),
  "one that can sleep": finished({ can_sleep: true, pr: PR }),
  "one that can sleep, with little context": finished({ can_sleep: true, pr: PR, ctx_left: 9, ...LINK }),
  "a blocked agent with an open PR": waiting({ runs: [], pr: PR }),
  "a blocked agent with a PR and a badge": waiting({ runs: [], pr: PR, ...LINK }),
  "a working agent with a tool": waiting({ runs: [], status: "working", attention: { kind: null }, ask: null, card: null, tool: "Bash npm test", pr: PR, ...LINK }),
  "a machine out of reach": waiting({ runs: [], status: "away", away: { machine: "studio", since: 1, when: "3:40p", why: null, wanted: true }, attention: { kind: null }, card: null, ask: null, pr: PR, ...LINK }),
  "a settled one": finished({ settled: true, snoozed: true, pr: PR, ctx_left: 9 }),
};
const buttons = (el, out = []) => { if (typeof el !== "string") { if (last(el, "on_click")) out.push(last(el, "id")); for (const k of kidsOf(el)) buttons(k, out); } return out; };

test("a card without a Run card keeps every button whole, the pointer on it or not, in a strip whose height the pointer doesn't change", () => {
  for (const [what, a] of Object.entries(NO_RUN)) for (const told of [true, false]) for (const hover of [false, true]) {
    const px = block([a]).px;
    const where = `${what}${hover ? ", the pointer on it" : ""}`;
    const need = needs(a, { hover, tall: told ? px : null });
    assert.ok(need <= px, `${where}: ${need} px in ${px}`);
    const drawn = buttons(needs.card);
    if (a.pr) assert.ok(drawn.includes("pr-t2"), `${where}: its PR`);
    if (a.badge) assert.ok(drawn.includes("hint-t2"), `${where}: its badge`);
    if (a.ctx_left < 10 && !a.away) assert.ok(drawn.includes("rail-compact-t2"), `${where}: compact`);
    if (hover) assert.ok(drawn.some((id) => String(id).startsWith("rail-zz-t2")), `${where}: its snooze buttons`);
    if (hover && a.can_sleep) assert.ok(drawn.includes("rail-sleep-t2"), `${where}: Sleep`);
  }
});

test("the question is the last of a card's words to give way, and nothing is dropped where the strip has the room", () => {
  const a = NO_RUN["and little context"];
  needs(a, { hover: true, tall: block([a]).px });
  assert.ok(words(needs.card).includes("? Ship it?"), words(needs.card).join(" | "));
  needs(a, { hover: true, tall: 312 });
  const all = words(needs.card).join(" | ");
  assert.ok(/Ship it/.test(all) && /All set/.test(all) && /done .* ago/.test(all), all);
  const plain = finished();
  assert.equal(block([plain]).px, STRIP.plain, "an ordinary card doesn't make the strip taller");
  needs(plain);
  assert.ok(/All set/.test(words(needs.card).join(" | ")), "and says it all until the pointer is on it");
});

test("a card whose Run cards are all hidden keeps Show whole, with the pointer on it too", () => {
  for (const over of [{}, { pr: PR, ctx_left: 9 }]) for (const hover of [false, true]) {
    const a = finished({ ...over, runs: [RUN] });
    const dismissed = { "t2:a": true };
    const { px } = block([a], dismissed);
    const need = needs(a, { hover, dismissed, tall: px });
    assert.ok(need <= px, `${need} px in ${px}`);
    assert.ok(buttons(needs.card).includes("runs-show-t2"));
  }
});

test("Sleep takes a line of its own beside the snooze buttons, and a card with a Run card has room for it", () => {
  const a = finished({ can_sleep: true, runs: [RUN], pr: PR, hint: "ABC-1", ctx_left: 9 });
  const { px } = block([a]);
  assert.ok(needs(a, { hover: true, tall: px }) <= px, `${needs(a, { hover: true, tall: px })} px in ${px}`);
});
