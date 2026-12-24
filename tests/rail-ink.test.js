// Every word on the rail reads 4.5:1 on what is under it: the row you're in, the others, an open card
// and what stands outside the trays, in every scene, night and day, over a solid rail and over a
// picture. A picture can be any colour, so it is drawn as black and as white: a word whose fill lets
// it through fails on one of them. Only a mark (✋, ✓, ◆) may be in the scene's own state colour.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { hoverFill, last, over, words } from "./support/ink.js";
import { DONE, contrast, hereTones } from "../herdr/mods/herdr-signals/colour.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const look = await import("../herdr/mods/kit-rail/look.js");
const { agentLine } = await import("../herdr/mods/kit-rail/lines.js");
const { trayLook } = await import("../herdr/mods/kit-rail/tray.js");

const PANELS = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));
const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

const agent = (over = {}) => ({
  address: "t1", name: "alpha", space: "s1", space_name: "S", status: "idle", tool: null, ctx_left: 25, subagents: 2, plan_progress: { done: 1, total: 3 }, cold: 400,
  attention: { kind: null, since: null, pulse: false }, card: null, ask: null, ask_text: null, said: null, hint: null, pr: null, runs: [], asks: [], snoozed: null, model: null, ...over,
});
const RUNS = [{ id: "a", label: "Build", command: "make", state: null }, { id: "b", label: "Ship", command: "make ship", state: { state: "done", exit: 0, ended: 1 } }];
const SET = [1, 3].map((step) => ({ id: "s" + step, label: "Step " + step, command: "make " + step, step, of: 3, state: null }));
const working = { status: "working", tool: "Edit hourly.ts" };
const done = { status: "done", attention: { kind: "done", since: 1, pulse: false } };
const blocked = { status: "blocked", attention: { kind: "blocked", since: 1, pulse: false }, ask: "Proceed?" };
const PERM = { options: [{ n: 1, label: "Yes" }, { n: 2, label: "No" }], deny: 2, question: "Allow it?" };
const MENU = { questions: [{ question: "Which one?", header: "Pick", multi: true, options: [{ label: "A", description: "the first" }] }, { question: "And then?", header: "Then", options: [{ label: "B", description: "the next" }] }] };

function rail(t, scene) {
  resetHost();
  host.themeJson = JSON.stringify(t);
  const here = hereTones(t, SCENES[scene].needs, DONE);
  host.shared["kit.here"] = here;
  host.shared["kit.scene"] = scene;
  host.panes = [{ pane: "p1", terminal: "t1", cwd: "/x" }];
  const r = new Rail();
  r.init({}, { ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }) });
  r.width = 500;
  look.useTheme(t, scene, null, here);
  return r;
}
const open = (r, a, t, current, o = {}) => {
  r.answer.open = { address: "t1", key: "k", q: 0, answers: [{ picks: [1] }, { picks: [] }], shown: null, tail: ["npm test", "41 passed"], tailOpen: true, read: true, error: null, moved: true, sending: false, perm: null, ...o };
  return r.expanded(a, t, current);
};
const AWAY = { status: "away", away: { machine: "studio", since: 1, when: "3:40p", why: null, wanted: true }, attention: { kind: null, since: null, pulse: false }, said: "I pushed it.", runs: [{ ...RUNS[0], state: { state: "away" } }] };
const rows = {
  quiet: (r, t, on) => r.quiet(agent(working), t, on),
  "quiet, idle": (r, t, on) => r.quiet(agent(), t, on),
  "quiet, snoozed": (r, t, on) => r.quiet(agent({ snoozed: true, snooze_until: Date.now() + 9e5 }), t, on),
  card: (r, t, on) => r.card(agent({ ...working, runs: RUNS, hint: "note" }), t, on, true),
  "card with a set": (r, t, on) => r.card(agent({ ...working, runs: SET }), t, on, true),
  "card, done": (r, t, on) => r.card(agent({ ...done, said: "All set.", card: "ask", ask_text: "Ship it?", asks: ["Which name?"], card_stale: true }), t, on, true),
  "card, waiting": (r, t, on) => r.card(agent(blocked), t, on, true),
  "card, out of reach": (r, t, on) => r.card(agent(AWAY), t, on, true),
  "card, a compact not sent": (r, t, on) => { r.answer.compactSaid = new Map([["t1", "stuck"]]); return r.card(agent({ ...done, ctx_left: 5 }), t, on, true); },
  "card, stopped": (r, t, on) => r.card(agent({ ...done, stopped: { since: 1, words: "I will wait." } }), t, on, true),
  chip: (r, t, on) => r.chip(agent({ snoozed: true }), t, on),
  line: (_r, t, on) => agentLine({ line: { address: "t1", text: "alpha", sub: "weather-app", since: 1 }, a: agent() }, t, { current: on, tones: host.shared["kit.here"], open() {} }),
};
const cards = {
  working: [agent({ ...working, runs: RUNS })],
  sending: [agent({ ...done, ask_text: "Ship it?" }), { sending: true }],
  nothing: [agent(), { tail: [] }],
  permission: [agent(blocked), { shown: { kind: "permission" }, perm: PERM }],
  menu: [agent({ ...blocked, menu: MENU }), {}],
  "nothing was typed": [agent(blocked), { shown: { kind: "permission" }, perm: PERM, error: { kind: "failed" } }],
  "sent, still asking": [agent(blocked), { shown: { kind: "permission" }, perm: PERM, error: { kind: "stuck", sent: "“1”" } }],
  "out of reach": [agent(AWAY), {}],
  elsewhere: [agent({ ...blocked, address: "studio/t1", menu: MENU }), {}],
};

/** A mark: no letter or digit in it, drawn in the scene's state colour beside the words that say the same. */
const isMark = (w) => [look.ORANGE, look.BLUE].includes(w.ink) && !/[\p{L}\p{N}]/u.test(w.text);
/** The words among `drawn` that read under 4.5:1. */
const unread = (drawn) => drawn.filter((w) => !isMark(w) && w.ratio < 4.5).map((w) => `"${w.text}" ${w.ink} on ${w.bg} ${w.ratio.toFixed(2)}:1`);
/** Calls fn(theme, scene, name, behind) per scene and mode: on a solid rail, and with a picture behind a clear one (dress.js), black and white. */
const eachTheme = (fn) => {
  let n = 0;
  for (const scene of Object.keys(SCENES)) for (const file of ["night", "day"]) {
    const t = PANELS[`${scene}-${file}`];
    fn(t, scene, `${scene}-${file}`, t.chrome);
    for (const behind of ["#000000", "#ffffff"]) fn({ ...t, chrome: "#00000000" }, scene, `${scene}-${file}, picture ${behind}`, behind);
    n++;
  }
  assert.equal(n, 36);
};
/** What a row sits on: its space's tray, the current one and another, over what is behind the rail. */
const trays = (t, behind) => [true, false].map((current) => over(trayLook(t, current).fill, behind));

for (const [name, draw] of Object.entries(rows)) {
  test(`a row, ${name}: every word reads 4.5:1, on the row you're in and off it, night and day`, () => {
    eachTheme((t, scene, file, behind) => {
      // A chip and the strip's cards sit on the bar itself, a line in its add-on's card, the rest in a tray.
      const on = name === "line" ? [t.raised] : name === "chip" ? [behind] : name.startsWith("card") ? [...trays(t, behind), behind] : trays(t, behind);
      for (const current of [true, false]) for (const bg of on) {
        const el = draw(rail(t, scene), t, current);
        const under = { bg, ink: t.foreground, opacity: 1 };
        const drawn = words(el, under);
        const where = `${file}${current ? ", the row you're in" : ""}`;
        assert.ok(drawn.length > 0, where);
        assert.deepEqual(unread(drawn), [], where);
        assert.deepEqual(unread(words(el, { ...under, hovered: true })), [], `${where}, hovered`);
      }
    });
  });
}

for (const [name, [a, o]] of Object.entries(cards)) {
  test(`an open card, ${name}: every word reads 4.5:1, on the row you're in and off it`, () => {
    eachTheme((t, scene, file, behind) => {
      for (const current of [true, false]) for (const bg of trays(t, behind)) {
        const el = open(rail(t, scene), a, t, current, o);
        const under = { bg, ink: t.foreground, opacity: 1 };
        const drawn = words(el, under);
        if (!current && name === "working") assert.ok(drawn.some((w) => w.text === "41 passed"), "the last lines are drawn");
        assert.deepEqual([...unread(drawn), ...unread(words(el, { ...under, hovered: true }))], [], `${file}${current ? ", the row you're in" : ""}`);
      }
    });
  });
}

test("no picture shows through an open card, a closed one, a tray or a chip, with the pointer on it or not", () => {
  const solid = (el, what) => {
    for (const fill of [last(el, "bg"), hoverFill(el)].filter(Boolean)) assert.match(fill, /^#[0-9a-f]{6}$/i, what);
  };
  eachTheme((t, scene, file, behind) => {
    if (behind === t.chrome) return;
    for (const current of [true, false]) {
      const r = rail(t, scene);
      solid(open(r, agent(done), t, current), `${file}: an open card`);
      solid(r.card(agent(blocked), t, current, true), `${file}: a card`);
      solid(r.chip(agent(), t, current), `${file}: a chip`);
      assert.match(trayLook(t, current).fill, /^#[0-9a-f]{6}$/i, `${file}: a tray`);
    }
  });
});

test("the whole rail, its strip and its chip row: every word reads 4.5:1 over any picture", () => {
  const list = [
    agent({ ...blocked, address: "t1", name: "alpha" }), agent({ ...working, address: "t2", name: "bravo", hint: "note", runs: [...SET, ...RUNS] }),
    agent({ ...done, address: "t3", name: "carol", space: "s2", space_name: "Two", ask_text: "Ship it?", card: "ask" }), agent({ address: "t4", name: "delta", space: "s2", space_name: "Two", snoozed: true }),
  ];
  const model = {
    agents: list, current_space: "s1", resume: [{ address: "t9", name: "echo", space: "s1", space_name: "S", ended: 1, turns: 4 }],
    rows: [{ id: "top", top: true, text: "A round", sub: "two of three", side: "3m", needs: "✋", press: "x", lines: [{ address: "t8", text: "foxtrot", sub: "app", since: 1 }] }, { id: "l1", text: "Loose", sub: "nobody on it", press: "y" }, { id: "l2", text: "Plain", sub: "no press" }],
  };
  eachTheme((t, scene, file, behind) => {
    for (const props of [{}, { strip: true }, { compact: true }]) for (const here of ["t1", "t3"]) for (const agents of [list, []]) {
      const r = rail(t, scene);
      host.props = props;
      host.focused = { terminal: here };
      host.shared["herdr-kit"] = { ...model, agents, resume: agents.length ? model.resume : [] };
      const el = r.render({ ...fakeCx(), focus_handle: () => ({ focus() {}, is_focused: () => false }) });
      const under = { bg: behind, ink: t.foreground, opacity: 1 };
      const drawn = words(el, under);
      const where = `${file} ${JSON.stringify(props)} in ${here}`;
      if (agents.length) assert.ok(drawn.some((w) => w.text === "alpha"), where);
      assert.deepEqual([...unread(drawn), ...unread(words(el, { ...under, hovered: true }))], [], where);
    }
  });
  host.props = {};
  host.focused = null;
});

test("a question keeps its state's hue as it is made to read, and a quiet row stays quieter than a name", () => {
  const hue = (h) => { const [r, g, b] = channels(h); return b > r ? "blue" : "warm"; };
  eachTheme((t, scene, file, behind) => {
    for (const current of [true, false]) {
      const r = rail(t, scene);
      const find = (el, text) => words(el, { bg: trays(t, behind)[0], ink: t.foreground, opacity: 1 }).find((w) => w.text.includes(text));
      const asked = find(r.card(agent(blocked), t, current), "Proceed?");
      const closing = find(r.card(agent({ ...done, card: "ask", ask_text: "Ship it?" }), t, current), "Ship it?");
      assert.equal(hue(closing.ink), "blue", `${file}: ${closing.ink}`);
      assert.notEqual(asked.ink, closing.ink, file);
      const tool = find(r.quiet(agent(working), t, false), "Edit hourly.ts");
      assert.ok(tool.ratio < contrast(t.foreground, tool.bg), `${file}: ${tool.ink}`);
    }
  });
});

/** The flare's sheet among `el`'s own children, lit. */
const flareOf = (el) => el.calls.filter(([k]) => k === "child").map(([, x]) => x).find((x) => String(last(x ?? { calls: [] }, "id")).startsWith("flare-"));

test("a waiting card at its flare's strongest: every word still reads, and the flare shows as a wide solid frame in the card's own padding", () => {
  eachTheme((t, scene, file, behind) => {
    for (const current of [true, false]) for (const [what, draw] of [
      ["card", (r) => r.card(agent({ ...blocked, runs: RUNS, hint: "note" }), t, current, true)],
      ["strip card", (r) => r.cell(agent({ ...blocked, runs: SET }), t, current)],
      ["chip", (r) => r.chip(agent(blocked), t, current)],
      ["open card", (r) => open(r, agent(blocked), t, current, { shown: { kind: "permission" }, perm: PERM })],
    ]) {
      const r = rail(t, scene);
      r.flares.lit.t1 = true;
      const el = draw(r);
      const where = `${file}: ${what}${current ? ", the row you're in" : ""}`;
      const drawn = words(el, { bg: trays(t, behind)[0], ink: t.foreground, opacity: 1 });
      assert.deepEqual(unread(drawn), [], where);
      const flare = flareOf(el);
      assert.equal(last(flare, "opacity"), 1, where);
      assert.equal(last(flare, "border_color"), look.ORANGE, where);
      // Inside the padding, so no word is under it; the left edge is the widest.
      const [l, rt, y] = [last(flare, "border_l"), last(flare, "border_r"), last(flare, "border_t")];
      assert.equal(last(flare, "border_b"), y);
      assert.ok(l >= 10 && rt >= 5 && y >= 2, `${where}: ${l} ${rt} ${y}`);
      const h = last(el, "h");
      assert.ok(l < last(el, "pl") && rt < last(el, "pr"), where);
      assert.ok(h ? y * 2 + 16 <= h - 4 : y < last(el, "py"), where);
    }
  });
});

test("cards that need you stand out from a quiet row by outline, mark and word, not by fading the rest", () => {
  const t = PANELS["naboo-night"];
  const r = rail(t, "naboo");
  const card = r.card(agent(blocked), t, false, true);
  assert.equal(last(card, "border_color"), look.ORANGE);
  assert.ok(words(card, { bg: t.chrome, ink: t.foreground, opacity: 1 }).some((w) => w.text.startsWith("waiting")));
  assert.notEqual(last(r.quiet(agent(working), t, false), "border_color"), look.ORANGE);
});
