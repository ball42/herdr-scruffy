// The pane header, plain and over a full-screen program (then it is filled with the program's background, whatever that
// is): every word on it reads 4.5:1, plain and with the pointer on it, in every scene, night and day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { last, words } from "./support/ink.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";

const { default: KitPane } = await import("../herdr/mods/kit-pane/main.js");
const { programFill, programTheme, ratio } = await import("../herdr/mods/kit-pane/program.js");
const PANELS = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));

const COLOURS = ["#000000", "#ffffff", "#767676", "#777777", "#808080", "#282828", "#fdf6e3", "#002b36", "#1e1e2e", "#0000ff", "#ff0000", "#00aa00", "#fd9f01", "#58a6ff", "#0969da", "#f775ad", "#7f3f00"];
const RUN = { id: "a", label: "Build", command: "make", state: null };
const base = { address: "t1", name: "alpha", space: "s1", hint: "a hint", card: null, asks: [], ask: null, ask_text: null, snoozed: false, attention: { kind: null, since: null, pulse: false }, runs: [], model: { family: "opus", label: "Opus 5.5", short: "Opus", letter: "O" } };
const STATES = {
  shell: null,
  working: { ...base, status: "working" },
  "no model known": { ...base, status: "idle", model: null },
  blocked: { ...base, status: "blocked", card: "run", ask: "Run it?", attention: { kind: "blocked", since: 1, pulse: false } },
  stopped: { ...base, status: "done", stopped: { since: 1, words: "x" }, attention: { kind: "blocked", since: 1, pulse: false } },
  done: { ...base, status: "done", card: "ask", ask_text: "Ship it?", attention: { kind: "done", since: 1, pulse: false } },
  snoozed: { ...base, status: "done", snoozed: true, snooze_until: Date.now() + 9e5 },
  "a run to press": { ...base, status: "done", card: "run", runs: [RUN, { ...RUN, id: "b", label: "Ship" }], attention: { kind: "done", since: 1, pulse: false } },
  "a run that failed": { ...base, status: "done", card: "run", runs: [{ ...RUN, state: { state: "done", exit: 1, log: "/x.log" } }], attention: { kind: "done", since: 1, pulse: false } },
  "a run going": { ...base, status: "done", card: "run", runs: [{ ...RUN, state: { state: "running", since: 1 } }] },
};
function header(t, scene, agent, program_background) {
  resetHost();
  host.themeJson = JSON.stringify({ border: "#808080", working: t.muted, ...t });
  host.props = { pane: "p1" };
  host.panes = [{ pane: "p1", terminal: "t1", tab: "tab1", cwd: "/home/test/repo", title: "btop", status: agent?.status ?? null, zoomed: false, program: { name: "btop" }, program_background }];
  host.shared["kit.scene"] = scene;
  host.shared["herdr-kit"] = { agents: agent ? [agent] : [] };
  const v = new KitPane();
  const cx = fakeCx();
  v.init({}, cx);
  return v.render(cx);
}
const faint = (el, bg, ink) => [false, true].flatMap((hovered) => words(el, { bg, ink, opacity: 1, hovered }))
  .filter((w) => w.ratio < 4.5).map((w) => `"${w.text}" ${w.shown} on ${w.bg} ${w.ratio.toFixed(2)}:1`);

test("every word on the header reads 4.5:1 on whatever colour the program gives", () => {
  let n = 0;
  for (const scene of Object.keys(SCENES)) for (const file of ["night", "day"]) for (const bg of COLOURS) for (const [state, agent] of Object.entries(STATES)) {
    const t = PANELS[`${scene}-${file}`];
    const el = header(t, scene, agent, bg);
    const where = `${scene}-${file}, ${state}, over ${bg}`;
    assert.equal(last(el, "bg"), bg, `${where}: one surface with the program`);
    assert.deepEqual(faint(el, bg, t.foreground), [], where);
    n++;
  }
  assert.equal(n, 36 * COLOURS.length * Object.keys(STATES).length);
});

const quiet = ["~/repo", "a hint"];
test("with no program background every word on the header reads 4.5:1 in every scene, night and day, over a picture too", () => {
  let n = 0;
  for (const scene of Object.keys(SCENES)) for (const file of ["night", "day"]) for (const chrome of [null, "#00000000"]) for (const [state, agent] of Object.entries(STATES)) {
    const t = { ...PANELS[`${scene}-${file}`], ...(chrome && { chrome }) };
    const el = header(t, scene, agent, null);
    assert.equal(last(el, "bg"), t.background);
    assert.deepEqual(faint(el, t.background, t.foreground), [], `${scene}-${file}, ${state}`);
    n++;
  }
  assert.equal(n, 36 * 2 * Object.keys(STATES).length);
});

test("Needs you stands out most: it reads a tenth better than any quiet word beside it, and its line keeps the scene's own colour", () => {
  for (const [scene, s] of Object.entries(SCENES)) for (const file of ["night", "day"]) {
    const t = PANELS[`${scene}-${file}`];
    for (const [state, word] of [["blocked", "Needs you"], ["stopped", "■ Stopped without finishing"]]) {
      const el = header(t, scene, STATES[state], null);
      const all = words(el, { bg: t.background, ink: t.foreground, opacity: 1, hovered: false });
      const need = all.find((w) => w.text === word);
      const rest = all.filter((w) => quiet.includes(w.text) || w.text.startsWith("· "));
      assert.equal(rest.length, 3, String(all.map((w) => w.text)));
      for (const w of rest) assert.ok(need.ratio >= 1.1 * w.ratio, `${scene}-${file}: ${word} ${need.ratio.toFixed(2)}, "${w.text}" ${w.ratio.toFixed(2)}`);
      assert.notEqual(need.shown, t.foreground, `${scene}-${file}: still a colour of its own`);
      assert.equal(last(el, "border_color"), s.needs[file === "day" ? "light" : "dark"]);
    }
  }
});

test("the line under it is the program's colour too, but a state keeps its own, seen on that colour", () => {
  const t = PANELS["hoth-night"];
  for (const bg of COLOURS) {
    assert.equal(last(header(t, "hoth", STATES.shell, bg), "border_color"), bg);
    for (const s of ["blocked", "done"]) assert.ok(ratio(last(header(t, "hoth", STATES[s], bg), "border_color"), bg) >= 3, `${s} on ${bg}`);
  }
});

test("the needs-you glyph gets a plate where the program's colour would swallow it, and nowhere else", () => {
  const t = PANELS["tatooine-night"];
  const plate = (bg) => JSON.stringify(header(t, "tatooine", STATES.blocked, bg).calls, (_k, v) => (Array.isArray(v?.calls) ? v.calls : v)).includes("kp-plate-p1");
  assert.equal(plate("#fd9f01"), true);
  assert.equal(plate("#000000"), false);
});

test("with no program background the header keeps the theme's own fill and line", () => {
  const t = PANELS["hoth-night"];
  for (const none of [null, undefined, "", "blue", "#12"]) {
    const el = header(t, "hoth", STATES.shell, none);
    assert.equal(last(el, "bg"), t.background);
    assert.equal(last(el, "border_color"), t.border ?? "#808080");
    assert.equal(programFill({ program_background: none }), null);
  }
  assert.equal(programFill(null), null);
});

test("the theme's own text colour is kept wherever it reads", () => {
  const t = PANELS["hoth-night"];
  assert.equal(programTheme(t, "#000000").foreground, t.foreground);
  assert.notEqual(programTheme(t, "#ffffff").foreground, t.foreground);
});
