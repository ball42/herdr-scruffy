// An install builds the focus view and takes its panel sizes from the layout file, with Herdr's saved clicks
// (layouts/.state/) over them. Herdr saves a resize a while after it was made, and such a save can land after a
// layout.set has deleted the file, so it can hold the grid's rail width beside a layout file with the focus view's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const node = (t, id) => (t.id === id ? t : (t.children ?? []).map((c) => node(c, id)).find(Boolean) ?? null);
const NOW = Date.now() / 1000;
const HOUR = 3600;

/** A Mac with scruffy built on `base` and shown in the focus view with a 300 px rail, the grid's being 215. */
function mac(t, base) {
  const root = mkdtempSync(join(tmpdir(), "saved-clicks-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "app", "layouts");
  mkdirSync(join(dir, ".state"), { recursive: true });
  mkdirSync(join(root, "kit"));
  copyFileSync(join(ROOT, "tests/fixtures/herdr-0.1.21-main.json"), join(dir, "main.json"));
  writeFileSync(join(root, "kit/config.json"), JSON.stringify({ look: { base } }));
  const layout = join(dir, "scruffy.json");
  const state = join(dir, ".state", "scruffy.json");
  const at = (f, s) => utimesSync(f, s, s);
  const m = {
    layout, state,
    install() {
      const r = spawnSync(process.execPath, [join(ROOT, "scripts/make-layout.js"), join(dir, "main.json"), dir, join(root, "kit/config.json")], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      return m;
    },
    /** What a layout.set leaves, `s` seconds after NOW: the tree in the file, no saved clicks. */
    shows(sizes, s, grid = false) {
      const tree = JSON.parse(readFileSync(layout, "utf8"));
      for (const [id, px] of Object.entries(sizes)) node(tree, id).size = { px };
      if (grid) node(tree, "work-body").children = [{ id: "kit-grid", type: "column", children: [] }, node(tree, "rail")];
      writeFileSync(layout, JSON.stringify(tree));
      at(layout, NOW + s);
      rmSync(state, { force: true });
      return m;
    },
    sizes(rec) { writeFileSync(join(root, "kit/sizes.json"), JSON.stringify(Object.fromEntries(Object.entries(rec).map(([v, o]) => [v, Object.fromEntries(Object.entries(o).map(([id, px]) => [id, { size: { px } }]))])))); return m; },
    saves(sizes, s) { writeFileSync(state, JSON.stringify({ nodes: Object.fromEntries(Object.entries(sizes).map(([id, px]) => [id, { size: { px } }])) })); at(state, NOW + s); return m; },
    px: (id) => node(JSON.parse(readFileSync(layout, "utf8")), id).size.px,
  };
  return m.install().shows({ rail: 300, sidebar: 180 }, -HOUR).sizes({ focus: { rail: 300, sidebar: 180 }, grid: { rail: 215, sidebar: 180 } });
}

for (const base of ["classic", "sheet"]) {
  test(`${base}: a save of the grid's that landed after the switch to focus doesn't give focus the grid's rail`, (t) => {
    const m = mac(t, base).saves({ rail: 215 }, 3 - HOUR);
    const was = readFileSync(m.state, "utf8");
    assert.equal(m.install().px("rail"), 300);
    assert.equal(m.install().px("rail"), 300, "nor does the next install");
    assert.equal(readFileSync(m.state, "utf8"), was, "Herdr's file is only read");
  });

  test(`${base}: a click made since the last layout.set wins`, (t) => {
    assert.equal(mac(t, base).saves({ rail: 340 }, 3 - HOUR).install().px("rail"), 340);
    assert.equal(mac(t, base).saves({ rail: 215 }, 600 - HOUR).install().px("rail"), 215, "the grid's width too, chosen in focus long after the switch");
    const both = mac(t, base).saves({ rail: 215, sidebar: 240 }, 3 - HOUR).install();
    assert.deepEqual([both.px("rail"), both.px("sidebar")], [300, 240], "beside an old rail width, the sidebar's new one");
  });

  test(`${base}: installed in the grid, just resized there: neither the first build nor an overlay's second takes that rail`, (t) => {
    const m = mac(t, base).shows({ rail: 215 }, -HOUR, true).saves({ rail: 225, sidebar: 240 }, -60);
    for (const build of ["first", "second", "third"]) {
      m.install();
      assert.deepEqual([m.px("rail"), m.px("sidebar")], [300, 240], build);
    }
    assert.ok(existsSync(m.state));
    m.saves({ rail: 225 }, 60);
    assert.equal(m.install().px("rail"), 225, "the same width dragged in focus after that is a click");
  });
}
