// Every quiet word on the row you're in, and on an open card, reads 4.5:1 on what is under it,
// in every scene, night and day. The state colours (needs you, done) are the scenes' own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { DONE, contrast, hereTones } from "../herdr/mods/herdr-signals/colour.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const look = await import("../herdr/mods/kit-rail/look.js");
const { agentLine } = await import("../herdr/mods/kit-rail/lines.js");
const { trayLook } = await import("../herdr/mods/kit-rail/tray.js");

const PANELS = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));
const channels = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** `top` (#rrggbb or #rrggbbaa) at `opacity` laid over the solid `base`. */
const over = (top, base, opacity = 1) => {
  const a = (top.length === 9 ? parseInt(top.slice(7, 9), 16) / 255 : 1) * opacity;
  const b = channels(base);
  return "#" + channels(top).map((c, i) => Math.round(c * a + b[i] * (1 - a)).toString(16).padStart(2, "0")).join("");
};
const last = (el, k) => el.calls.filter(([n]) => n === k).at(-1)?.[1];
const hoverFill = (el) => {
  const set = {};
  const s = new Proxy({}, { get: (_, k) => (v) => { set[k] = v; return s; } });
  for (const [k, fn] of el.calls) if (k === "hover") fn(s);
  return set.bg;
};

/** Every word drawn under `el`: {text, ink, bg, ratio}, with fills and fades laid over each other as drawn, with the pointer on all of it when `hovered`. */
function words(el, under, out = []) {
  if (Array.isArray(el)) { for (const x of el) words(x, under, out); return out; }
  if (!Array.isArray(el?.calls)) return out;
  const opacity = under.opacity * (last(el, "opacity") ?? 1);
  const fill = (under.hovered && hoverFill(el)) || last(el, "bg");
  const at = { bg: fill ? over(fill, under.bg, opacity) : under.bg, ink: last(el, "text_color") ?? under.ink, opacity, hovered: under.hovered };
  for (const [k, ...args] of el.calls) {
    if (k === "child" && typeof args[0] === "string") {
      if (args[0].trim()) out.push({ text: args[0], ink: at.ink, bg: at.bg, ratio: contrast(over(at.ink, at.bg, opacity), at.bg) });
    } else if (k === "virtual_list") words(args[4]({ start: 0, end: args[1] }), at, out);
    else for (const x of args) if (typeof x !== "function") words(x, at, out);
  }
  return out;
}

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
const rows = {
  quiet: (r, t) => r.quiet(agent(working), t, true),
  "quiet, idle": (r, t) => r.quiet(agent(), t, true),
  "quiet, snoozed": (r, t) => r.quiet(agent({ snoozed: true, snooze_until: Date.now() + 9e5 }), t, true),
  card: (r, t) => r.card(agent({ ...working, runs: RUNS, hint: "note" }), t, true, true),
  "card with a set": (r, t) => r.card(agent({ ...working, runs: SET }), t, true, true),
  "card, done": (r, t) => r.card(agent({ ...done, said: "All set.", card: "ask", ask_text: "Ship it?", asks: ["Which name?"], card_stale: true }), t, true, true),
  "card, waiting": (r, t) => r.card(agent(blocked), t, true, true),
  "card, stopped": (r, t) => r.card(agent({ ...done, stopped: { since: 1, words: "I will wait." } }), t, true, true),
  chip: (r, t) => r.chip(agent({ snoozed: true }), t, true),
  line: (_r, t) => agentLine({ line: { address: "t1", text: "alpha", sub: "weather-app", since: 1 }, a: agent() }, t, { current: true, tones: host.shared["kit.here"], open() {} }),
};
const cards = {
  working: [agent({ ...working, runs: RUNS })],
  sending: [agent({ ...done, ask_text: "Ship it?" }), { sending: true }],
  nothing: [agent(), { tail: [] }],
  permission: [agent(blocked), { shown: { kind: "permission" }, perm: PERM }],
  menu: [agent({ ...blocked, menu: MENU }), {}],
  elsewhere: [agent({ ...blocked, address: "studio/t1", menu: MENU }), {}],
};

/** The words among `drawn` that are the kit's own to pick a colour for and read under 4.5:1. */
const unread = (drawn) => drawn.filter((w) => ![look.ORANGE, look.BLUE].includes(w.ink) && w.ratio < 4.5).map((w) => `"${w.text}" ${w.ink} on ${w.bg} ${w.ratio.toFixed(2)}:1`);
const eachTheme = (fn) => {
  let n = 0;
  for (const scene of Object.keys(SCENES)) for (const file of ["night", "day"]) { fn(PANELS[`${scene}-${file}`], scene, `${scene}-${file}`); n++; }
  assert.equal(n, 36);
};
/** What a row sits on: the rail, in its space's tray, the current one and another. */
const trays = (t) => [true, false].map((current) => over(trayLook(t, current).fill, t.chrome));

for (const [name, draw] of Object.entries(rows)) {
  test(`the row you're in, ${name}: every quiet word reads 4.5:1, night and day`, () => {
    eachTheme((t, scene, file) => {
      for (const bg of name === "chip" || name === "line" ? [t.chrome, t.raised] : trays(t)) {
        const el = draw(rail(t, scene), t);
        const under = { bg, ink: t.foreground, opacity: 1 };
        const drawn = words(el, under);
        assert.ok(drawn.length > 0, file);
        assert.deepEqual(unread(drawn), [], file);
        assert.deepEqual(unread(words(el, { ...under, hovered: true })), [], `${file}, hovered`);
      }
    });
  });
}

for (const [name, [a, o]] of Object.entries(cards)) {
  test(`an open card, ${name}: its last lines and every quiet word read 4.5:1, on the row you're in and off it`, () => {
    eachTheme((t, scene, file) => {
      for (const current of [true, false]) for (const bg of trays(t)) {
        const el = open(rail(t, scene), a, t, current, o);
        const under = { bg, ink: t.foreground, opacity: 1 };
        const drawn = words(el, under);
        if (!current && name === "working") assert.ok(drawn.some((w) => w.text === "41 passed"), "the last lines are drawn");
        assert.deepEqual([...unread(drawn), ...unread(words(el, { ...under, hovered: true }))], [], `${file}${current ? ", the row you're in" : ""}`);
      }
    });
  });
}

test("a row you're not in keeps the theme's own quiet colours", () => {
  const t = PANELS["naboo-night"];
  const tool = words(rail(t, "naboo").quiet(agent(working), t, false), { bg: t.chrome, ink: t.foreground, opacity: 1 }).find((w) => w.text === "Edit hourly.ts");
  assert.equal(tool.ink, t.dim);
});
