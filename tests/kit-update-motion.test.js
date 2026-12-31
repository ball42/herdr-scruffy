// The update dialog's jump to hyperspace (kit-update/motion.js): its phases, that nothing on the way moves slowly or
// backwards in sight, and that the header's words read over the tunnel in every scene, night and day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";
import { BEAT_MS, DEPART_MS, ENTER_MS, FLASH, HERO, OUT_MS, REST, STREAK, VANISH, endTrip, frameOf, isOver, joinIn, landsAt, lookAt, nextCueIn, readTrip, setOff } from "../herdr/mods/kit-update/motion.js";
import { ART, SEEDS, SPREAD, streakLines } from "../scripts/make-jump-art.mjs";
import "./support/herdr-stub.js";

const { VEIL, VEIL_END, VEIL_TOP } = await import("../herdr/mods/kit-update/main.js");

/** Every look of a trip, in order, as the dialog would draw them: `[{at, look}]`, to its end or to `until`. */
function play(trip, from, until = Infinity) {
  const seen = [{ at: from, look: lookAt(trip, from) }];
  for (let now = from; ;) {
    const next = nextCueIn(trip, now);
    if (next === null || now + next > until) return seen;
    assert.ok(next > 0);
    now += next;
    seen.push({ at: now, look: lookAt(trip, now) });
  }
}
const phases = (looks) => looks.map(({ look }) => look.phase).filter((p, i, all) => p !== all[i - 1]);
const T0 = 10_000;

test("a trip leaves, runs, lands and is over; a failed one only fades", () => {
  assert.deepEqual(phases(play(endTrip(setOff(T0), T0 + 5_000, true), T0)), ["rest", "depart", "tunnel", "land", "rest"]);
  assert.deepEqual(phases(play(endTrip(setOff(T0), T0 + 5_000, false), T0)), ["rest", "depart", "tunnel", "fade", "rest"]);
  assert.ok(DEPART_MS >= 400 && DEPART_MS <= 800);
});

test("a quick install still shows the whole trip, and a quick failure waits only for the dark", () => {
  const start = T0 + ENTER_MS;
  assert.equal(landsAt(endTrip(setOff(T0), T0 + 10, true)), start + OUT_MS);
  assert.equal(landsAt(endTrip(setOff(T0), T0 + 10, false)), start + DEPART_MS);
  assert.equal(landsAt(endTrip(setOff(T0), T0 + 60_000, true)), T0 + 60_000);
  assert.equal(landsAt(setOff(T0)), Infinity);
  assert.ok(OUT_MS >= 1_500);
});

test("between two cues the look is the same, so a redraw starts nothing over", () => {
  const trip = endTrip(setOff(T0), T0 + 4_321, true);
  const looks = play(trip, T0);
  looks.slice(0, -1).forEach(({ at, look }, i) => assert.deepEqual(lookAt(trip, looks[i + 1].at - 1), look, String(at)));
  assert.equal(isOver(trip, looks.at(-1).at), true);
});

test("the tunnel never stops: streaks set off three times a second, an hour in too", () => {
  for (const after of [2_000, 3_600_000]) {
    const from = T0 + after;
    const looks = play(joinIn(T0), from, from + 10_000);
    assert.ok(looks.length <= 12, "about one redraw a second");
    for (const { look } of looks) assert.equal(look.streaks.filter((s) => s.opacity > 0).length, 6, "one set on its way, one on its way out");
  }
});

/** The streak layers' and the scene's moves, as they are drawn: from the look before to this one. */
test("a move is fast, and a streak never goes back in sight", () => {
  const looks = play(endTrip(setOff(T0), T0 + 9_500, true), T0);
  looks.slice(1).forEach(({ at, look }, i) => {
    const was = looks[i].look;
    look.streaks.forEach((s, n) => {
      const from = was.streaks[n];
      if (s.size < from.size) {
        assert.ok(s.ease.duration <= 1 && s.opacity === 0, "it goes back in one frame, unseen");
        const began = looks.findLast((l, k) => k <= i && l.look.streaks[n].size === STREAK.size && looks[k - 1]?.look.streaks[n].size === STREAK.rest);
        const { delay = 0, duration } = from.ease;
        if (began && look.phase !== "rest") assert.ok(began.at + delay + duration <= at, "and only when it is past every edge");
      } else if (s.size > from.size) assert.ok((s.size - from.size) / s.ease.duration > 1, "over 1,000 px a second");
    });
    const [a, b] = [frameOf(was.scene.scale), frameOf(look.scene.scale)];
    if (a.width !== b.width && look.scene.ease.duration > 1) assert.ok((Math.abs(a.width - b.width) * 1000) / look.scene.ease.duration > 150, `the scene at ${at}`);
    if (look.scene.ease.duration <= 1 && a.width !== b.width) assert.equal(was.dark.opacity, 1, "the scene is put in place only behind the tunnel");
  });
});

test("a streak ends past every corner of the header, and the scene always fills it", () => {
  const far = Math.max(...[0, REST.width].flatMap((x) => [0, HERO].map((y) => Math.hypot(x - VANISH.x, y - VANISH.y))));
  assert.ok((SPREAD.near / 600) * STREAK.size > far);
  assert.deepEqual(frameOf(1), REST);
  for (const s of [1, 1.06, 1.5, 2.6]) {
    const f = frameOf(s);
    assert.ok(f.left <= 0 && f.top <= 0 && f.left + f.width >= REST.width && f.top + f.height >= HERO, String(s));
  }
});

test("a trip has two soft flashes at most, and a failed one no second", () => {
  const flashes = (trip) => play(trip, T0).filter(({ look }, i, all) => look.flash.opacity > 0 && !(all[i - 1]?.look.flash.opacity > 0)).length;
  assert.equal(flashes(endTrip(setOff(T0), T0 + 60_000, true)), 2);
  assert.equal(flashes(endTrip(setOff(T0), T0 + 60_000, false)), 1);
  assert.ok(FLASH <= 0.4);
});

test("a copy picks up its own dialog's trip in the tunnel, whatever moment it was kept at", () => {
  const kept = { overlay: "a", trip: setOff(T0) };
  for (const now of [T0, T0 + 300, T0 + 90_000]) {
    const trip = readTrip(kept, "a", now);
    assert.equal(lookAt(trip, now).phase, "tunnel");
    assert.equal(nextCueIn(trip, now), ENTER_MS);
    assert.equal(lookAt(trip, now + ENTER_MS).streaks.filter((s) => s.opacity).length, 3);
  }
  for (const bad of [null, {}, { overlay: "a" }, { overlay: "a", trip: { at: "x" } }, { overlay: "a", trip: { at: T0 + 9_999 } }, { overlay: "b", trip: setOff(T0) }, { overlay: "a", trip: endTrip(setOff(T0), T0, true) }]) {
    assert.equal(readTrip(bad, "a", T0 + 100), null, JSON.stringify(bad));
  }
  assert.equal(readTrip({ trip: setOff(T0) }, undefined, T0 + 100), null);
});

test("the jump's pictures are what the script draws", () => {
  for (const [name, draw] of Object.entries(ART)) assert.equal(readFileSync(new URL(`../herdr/mods/kit-update/${name}.svg`, import.meta.url), "utf8"), draw(), `${name}: run node scripts/make-jump-art.mjs`);
});

// The words over the tunnel, in numbers. A copy of the tunnel is drawn here at letter-sized patches, over three beats.
const panels = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const light = (c) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const over = (under, colour, alpha) => under.map((v, i) => v + (colour[i] - v) * alpha);
const LINES = SEEDS.map((s) => streakLines(s));
const WORDS = { title: ["foreground", [26, 67, 110, 81], 7, 4.5], from: ["muted", [26, 94, 170, 126], 16, 3], to: ["foreground", [200, 94, 420, 126], 16, 3] };

/** The tunnel's colour at a point `t` ms into its steady run, without the panel's fade. */
function tunnelAt(x, y, t, swirl) {
  let c = over(rgb("#0a0b2a"), rgb("#8fa4ff"), swirl);
  const d = Math.hypot(x - VANISH.x, y - VANISH.y) / 65;
  if (d < 1) c = d < 0.12 ? rgb("#eef4ff") : over(c, rgb("#b7ccff"), 0.95 * 0.8 * (1 - (d - 0.12) / 0.88));
  const look = lookAt({ at: 0, beat: 0, end: null }, t);
  look.streaks.forEach((s, n) => {
    if (!s.opacity) return;
    const set = Math.floor(n / 3);
    const beat = Math.floor(t / BEAT_MS);
    const p = (t - (beat - ((beat - set) % 3)) * BEAT_MS - (s.ease.delay ?? 0)) / s.ease.duration;
    if (p <= 0 || p >= 1) return;
    const k = (STREAK.rest + (STREAK.size - STREAK.rest) * p * p) / 600;
    const [ax, ay] = [(x - VANISH.x) / k + 300, (y - VANISH.y) / k + 300];
    for (const l of LINES[s.art]) {
      const [dx, dy] = [l.x1 - l.x0, l.y1 - l.y0];
      const u = Math.min(1, Math.max(0, ((ax - l.x0) * dx + (ay - l.y0) * dy) / (dx * dx + dy * dy)));
      if (Math.hypot(ax - l.x0 - u * dx, ay - l.y0 - u * dy) <= l.width / 2) c = over(c, rgb(l.colour), l.alpha);
    }
  });
  return c;
}

test("the title and the versions read over the tunnel in every scene, night and day", () => {
  const ramp = (y, a, b) => Math.min(1, Math.max(0, (y - a) / (b - a)));
  // Each patch's mean tunnel colour, and how much of the panel's colour is over it.
  const patches = Object.entries(WORDS).flatMap(([word, [, [x0, y0, x1, y1], cell]]) => {
    const all = [];
    for (let t = 3_000; t < 6_000; t += 125) {
      for (const swirl of [0, 0.4]) {
        for (let y = y0; y + cell <= y1; y += cell) {
          for (let x = x0; x + cell <= x1; x += cell) {
            const sum = [0, 0, 0];
            for (let i = 0; i < 16; i++) tunnelAt(x + ((i % 4) + 0.5) * (cell / 4), y + (Math.floor(i / 4) + 0.5) * (cell / 4), t, swirl).forEach((v, k) => { sum[k] += v / 16; });
            const mid = y + cell / 2;
            all.push({ word, colour: sum, hidden: 1 - (1 - ramp(mid, 20, 132)) * (1 - VEIL * ramp(mid, VEIL_TOP, VEIL_END)) });
          }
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
