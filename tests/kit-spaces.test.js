// kit-spaces: Herdr's spaces list, fitted to the kit's narrow sidebar. Rows give
// up detail in a fixed order (counts, then repo·branch, then the name is cut), and
// the compact rail shows each space's avatar and status glyph, not its index.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import {
  NAME_SIZE, RAIL_BELOW, SIDE_MIN, glyph, isRail, nameRoom, railCell, rowFit, sidebarWidth, spaceAvatar, spacing, tailText, textWidth,
} from "../herdr/mods/kit-spaces/fit.js";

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

test("a rail cell is the space's coloured avatar and status glyph", () => {
  const c = railCell({ name: "herdr-kit", status: "blocked", color: "ansi3", active: true }, T);
  assert.deepEqual(c, { avatar: "H", fill: "#e3814f", glyph: "●", glyphColor: T.blocked, label: "herdr-kit", active: true });
  assert.equal(railCell({ name: "🚀 launch", status: "idle", color: "#123456" }, T).avatar, "🚀");
  assert.equal(railCell({ name: "notes", status: "idle", color: "#123456" }, T).fill, "#123456");
  assert.equal(railCell({ name: "x", status: "weird" }, T).glyphColor, T.unknown);
  assert.equal(railCell({ name: "x", status: "done" }, T).glyph, "●");
  assert.equal(railCell({ name: "x", status: "working" }, T).glyph, "·");
  assert.equal(spaceAvatar(""), "?");
  assert.equal(glyph("blocked"), "●");
});

// ---- main.js under the stubs ----

/** Every string child under `el`, depth first. */
function texts(el, out = []) {
  for (const [k, ...a] of el?.calls ?? []) {
    if (k === "child") (typeof a[0] === "string" ? out.push(a[0]) : texts(a[0], out));
    if (k === "children") for (const c of a[0]) texts(c, out);
  }
  return out;
}
/** Every element under `el` that called `name` with `arg`, depth first. */
function withCall(el, name, arg, out = []) {
  const calls = el?.calls ?? [];
  if (calls.some(([k, a]) => k === name && a === arg)) out.push(el);
  for (const [k, ...a] of calls) {
    if (k === "child" && typeof a[0] !== "string") withCall(a[0], name, arg, out);
    if (k === "children") for (const c of a[0]) withCall(c, name, arg, out);
  }
  return out;
}

async function start({ width, spaces, checking = false }) {
  resetHost();
  host.checking = checking;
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
    const t = texts(cell);
    assert.equal(t.length, 2, `avatar and glyph only: ${t}`);
    assert.ok(cell.calls.some(([k, a]) => k === "tooltip" && a === SPACES[i].name), "names the space on hover");
  });
  assert.deepEqual(texts(cells[0]), ["H", "●"]);
  assert.deepEqual(texts(cells[1]), ["B", "·"]);
  // The avatar's fill is the space's stored colour.
  assert.ok(withCall(cells[1], "bg", "#e3814f").length, "bb-memoria's avatar is ansi3's mark");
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

test("the mod carries Herdr's licence and says where it came from", () => {
  assert.ok(existsSync(new URL("LICENSE", MOD)));
  assert.match(readFileSync(new URL("LICENSE", MOD), "utf8"), /Apache License\s+Version 2\.0/);
  assert.match(readFileSync(new URL("main.js", MOD), "utf8"), /derived from Herdr's shipped `spaces` mod/);
  assert.deepEqual(JSON.parse(readFileSync(new URL("mod.json", MOD), "utf8")).cloned_from.name, "spaces");
});
