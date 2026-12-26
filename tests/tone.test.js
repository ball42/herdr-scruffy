import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import "./support/gpui-stub.js";

const look = await import("../herdr/mods/kit-rail/look.js");
const bgOf = (el) => el.calls.find((c) => c[0] === "bg")?.[1];

test("useTheme picks the light tone on a light background, dark otherwise", () => {
  look.useTheme({ background: "#ffffff" });
  assert.equal(look.ORANGE, "#b35900");
  assert.equal(look.BLUE, "#0969da");
  assert.equal(look.INK, "#ffffff");
  assert.equal(bgOf(look.asksBadge(["? which box?"])), "#f6f0ef");

  look.useTheme({ background: "#0d1117" });
  assert.equal(look.ORANGE, "#fd9f01");
  assert.equal(look.BLUE, "#58a6ff");
  assert.equal(look.INK, "#0d1117");
  assert.equal(bgOf(look.asksBadge(["? which box?"])), "#5a3815");
});

test("useTheme falls back to dark without a background", () => {
  look.useTheme({ background: "#ffffff" });
  look.useTheme(undefined);
  assert.equal(look.ORANGE, "#fd9f01");
});

test("useTheme in the Endor scene swaps orange for moss lemon, keeps blue", () => {
  look.useTheme({ background: "#0c1a18" }, "endor");
  assert.equal(look.ORANGE, "#c9c510");
  assert.equal(look.BLUE, "#58a6ff");
  look.useTheme({ background: "#f4f8f4" }, "endor");
  assert.equal(look.ORANGE, "#8b8810");
  assert.equal(look.BLUE, "#0969da");
  look.useTheme({ background: "#f4f8f4" }, "main");
  assert.equal(look.ORANGE, "#8b8810", "an unknown scene key keeps the last tone, not Tatooine's");
  look.useTheme({ background: "#0c1a18" }, "main");
  assert.equal(look.ORANGE, "#c9c510", "and that scene's own dark tone on a dark theme");
  look.useTheme({ background: "#0c1a18" }, null);
  assert.equal(look.ORANGE, "#fd9f01", "no scene gets Tatooine's");
});

test("Tatooine: twin suns setting over rolling dunes, sinking while unseen", async () => {
  const { contrast, deltaESim } = await import("../herdr/mods/herdr-signals/colour.js");
  look.useTheme({ background: "#14111f" }, "tatooine");
  const kids = (g) => g.calls.filter((c) => c[0] === "child").map((c) => c[1]);
  const lit = kids(look.suns(true));
  assert.deepEqual(lit.at(-1).calls[0], ["svg_path", look.DUNES_SVG], "the dunes are drawn last, over the suns");
  const sunsOnly = lit.slice(0, -1);
  assert.deepEqual(sunsOnly.map(bgOf), [look.TONES.tatooine.dark.sun, look.ORANGE]);
  assert.ok(sunsOnly.every((s) => s.calls.some((c) => c[0] === "loop" && c[1] === "top")), "both suns sink while unseen");
  const dip = (s) => { const l = s.calls.find((c) => c[0] === "loop")[2]; return l.to - l.from; };
  assert.equal(dip(sunsOnly[1]), 1, "the needs-you sun dips only a pixel, so the state cue stays in view");
  assert.equal(kids(look.suns(false)).some((k) => k.calls.some((c) => c[0] === "loop")), false, "still once seen");
  for (const [mode, panel] of [["dark", "#14111f"], ["light", "#fbf5ef"]]) {
    const t = look.TONES.tatooine[mode];
    assert.ok(contrast(t.dune, panel) >= 3, `${mode} dune stands out on the glass`);
    assert.ok(deltaESim(t.dune, t.orange) >= 15, `${mode} dune isn't mistaken for needs-you with deuteranopia`);
  }
});

/** Each drawn part's box, {left, top, right, bottom}, at both ends of its loops. */
const boxesOf = (el) => {
  const last = (k) => el.calls.findLast((c) => c[0] === k)?.[1];
  const loops = Object.fromEntries(el.calls.filter((c) => c[0] === "loop").map((c) => [c[1], c[2]]));
  return ["from", "to"].map((end) => {
    const at = (k, size) => loops[k]?.[end] ?? last(k) ?? last(size) ?? 0;
    const [left, top] = [at("left"), at("top")];
    return { left, top, right: left + at("width", "w") + (loops.width || last("w") !== undefined ? 0 : last("size")), bottom: top + at("height", "h") + (loops.height || last("h") !== undefined ? 0 : last("size")) };
  });
};

test("both suns stay inside the glyph's box, at the top of their sink and at the bottom", () => {
  for (const background of ["#14111f", "#fbf5ef"]) {
    look.useTheme({ background }, "tatooine");
    for (const pulse of [true, false]) {
      const g = look.suns(pulse);
      const [w, h] = ["w", "h"].map((k) => g.calls.find((c) => c[0] === k)[1]);
      assert.deepEqual([w, h], [16, 14]);
      const pair = g.calls.filter((c) => c[0] === "child").map((c) => c[1]).slice(0, 2);
      for (const [i, sun] of pair.entries()) {
        for (const b of boxesOf(sun)) assert.ok(b.left >= 0 && b.top >= 0 && b.right <= w && b.bottom <= h, `sun ${i}, pulse ${pulse}: ${JSON.stringify(b)} leaves ${w} by ${h}`);
      }
    }
  }
});

test("Tatooine's pale sun reads as a second sun on either glass, not a lighter needs-you", async () => {
  const { deltaESim } = await import("../herdr/mods/herdr-signals/colour.js");
  for (const [mode, panel] of [["dark", "#14111f"], ["light", "#fbf5ef"]]) {
    const t = look.TONES.tatooine[mode];
    assert.ok(deltaESim(t.sun, t.orange) >= 23, `${mode}: ${deltaESim(t.sun, t.orange)} from needs-you`);
    assert.ok(deltaESim(t.sun, panel) >= 23, `${mode}: ${deltaESim(t.sun, panel)} from the glass`);
  }
});

test("Hyperspace's burst grows and shrinks round its own centre", () => {
  look.useTheme({ background: "#0d1117" }, "hyperspace");
  const burst = look.streaks(true).calls.find((c) => c[0] === "child")[1];
  const loops = burst.calls.filter((c) => c[0] === "loop");
  assert.equal(new Set(loops.map((c) => c[2].period)).size, 1, "one beat, or the centre wanders between the ends");
  for (const b of boxesOf(burst)) assert.deepEqual([(b.left + b.right) / 2, (b.top + b.bottom) / 2], [7, 7], JSON.stringify(b));
  const still = look.streaks(false).calls.find((c) => c[0] === "child")[1];
  for (const b of boxesOf(still)) assert.deepEqual([(b.left + b.right) / 2, (b.top + b.bottom) / 2], [7, 7]);
});

test("Tatooine's glyph on an overlay scene with no glyph of its own still colours its dune", () => {
  const full = { dark: { orange: "#ff9900", blue: "#58a6ff", ink: "#0d1117" }, light: { orange: "#aa5500", blue: "#0969da", ink: "#ffffff" } };
  for (const background of ["#0d1117", "#fbf5ef"]) {
    look.useTheme({ background }, "fixture-scene", { scene: "fixture-scene", full });
    const dune = look.suns(false).calls.filter((c) => c[0] === "child").map((c) => c[1]).at(-1);
    const color = dune.calls.find((c) => c[0] === "text_color")?.[1];
    assert.match(String(color), /^#[0-9a-f]{6}$/, `${background}: a carried scene's dune has a colour`);
    assert.notEqual(color, look.BLUE, "not the done colour, which would read as a state");
  }
});

test("the needs-you glyph is a fir with fireflies on Endor", () => {
  look.useTheme({ background: "#0c1a18" }, "endor");
  const g = look.mark("blocked", true);
  const kids = g.calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.TREE_SVG);
  const flies = kids.slice(1);
  assert.equal(flies.length, 3);
  assert.ok(flies.every((f) => f.calls.some((c) => c[0] === "loop")), "the fireflies breathe while unseen");
  assert.equal(bgOf(flies[0]), "#c9c510");
  const still = look.mark("blocked", false).calls.filter((c) => c[0] === "child").slice(1);
  assert.ok(still.every(([, f]) => !f.calls.some((c) => c[0] === "loop")));
});

test("Hoth: tauntaun salmon and a snowflake whose beacon pulses while unseen", () => {
  look.useTheme({ background: "#0f1726" }, "hoth");
  assert.equal(look.ORANGE, "#ffe5de");
  assert.equal(look.BLUE, "#58a6ff");
  const kids = look.mark("blocked", true).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.FLAKE_SVG);
  assert.ok(kids[2].calls.some((c) => c[0] === "loop"), "the beacon pulses");
  look.useTheme({ background: "#f6f9fc" }, "hoth");
  assert.equal(look.ORANGE, "#d76549");
});

test("Dagobah: a lifted rock in swamp chartreuse over a cairn, rising while unseen", () => {
  look.useTheme({ background: "#0d1512" }, "dagobah");
  assert.equal(look.ORANGE, "#b4cc1d");
  const kids = look.mark("blocked", true).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.CAIRN_SVG);
  assert.equal(kids[1].calls[0][1], look.ROCK_SVG);
  assert.ok(kids[1].calls.some((c) => c[0] === "text_color" && c[1] === "#b4cc1d"), "the lifted rock is the needs-you colour");
  assert.ok(kids[1].calls.some((c) => c[0] === "loop"), "the rock rises while unseen");
  const still = look.mark("blocked", false).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.ok(!still[1].calls.some((c) => c[0] === "loop"), "seen: the rock holds still");
  look.useTheme({ background: "#f3f4ec" }, "dagobah");
  assert.equal(look.ORANGE, "#63710b");
});

test("Coruscant: holo pink and a skyline whose warning light blinks and speeder crosses while unseen", () => {
  look.useTheme({ background: "#120f22" }, "coruscant");
  assert.equal(look.ORANGE, "#f775ad");
  const kids = look.mark("blocked", true).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.TOWERS_SVG);
  assert.ok(kids.slice(1).every((k) => k.calls.some((c) => c[0] === "loop")));
  look.useTheme({ background: "#f8f6fb" }, "coruscant");
  assert.equal(look.ORANGE, "#c64882");
});

test("Bespin: sunset rose and the floating city, its light pulsing and a cloud drifting while unseen", () => {
  look.useTheme({ background: "#161226" }, "bespin");
  assert.equal(look.ORANGE, "#fd8a8f");
  const kids = look.mark("blocked", true).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.CLOUD_CITY_SVG);
  assert.ok(kids.slice(1).every((k) => k.calls.some((c) => c[0] === "loop")));
  look.useTheme({ background: "#fbf6f6" }, "bespin");
  assert.equal(look.ORANGE, "#aa4049");
});

test("Naboo: palace honey and the domed palace, its window glowing and water falling while unseen", () => {
  look.useTheme({ background: "#0e1628" }, "naboo");
  assert.equal(look.ORANGE, "#cc930d");
  const kids = look.mark("blocked", true).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.PALACE_SVG);
  assert.ok(kids.slice(2).every((k) => k.calls.some((c) => c[0] === "loop")));
  look.useTheme({ background: "#f5f8f4" }, "naboo");
  assert.equal(look.ORANGE, "#ae7c04");
});

test("Scarif: lagoon lemon and a palm by the citadel tower, its beacon pulsing and surf rolling in while unseen", () => {
  look.useTheme({ background: "#0a1626" }, "scarif");
  assert.equal(look.ORANGE, "#aba700");
  const kids = look.mark("blocked", true).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.PALM_SVG);
  assert.ok(kids.slice(2).every((k) => k.calls.some((c) => c[0] === "loop")));
  look.useTheme({ background: "#f3f9f8" }, "scarif");
  assert.equal(look.ORANGE, "#8b8810");
});

test("Kamino: storm-lamp cream and a pod on its piers, its windows glowing and rain falling while unseen", () => {
  look.useTheme({ background: "#0b141c" }, "kamino");
  assert.equal(look.ORANGE, "#d1bc8a");
  const kids = look.mark("blocked", true).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.POD_SVG);
  assert.ok(kids.slice(1).every((k) => k.calls.some((c) => c[0] === "loop")));
  look.useTheme({ background: "#f2f5f7" }, "kamino");
  assert.equal(look.ORANGE, "#958151");
});

test("Mustafar: white-hot yellow and a cone, its crater glowing and an ember rising while unseen", () => {
  look.useTheme({ background: "#130d0b" }, "mustafar");
  assert.equal(look.ORANGE, "#ffd84d");
  let kids = look.mark("blocked", true).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.CONE_SVG);
  assert.ok(kids.slice(1).every((k) => k.calls.some((c) => c[0] === "loop")));
  assert.equal(bgOf(kids[1]), "#ffd84d", "the crater in the needs-you colour");
  kids = look.mark("blocked", false).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.ok(kids.every((k) => !k.calls.some((c) => c[0] === "loop")), "still once seen");
  assert.ok(kids[2].calls.some((c) => c[0] === "opacity" && c[1] === 0), "the ember hides once seen");
  look.useTheme({ background: "#f8f6f3" }, "mustafar");
  assert.equal(look.ORANGE, "#8a6a00");
});

test("Asteroid Belt: thruster amber and a cratered rock, the comet pulsing and a pebble drifting while unseen", () => {
  look.useTheme({ background: "#0f1318" }, "asteroid-belt");
  assert.equal(look.ORANGE, "#fd9f01");
  let kids = look.mark("blocked", true).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[0].calls[0][1], look.ASTEROID_SVG);
  assert.ok(kids.slice(1).every((k) => k.calls.some((c) => c[0] === "loop")));
  kids = look.mark("blocked", false).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.ok(kids[2].calls.some((c) => c[0] === "opacity" && c[1] === 0), "the pebble hides once seen");
  look.useTheme({ background: "#f6f5f2" }, "asteroid-belt");
  assert.equal(look.ORANGE, "#a76700");
});

test("each glyph SVG look.js names exists, with a frame and no colour of its own", () => {
  for (const name of ["TREE_SVG", "CAIRN_SVG", "ROCK_SVG", "TOWERS_SVG", "CLOUD_CITY_SVG", "PALACE_SVG", "PALM_SVG", "POD_SVG", "CONE_SVG", "ASTEROID_SVG", "FLAKE_SVG"]) {
    const url = new URL(`../herdr/${look[name]}`, import.meta.url);
    assert.ok(existsSync(url), `${look[name]} is missing`);
    const text = readFileSync(url, "utf8");
    assert.match(text, /^<svg [^>]*viewBox="0 0 \d+ \d+"/, `${name}: a frame`);
    assert.doesNotMatch(text, /#[0-9a-f]{3,6}\b|rgb\(/i, `${name}: no colour of its own`);
  }
});

const svgOf = (el) => el.calls.find((c) => c[0] === "svg_path")?.[1];
const colorOf = (el) => el.calls.find((c) => c[0] === "text_color")?.[1];
const loopsOn = (el) => el.calls.filter((c) => c[0] === "loop").map((c) => c[1]);

test("glyphLayers names a scene's layer files under Herdr's glyphs/, and nothing of what they draw", () => {
  assert.deepEqual(look.glyphLayers("small-moon"), {
    body: "glyphs/small-moon-body.svg", edge: "glyphs/small-moon-edge.svg",
    light: "glyphs/small-moon-light.svg", mover: "glyphs/small-moon-mover.svg",
  });
});

test("Small moon: console white, drawn from its layer files: the light pulses and the mover crosses, only while unseen", () => {
  look.useTheme({ background: "#0a0c14" }, "small-moon");
  assert.equal(look.ORANGE, "#c8be9a");
  const files = look.glyphLayers("small-moon");
  const childrenOf = (el) => el.calls.filter((c) => c[0] === "child").map((c) => c[1]);
  let kids = childrenOf(look.mark("blocked", true));
  assert.equal(svgOf(kids[0]), files.body);
  assert.deepEqual(childrenOf(kids[1]).map(svgOf), [files.edge, files.light], "the light over its edge, as one part");
  assert.equal(svgOf(kids[2]), files.mover);
  assert.equal(colorOf(kids[0]), "#b4bcc8", "the body in the scene's body tone");
  assert.equal(colorOf(childrenOf(kids[1])[0]), look.INK, "the edge in the ink tone, near the page's own");
  assert.equal(colorOf(childrenOf(kids[1])[1]), look.ORANGE, "the light in the needs-you colour");
  assert.equal(colorOf(kids[2]), "#ffd6b0", "the mover in the sun tone");
  assert.deepEqual(loopsOn(kids[0]), [], "the body stays still");
  assert.deepEqual(loopsOn(kids[1]), ["opacity"], "the light and its edge pulse together");
  assert.deepEqual(loopsOn(kids[2]), ["left"]);
  kids = look.mark("blocked", false).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.ok(kids.every((k) => loopsOn(k).length === 0), "nothing moves once seen");
  assert.ok(kids[2].calls.some((c) => c[0] === "opacity" && c[1] === 0), "the mover hides once seen");
  look.useTheme({ background: "#f4f5f7" }, "small-moon");
  assert.equal(look.ORANGE, "#89805e");
  kids = childrenOf(look.mark("blocked", true));
  assert.equal(colorOf(kids[0]), "#5a6474");
  assert.equal(colorOf(childrenOf(kids[1])[1]), "#89805e");
});

test("each layer file look.js names is in herdr/glyphs/, a one-colour SVG Herdr can tint", () => {
  const layers = Object.values(look.glyphLayers("small-moon"));
  const roots = [new URL("../herdr/", import.meta.url), new URL("../private/herdr/", import.meta.url)];
  for (const rel of layers) {
    for (const [i, root] of roots.entries()) {
      const url = new URL(rel, root);
      if (i > 0 && !existsSync(new URL("glyphs/", root))) continue; // no private/ in the public cut
      assert.ok(existsSync(url), `${url.pathname} is missing`);
      const text = readFileSync(url, "utf8");
      assert.match(text, /^<svg [^>]*viewBox="0 0 14 14"/, `${rel}: a 14 by 14 frame`);
      assert.doesNotMatch(text, /#[0-9a-f]{3,6}\b|rgb\(/i, `${rel}: no colour of its own, so the tint shows`);
    }
  }
});

test("look.js names the glyph's layer files, never what's drawn in them", () => {
  const src = readFileSync(new URL("../herdr/mods/kit-rail/look.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /station|dish|fighter|trench|hull/i);
});

test("the open-item badge's glyph pulses only when asked, so it can stand in for a blocked card's glyph", () => {
  look.useTheme({ background: "#0d1117" }, "small-moon");
  const loops = (el) => el.calls.some((c) => c[0] === "loop") || el.calls.some((c) => c[0] === "child" && c[1]?.calls && loops(c[1]));
  const glyphOf = (badge) => badge.calls.filter((c) => c[0] === "child")[0][1];
  assert.ok(loops(glyphOf(look.asksBadge(["? which box?"], false, true))), "pulses while unseen");
  assert.ok(!loops(glyphOf(look.asksBadge(["? which box?"]))), "still by default");
});

test("the kit's Small Moon glyph is its own art: no layer copies the overlay's", () => {
  const priv = new URL("../private/herdr/glyphs/", import.meta.url);
  if (!existsSync(priv)) return; // the public cut has no overlay
  for (const rel of Object.values(look.glyphLayers("small-moon"))) {
    const name = rel.replace("glyphs/", "");
    const kit = readFileSync(new URL(`../herdr/glyphs/${name}`, import.meta.url), "utf8");
    assert.notEqual(kit, readFileSync(new URL(name, priv), "utf8"), `herdr/glyphs/${name} is the overlay's art`);
  }
});

test("useTheme without kit.tones falls back to TONES", () => {
  look.useTheme({ background: "#0f1726" }, "hoth", null);
  assert.equal(look.ORANGE, look.TONES.hoth.dark.orange);
  assert.equal(look.BLUE, look.TONES.hoth.dark.blue);
});

test("useTheme lays kit.tones over the scene's TONES, keeping the scene's own tones", () => {
  look.useTheme({ background: "#0f1726" }, "hoth", { dark: { orange: "#123456", blue: "#00aaff", ink: "#ffffff" }, light: { orange: "#654321" } });
  assert.equal(look.ORANGE, "#123456");
  assert.equal(look.BLUE, "#00aaff");
  assert.equal(look.INK, "#ffffff");
  look.useTheme({ background: "#f6f9fc" }, "hoth", { dark: { orange: "#123456" }, light: { orange: "#654321" } });
  assert.equal(look.ORANGE, "#654321");
  assert.equal(look.BLUE, look.TONES.hoth.light.blue);
  look.useTheme({ background: "#0f1726" }, "hoth", null);
});

test("useTheme ignores kit.tones resolved for another scene", () => {
  look.useTheme({ background: "#0f1726" }, "hoth", { scene: "endor", dark: { orange: "#123456" } });
  assert.equal(look.ORANGE, look.TONES.hoth.dark.orange, "a stale scene's tones don't land");
  look.useTheme({ background: "#0f1726" }, "hoth", { scene: "hoth", dark: { orange: "#123456" } });
  assert.equal(look.ORANGE, "#123456");
  look.useTheme({ background: "#0f1726" }, "hoth", null);
});

test("useTheme draws a scene outside TONES from the full set kit.tones carries, with the layered glyph", () => {
  const full = {
    glyph: "layered",
    dark: { orange: "#ffe5de", blue: "#58a6ff", ink: "#0d1117" },
    light: { orange: "#d76549", blue: "#0969da", ink: "#ffffff" },
  };
  look.useTheme({ background: "#0d1117" }, "fixture-scene", { scene: "fixture-scene", full });
  assert.equal(look.ORANGE, "#ffe5de");
  assert.equal(look.INK, "#0d1117");
  look.useTheme({ background: "#ffffff" }, "fixture-scene", { scene: "fixture-scene", full });
  assert.equal(look.ORANGE, "#d76549");
  const files = look.glyphLayers("fixture-scene");
  const kids = look.mark("blocked", false).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(svgOf(kids[0]), files.body, "the layered glyph of fixture-scene, not a code-drawn Tatooine one");
  assert.equal(svgOf(kids[2]), files.mover);
  // The config's override still lays over it.
  look.useTheme({ background: "#0d1117" }, "fixture-scene", { scene: "fixture-scene", full, dark: { orange: "#123456" } });
  assert.equal(look.ORANGE, "#123456");
});

test("useTheme keeps the last tone and glyph for an outside key whose full set hasn't arrived, never Tatooine", () => {
  const full = { glyph: "layered", dark: { orange: "#123abc", blue: "#58a6ff", ink: "#0d1117" }, light: { orange: "#d76549", blue: "#0969da", ink: "#ffffff" } };
  const kidsOf = () => look.mark("blocked", false).calls.filter((c) => c[0] === "child").map((c) => c[1]);
  look.useTheme({ background: "#0d1117" }, "fixture-scene", { scene: "fixture-scene", full });
  // kit.scene written, kit.tones still naming another scene (or absent): no change.
  look.useTheme({ background: "#0d1117" }, "fixture-scene", { scene: "other", full: { ...full, dark: { ...full.dark, orange: "#999999" } } });
  assert.equal(look.ORANGE, "#123abc");
  look.useTheme({ background: "#0d1117" }, "fixture-scene", null);
  assert.equal(look.ORANGE, "#123abc");
  assert.equal(svgOf(kidsOf()[0]), look.glyphLayers("fixture-scene").body, "still its layered glyph");
  // The theme can turn light or dark in that same moment: the kept scene follows it, with its own colours for that mode.
  look.useTheme({ background: "#ffffff" }, "late-scene", null);
  assert.deepEqual([look.ORANGE, look.BLUE, look.INK], ["#d76549", "#0969da", "#ffffff"], "the kept scene's light tones on a light theme");
  assert.equal(svgOf(kidsOf()[0]), look.glyphLayers("fixture-scene").body, "in the glyph that goes with them");
  look.useTheme({ background: "#0d1117" }, "late-scene", null);
  assert.equal(look.ORANGE, "#123abc", "and back");
  // With the config's own colours over a scene, those are kept for the new mode too.
  look.useTheme({ background: "#0f1726" }, "hoth", { scene: "hoth", dark: { orange: "#123456" }, light: { orange: "#654321" } });
  look.useTheme({ background: "#f6f9fc" }, "late-scene", { scene: "other", light: { orange: "#999999" } });
  assert.equal(look.ORANGE, "#654321");
  look.useTheme({ background: "#0d1117" }, "fixture-scene", { scene: "fixture-scene", full });
  // A core key with a stray full set ignores it, with its own tones and glyph.
  look.useTheme({ background: "#0d1117" }, "hoth", { scene: "hoth", full });
  assert.equal(look.ORANGE, "#ffe5de");
  assert.equal(look.INK, "#0d1117");
  look.useTheme({ background: "#ffffff" }, "hoth", { scene: "hoth", full });
  assert.equal(look.ORANGE, "#d76549");
  assert.notEqual(look.BLUE, "#123abc");
  assert.notEqual(svgOf(kidsOf()[0] ?? {}), look.glyphLayers("hoth").body, "Hoth's own glyph, not the layered one");
  // No scene at all is still Tatooine.
  look.useTheme(undefined);
  assert.equal(look.ORANGE, "#fd9f01");
});
