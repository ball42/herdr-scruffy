// The update dialog's moving picture (kit-update/motion.js): where it goes, how fast, that a reload finds the same
// place, and that the header's words read over it all the way (scripts/scene-moves.json).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { HERO, LEG_MS, MOVES, REST, SETTLE_MS, SHARED, endOf, glideFrom, isOver, placeAt, readGlide, settle } from "../herdr/mods/kit-update/motion.js";
import { dialogSize } from "../herdr/mods/kit-update/update.js";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";

const KEYS = ["left", "top", "width", "height"];
const { width: WIDTH } = dialogSize();
const near = (a, b, what) => { for (const k of KEYS) assert.ok(Math.abs(a[k] - b[k]) < 0.001, `${what}: ${k} ${a[k]} is not ${b[k]}`); };
const covers = (f) => f.left <= 0 && f.top <= 0 && f.left + f.width >= WIDTH && f.top + f.height >= HERO;

test("motion: at rest the picture is where the header always drew it", () => {
  assert.deepEqual(REST, { left: 0, top: -113, width: 513, height: 333 });
});

test("motion: every core scene has a move of its own, and any other scene the shared one", () => {
  assert.deepEqual(Object.keys(MOVES).sort(), Object.keys(SCENES).sort());
  for (const other of ["an-overlay-scene", undefined, null, "toString"]) assert.equal(endOf(other).width, WIDTH * SHARED.zoom);
});

test("motion: a move is quiet, keeps the picture's shape and never shows its edge", () => {
  for (const scene of [...Object.keys(MOVES), "shared"]) {
    const end = endOf(scene);
    const far = Math.max(...KEYS.map((k) => Math.abs(end[k] - REST[k])));
    assert.ok(far >= 40, `${scene} moves ${far} px: too little to see`);
    assert.ok(far / (LEG_MS / 1000) <= 5, `${scene} moves ${far / (LEG_MS / 1000)} px a second`);
    const glide = glideFrom(REST, scene, 0);
    for (let p = 0; p <= 1; p += 0.1) {
      const at = placeAt(glide, p * LEG_MS);
      assert.ok(covers(at), `${scene} at ${p}: ${JSON.stringify(at)}`);
      assert.ok(Math.abs(at.width / at.height - REST.width / REST.height) < 1e-6);
    }
  }
});

test("motion: a glide goes out, and back from the end, at one speed", () => {
  const out = glideFrom(REST, "hoth", 1000);
  assert.deepEqual([out.ms, out.held], [LEG_MS, false]);
  assert.equal(isOver(out, 1000 + LEG_MS - 1), false);
  assert.equal(isOver(out, 1000 + LEG_MS), true);
  near(placeAt(out, 0), REST, "before it starts");
  near(placeAt(out, 1e9), endOf("hoth"), "after it ends");
  const back = glideFrom(placeAt(out, 1000 + LEG_MS), "hoth", 0);
  assert.deepEqual([back.to, back.ms], [REST, LEG_MS]);
  // From half way there is half the way left, in half the time.
  assert.equal(glideFrom(placeAt(out, 1000 + LEG_MS / 2), "hoth", 0).ms, LEG_MS / 2);
});

test("motion: it runs out at the speed it had, and is still after that", () => {
  const glide = glideFrom(REST, "kessel", 0);
  const end = settle(glide, 10_000);
  near(end.from, placeAt(glide, 10_000), "from where it is");
  // An ease-out starts at twice its mean speed.
  const speed = (glide.to.width - glide.from.width) / LEG_MS;
  assert.ok(Math.abs((2 * (end.to.width - end.from.width)) / SETTLE_MS - speed) < 1e-9);
  assert.equal(end.held, true);
  near(settle(glide, LEG_MS + 5_000).to, glide.to, "at the end it has no way to go");
});

test("motion: only the same dialog's glide is taken up again, and only a whole one", () => {
  const glide = glideFrom(REST, "hoth", 5);
  assert.deepEqual(readGlide({ overlay: "o1", glide }, "o1"), glide);
  for (const [kept, id] of [[{ overlay: "o1", glide }, "o2"], [{ glide }, undefined], [null, "o1"], [undefined, "o1"], [{ overlay: "o1" }, "o1"],
    [{ overlay: "o1", glide: { ...glide, at: null } }, "o1"], [{ overlay: "o1", glide: { ...glide, to: { left: 0 } } }, "o1"], [{ overlay: "o1", glide: { ...glide, held: 1 } }, "o1"]]) assert.equal(readGlide(kept, id), null, JSON.stringify(kept));
});

const measured = JSON.parse(readFileSync(new URL("../scripts/scene-moves.json", import.meta.url), "utf8"));
const LIMITS = { title: 4.5, from: 3, to: 3 }; // the title is small; both versions are large type

test("motion: the header's words read over the moving picture as they do over the still one", () => {
  assert.equal(Object.keys(measured).length, Object.keys(SCENES).length * 2);
  for (const [key, s] of Object.entries(SCENES)) for (const mode of ["dark", "light"]) {
    const m = measured[`${key} ${mode}`];
    const again = "run python3 -I scripts/scene-moves.py";
    assert.ok(m, `${key} ${mode} was never measured: ${again}`);
    const sha = createHash("sha256").update(readFileSync(new URL(`../herdr/${s.walls[mode]}`, import.meta.url))).digest("hex");
    assert.equal(m.sha256, sha, `${s.walls[mode]} has changed: ${again}`);
    near(m.end, endOf(key), `${key} has another move now: ${again}`);
    for (const [word, limit] of Object.entries(LIMITS)) assert.ok(m.least[word] >= Math.min(limit, m.rest[word]), `${key} ${mode}: the ${word} reads ${m.least[word]}:1 on the way, ${m.rest[word]}:1 at rest`);
  }
});
