import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "./support/gpui-stub.js";
import { CLASH, DONE, contrast, deltaESim } from "../herdr/mods/herdr-signals/colour.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";
import { FAMILIES } from "../herdr/mods/herdr-signals/models.js";

const look = await import("../herdr/mods/kit-rail/look.js");
const { TONES, modelChip, useTheme } = look;

const MODES = [["dark", "night"], ["light", "day"]];
const working = (scene, file) => JSON.parse(readFileSync(new URL(`../herdr/themes/${scene}-${file}.json`, import.meta.url), "utf8")).colors.working;
const pairs = (xs) => xs.flatMap((a, i) => xs.slice(i + 1).map((b) => [a, b]));

test("every scene has a fill and ink for each family and unknown, night and day", () => {
  for (const k of Object.keys(SCENES)) {
    for (const [mode] of MODES) {
      const models = TONES[k][mode].models;
      for (const f of [...FAMILIES, "unknown"]) {
        assert.match(models?.[f]?.fill ?? "", /^#[0-9a-f]{6}$/, `${k} ${mode} ${f} fill`);
        assert.match(models?.[f]?.ink ?? "", /^#[0-9a-f]{6}$/, `${k} ${mode} ${f} ink`);
      }
    }
  }
});

test("the six family fills stay apart with deuteranopia, in every scene", () => {
  for (const k of Object.keys(SCENES)) {
    for (const [mode] of MODES) {
      const models = TONES[k][mode].models;
      for (const [a, b] of pairs(FAMILIES)) {
        const d = deltaESim(models[a].fill, models[b].fill);
        assert.ok(d >= CLASH, `${k} ${mode}: ${a} and ${b} are ${d.toFixed(1)} apart`);
      }
    }
  }
});

test("no family fill sits near the scene's needs-you, done or working colour", () => {
  for (const [k, s] of Object.entries(SCENES)) {
    for (const [mode, file] of MODES) {
      const states = { "needs-you": TONES[k][mode].orange, done: TONES[k][mode].blue, working: working(k, file) };
      assert.equal(states["needs-you"], s.needs[mode]);
      assert.equal(states.done, DONE[mode]);
      for (const f of FAMILIES) {
        for (const [name, c] of Object.entries(states)) {
          const d = deltaESim(TONES[k][mode].models[f].fill, c);
          assert.ok(d >= CLASH, `${k} ${mode}: ${f} is ${d.toFixed(1)} from ${name}`);
        }
      }
    }
  }
});

// The card fills a chip sits on, as Herdr derives them from each theme file (the
// files name none). From themes() under `herdr-app check`; regenerate after a
// theme or Herdr change. `selected` is a tint, laid over `raised` here.
const PANELS = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));
const over = (tint, base) => {
  const a = parseInt(tint.slice(7, 9), 16) / 255;
  const ch = (i) => Math.round(parseInt(tint.slice(i, i + 2), 16) * a + parseInt(base.slice(i, i + 2), 16) * (1 - a));
  return "#" + [1, 3, 5].map((i) => ch(i).toString(16).padStart(2, "0")).join("");
};

test("no family fill sits near the card fills it is drawn on", () => {
  for (const k of Object.keys(SCENES)) {
    for (const [mode, file] of MODES) {
      const p = PANELS[`${k}-${file}`];
      assert.ok(p, `${k}-${file} is in tests/fixtures/theme-panels.json`);
      const cards = { raised: p.raised, chrome: p.chrome, ...(p.selected ? { selected: p.selected.length === 9 ? over(p.selected, p.raised) : p.selected } : {}) };
      for (const f of FAMILIES) {
        for (const [name, c] of Object.entries(cards)) {
          const d = deltaESim(TONES[k][mode].models[f].fill, c);
          assert.ok(d >= CLASH, `${k} ${mode}: ${f} is ${d.toFixed(1)} from ${name} ${c}`);
        }
      }
    }
  }
});

test("every chip's word reads 4.5:1 on its fill", () => {
  for (const k of Object.keys(SCENES)) {
    for (const [mode] of MODES) {
      for (const [f, { fill, ink }] of Object.entries(TONES[k][mode].models)) {
        assert.ok(contrast(fill, ink) >= 4.5, `${k} ${mode} ${f}: ${contrast(fill, ink).toFixed(2)}`);
      }
    }
  }
});

const DARK = { background: "#0d1117", foreground: "#e6edf3", chrome: "#161b22", muted: "#8b949e", dim: "#6e7681", border: "#30363d" };
const LIGHT = { background: "#ffffff", foreground: "#1f2328", chrome: "#f6f8fa", muted: "#59636e", dim: "#818b98", border: "#d1d9e0" };
const OPUS = { family: "opus", label: "Opus 5.5", short: "Opus", letter: "O", provider: null, known: true };
const UNKNOWN = { family: "unknown", label: "model ?", short: "?", letter: "?", provider: null, known: false };
const calls = (el, name) => el.calls.filter((c) => c[0] === name);
const text = (el) => calls(el, "child").map((c) => c[1]).join("");

test("modelChip shows the word for its size", () => {
  useTheme(DARK, "tatooine");
  assert.equal(text(modelChip(OPUS, DARK, "letter")), "O");
  assert.equal(text(modelChip(OPUS, DARK, "short")), "Opus");
  assert.equal(text(modelChip(OPUS, DARK, "full")), "Opus 5.5");
  assert.equal(text(modelChip(OPUS, DARK)), "Opus 5.5", "full is the default");
});

test("modelChip fills from the active scene's tones, never a border", () => {
  for (const [t, mode] of [[DARK, "dark"], [LIGHT, "light"]]) {
    for (const scene of ["endor", "crait"]) {
      useTheme(t, scene);
      const el = modelChip(OPUS, t, "short");
      assert.deepEqual(calls(el, "bg"), [["bg", TONES[scene][mode].models.opus.fill]], `${scene} ${mode}`);
      assert.deepEqual(calls(el, "text_color"), [["text_color", TONES[scene][mode].models.opus.ink]]);
      assert.equal(calls(el, "border_dashed").length, 0);
      assert.deepEqual(calls(el, "px"), [["px", 5]]);
      assert.deepEqual(calls(el, "text_size"), [["text_size", 10.5]]);
      assert.equal(calls(el, "rounded").length, 1);
    }
  }
});

test("a family the table doesn't list draws with the other tones", () => {
  useTheme(DARK, "hoth");
  const el = modelChip({ family: "zephyr", label: "Zephyr 2", short: "Zephyr", letter: "Z", provider: null, known: true }, DARK, "short");
  assert.equal(text(el), "Zephyr");
  assert.deepEqual(calls(el, "bg"), [["bg", TONES.hoth.dark.models.other.fill]]);
  assert.deepEqual(calls(el, "text_color"), [["text_color", TONES.hoth.dark.models.other.ink]]);
  assert.equal(calls(el, "border_dashed").length, 0);
  useTheme(DARK, "tatooine");
});

test("the unknown chip is dashed in dim on chrome, its word muted", () => {
  useTheme(DARK, "tatooine");
  const el = modelChip(UNKNOWN, DARK, "full");
  assert.equal(text(el), "model ?");
  assert.equal(calls(el, "border_dashed").length, 1);
  assert.deepEqual(calls(el, "border_1"), [["border_1"]]);
  assert.deepEqual(calls(el, "border_color"), [["border_color", DARK.dim]]);
  assert.deepEqual(calls(el, "bg"), [["bg", DARK.chrome]]);
  assert.deepEqual(calls(el, "text_color"), [["text_color", DARK.muted]]);
  assert.equal(text(modelChip(UNKNOWN, DARK, "letter")), "?");
});

test("no model at all still gets the model ? chip", () => {
  useTheme(DARK, "tatooine");
  const el = modelChip(null, DARK, "full");
  assert.equal(text(el), "model ?");
  assert.equal(calls(el, "border_dashed").length, 1);
});

test("an overlay scene without model tones falls back to Tatooine's", () => {
  useTheme(DARK, "causeway", { scene: "causeway", full: { glyph: "layered", dark: { orange: "#fd9f01", blue: "#58a6ff", ink: "#0d1117" }, light: { orange: "#b35900", blue: "#0969da", ink: "#ffffff" } } });
  assert.deepEqual(calls(modelChip(OPUS, DARK), "bg"), [["bg", TONES.tatooine.dark.models.opus.fill]]);
  useTheme(DARK, "tatooine");
});
