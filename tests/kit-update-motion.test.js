// The update dialog's jump to hyperspace (kit-update/motion.js): its phases, that every part runs on from one frame to
// the next, that the stream of stars is even, and that the header's words read over it in every scene, night and day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";
import { COLOURS, CORE, DEPART_MS, FLASH, HERO, OUT_MS, REST, VANISH, endTrip, frameOf, glows, isOver, joinIn, landsAt, lookAt, readTrip, setOff, streaks } from "../herdr/mods/kit-update/motion.js";
import { ART } from "../scripts/make-jump-art.mjs";
import "./support/herdr-stub.js";

const { SPARK, VEIL, VEIL_END, VEIL_TOP } = await import("../herdr/mods/kit-update/main.js");

const FRAME = 1_000 / 60;
const T0 = 10_000;
/** A trip's looks at 60 frames a second, from `from` to its end or for `ms`. */
function play(trip, from, ms = Infinity) {
  const seen = [];
  for (let now = from; now <= from + ms; now += FRAME) {
    seen.push({ at: now, look: lookAt(trip, now) });
    if (trip.end && isOver(trip, now)) break;
  }
  return seen;
}
const phases = (looks) => looks.map(({ look }) => look.phase).filter((p, i, all) => p !== all[i - 1]);

test("a trip leaves, runs, lands and is over; a failed one only fades", () => {
  assert.deepEqual(phases(play(endTrip(setOff(T0), T0 + 5_000, true), T0)), ["depart", "tunnel", "land", "rest"]);
  assert.deepEqual(phases(play(endTrip(setOff(T0), T0 + 5_000, false), T0)), ["depart", "tunnel", "fade", "rest"]);
  assert.equal(lookAt(null, T0).phase, "rest");
  assert.ok(DEPART_MS >= 400 && DEPART_MS <= 800);
});

test("a quick install still shows the whole trip, and a quick failure waits only for the dark", () => {
  assert.equal(landsAt(endTrip(setOff(T0), T0 + 10, true)), T0 + OUT_MS);
  assert.equal(landsAt(endTrip(setOff(T0), T0 + 10, false)), T0 + DEPART_MS);
  assert.equal(landsAt(endTrip(setOff(T0), T0 + 60_000, true)), T0 + 60_000);
  assert.equal(landsAt(setOff(T0)), Infinity);
  assert.ok(OUT_MS >= 1_500);
});

test("every part runs on from one frame to the next: no cut, no blink, whenever the update ends", () => {
  for (const [ms, done] of [[10, true], [5_000, true], [5_007, true], [5_000, false]]) {
    const looks = play(endTrip(setOff(T0), T0 + ms, done), T0);
    looks.slice(1).forEach(({ at, look }, i) => {
      const was = looks[i].look;
      const where = `${done ? "done" : "failed"} at ${ms}, ${Math.round(at - T0)} ms`;
      for (const [k, most] of [["dark", 0.2], ["core", 0.2], ["glow", 0.2], ["light", 0.2], ["reach", 0.2], ["veil", 0.15], ["flash", 0.12], ["hop", 2]]) {
        assert.ok(Math.abs(look[k] - was[k]) <= most, `${k} ${was[k]} to ${look[k]}, ${where}`);
      }
      // The scene is only ever put somewhere else behind the dark.
      if (look.dark < 1 && was.dark < 1) assert.ok(Math.abs(look.scene - was.scene) <= 0.25, `scene ${was.scene} to ${look.scene}, ${where}`);
      assert.ok(look.flow >= was.flow || look.phase === "rest", `the stars never go back, ${where}`);
    });
  }
});

test("the scene is seen rushing past before the dark hides it", () => {
  const seen = play(setOff(T0), T0, DEPART_MS).filter(({ look }) => look.dark < 0.6);
  assert.ok(seen.at(-1).look.scene > 1.5);
});

/** How much light a frame's star lines give above the words, where they are seen best, and how many there are. */
function stream(look) {
  let [light, count] = [0, 0];
  for (const { quad: [a, b], width, alpha } of streaks(look)) {
    let inside = 0;
    for (let i = 0; i < 20; i++) {
      const [x, y] = [a[0] + ((b[0] - a[0]) * i) / 20, a[1] + ((b[1] - a[1]) * i) / 20];
      if (x >= 0 && x <= REST.width && y >= 0 && y <= 80) inside++;
    }
    light += (Math.hypot(b[0] - a[0], b[1] - a[1]) * inside * width * alpha) / 20;
    if (inside) count++;
  }
  return { light, count };
}

test("the stream is even: no beat, and no moment with few stars, an hour in too", () => {
  for (const after of [2_000, 3_600_000]) {
    const seen = play(joinIn(T0), T0 + after, 10_000).map(({ look }) => stream(look));
    for (const k of ["light", "count"]) {
      const all = seen.map((s) => s[k]);
      const mean = all.reduce((a, b) => a + b) / all.length;
      const swing = Math.sqrt(all.reduce((a, v) => a + (v - mean) ** 2, 0) / all.length) / mean;
      const said = `${k}: ${(Math.min(...all) / mean).toFixed(2)} to ${(Math.max(...all) / mean).toFixed(2)} of its mean, swing ${swing.toFixed(3)}`;
      if (process.env.JUMP_NUMBERS) console.log(said);
      assert.ok(Math.min(...all) >= 0.8 * mean && Math.max(...all) <= 1.25 * mean && swing <= 0.08, said);
    }
  }
});

test("the stars never bunch: no moment leaves parts of the tunnel empty, an hour in too", () => {
  // Near the middle every star is inside the header, so none is missing there for having left it: two rings of 12 parts.
  const empty = (look) => {
    const taken = new Set();
    for (const { quad: [[ax, ay], , , [dx, dy]] } of streaks(look)) {
      const [x, y] = [(ax + dx) / 2 - VANISH.x, (ay + dy) / 2 - VANISH.y];
      const ring = Math.floor((Math.hypot(x, y) - 8) / 24);
      if (ring < 2) taken.add(ring * 12 + Math.floor(((Math.atan2(y, x) / (Math.PI * 2) + 1) % 1) * 12));
    }
    return 24 - taken.size;
  };
  for (const after of [0, 3_600_000]) {
    const all = play(joinIn(T0), T0 + after, 45_000).map(({ look }) => empty(look));
    if (process.env.JUMP_NUMBERS) console.log(`empty parts: ${Math.max(...all)} of 24 at most`);
    assert.ok(Math.max(...all) <= 5, `${Math.max(...all)} of 24 parts of the tunnel have no star at some moment`);
  }
});

test("a star is only put back to the middle out of sight, and keeps its line from frame to frame", () => {
  let was = null;
  for (const { look } of play(joinIn(T0), T0 + 2_000, 4_000)) {
    const now = new Map(streaks(look).map((s) => [s.star, s]));
    if (was) for (const [star, { quad: [a, b] }] of was) {
      const s = now.get(star);
      const far = (p) => Math.hypot(p[0] - VANISH.x, p[1] - VANISH.y);
      const out = (p) => p[0] < 30 || p[0] > REST.width - 30 || p[1] < 30 || p[1] > HERO - 30;
      if (!s || far(s.quad[0]) < far(a)) { assert.ok(far(a) > 200 || out(a), `star ${star} went at ${far(a).toFixed(0)} px`); continue; }
      assert.ok(far(s.quad[0]) <= far(b) + 1, `star ${star} leaves a gap between two frames`);
    }
    was = now;
  }
});

test("the glow comes towards you with the stars: it grows as it goes out, and comes and goes unseen", () => {
  let was = null;
  for (const { look } of play(joinIn(T0), T0 + 2_000, 6_000)) {
    const now = glows(look);
    const seen = now.reduce((a, g) => a + g.opacity, 0);
    assert.ok(seen > 0.3 && seen < 1.5, `faint, and never gone: ${seen}`);
    if (was) now.forEach((g, i) => {
      const b = was[i];
      if (g.size < b.size) assert.ok(b.opacity < 0.04 && g.opacity < 0.04);
      else assert.ok(Math.abs(g.opacity - b.opacity) < 0.05);
    });
    was = now;
  }
  assert.ok(new Set(play(joinIn(T0), T0 + 2_000, 9_000).map(({ look }) => glows(look)[0].angle.toFixed(3))).size >= 3, "not the same way out each time");
});

test("the scene always fills the header", () => {
  assert.deepEqual(frameOf(1), REST);
  for (const { look } of play(endTrip(setOff(T0), T0 + 2_000, true), T0)) {
    const f = frameOf(look.scene);
    assert.ok(look.scene >= 1 && f.left <= 0 && f.top <= 0 && f.left + f.width >= REST.width && f.top + f.height >= HERO, String(look.scene));
  }
});

test("it lands with one bounce, and the new version hops once", () => {
  const looks = play(endTrip(setOff(T0), T0 + 3_000, true), T0).filter(({ look }) => look.phase === "land" || look.phase === "rest").map(({ look }) => look);
  const turns = (of) => of.slice(1).map((v, i) => Math.sign(v - of[i])).filter(Boolean).filter((v, i, all) => v !== all[i - 1]);
  assert.deepEqual(turns(looks.map((l) => l.scene)), [-1, 1, -1]);
  assert.deepEqual(turns(looks.map((l) => l.hop)), [-1, 1]);
  assert.equal(looks.at(-1).scene, 1);
});

test("a trip has two soft flashes at most, and a failed one no second", () => {
  const flashes = (trip) => play(trip, T0).filter(({ look }, i, all) => look.flash > 0 && !(all[i - 1]?.look.flash > 0)).length;
  for (const ms of [10, 60_000]) assert.equal(flashes(endTrip(setOff(T0), T0 + ms, true)), 2);
  assert.equal(flashes(endTrip(setOff(T0), T0 + 60_000, false)), 1);
  assert.ok(play(endTrip(setOff(T0), T0 + 3_000, true), T0).every(({ look }) => look.flash <= FLASH) && FLASH <= 0.4);
});

test("a copy picks up its own dialog's trip in the tunnel, with every star where it was", () => {
  const kept = { overlay: "a", trip: setOff(T0) };
  for (const now of [T0, T0 + 300, T0 + 90_000]) assert.equal(lookAt(readTrip(kept, "a", now), now).phase, "tunnel");
  assert.deepEqual(streaks(lookAt(readTrip(kept, "a", T0 + 90_000), T0 + 90_000)), streaks(lookAt(kept.trip, T0 + 90_000)));
  // The version before this one kept a `beat` beside it.
  assert.ok(readTrip({ overlay: "a", trip: { at: T0, beat: T0, end: null } }, "a", T0 + 5_000));
  for (const bad of [null, {}, { overlay: "a" }, { overlay: "a", trip: { at: "x" } }, { overlay: "a", trip: { at: T0 + 9_999 } }, { overlay: "b", trip: setOff(T0) }, { overlay: "a", trip: endTrip(setOff(T0), T0, true) }]) {
    assert.equal(readTrip(bad, "a", T0 + 100), null, JSON.stringify(bad));
  }
  assert.equal(readTrip({ trip: setOff(T0) }, undefined, T0 + 100), null);
});

test("the jump's pictures are what the script draws", () => {
  for (const [name, draw] of Object.entries(ART)) assert.equal(readFileSync(new URL(`../herdr/mods/kit-update/${name}.svg`, import.meta.url), "utf8"), draw(), `${name}: run node scripts/make-jump-art.mjs`);
});

// The words over the tunnel, in numbers. A copy of the tunnel is drawn here at letter-sized patches, over three seconds.
const panels = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const light = (c) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const over = (under, colour, alpha) => under.map((v, i) => v + (colour[i] - v) * alpha);
const WORDS = { title: ["foreground", [26, 67, 110, 81], 7, 4.5], from: ["muted", [26, 94, 170, 126], 16, 3], to: ["foreground", [200, 94, 420, 126], 16, 3] };

/** What the tunnel is at `t` ms, for `tunnelAt`. */
const tunnelOf = (t) => { const look = lookAt(joinIn(0), t); return { lines: streaks(look), glows: glows(look) }; };

/** The tunnel's colour at a point, without the panel's fade. */
function tunnelAt(x, y, { lines, glows: soft }) {
  let c = rgb("#0a0b2a");
  for (const g of soft) {
    const d = Math.hypot(x - g.x, y - g.y) / (g.size / 2);
    if (d < 1) c = over(c, rgb("#7f97ff"), g.opacity * (1 - d)); // more than the picture has anywhere
  }
  const d = Math.hypot(x - VANISH.x, y - VANISH.y) / (CORE / 2);
  if (d < 1) c = d < 0.12 ? rgb("#eef4ff") : over(c, rgb("#b7ccff"), 0.8 * (1 - (d - 0.12) / 0.88));
  for (const { quad: [a, b], width, colour, alpha } of lines) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const u = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy) <= width / 2) c = over(c, rgb(COLOURS[colour]), alpha);
  }
  return c;
}

test("the light over the fade touches no word", () => {
  for (const [word, [, [x0, y0, x1, y1]]] of Object.entries(WORDS)) {
    const near = Math.hypot(Math.max(x0 - VANISH.x, VANISH.x - x1, 0), Math.max(y0 - VANISH.y, VANISH.y - y1, 0));
    assert.ok(near >= SPARK / 2, `${word}: ${near}`);
  }
});

test("the title and the versions read over the tunnel in every scene, night and day", () => {
  const ramp = (y, a, b) => Math.min(1, Math.max(0, (y - a) / (b - a)));
  // Each patch's mean tunnel colour, and how much of the panel's colour is over it.
  const patches = Object.entries(WORDS).flatMap(([word, [, [x0, y0, x1, y1], cell]]) => {
    const all = [];
    for (let t = 3_000; t < 6_000; t += 125) {
      const tunnel = tunnelOf(t);
      for (let y = y0; y + cell <= y1; y += cell) {
        for (let x = x0; x + cell <= x1; x += cell) {
          const sum = [0, 0, 0];
          for (let i = 0; i < 16; i++) tunnelAt(x + ((i % 4) + 0.5) * (cell / 4), y + (Math.floor(i / 4) + 0.5) * (cell / 4), tunnel).forEach((v, k) => { sum[k] += v / 16; });
          const mid = y + cell / 2;
          all.push({ word, colour: sum, hidden: 1 - (1 - ramp(mid, 20, 132)) * (1 - VEIL * ramp(mid, VEIL_TOP, VEIL_END)) });
        }
      }
    }
    return all;
  });
  const low = {};
  for (const [key, s] of Object.entries(SCENES)) {
    for (const mode of ["dark", "light"]) {
      const theme = panels[s.theme[mode]];
      for (const { word, colour, hidden } of patches) {
        const got = contrast(rgb(theme[WORDS[word][0]]), over(colour, rgb(theme.background), hidden));
        const id = `${mode} ${word}`;
        if (!(low[id]?.got <= got)) low[id] = { got, key };
      }
    }
  }
  for (const [id, { got, key }] of Object.entries(low)) assert.ok(got >= WORDS[id.split(" ")[1]][3], `${key} ${id}: ${got.toFixed(2)}:1`);
  if (process.env.JUMP_NUMBERS) console.log(low);
});
