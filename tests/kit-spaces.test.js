// kit-spaces: Herdr's spaces list, fitted to the kit's narrow sidebar. Rows give
// up detail in a fixed order (counts, then repo·branch, then the name is cut), and
// the compact rail shows each space's avatar and status glyph, not its index.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync, utimesSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import {
  MARK, NAME_SIZE, RAIL_BELOW, SIDE_MIN, SPARK_BELOW, SPARK_W, TILE_BLEND, barHeight, barHour, barLabel, bestInk, contrast, deepIcons, faviconCandidates, iconMapPath, mappedIcon, parseIconMap,
  activityCommand, faviconFile, staleIcons, glyph, hourBars, isRail, mix, mostUrgent, nameRoom, quietInk, railCell, ringFor, rowFit, sidebarWidth, slugOf, spaceAvatar,
  sparkFits, spacing, tailText, textWidth, tileFill, turnsBySlug, turnsToday, strainFor, strainLabel, strainTip,
} from "../herdr/mods/kit-spaces/fit.js";
// look.js imports gpui-kit, which resolves only once the stub has registered: import it after.
const look = await import("../herdr/mods/kit-spaces/look.js");
const { TONES, useTheme } = look;

const MOD = new URL("../herdr/mods/kit-spaces/", import.meta.url);
const T = { blocked: "#ff8800", done: "#58a6ff", working: "#00aaff", idle: "#888888", unknown: "#777777", ansi2: "#00ff00", ansi1: "#ff00ff", dim: "#555555" };

// A space with a long branch, far behind its upstream: the case HERDR's own mod cut the name for.
const behind = { name: "5-3-1-workout", git: { name: "5-3-1-workout", branch: "feat/plates", ahead: 0, behind: 132 } };
// One whose repo differs from its name, ahead of upstream.
const ahead = { name: "herdr", git: { name: "herdr-kit", branch: "pics", ahead: 2, behind: 0 } };

/** What a row keeps at `width`, as a rank: 3 everything, 2 no counts, 1 name only. */
const rank = (space, width) => {
  const f = rowFit({ width, ...space });
  return f.counts.length ? 3 : f.where ? 2 : 1;
};

test("rows give up the counts first, then the repo·branch text, as the sidebar narrows", () => {
  for (const space of [behind, ahead, { name: "api", git: { name: "monorepo", branch: "spike-rate-limits", ahead: 4, behind: 9 } }]) {
    let last = Infinity;
    const seen = [];
    for (let w = 400; w >= RAIL_BELOW; w -= 2) {
      const r = rank(space, w);
      assert.ok(r <= last, `${space.name}: at ${w}px it kept more (${r}) than at ${w + 2}px (${last})`);
      if (r !== last) seen.push(r);
      last = r;
    }
    // Never a step back up, and never counts without the text they follow.
    for (let w = 400; w >= RAIL_BELOW; w -= 2) {
      const f = rowFit({ width: w, ...space });
      if (f.counts.length && tailText(space.git, false, space.name)) assert.ok(f.where, `${space.name} at ${w}px: counts without the repo·branch text`);
    }
    assert.equal(seen[0], 3, `${space.name} shows everything when wide`);
  }
});

test("at the kit's 200px the long-named space drops its ↓132 and branch instead of cutting its name", () => {
  const f = rowFit({ width: 200, ...behind });
  assert.deepEqual(f, { where: "", counts: [] });
  assert.ok(textWidth(behind.name, NAME_SIZE) <= nameRoom(200), "the whole name fits once the tail is gone");
});

test("a short name keeps its tail and counts at 200px", () => {
  assert.deepEqual(rowFit({ width: 200, ...ahead }), { where: "herdr-kit · pics", counts: ["↑2"] });
});

test("the tail is kept only while the whole name fits beside it", () => {
  for (let w = 400; w >= RAIL_BELOW; w -= 1) {
    for (const space of [behind, ahead]) {
      const f = rowFit({ width: w, ...space });
      if (!f.where && !f.counts.length) continue;
      const nameW = textWidth(space.name, NAME_SIZE);
      const whereW = f.where ? Math.min(textWidth(f.where, 11.5), SIDE_MIN) : 0;
      assert.ok(nameW + spacing(w).gap + whereW <= nameRoom(w), `${space.name} at ${w}px`);
    }
  }
});

test("a name keeps at least 14 characters down to the rail threshold", () => {
  // Typical space names, 14 characters each: lower case, digits, a dash or two.
  for (const name of ["bb-memoria-app", "5-3-1-workout2", "herdr-pictures", "scruffy-lead-x"]) {
    assert.equal([...name].length, 14);
    for (const w of [200, 180, 170, RAIL_BELOW]) {
      assert.ok(textWidth(name, NAME_SIZE) <= nameRoom(w), `${name} at ${w}px: ${textWidth(name, NAME_SIZE)} > ${nameRoom(w)}`);
    }
  }
  assert.ok(nameRoom(RAIL_BELOW, true) > 0, "a worktree row still has room");
});

test("a worktree row keeps the same order, and its name, down to the rail", () => {
  const wt = { name: "spike-rate-limits", git: { name: "monorepo", branch: "spike-rate-limits", ahead: 3, behind: 40 }, tree: true };
  assert.equal(tailText(wt.git, true, wt.name), "", "a worktree named after its branch shows no text");
  assert.deepEqual(rowFit({ width: 400, ...wt }), { where: "", counts: ["↑3", "↓40"] });
  assert.deepEqual(rowFit({ width: 200, ...wt }), { where: "", counts: [] }, "counts alone still go before the name is cut");
  const other = { name: "probe", git: { name: "monorepo", branch: "fix/lag", ahead: 0, behind: 2 }, tree: true };
  let last = Infinity;
  for (let w = 400; w >= RAIL_BELOW; w -= 2) {
    const r = rank(other, w);
    assert.ok(r <= last, `worktree at ${w}px`);
    last = r;
  }
  assert.ok(textWidth("bb-memoria-app", NAME_SIZE) <= nameRoom(RAIL_BELOW, true), "14 characters fit a worktree row at 160px");
});

test("no git, or nothing unusual, means no tail; the counts stand alone when there's no text", () => {
  assert.deepEqual(rowFit({ width: 300, name: "notes", git: null }), { where: "", counts: [] });
  const main = { name: "herdr", git: { name: "herdr", branch: "main", ahead: 0, behind: 3 } };
  assert.equal(tailText(main.git, false, main.name), "");
  assert.deepEqual(rowFit({ width: 300, ...main }), { where: "", counts: ["↓3"] });
  // A worktree row's tail drops the repo, and a branch the name says goes too.
  assert.equal(tailText({ name: "herdr", branch: "spike" }, true, "spike"), "");
  assert.equal(tailText({ name: "herdr", branch: "spike" }, true, "probe"), "spike");
});

test("the sidebar's width comes from the layout; unknown means the full list", () => {
  assert.equal(sidebarWidth({ id: "root", children: [{ id: "sidebar", size: { px: 150 } }] }), 150);
  assert.equal(sidebarWidth({ id: "root", children: [{ id: "sidebar", size: { weight: 1 } }] }), null);
  assert.equal(sidebarWidth(null), null);
  assert.equal(isRail(159), true);
  assert.equal(isRail(160), false);
  assert.equal(isRail(null), false);
  assert.deepEqual(spacing(200), { list: 8, row: 8, gap: 9, indent: 22 });
  assert.deepEqual(spacing(180), { list: 2, row: 4, gap: 7, indent: 10 });
});

test("a rail cell is the space's avatar in its state, named with the state on hover", () => {
  const tones = { orange: "#fd9f01", blue: "#58a6ff", ink: "#0d1117" };
  const c = railCell({ name: "herdr-kit", status: "blocked", color: "ansi3", active: true }, T, tones);
  assert.equal(c.avatar, "H");
  assert.equal(c.fill, "#e3814f", "no accent in T: the stored colour as is");
  assert.equal(c.ring.glyph, "\u270b");
  assert.equal(c.ring.ring, tones.orange);
  assert.equal(c.label, "herdr-kit \u00b7 needs you");
  assert.equal(c.active, true);
  assert.equal(railCell({ name: "🚀 launch", status: "idle", color: "#123456" }, T).avatar, "🚀");
  assert.equal(railCell({ name: "notes", status: "idle", color: "#123456" }, T).fill, "#123456");
  assert.equal(railCell({ name: "x", status: "weird" }, T).ring.ring, null);
  assert.equal(railCell({ name: "x", status: null }, T).label, "x");
  assert.equal(railCell({ name: "x", status: "done" }, T, tones).ring.glyph, "\u2713");
  assert.equal(railCell({ name: "x", status: "working" }, T, tones).ring.dashed, true);
  assert.equal(spaceAvatar(""), "?");
  assert.equal(glyph("blocked"), "●");
});

// ---- The state ring ----

const TONE = { orange: "#fd9f01", blue: "#58a6ff", ink: "#0d1117" };

test("each state maps to its ring and glyph, and none is told by colour alone", () => {
  const t = { ...T, muted: "#c9c3d8" };
  assert.deepEqual(ringFor("blocked", t, TONE), { ring: TONE.orange, dashed: false, glyph: "\u270b", badge: TONE.orange, badgeInk: TONE.ink, dim: false, word: "needs you" });
  const done = ringFor("done", t, TONE);
  assert.equal(done.ring, TONE.blue);
  assert.equal(done.glyph, "\u2713");
  assert.ok(contrast(done.badgeInk, TONE.blue) >= 4.5, "the ✓ reads on its disc");
  assert.deepEqual(ringFor("working", t, TONE), { ring: "#c9c3d8", dashed: true, glyph: "", badge: null, badgeInk: null, dim: false, word: "working" });
  assert.deepEqual(ringFor("idle", t, TONE), { ring: null, dashed: false, glyph: "", badge: null, badgeInk: null, dim: true, word: "idle" });
  assert.deepEqual(ringFor(null, t, TONE), { ring: null, dashed: false, glyph: "", badge: null, badgeInk: null, dim: false, word: "" });
  // Colour-blind rule: each state that differs has a glyph, a dash or a dim of its own, and a word.
  const cue = (r) => [r.glyph, r.dashed, r.dim].join("|");
  const states = ["blocked", "done", "working", "idle"].map((s) => ringFor(s, t, TONE));
  assert.equal(new Set(states.map(cue)).size, 4, "four states, four shapes");
  for (const r of states) assert.ok(r.word, "each state has a word");
  assert.notEqual(states[0].glyph, states[1].glyph, "blocked and done are no longer the same ●");
});

test("the most urgent state wins across several Claudes", () => {
  assert.equal(mostUrgent(["idle", "working", "blocked", "done"]), "blocked");
  assert.equal(mostUrgent(["working", "done", "idle"]), "done");
  assert.equal(mostUrgent(["idle", "working"]), "working");
  assert.equal(mostUrgent(["idle", null, "idle"]), "idle");
  assert.equal(mostUrgent([null, "nonsense"]), null);
  assert.equal(mostUrgent([]), null);
});

// ---- Scene colours ----

const themeOf = (name) => {
  const j = JSON.parse(readFileSync(new URL(`../herdr/themes/${name}.json`, import.meta.url), "utf8"));
  return { background: j.background, foreground: j.foreground, accent: j.colors.accent, dim: j.colors.idle, muted: j.colors.working, blocked: j.colors.blocked, done: j.colors.done };
};

test("a dark and a light scene: tiles lean 30% toward the accent, rings take the scene's needs-you, text keeps 4.5:1", () => {
  for (const [name, mode] of [["tatooine-night", "dark"], ["tatooine-day", "light"], ["hoth-night", "dark"], ["hoth-day", "light"]]) {
    const t = themeOf(name);
    const scene = name.split("-")[0];
    useTheme(t, scene, null);
    const tones = { orange: look.ORANGE, blue: look.BLUE, ink: look.INK };
    assert.equal(tones.orange, TONES[scene][mode].orange, `${name}: look.js gives the scene's needs-you`);
    assert.equal(ringFor("blocked", t, tones).ring, TONES[scene][mode].orange);
    assert.equal(ringFor("done", t, tones).ring, TONES[scene][mode].blue);
    assert.equal(tileFill("ansi6", t), mix(MARK.ansi6, t.accent, TILE_BLEND), name);
    assert.notEqual(tileFill("ansi6", t), MARK.ansi6, `${name}: the tile moved toward the accent`);
    assert.ok(contrast(quietInk(t), t.background) >= 4.5, `${name}: quiet text ${quietInk(t)} on ${t.background}`);
    assert.ok(contrast(t.foreground, t.background) >= 4.5, `${name}: names`);
  }
  assert.equal(mix("#000000", "#ffffff", 0.3), "#4d4d4d");
  assert.equal(mix("#123456", "chrome", 0.3), "#123456", "a non-hex accent leaves the tile alone");
});

test("every scene theme keeps its letters and quiet text at 4.5:1", () => {
  const dir = new URL("../herdr/themes/", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const t = themeOf(f.slice(0, -5));
    for (const c of Object.keys(MARK)) {
      const fill = tileFill(c, t);
      assert.ok(contrast(bestInk(fill), fill) >= 4.5, `${f} ${c}: letter on ${fill}`);
    }
    assert.ok(contrast(quietInk(t), t.background) >= 4.5, `${f}: quiet text`);
  }
});

// ---- The activity line ----

// 2026-11-30 14:20 local.
const NOW = new Date(2026, 10, 30, 14, 20).getTime();
const at = (h, m = 0, dayOff = 0) => new Date(2026, 10, 30 + dayOff, h, m).getTime() / 1000;

test("turns are bucketed per local hour over the last 24, the current hour last", () => {
  const times = [at(14, 1), at(14, 19), at(13, 59), at(13, 0), at(15, 0, -1), at(14, 59, -1), at(14, 30)];
  const bars = hourBars(times, NOW);
  assert.equal(bars.length, 24);
  assert.equal(bars[23], 3, "14:00-15:00 today: two before now and one later this hour");
  assert.equal(bars[22], 2, "13:00-14:00");
  assert.equal(bars[0], 1, "15:00 yesterday opens the window");
  assert.equal(bars.reduce((a, b) => a + b), 6, "14:59 yesterday is past the window");
  assert.equal(barHour(23, NOW), 14);
  assert.equal(barHour(0, NOW), 15);
  assert.equal(barLabel(14, 14), "2 \u2013 3 pm \u00b7 14 turns");
  assert.equal(barLabel(11, 1), "11 am \u2013 12 pm \u00b7 1 turn");
  assert.equal(barLabel(0, 0), "12 \u2013 1 am \u00b7 0 turns");
  assert.equal(barHeight(0, 14), 1);
  assert.equal(barHeight(1, 14), 2);
  assert.equal(barHeight(14, 14), 10);
});

test("quiet today: turns before midnight don't count", () => {
  assert.equal(turnsToday([at(23, 0, -1), at(10, 0, -1)], NOW), 0);
  assert.equal(turnsToday([at(23, 0, -1), at(0, 5)], NOW), 1);
  assert.equal(turnsToday([], NOW), 0);
});

test("the activity command's day is read as turn times per project folder; the command is a list of strings", () => {
  assert.deepEqual(activityCommand(["turns-tool", "day", "{day}"]), ["turns-tool", "day", "{day}"]);
  for (const bad of [[], "turns-tool", [""], [1], null, undefined]) assert.equal(activityCommand(bad), null, JSON.stringify(bad));
  assert.deepEqual(turnsBySlug({ projects: [{ slug: "-a", turn_times: [1, 2, "x"] }, { slug: "-b", turn_times: [] }, { name: "no slug" }, null] }), { "-a": [1, 2], "-b": [] });
  assert.deepEqual(turnsBySlug(null), {});
  assert.equal(slugOf("/home/me/code/my-app/"), "-home-me-code-my-app");
  assert.equal(slugOf("/a/.herdr/wt_x"), "-a--herdr-wt-x");
});

test("the activity line drops first: before the counts, and below SPARK_BELOW", () => {
  for (const space of [behind, ahead, { name: "api", git: { name: "monorepo", branch: "spike-rate-limits", ahead: 4, behind: 9 } }, { name: "notes", git: null }]) {
    let last = Infinity;
    for (let w = 420; w >= RAIL_BELOW; w -= 1) {
      const f = rowFit({ width: w, ...space });
      const line = sparkFits({ width: w, ...space });
      const r = (line ? 1 : 0) + (f.counts.length ? 3 : f.where ? 2 : 1);
      assert.ok(r <= last, `${space.name}: at ${w}px it kept more than at ${w + 1}px`);
      last = r;
      if (line && space.git && (space.git.ahead || space.git.behind)) assert.ok(f.counts.length, `${space.name} at ${w}px: the line outlived the counts`);
      if (w < SPARK_BELOW) assert.equal(line, false, `${w}px`);
    }
  }
  // Where the counts go, the line went first, at least SPARK_SLACK earlier.
  const lastCounts = (sp) => { for (let w = RAIL_BELOW; w <= 600; w++) if (rowFit({ width: w, ...sp }).counts.length) return w; };
  const lastLine = (sp) => { for (let w = RAIL_BELOW; w <= 600; w++) if (sparkFits({ width: w, ...sp })) return w; };
  assert.ok(lastLine(ahead) > lastCounts(ahead), "the line needs more room than the counts");
  assert.equal(sparkFits({ width: 200, name: "notes", git: null }), true, "a row with no counts keeps its line at the kit's 200px");
  assert.ok(nameRoom(RAIL_BELOW) >= SPARK_W, "the bars fit under a name down to the rail");
});

// ---- main.js under the stubs ----

// An Avatar's slots hold elements too.
const SLOTS = new Set(["image", "fallback"]);
/** Every string child under `el`, depth first. */
function texts(el, out = []) {
  for (const [k, ...a] of el?.calls ?? []) {
    if (k === "child") (typeof a[0] === "string" ? out.push(a[0]) : texts(a[0], out));
    if (SLOTS.has(k)) texts(a[0], out);
    if (k === "children") for (const c of a[0]) texts(c, out);
  }
  return out;
}
/** Every element under `el` that called `name` with `arg`, depth first. */
function withCall(el, name, arg, out = []) {
  const calls = el?.calls ?? [];
  if (calls.some(([k, a]) => k === name && a === arg)) out.push(el);
  for (const [k, ...a] of calls) {
    if ((k === "child" || SLOTS.has(k)) && typeof a[0] !== "string") withCall(a[0], name, arg, out);
    if (k === "children") for (const c of a[0]) withCall(c, name, arg, out);
  }
  return out;
}

async function start({ width, spaces, checking = false, exec = null, shared = {} }) {
  resetHost();
  host.checking = checking;
  if (exec) host.exec = exec;
  Object.assign(host.shared, shared);
  host.layout = { id: "root", children: [{ id: "sidebar", size: { px: width }, children: [] }] };
  host.spaces = spaces;
  host.themeJson = JSON.stringify(T);
  host.shared["space.colors"] = Object.fromEntries(spaces.map((s, i) => [s.id, ["ansi6", "ansi3", "ansi4"][i % 3]]));
  const { default: KitSpaces } = await import(new URL("main.js", MOD).href);
  const view = new KitSpaces();
  const cx = fakeCx();
  view.init({}, cx);
  await cx.settle();
  return { view, cx };
}

const SPACES = [
  { id: "a", name: "herdr-kit", status: "blocked", active: true, tabs: [] },
  { id: "b", name: "bb-memoria", status: "idle", active: false, tabs: [] },
  { id: "c", name: "🚀 launch", status: "done", active: false, tabs: [] },
];

test("main.js: the compact rail draws each space's avatar and glyph, and no index numbers", async () => {
  const { view } = await start({ width: 120, spaces: SPACES });
  const out = view.render();
  const all = texts(out);
  for (const s of ["H", "B", "🚀"]) assert.ok(all.includes(s), `avatar ${s} drawn`);
  for (const n of ["1", "2", "3"]) assert.ok(!all.includes(n), `no bare index ${n}`);
  const cells = SPACES.map((s) => withCall(out, "id", `space-${s.id}`)[0]);
  cells.forEach((cell, i) => {
    assert.ok(cell, `cell for ${SPACES[i].id}`);
    assert.ok(cell.calls.some(([k, a]) => k === "tooltip" && typeof a === "string" && a.startsWith(SPACES[i].name)), "names the space on hover");
  });
  assert.deepEqual(texts(cells[0]), ["H", "\u270b"], "blocked: the letter and ✋");
  assert.deepEqual(texts(cells[1]), ["B"], "idle: the letter alone, dimmed");
  assert.deepEqual(texts(cells[2]), ["🚀", "\u2713"], "done: ✓");
  // The avatar's fill is the space's stored colour; an idle one's is taken toward the background, never faded, so its letter reads.
  assert.ok(withCall(cells[1], "bg", mix(T.background, "#e3814f", 0.55)).length, "bb-memoria's idle avatar is a dimmed ansi3 mark");
  assert.equal(withCall(cells[1], "opacity", 0.55).length, 0);
});

test("main.js: at 200px a long-named row drops its tail and keeps its whole name", async () => {
  const { view } = await start({ width: 200, spaces: [{ id: "a", name: "5-3-1-workout", status: "idle", active: true, tabs: [], folder: "/w" }] });
  view.git[JSON.stringify([null, "/w"])] = { name: "5-3-1-workout", branch: "feat/plates", ahead: 0, behind: 132, repo: "r", linked: false };
  const all = texts(view.render());
  assert.ok(all.includes("5-3-1-workout"));
  assert.ok(!all.includes("↓132") && !all.includes("feat/plates"), `tail dropped: ${all}`);
});

test("main.js: a wide row keeps the text and counts", async () => {
  const { view } = await start({ width: 300, spaces: [{ id: "a", name: "herdr", status: "idle", active: true, tabs: [], folder: "/w" }] });
  view.git[JSON.stringify([null, "/w"])] = { name: "herdr-kit", branch: "pics", ahead: 2, behind: 0, repo: "r", linked: false };
  const out = view.render();
  const all = texts(out);
  assert.ok(all.includes("herdr-kit · pics") && all.includes("↑2"), `${all}`);
  // The name keeps its width (shrinks only alone); the tail starts from nothing and clips.
  const name = withCall(out, "child", "herdr")[0];
  const calls = (el) => el.calls.map(([k]) => k);
  for (const k of ["flex_initial", "min_w", "truncate"]) assert.ok(calls(name).includes(k), `name ${k}`);
  assert.ok(!calls(name).includes("flex_1"), "the name doesn't compete for leftover room");
  const text = withCall(out, "child", "herdr-kit · pics")[0];
  const tail = withCall(out, "child", text)[0];
  for (const k of ["flex_1", "min_w", "overflow_hidden"]) assert.ok(calls(tail).includes(k), `tail ${k}`);
  assert.ok(tail.calls.some(([k, a]) => k === "min_w" && a === 0), "tail min_w(0)");
});

test("main.js: while Herdr checks the mod, init starts nothing and render writes nothing", async () => {
  const { view, cx } = await start({ width: 200, spaces: [{ id: "new", name: "fresh", status: "idle", active: true, tabs: [] }], checking: true });
  delete host.shared["space.colors"];
  view.render();
  await cx.advance(60_000);
  assert.deepEqual(host.hcs, [], "no machine list");
  assert.deepEqual(host.execs, [], "no git");
  assert.deepEqual(host.sets, [], "no shared writes");
  assert.deepEqual(host.runs, [], "no space moves");
});

test("main.js: while Herdr checks the mod, a list out of order is not moved", async () => {
  // b is a worktree of a's repo but listed first: live, the mod would move it under a.
  const sp = [
    { id: "b", name: "spike", status: "idle", active: false, tabs: [], folder: "/wt" },
    { id: "a", name: "repo", status: "idle", active: true, tabs: [], folder: "/main" },
  ];
  for (const checking of [false, true]) {
    const { view } = await start({ width: 300, spaces: sp, checking });
    view.git[JSON.stringify([null, "/main"])] = { name: "repo", branch: "main", ahead: 0, behind: 0, repo: "R", linked: false };
    view.git[JSON.stringify([null, "/wt"])] = { name: "repo", branch: "spike", ahead: 0, behind: 0, repo: "R", linked: true };
    view.render();
    const moves = host.runs.filter(([a]) => a === "space.move");
    if (checking) assert.deepEqual(moves, [], "checking: no move");
    else assert.ok(moves.length > 0, "live: the worktree is moved under its repo");
  }
});

test("main.js: a space's row wears its most urgent Claude's state", async () => {
  const sp = [
    { id: "a", name: "alpha", status: "working", active: false, tabs: [] },
    { id: "b", name: "beta", status: "idle", active: false, tabs: [] },
  ];
  const { view } = await start({ width: 240, spaces: sp });
  // Several Claudes in alpha: one blocked among them wins over the space's own working.
  host.agents = [{ space: "a", status: "idle" }, { space: "a", status: "blocked" }, { space: "a", status: "working" }, { space: "b", status: "done" }];
  const out = view.render();
  const row = (id) => withCall(out, "id", `space-${id}`)[0];
  assert.ok(texts(row("a")).includes("\u270b"), "alpha: ✋");
  assert.ok(texts(row("b")).includes("\u2713"), "beta: ✓ from its done Claude");
  assert.ok(withCall(row("a"), "tooltip", "needs you").length, "the tile says its state on hover");
});

test("main.js: the current space gets the accent bar, not the grey pill; the glass has an accent edge", async () => {
  const { view } = await start({ width: 240, spaces: SPACES });
  host.themeJson = JSON.stringify({ ...T, accent: "#b9a3e6", selected: "#333333" });
  const out = view.render();
  const row = withCall(out, "id", "space-a")[0];
  assert.equal(withCall(row, "bg", "#333333").length, 0, "no grey pill");
  assert.ok(withCall(row, "w", 3).some((el) => el.calls.some(([k, a]) => k === "bg" && a === "#b9a3e6")), "an accent bar");
  assert.ok(withCall(out, "h", 1).some((el) => el.calls.some(([k, a]) => k === "bg" && a === "#b9a3e6")), "the glass's accent edge");
});

// The mod reads Date.now(): pin it mid-afternoon so no hour or day boundary falls inside a test.
const FIXED = new Date(2026, 10, 30, 14, 20).getTime();
const realNow = Date.now;
function pinClock() { Date.now = () => FIXED; }
function unpinClock() { Date.now = realNow; }
// The activity command as config sets it; `{day}` is the date.
const TOOL = ["turns-tool", "day", "{day}", "--json"];
/** An exec fake for the activity command: `turnsFor(day)` is that day's projects. */
function turnsTool(turnsFor) {
  return async (cmd, args) => {
    if (cmd !== "turns-tool") return { code: 1, stdout: "", stderr: "" };
    return { code: 0, stdout: JSON.stringify({ projects: turnsFor(args[1]) }), stderr: "" };
  };
}
const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

test("main.js: the activity line, from the configured command in the background; quiet spaces say so", async (tc) => {
  pinClock();
  tc.after(unpinClock);
  const now = FIXED;
  const today = dayOf(now);
  const thisHour = Math.floor(new Date(now).setMinutes(0, 0, 0) / 1000);
  resetHost();
  const sp = [
    { id: "a", name: "busy", status: "working", active: true, tabs: [], folder: "/w/busy" },
    { id: "b", name: "calm", status: null, active: false, tabs: [], folder: "/w/calm" },
    { id: "q", name: "waiting", status: "blocked", active: false, tabs: [], folder: "/w/waiting" },
    { id: "r", name: "far", status: null, active: false, tabs: [], folder: "/w/far", machine: "mini" },
  ];
  const { view, cx } = await start({ width: 240, spaces: sp, exec: turnsTool((day) => day === today
    ? [{ slug: "-w-busy", turn_times: [thisHour + 1, thisHour + 2] }]
    : [{ slug: "-w-calm", turn_times: [Math.floor(now / 1000) - 86400 + 3600] }, { slug: "-w-far", turn_times: [Math.floor(now / 1000) - 60] }]), shared: { "kit.activity": TOOL } });
  const reads = host.execs.filter(([c]) => c === "turns-tool");
  assert.equal(reads.length, 2, "yesterday and today, once each");
  assert.deepEqual(reads.map(([, a]) => a.slice(2)), [["--json"], ["--json"]]);
  assert.equal(reads[1][1][1], today);
  const before = host.execs.length;
  const out = view.render();
  assert.equal(host.execs.length, before, "render runs nothing");
  const row = (id) => withCall(out, "id", `space-${id}`)[0];
  const sparkIds = (id) => {
    const found = [];
    const walk = (el) => { for (const [k, ...a] of el?.calls ?? []) {
      if (k === "id" && String(a[0]).startsWith(`spark-${id}-`)) found.push(a[0]);
      if (k === "child" && typeof a[0] !== "string") walk(a[0]);
      if (k === "children") a[0].forEach(walk);
    } };
    walk(row(id));
    return found;
  };
  assert.equal(sparkIds("a").length, 24, "busy: 24 bars");
  assert.ok(withCall(row("a"), "tooltip", barLabel(new Date(now).getHours(), 2)).length, "the current hour's bar names its hour and turns");
  assert.ok(texts(row("b")).includes("quiet today"), "calm: no turns today");
  assert.equal(sparkIds("b").length, 0);
  const tile = (id, letter) => { const found = []; const walk = (el) => { for (const [k, ...a] of el?.calls ?? []) { if (k === "child" && a[0] === letter) found.push(el); for (const x of a.flat()) if (Array.isArray(x?.calls)) walk(x); } }; walk(row(id)); return found[0].calls.find(([k]) => k === "bg")[1]; };
  assert.equal(tile("b", "C"), mix(T.background, "#e3814f", 0.55), "a quiet space's tile dims");
  assert.ok(texts(row("q")).includes("quiet today"), "a blocked space with no turns today is still quiet");
  assert.notEqual(tile("q", "W"), mix(T.background, tileFill("ansi4", T), 0.55), "but its tile doesn't dim: the ✋ keeps its strength");
  assert.ok(!texts(row("r")).includes("quiet today") && sparkIds("r").length === 0, "another machine's space has no line");
  await cx.advance(15_000);
  assert.equal(host.execs.filter(([c]) => c === "turns-tool").length, 2, "not again within three minutes");
  // A later read takes only today. (The mod paces itself by the real clock: wind it back three minutes.)
  view.turnsAt -= 180_000;
  await cx.advance(15_000);
  assert.equal(host.execs.filter(([c]) => c === "turns-tool").length, 3, "one more read, today's");
  // The command taken out of the config: the line goes, and nothing more runs.
  host.shared["kit.activity"] = [];
  await cx.advance(400_000);
  assert.equal(host.execs.filter(([c]) => c === "turns-tool").length, 3);
  assert.ok(!texts(view.render()).includes("quiet today"));
});

test("main.js: a read still running when the command is cleared or changed is dropped", async (tc) => {
  pinClock();
  tc.after(unpinClock);
  let release;
  const gate = new Promise((r) => { release = r; });
  const sp = [{ id: "a", name: "busy", status: null, active: true, tabs: [], folder: "/w/busy" }];
  // Started by hand: start() waits for every spawned task, and this read waits on the gate.
  resetHost();
  host.layout = { id: "root", children: [{ id: "sidebar", size: { px: 240 }, children: [] }] };
  host.spaces = sp;
  host.themeJson = JSON.stringify(T);
  host.shared["kit.activity"] = TOOL;
  host.exec = async (cmd) => {
    await gate;
    return cmd === "turns-tool"
      ? { code: 0, stdout: JSON.stringify({ projects: [{ slug: "-w-busy", turn_times: [FIXED / 1000 - 60] }] }), stderr: "" }
      : { code: 1, stdout: "", stderr: "" };
  };
  const { default: KitSpaces } = await import(new URL("main.js", MOD).href);
  const view = new KitSpaces();
  const cx = fakeCx();
  view.init({}, cx);
  host.shared["kit.activity"] = [];
  view.refreshActivity(cx);
  release();
  await cx.settle();
  assert.equal(view.turns, null, "cleared mid-read: the late turns are dropped");
  // Back on: read at once, not after the pacing wait.
  host.shared["kit.activity"] = TOOL;
  const before = host.execs.length;
  view.refreshActivity(cx);
  await cx.settle();
  assert.ok(host.execs.length > before, "re-enabled: read again straight away");
  assert.ok(view.turns?.["-w-busy"], "and its turns are kept");
});

test("main.js: a failed read of yesterday still draws today's turns", async (tc) => {
  pinClock();
  tc.after(unpinClock);
  const day = dayOf(FIXED);
  const { view } = await start({ width: 240, spaces: [{ id: "a", name: "busy", status: null, active: true, tabs: [], folder: "/w/busy" }], shared: { "kit.activity": TOOL },
    exec: async (cmd, args) => (args[1] === day
      ? { code: 0, stdout: JSON.stringify({ projects: [{ slug: "-w-busy", turn_times: [FIXED / 1000 - 60] }] }), stderr: "" }
      : { code: 1, stdout: "", stderr: "no such day" }) });
  const out = view.render();
  assert.ok(!texts(out).includes("quiet today"));
  assert.ok(withCall(out, "id", "spark-a-23").length, "today's line drawn");
});

test("main.js: a failed read of today is unknown, not quiet", async (tc) => {
  pinClock();
  tc.after(unpinClock);
  const day = dayOf(FIXED);
  const { view } = await start({ width: 240, spaces: [{ id: "a", name: "busy", status: null, active: true, tabs: [], folder: "/w/busy" }], shared: { "kit.activity": TOOL },
    exec: async (cmd, args) => (args[1] !== day
      ? { code: 0, stdout: JSON.stringify({ projects: [{ slug: "-w-busy", turn_times: [FIXED / 1000 - 86400] }] }), stderr: "" }
      : { code: 1, stdout: "", stderr: "timed out" }) });
  const out = view.render();
  assert.ok(!texts(out).includes("quiet today"), "no quiet verdict without today");
  assert.equal(withCall(out, "id", "spark-a-23").length, 0, "no line yet");
});

test("main.js: no command set, or one that fails: no line and no quiet", async () => {
  for (const [shared, exec, why] of [
    [{}, null, "no command"],
    [{ "kit.activity": TOOL }, async () => { throw new Error("no such program"); }, "the program is missing"],
  ]) {
    const { view } = await start({ width: 240, spaces: [{ id: "a", name: "busy", status: null, active: true, tabs: [], folder: "/w/busy" }], exec, shared });
    const out = view.render();
    assert.ok(!texts(out).includes("quiet today"), why);
    assert.ok(withCall(out, "h", 30).some((el) => el.calls.some(([k, a]) => k === "id" && a === "space-a")), `${why}: the row keeps its height`);
    if (!shared["kit.activity"]) assert.deepEqual(host.execs, [], `${why}: nothing runs`);
  }
});

// ---- Favicons ----

test("a repo's icon is looked for in order: each name in each folder, the root last", () => {
  const c = faviconCandidates("/r/");
  assert.equal(c[0], "/r/public/favicon.svg");
  assert.equal(c[5], "/r/favicon.svg");
  assert.equal(c[6], "/r/public/favicon.png");
  assert.equal(c.at(-1), "/r/apple-touch-icon.png");
  assert.equal(c.length, 30);
  assert.ok(c.indexOf("/r/src/app/favicon.ico") < c.indexOf("/r/public/icon.svg"), "favicon.ico anywhere beats icon.svg");
});

test("the cached icon's name keys on its path and mtime; an SVG stays one, the rest become PNG", () => {
  const a = faviconFile("/r/public/favicon.ico", "100");
  assert.match(a, /^favicons\/[0-9a-f]{8}-100\.png$/);
  assert.notEqual(a, faviconFile("/r/public/favicon.ico", "101"), "a changed file gets a new copy");
  assert.notEqual(a, faviconFile("/s/public/favicon.ico", "100"), "another repo's icon its own");
  assert.match(faviconFile("/r/favicon.svg", "7"), /\.svg$/);
});

test("deepIcons: a tracked favicon at any depth, best name first, then the shallowest", () => {
  assert.deepEqual(deepIcons(["README.md", "frontend/public/favicon.ico", "a/b/c/favicon.svg", "frontend/public/favicon.svg"]),
    ["frontend/public/favicon.svg", "a/b/c/favicon.svg", "frontend/public/favicon.ico"]);
  assert.deepEqual(deepIcons(["web/static/icon-192.png", "web/static/icon.png", "web/img/apple-touch-icon-120x120.png"]),
    ["web/static/icon.png", "web/img/apple-touch-icon-120x120.png", "web/static/icon-192.png"]);
});

test("deepIcons: an Xcode app icon comes last, its dark and tinted variants after the plain one", () => {
  const set = "App/Assets.xcassets/AppIcon.appiconset";
  assert.deepEqual(deepIcons([`${set}/a-dark.png`, `${set}/b.png`, `${set}/Contents.json`, "site/favicon.svg"]),
    ["site/favicon.svg", `${set}/b.png`, `${set}/a-dark.png`]);
});

test("deepIcons: a dependency's, a test's, a template's or a build's icon isn't the project's", () => {
  for (const dir of ["node_modules/x", "static/vendor", "tests/fixtures", "templates/app", "docs", "dist", "examples/a"]) {
    assert.deepEqual(deepIcons([`${dir}/favicon.svg`]), [], dir);
  }
  assert.deepEqual(deepIcons(["static/icons.svg", "img/icon@2x.png", "my-icon.svg", ""]), [], "other files named like one");
});

test("parseIconMap: ~ is home, an icon may sit beside the map, and anything malformed is skipped", () => {
  const text = JSON.stringify({ "~/code/site/": "site.svg", "/w/api": "~/pics/api.png", "/w/web": "/i/web.ico", "/w/bad": 3, "/w/none": "" });
  assert.deepEqual(parseIconMap(text, "/maps/map.json", "/h"), { "/h/code/site": "/maps/site.svg", "/w/api": "/h/pics/api.png", "/w/web": "/i/web.ico" });
  for (const bad of ["", "{", "[]", "null", "3"]) assert.deepEqual(parseIconMap(bad, "/maps/map.json", "/h"), {}, bad);
});

test("iconMapPath: an absolute path or one from ~, else none", () => {
  assert.equal(iconMapPath(" ~/m/map.json ", "/h"), "/h/m/map.json");
  assert.equal(iconMapPath("/m/map.json", "/h"), "/m/map.json");
  for (const bad of ["", "map.json", undefined, null, ["/m"]]) assert.equal(iconMapPath(bad, "/h"), null);
});

test("mappedIcon: a worktree takes its main checkout's icon, unless it has its own", () => {
  const icons = { "/w/site": "/i/site.svg", "/w/site-fix": "/i/fix.svg", "/w/bare": "/i/bare.svg" };
  assert.equal(mappedIcon(icons, "/w/site", "/w/site/.git"), "/i/site.svg");
  assert.equal(mappedIcon(icons, "/w/site-two", "/w/site/.git"), "/i/site.svg");
  assert.equal(mappedIcon(icons, "/w/site-fix", "/w/site/.git"), "/i/fix.svg");
  assert.equal(mappedIcon(icons, "/w/bare-main", "/w/bare/.bare"), "/i/bare.svg");
  assert.equal(mappedIcon(icons, "/w/other", "/w/other/.git"), null);
  assert.equal(mappedIcon(icons, "/w/constructor", undefined), null);
});

/**
 * An exec fake for favicons: `found` is what the lookup prints, `copied` whether the copy succeeds.
 * With `have` (the files that exist) the lookup prints the first of them it was given, and `tracked` is git's list.
 */
function icons({ found, copied = true, have = null, tracked = [] }) {
  return async (cmd, args) => {
    if (cmd === "git" && args[0] === "ls-files") return { code: 0, stdout: tracked.map((f) => `${f}\0`).join(""), stderr: "" };
    if (have && cmd === "/bin/sh" && args[1].includes("stat")) found = args.slice(3).find((p) => have.includes(p));
    if (cmd === "/bin/sh" && args[1].includes("stat")) return found ? { code: 0, stdout: `${found}\n1700000000\n`, stderr: "" } : { code: 0, stdout: "", stderr: "" };
    if (cmd === "/bin/sh") return copied ? { code: 0, stdout: "ok\n", stderr: "" } : { code: 1, stdout: "", stderr: "sips: bad" };
    return { code: 1, stdout: "", stderr: "" };
  };
}

async function withIcon(opts, favicons = true, machine = null) {
  resetHost();
  const sp = [{ id: "a", name: "site", status: "blocked", active: true, tabs: [], folder: "/w/site", machine }];
  const { view, cx } = await start({ width: 240, spaces: sp, exec: icons(opts), shared: { "kit.favicons": favicons } });
  // The git look is main.js's own (its folder watch never settles under the stub), so its answer is set here.
  view.git[JSON.stringify([machine, "/w/site"])] = { name: "site", branch: "main", ahead: 0, behind: 0, repo: "R", linked: false, top: "/w/site" };
  view.refreshIcons(cx);
  await cx.settle();
  return { view, cx, out: view.render() };
}

test("main.js: a repo's favicon becomes its avatar, copied under Herdr's home, the state ring still around it", async () => {
  const { out } = await withIcon({ found: "/w/site/public/favicon.ico" });
  const copy = host.execs.find(([c, a]) => c === "/bin/sh" && a[1].includes("sips"));
  assert.ok(copy, "converted");
  const file = faviconFile("/w/site/public/favicon.ico", "1700000000");
  assert.equal(copy[1][4], `/app/${file}`, "into Herdr's home");
  assert.ok(withCall(out, "src", file).length, "the image is the cached copy, a path under Herdr's home");
  assert.ok(texts(out).includes("\u270b"), "the ring's badge still draws");
  assert.ok(texts(out).includes("S"), "the letter stays as the fallback");
  const lookup = host.execs.find(([c, a]) => c === "/bin/sh" && a[1].includes("stat"));
  assert.deepEqual(lookup[1].slice(3), faviconCandidates("/w/site"));
});

/** The icon main.js draws for /w/site, or null: `map` is config space_icons' file, `common` the checkout's .git folder. */
async function drawn(opts, { map = null, common = "/w/site/.git" } = {}) {
  resetHost();
  const sp = [{ id: "a", name: "site", status: "idle", active: true, tabs: [], folder: "/w/site", machine: null }];
  const { view, cx } = await start({ width: 240, spaces: sp, exec: icons(opts), shared: { "kit.favicons": true, "kit.spaceIcons": map ? "~/map.json" : "" } });
  if (map) host.files["/home/test/map.json"] = JSON.stringify(map);
  view.git[JSON.stringify([null, "/w/site"])] = { name: "site", branch: "main", ahead: 0, behind: 0, repo: "R", linked: false, top: "/w/site", common };
  view.refreshIcons(cx);
  await cx.settle();
  return { view, cx, file: view.icons["/w/site"]?.file ?? null };
}

test("main.js: a favicon outside the usual folders is found in git's index, asked only when they hold none", async () => {
  const deep = "/w/site/frontend/public/favicon.svg";
  const { file } = await drawn({ have: [deep], tracked: ["frontend/public/favicon.svg"] });
  assert.equal(file, faviconFile(deep, "1700000000"));
  await drawn({ have: ["/w/site/favicon.svg", deep], tracked: ["frontend/public/favicon.svg"] });
  assert.equal(host.execs.filter(([c, a]) => c === "git" && a[0] === "ls-files").length, 0);
});

test("main.js: the mapped icon beats the repo's own, and a mapped file that's gone falls back to it", async () => {
  const own = "/w/site/favicon.svg", map = { "/w/site": "site.svg" };
  assert.equal((await drawn({ have: [own, "/home/test/site.svg"] }, { map })).file, faviconFile("/home/test/site.svg", "1700000000"));
  assert.equal((await drawn({ have: [own] }, { map })).file, faviconFile(own, "1700000000"));
});

test("main.js: setting space_icons looks again at once, not at the next five minutes", async () => {
  const own = "/w/site/favicon.svg";
  const { view, cx } = await drawn({ have: [own, "/home/test/site.svg"] });
  assert.equal(view.icons["/w/site"].file, faviconFile(own, "1700000000"));
  host.files["/home/test/map.json"] = JSON.stringify({ "/w/site": "site.svg" });
  host.shared["kit.spaceIcons"] = "~/map.json";
  view.refreshIcons(cx);
  await cx.settle();
  assert.equal(view.icons["/w/site"].file, faviconFile("/home/test/site.svg", "1700000000"));
});

test("main.js: no icon, a failed copy, favicons off or another machine: the letter tile", async () => {
  for (const [opts, on, machine, why] of [
    [{ found: null }, true, null, "none found"],
    [{ found: "/w/site/favicon.png", copied: false }, true, null, "the copy failed"],
    [{ found: "/w/site/favicon.png" }, false, null, "config favicons: false"],
    [{ found: "/w/site/favicon.png" }, true, "mini", "a space on another machine"],
  ]) {
    const { out } = await withIcon(opts, on, machine);
    assert.equal(withCall(out, "src", faviconFile("/w/site/favicon.png", "1700000000")).length, 0, why);
    assert.ok(texts(out).includes("S"), why);
    if (!on || machine) assert.equal(host.execs.filter(([c]) => c === "/bin/sh").length, 0, `${why}: no lookup at all`);
  }
});

test("main.js: the icons found are shared as space.icons, and cleared when favicons goes off", async () => {
  const { view, cx, file } = await drawn({ have: ["/w/site/favicon.svg"] });
  assert.deepEqual(host.shared["space.icons"], { "/w/site": file });
  const writes = () => host.sets.filter(([k]) => k === "space.icons").length;
  const n = writes();
  view.icons["/w/site"].at = 0;
  view.refreshIcons(cx);
  await cx.settle();
  assert.equal(writes(), n, "nothing changed, nothing written");
  host.shared["kit.favicons"] = false;
  view.refreshIcons(cx);
  assert.deepEqual(host.shared["space.icons"], {});
  await drawn({ have: [] });
  assert.deepEqual(host.shared["space.icons"] ?? {}, {}, "a repo with no icon isn't listed");
});

test("the copy script: a temp file of its own, and another copy's is left alone", async () => {
  await drawn({ have: ["/w/site/favicon.svg"] });
  const script = host.execs.find(([c, a]) => c === "/bin/sh" && a[1].includes("sips"))[1][1];
  const dir = mkdtempSync(join(tmpdir(), "icons-"));
  const src = join(dir, "src.svg");
  writeFileSync(src, "<svg/>");
  const at = (name) => join(dir, "favicons", name);
  const copy = (dest) => spawnSync("/bin/sh", ["-c", script, "sh", src, at(dest), at("abc-")], { encoding: "utf8" });
  assert.equal(copy("abc-1.svg").stdout.trim(), "ok");
  writeFileSync(at("abc-2.svg.part"), "another mod's, half written");
  writeFileSync(at("abc-2.svg.99999.part"), "another mod's, half written");
  assert.equal(copy("abc-2.svg").stdout.trim(), "ok");
  assert.deepEqual(readdirSync(join(dir, "favicons")).sort(), ["abc-2.svg", "abc-2.svg.99999.part", "abc-2.svg.part"], "the older icon goes, the others' temp files stay");
  assert.equal(readFileSync(at("abc-2.svg"), "utf8"), "<svg/>");
});

/**
 * Herdr's home as a temp folder with `files` in favicons/, two days old unless listed in `fresh`; find and rm run for real on it.
 * `view` is kit-spaces with /w/site open, its icon looked for once. `left()` is what is in the folder.
 */
async function pruned({ files, fresh = [], have = ["/w/site/favicon.svg"], spaces = null, before = null, fail = null, extra = {} }) {
  const dir = mkdtempSync(join(tmpdir(), "prune-"));
  mkdirSync(join(dir, "favicons"));
  const old = Date.now() / 1000 - 2 * 86400;
  for (const f of files) {
    writeFileSync(join(dir, "favicons", f), "x");
    if (!fresh.includes(f)) utimesSync(join(dir, "favicons", f), old, old);
  }
  resetHost();
  const sp = spaces ?? [{ id: "a", name: "site", status: "idle", active: true, tabs: [], folder: "/w/site", machine: null }];
  const fake = icons({ have });
  const exec = async (cmd, args) => {
    if (fail?.(cmd, args)) return { code: 1, stdout: "", stderr: "no" };
    if (cmd !== "find" && cmd !== "rm") return fake(cmd, args);
    const r = spawnSync(cmd, args.map((a) => a.replace(/^\/app\//, `${dir}/`)), { encoding: "utf8" });
    return { code: r.status, stdout: r.stdout.replaceAll(`${dir}/`, "/app/"), stderr: r.stderr };
  };
  const { view, cx } = await start({ width: 240, spaces: sp, exec, shared: { "kit.favicons": true, ...extra } });
  view.git = { [JSON.stringify([null, "/w/site"])]: { name: "site", repo: "R", linked: false, top: "/w/site", common: "/w/site/.git" } };
  before?.(view);
  const pass = async () => { for (const i of Object.values(view.icons)) i.at = 0; view.refreshIcons(cx); await cx.settle(); };
  await pass();
  return { view, cx, pass, left: () => readdirSync(join(dir, "favicons")).sort(), ran: (cmd) => host.execs.filter(([c]) => c === cmd).length, done: () => rmSync(dir, { recursive: true, force: true }) };
}
const LIVE = faviconFile("/w/site/favicon.svg", "1700000000").slice("favicons/".length);
const STALE = faviconFile("/w/gone/favicon.ico", "1600000000").slice("favicons/".length);

test("main.js: a cached icon no repo here uses is removed; the one in use, a day-old copy and other files stay", async () => {
  const other = ["notes.txt", "logo.png", `${STALE}.77.part`, "0123abcd-.png", "0123ABCD-12.png"];
  const p = await pruned({ files: [LIVE, STALE, "0123abcd-99.png", ...other], fresh: ["0123abcd-99.png"] });
  assert.deepEqual(p.left(), [LIVE, "0123abcd-99.png", ...other].sort());
  await p.pass();
  assert.equal(p.ran("find"), 1, "looked for once a day, not on every pass");
  p.done();
});

test("main.js: no cached icon is removed while the list, a repo or an icon isn't known", async () => {
  const site = { id: "a", name: "site", status: "idle", active: true, tabs: [], folder: "/w/site", machine: null };
  for (const [why, over] of [
    ["the list of spaces is empty", { spaces: [] }],
    ["Herdr is checking", { before: () => { host.checking = true; } }],
    ["a space's git hasn't answered yet", { spaces: [site, { ...site, id: "b", folder: "/w/new", active: false }] }],
    ["a space's git couldn't be asked", { before: (v) => v.unsure.add(JSON.stringify([null, "/w/site"])) }],
    ["the look for the icon failed", { fail: (c, a) => c === "/bin/sh" && a[1].includes("stat") }],
    ["git couldn't list the files", { have: [], fail: (c, a) => c === "git" && a[0] === "ls-files" }],
    ["the copy failed", { fail: (c, a) => c === "/bin/sh" && a[1].includes("sips") }],
    ["the icon map couldn't be read", { extra: { "kit.spaceIcons": "~/map.json" } }],
    ["the folder couldn't be listed", { fail: (c) => c === "find" }],
    ["favicons are off", { extra: { "kit.favicons": false } }],
  ]) {
    const p = await pruned({ files: [LIVE, STALE], ...over });
    assert.deepEqual(p.left(), [LIVE, STALE].sort(), why);
    assert.equal(p.ran("rm"), 0, why);
    p.done();
  }
});

test("main.js: a prune put off for want of an answer runs once there is one, and a space opened during it keeps its icon", async () => {
  let ok = false;
  const p = await pruned({ files: [LIVE, STALE], fail: (c, a) => !ok && c === "/bin/sh" && a[1].includes("sips") });
  assert.deepEqual(p.left(), [LIVE, STALE].sort());
  ok = true;
  await p.pass();
  assert.deepEqual(p.left(), [LIVE]);
  p.done();
  const q = await pruned({ files: [LIVE, STALE], fail: (c) => { if (c === "find") host.spaces.push({ id: "b", name: "gone", status: "idle", tabs: [], folder: "/w/gone", machine: null }); return false; } });
  assert.deepEqual(q.left(), [LIVE, STALE].sort());
  q.done();
});

test("main.js: a space opened again after its icon was removed has it looked for at once", async () => {
  const p = await pruned({ files: [LIVE, STALE], have: ["/w/site/favicon.svg", "/w/gone/favicon.ico"], before: (v) => { v.icons["/w/gone"] = { at: Date.now(), file: `favicons/${STALE}`, sure: true }; } });
  assert.deepEqual(p.left(), [LIVE]);
  host.spaces.push({ id: "b", name: "gone", status: "idle", tabs: [], folder: "/w/gone", machine: null });
  p.view.git[JSON.stringify([null, "/w/gone"])] = { name: "gone", repo: "G", linked: false, top: "/w/gone", common: "/w/gone/.git" };
  p.view.refreshIcons(p.cx);
  await p.cx.settle();
  assert.equal(p.view.icons["/w/gone"].file, faviconFile("/w/gone/favicon.ico", "1700000000"), "the new copy, not the one removed");
  p.done();
});

test("main.js: a place whose git failed stays in doubt while it is asked again", async () => {
  const key = JSON.stringify([null, "/w/site"]);
  const { view, cx } = await pruned({ files: [] });
  view.unsure.add(key);
  let answer;
  host.exec = () => new Promise((r) => { answer ??= []; answer.push(r); });
  const asked = view.check(key, cx);
  assert.equal(view.unsure.has(key), true);
  assert.equal(view.iconsInUse(), null);
  for (const r of answer) r({ code: 128, stdout: "", stderr: "fatal: not a git repository" });
  await asked;
  assert.equal(view.unsure.has(key), false);
  assert.equal(view.git[key], null);
});

test("staleIcons names only files right in Herdr's favicons folder", () => {
  assert.deepEqual(staleIcons(["/h/favicons/0123abcd-1.png", "/h/favicons/sub/0123abcd-1.png", "/x/0123abcd-1.png", "/h/favicons/0123abcd-2.svg", ""], "/h/favicons", ["favicons/0123abcd-2.svg"]), ["/h/favicons/0123abcd-1.png"]);
});

test("the mod carries Herdr's licence and says where it came from", () => {
  assert.ok(existsSync(new URL("LICENSE", MOD)));
  assert.match(readFileSync(new URL("LICENSE", MOD), "utf8"), /Apache License\s+Version 2\.0/);
  assert.match(readFileSync(new URL("main.js", MOD), "utf8"), /derived from Herdr's shipped `spaces` mod/);
  assert.match(readFileSync(new URL("ends.js", MOD), "utf8"), /Derived from Herdr's shipped `sheet-side` mod .*Apache License 2\.0/);
  assert.deepEqual(JSON.parse(readFileSync(new URL("mod.json", MOD), "utf8")).cloned_from.name, "spaces");
});

test("a strained machine's line: its reason from kit.strain, the machine named when there's no header", () => {
  const feed = [{ machine: null, text: "load 41 on 10 cores" }, { machine: "mini", text: "disk 94% full" }];
  assert.equal(strainFor(feed, "mini"), "disk 94% full");
  assert.equal(strainFor(feed, null), "load 41 on 10 cores");
  assert.equal(strainFor(feed, "studio"), null);
  for (const bad of [null, undefined, "x", {}, [null, 3, { machine: "mini" }, { machine: "mini", text: "" }, { machine: "mini", text: 5 }]]) assert.equal(strainFor(bad, "mini"), null);
  assert.equal(strainLabel("disk 94% full", "mini", true), "⚠ disk 94% full");
  assert.equal(strainLabel("disk 94% full", null, false), "⚠ This computer: disk 94% full");
  assert.equal(strainTip("disk 94% full", "mini"), "mini: disk 94% full");
});

test("main.js: a strained machine shows its reason under its name; all well draws nothing", async () => {
  const one = [{ id: "a", name: "herdr", status: "idle", active: true, tabs: [] }];
  // This computer alone: no header, so the line names it, at the top.
  let { view } = await start({ width: 300, spaces: one, shared: { "kit.strain": [{ machine: null, text: "disk 96% full" }] } });
  let out = view.render();
  assert.ok(texts(out).includes("⚠ This computer: disk 96% full"), String(texts(out)));
  const line = withCall(out, "id", "machine-strain-local")[0];
  assert.ok(line.calls.some(([k, a]) => k === "tooltip" && a === "This computer: disk 96% full"));
  // The narrow rail: a ⚠ cell that says it on hover.
  ({ view } = await start({ width: 120, spaces: one, shared: { "kit.strain": [{ machine: null, text: "disk 96% full" }] } }));
  out = view.render();
  const cell = withCall(out, "id", "machine-strain-local")[0];
  assert.deepEqual(texts(cell), ["⚠"]);
  assert.ok(cell.calls.some(([k, a]) => k === "tooltip" && a === "This computer: disk 96% full"));
  // Two machines: under the other one's header, in its own words.
  ({ view } = await start({ width: 300, spaces: [...one, { id: "m", name: "garden", status: "idle", active: false, tabs: [], machine: "mini" }], shared: { "kit.strain": [{ machine: "mini", text: "disk 94% full" }] } }));
  out = view.render();
  const all = texts(out);
  assert.ok(all.includes("⚠ disk 94% full"), String(all));
  assert.ok(all.indexOf("mini") < all.indexOf("⚠ disk 94% full") && all.indexOf("⚠ disk 94% full") < all.indexOf("garden"), String(all));
  // Nothing strained: no line at all.
  ({ view } = await start({ width: 300, spaces: one }));
  assert.ok(!texts(view.render()).some((s) => s.startsWith("⚠")));
});

test("main.js: a machine Herdr can't reach says so under its name, since when, with Herdr's reason on both", async () => {
  const sp = [{ id: "a", name: "herdr", status: "idle", active: true, tabs: [] }, { id: "m", name: "garden", status: "working", active: false, tabs: [], machine: "mini" }];
  const feed = { "kit.machinesDown": [{ machine: "mini", since: 1, when: "3:40p", why: "ssh timed out" }], "kit.strain": [{ machine: "mini", text: "disk 94% full" }] };
  let { view } = await start({ width: 300, spaces: sp, shared: feed });
  let out = view.render();
  assert.ok(texts(out).includes("⊘ can't reach it since 3:40p"), String(texts(out)));
  assert.ok(!texts(out).some((s) => s.includes("disk 94%")), "how full its disk is isn't known now");
  for (const id of ["machine-mini", "machine-down-mini"]) assert.ok(withCall(out, "id", id)[0].calls.some(([k, a]) => k === "tooltip" && /can't reach mini since 3:40p: ssh timed out/.test(a)), id);
  assert.equal(view.view.status.m, null, "its space isn't called working");
  assert.equal(withCall(out, "id", "machine-add-mini").length, 0);
  // The narrow rail: ⊘, which says it on hover.
  ({ view } = await start({ width: 120, spaces: sp, shared: feed }));
  out = view.render();
  assert.deepEqual(texts(withCall(out, "id", "machine-down-mini")[0]), ["⊘"]);
  // Back: the line goes.
  ({ view } = await start({ width: 300, spaces: sp, shared: { "kit.machinesDown": null } }));
  assert.ok(!texts(view.render()).some((s) => s.includes("can't reach")));
  // Without herdr-signals' word, Herdr's own list is enough.
  view.machines = [{ name: "mini", state: "unreachable", why: "no route" }];
  assert.ok(texts(view.render()).includes("⊘ can't reach it"));
});
