// The rail's button labels read 4.5:1 on every card they sit on, in every scene, night and day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import "./support/gpui-stub.js";
import { DONE, contrast, hereTones } from "../herdr/mods/herdr-signals/colour.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";

const look = await import("../herdr/mods/kit-rail/look.js");
const { useTheme, quietInk } = look;

// Herdr's own colours for each scene's theme files, from themes() under `herdr-app check`
// (tests/model-tones.test.js says how): regenerate after a theme or Herdr change.
const PANELS = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));
const over = (tint, base) => {
  if (tint.length === 7) return tint;
  const a = parseInt(tint.slice(7, 9), 16) / 255;
  const ch = (i) => Math.round(parseInt(tint.slice(i, i + 2), 16) * a + parseInt(base.slice(i, i + 2), 16) * (1 - a));
  return "#" + [1, 3, 5].map((i) => ch(i).toString(16).padStart(2, "0")).join("");
};

test("the fixture has every colour a button label needs, for every scene, night and day", () => {
  for (const k of Object.keys(SCENES)) {
    for (const file of ["night", "day"]) {
      const p = PANELS[`${k}-${file}`];
      for (const c of ["raised", "chrome", "selected", "hover", "background", "foreground", "muted", "dim", "accent"]) assert.ok(p?.[c], `${k}-${file} ${c}`);
    }
  }
});

test("a button label reads 4.5:1 on the plain, the hovered and the focused card in every scene, night and day", () => {
  for (const [k, s] of Object.entries(SCENES)) {
    for (const file of ["night", "day"]) {
      const t = PANELS[`${k}-${file}`];
      const here = hereTones(t, s.needs, DONE);
      useTheme(t, k, null, here);
      const cards = { card: t.raised, rail: t.chrome, hovered: over(t.hover, t.raised), open: over(t.selected, t.raised), focused: here.hereFill };
      for (const [name, bg] of Object.entries(cards)) {
        const r = contrast(look.PILL_INK, bg);
        assert.ok(r >= 4.5, `${k} ${file}: ${look.PILL_INK} on the ${name} card ${bg} is ${r.toFixed(2)}:1`);
      }
    }
  }
  useTheme(PANELS["tatooine-night"], "tatooine");
});

test("the label stays as quiet as it can: the theme's muted where that already reads, never past the foreground", () => {
  const t = { muted: "#a0a0a0", foreground: "#ffffff", raised: "#101010", chrome: "#000000" };
  assert.equal(quietInk(t, [t.raised, t.chrome]), "#a0a0a0");
  const hard = { muted: "#505050", foreground: "#ffffff" };
  const ink = quietInk(hard, ["#202020"]);
  assert.ok(contrast(ink, "#202020") >= 4.5);
  assert.notEqual(ink, "#ffffff", "a mix, not the full foreground");
  assert.equal(quietInk({ muted: "#505050", foreground: "#606060" }, ["#202020"]), "#606060", "the foreground when nothing quieter reads");
});

test("without the focused card's fill, the label still reads on the open card", () => {
  const t = PANELS["naboo-night"];
  useTheme(t, "naboo");
  assert.ok(contrast(look.PILL_INK, over(t.selected, t.raised)) >= 4.5);
  useTheme(PANELS["tatooine-night"], "tatooine");
});

test("no rail button draws its label in the theme's dim or muted", () => {
  const dir = new URL("../herdr/mods/kit-rail/", import.meta.url);
  const bad = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".js"))) {
    readFileSync(new URL(f, dir), "utf8").split("\n").forEach((line, i) => {
      if (/\b(pill|goPill)\(/.test(line) && /\bt\.(dim|muted)\b/.test(line)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});
