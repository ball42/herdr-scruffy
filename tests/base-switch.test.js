// look.base flipped while Herdr runs, by install, with the window in the grid: herdr-signals goes back to the grid and to
// focus on the new base's layout, with the sizes of both views. Under a stubbed Herdr, with make-layout's own files.
import { host, fakeCx } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const { isGridTree } = await import("../herdr/mods/herdr-signals/scenes.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const node = (t, id) => (t.id === id ? t : (t.children ?? []).map((c) => node(c, id)).find(Boolean) ?? null);
const KIT = "/home/test/.config/herdr-kit";
// Where the stubbed Herdr has each of install's files.
const FILES = [["app/layouts/main.json", "/app/layouts/main.json"], ["app/layouts/scruffy.json", "/app/layouts/scruffy.json"], ...["config.json", "sizes.json", "layout-source.json", "layout-focus-scruffy.json"].map((f) => [`kit/${f}`, `${KIT}/${f}`])];

for (const [from, to] of [["classic", "sheet"], ["sheet", "classic"]]) {
  test(`in the grid, install moves the layout from ${from} to ${to}: the grid and the focus view are the new base's, with their own sizes and the scene`, async (t) => {
    const root = mkdtempSync(join(tmpdir(), "base-switch-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    mkdirSync(join(root, "app/layouts"), { recursive: true });
    mkdirSync(join(root, "kit"));
    writeFileSync(join(root, "app/layouts/main.json"), readFileSync(join(ROOT, "tests/fixtures/herdr-0.1.21-main.json")));
    // Install's build, on the files as Herdr and the strip last left them.
    const build = (base, ...extra) => {
      for (const [f, at] of FILES.slice(1)) if (at in host.files) writeFileSync(join(root, f), host.files[at]);
      writeFileSync(join(root, "kit/config.json"), JSON.stringify({ look: { base } }));
      const r = spawnSync(process.execPath, [join(ROOT, "scripts/make-layout.js"), join(root, "app/layouts/main.json"), join(root, "app/layouts"), join(root, "kit/config.json"), ...extra], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      for (const [f, at] of FILES) { try { host.files[at] = readFileSync(join(root, f), "utf8"); } catch { /* the strip hasn't saved sizes yet */ } }
      host.layout = JSON.parse(host.files["/app/layouts/scruffy.json"]);
    };
    // Herdr keeps layout.set's tree in the file.
    host.onRun = (a, args) => { if (a === "layout.set") host.files["/app/layouts/scruffy.json"] = JSON.stringify(args.layout); };
    t.after(() => { host.onRun = null; });

    host.files = {};
    host.shared = { layout: "scruffy" };
    host.layouts = ["scruffy"];
    host.agents = ["t1", "t2"].map((address) => ({ address, status: "working", since: null, focused: false, tab: `tab${address}`, tab_name: address, space: "s1", space_name: "alpha", pane: `p${address}`, seq: 1, app: "claude-code", title: address }));
    host.spaces = [{ id: "s1", tabs: [{ id: "tabt1" }, { id: "tabt2" }] }];
    host.focused = { space: "s1", tab: "tabt1", pane: "pt1", terminal: "t1" };
    build(from, "--scene", "kamino");
    node(host.layout, "rail").size = { px: 310 };
    node(host.layout, "sidebar").size = { px: 240 };
    node(host.layout, "panel").size = { px: 500 };

    const cx = fakeCx();
    cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); }; // its loops on nextCommand never end
    const quiet = async (fn) => { const log = console.log; console.log = () => {}; try { await fn(); } finally { console.log = log; } };
    const view = new Signals();
    const show = async (want) => { host.shared["kit.viewWant"] = want; await quiet(() => cx.advance(6_000)); assert.equal(isGridTree(host.layout), want === "grid", want); };
    host.props = { layout: "scruffy", scenes: "core" };
    await quiet(async () => { view.init({}, cx); for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); await cx.advance(11_000); });
    const onSheet = (tree) => node(tree, "sidebar-top") !== null;

    await show("grid");
    node(host.layout, "rail").size = { px: 222 };
    node(host.layout, "tile-t1").size = { weight: 3 };
    await show("focus");
    await show("grid");
    assert.deepEqual([node(host.layout, "rail").size, node(host.layout, "tile-t1").size], [{ px: 222 }, { weight: 3 }]);
    assert.equal(onSheet(host.layout), from === "sheet");

    build(to);
    assert.equal(isGridTree(host.layout), false, "install builds the focus view");
    assert.deepEqual([node(host.layout, "rail").size, node(host.layout, "sidebar").size, node(host.layout, "panel").size], [{ px: 310 }, { px: 240 }, { px: 500 }], "with its sizes");
    const built = JSON.parse(JSON.stringify(host.layout));
    await quiet(() => cx.advance(6_000));

    await show("grid");
    assert.equal(onSheet(host.layout), to === "sheet");
    assert.deepEqual([node(host.layout, "rail").size, node(host.layout, "tile-t1").size], [{ px: 222 }, { weight: 3 }], "the grid's own sizes");
    assert.equal(host.shared["kit.scene"], "kamino");

    // One of the two asks while a pass is already reading its files.
    if (to === "sheet") {
      host.holdRead = async (p) => { if (p.endsWith("/.state/scruffy.json")) { host.holdRead = null; await null; host.shared["kit.viewWant"] = "focus"; } };
      await quiet(() => cx.advance(6_000));
      assert.equal(host.holdRead, null);
      assert.equal(isGridTree(host.layout), false);
    } else await show("focus");
    assert.equal(onSheet(host.layout), to === "sheet", "not the base it was built on before");
    assert.deepEqual(host.layout, built);
    assert.equal(host.layout.theme.dark, "kamino-night");
  });
}
