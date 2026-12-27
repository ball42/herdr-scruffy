// Terminal words over a scene's picture: a terminal is a see-through fill over it, so a word's
// ground is the theme's background mixed with whatever of the picture is behind it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contrast, deltaESim, DONE } from "../herdr/mods/herdr-signals/colour.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";
import { blueLikeOthers, faintByDay, ground, redLikeGreen, redLikeYellow, sameAsBright } from "./support/term-ink.js";

const json = (path) => JSON.parse(readFileSync(new URL(`../herdr/${path}`, import.meta.url), "utf8"));
const theme = (name) => json(`themes/${name}.json`);
const luma = json("backgrounds/luma.json");
const LOOKS = [["dark", "night"], ["light", "day"]];

/** Every scene's faults by day, each with the scene's name. */
const byDay = (faults) => Object.entries(SCENES).flatMap(([k, s]) =>
  faults(theme(s.theme.light), luma[s.walls.light.replace("backgrounds/", "")].under).map((f) => `${k}: ${f}`));

test("term-ink: every picture has the patches words are drawn over", () => {
  for (const [k, s] of Object.entries(SCENES)) {
    for (const [mode] of LOOKS) {
      const u = luma[s.walls[mode].replace("backgrounds/", "")].under;
      for (const p of ["dark", "mid", "light"]) assert.match(u?.[p] ?? "", /^#[0-9a-f]{6}$/, `${k} ${mode} ${p}: rerun python3 scripts/thumbs.py`);
    }
  }
});

// Slots 2 and 4 (and their bright pair, 10 and 12) are blues near the kit's done colour in every scene, not a scene's own.
const WORDS = { 1: "red", 3: "yellow", 5: "magenta", 6: "cyan" };
// These six are also held to 3:1 at night over all but the worst hundredth of their picture. The other twelve have a
// sun, a moon or a lit window there by night, which no word colour reads over.
const TUNED = ["lothal", "crait", "yavin", "hyperspace", "kessel", "utapau"];

test("term-ink: every scene's coloured words read 4.5:1 over the middle of its picture, and by day 3:1 over all but its worst hundredth", () => {
  const bad = [];
  for (const [k, s] of Object.entries(SCENES)) {
    for (const [mode, look] of LOOKS) {
      const t = theme(s.theme[mode]);
      const u = luma[s.walls[mode].replace("backgrounds/", "")].under;
      const worst = mode === "light" ? u.dark : u.light;
      for (const [i, name] of Object.entries(WORDS)) {
        const mid = contrast(t.ansi[i], ground(t, u.mid)), low = contrast(t.ansi[i], ground(t, worst));
        const held = mode === "light" || TUNED.includes(k);
        if (mid < 4.5 || (held && low < 3)) bad.push(`${k} ${look} ${name} ${t.ansi[i]}: ${mid.toFixed(2)}:1 over the middle, ${low.toFixed(2)}:1 at worst`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test("term-ink: by day every colour but black reads over the middle of its picture, and the strong ones over all but its worst hundredth", () => {
  assert.deepEqual(byDay(faintByDay), []);
});

// The done blue is too light for a word over a day picture, so slots 4 and 10 are darker than it. The kit draws done itself in the theme's own done.
test("term-ink: darker terminal blues leave the day themes' done colour as it is", () => {
  for (const [k, s] of Object.entries(SCENES)) assert.equal(theme(s.theme.light).colors.done, DONE.light, k);
});

test("term-ink: by day red and green words differ in lightness, not only in hue", () => {
  assert.deepEqual(byDay(redLikeGreen), []);
});

// Darkening every colour to the same contrast makes red and yellow one brown with deuteranopia, and blue, green and magenta one blue, so lightness parts them.
test("term-ink: by day a red word is never taken for a yellow or a green one", () => {
  assert.deepEqual(byDay(redLikeYellow), []);
  for (const [k, s] of Object.entries(SCENES)) {
    const [, red, green] = theme(s.theme.light).ansi;
    assert.ok(deltaESim(red, green) >= 15, `${k} red ${red} is ${deltaESim(red, green).toFixed(1)} from green ${green}`);
  }
});

test("term-ink: by day a blue word is never taken for a green, magenta or cyan one", () => {
  assert.deepEqual(byDay(blueLikeOthers), []);
});

test("term-ink: by day a colour and its bright twin still look different", () => {
  assert.deepEqual(byDay(sameAsBright), []);
});

test("term-ink: no two scenes share a row, and none keeps another's own colours", () => {
  const seen = new Map();
  for (const [k, s] of Object.entries(SCENES)) {
    for (const [mode, look] of LOOKS) {
      const { ansi } = theme(s.theme[mode]);
      assert.equal(ansi.length, 16, `${k} ${look}`);
      const own = [0, 1, 5, 6, 7].map((i) => ansi[i]).join(" ");
      assert.equal(seen.get(own), undefined, `${k} ${look} has the row of ${seen.get(own)}`);
      seen.set(own, `${k} ${look}`);
    }
  }
});
