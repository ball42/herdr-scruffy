// Terminal words over a scene's picture: a terminal is a see-through fill over it, so a word's
// ground is the theme's background mixed with whatever of the picture is behind it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contrast, deltaESim, mix } from "../herdr/mods/herdr-signals/colour.js";
import { DEFAULT_LOOK } from "../herdr/mods/herdr-signals/dress.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";

const json = (path) => JSON.parse(readFileSync(new URL(`../herdr/${path}`, import.meta.url), "utf8"));
const theme = (name) => json(`themes/${name}.json`);
const luma = json("backgrounds/luma.json");
const LOOKS = [["dark", "night"], ["light", "day"]];

/** The ground of a terminal word over one patch of the picture. */
const ground = (t, patch) => mix(patch, t.background, DEFAULT_LOOK.terminal_opacity);

test("term-ink: every picture has the patches words are drawn over", () => {
  for (const [k, s] of Object.entries(SCENES)) {
    for (const [mode] of LOOKS) {
      const u = luma[s.walls[mode].replace("backgrounds/", "")].under;
      for (const p of ["dark", "mid", "light"]) assert.match(u?.[p] ?? "", /^#[0-9a-f]{6}$/, `${k} ${mode} ${p}: rerun python3 scripts/thumbs.py`);
    }
  }
});

// Slots 2 and 4 (and their bright pair, 10 and 12) are the kit's done-blue in every scene, not a scene's own colour.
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

// Slots 0 and 8 are left out: black is the text's own colour.
test("term-ink: every day theme's terminal colours read 3:1 on its background", () => {
  const bad = [];
  for (const [k, s] of Object.entries(SCENES)) {
    const { background, ansi } = theme(s.theme.light);
    ansi.forEach((c, i) => {
      if (i % 8 && contrast(c, background) < 3) bad.push(`${k} ansi${i} ${c}: ${contrast(c, background).toFixed(2)}:1`);
    });
  }
  assert.deepEqual(bad, []);
});

// Darkening every colour to the same contrast makes red and yellow one brown with deuteranopia, so lightness parts them.
test("term-ink: by day a red word is never taken for a yellow or a green one", () => {
  const bad = [];
  for (const [k, s] of Object.entries(SCENES)) {
    const { ansi } = theme(s.theme.light);
    const [, red, green, yellow] = ansi;
    if (deltaESim(red, yellow) < 5) bad.push(`${k} red ${red} is ${deltaESim(red, yellow).toFixed(1)} from yellow ${yellow}`);
    if (deltaESim(red, green) < 15) bad.push(`${k} red ${red} is ${deltaESim(red, green).toFixed(1)} from green ${green}`);
    if (!TUNED.includes(k) && contrast(red, green) < 1.2) bad.push(`${k} red ${red} is as light as green ${green}`);
  }
  assert.deepEqual(bad, []);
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
