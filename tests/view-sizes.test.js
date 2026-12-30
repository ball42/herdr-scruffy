// Each view keeps its own rail width, however quickly it is resized before a switch. Herdr has a size in the window at
// once and saves it to layouts/.state/ a while later, so the file can be behind the window, or be written again after a
// layout.set has deleted it. Under a stubbed Herdr that does both, on a layout built on each base.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { liveClicks } from "../herdr/mods/herdr-signals/clicks.js";

const { default: Signals } = await import("../herdr/mods/herdr-signals/main.js");
const { isGridTree } = await import("../herdr/mods/herdr-signals/scenes.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const node = (t, id) => (t.id === id ? t : (t.children ?? []).map((c) => node(c, id)).find(Boolean) ?? null);
const KIT = "/home/test/.config/herdr-kit";
const STATE = "/app/layouts/.state/scruffy.json";

test("liveClicks: the window's size and hidden beat the file's, and what the window doesn't say is kept", () => {
  const shown = { id: "root", children: [{ id: "rail", size: { px: 310 } }, { id: "panel", hidden: true }, { id: "body", active: "files" }] };
  const saved = { rail: { size: { px: 215 }, hidden: true }, body: { child: "changes" }, "tile-t1": { size: { weight: 2 } } };
  assert.deepEqual(liveClicks(saved, shown), { rail: { size: { px: 310 } }, body: { child: "changes" }, "tile-t1": { size: { weight: 2 } } });
  assert.deepEqual(saved.rail.size, { px: 215 }, "its input is left alone");
  assert.deepEqual(liveClicks(saved, null), saved);
  assert.deepEqual(liveClicks({}, shown), {});
});

for (const base of ["classic", "sheet"]) test(`${base}: 50 trips to the grid and back, each view resized just before it is left, keep both rail widths`, async (t) => {
  const root = mkdtempSync(join(tmpdir(), "view-sizes-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "app/layouts"), { recursive: true });
  mkdirSync(join(root, "kit"));
  writeFileSync(join(root, "app/layouts/main.json"), readFileSync(join(ROOT, "tests/fixtures/herdr-0.1.21-main.json")));
  writeFileSync(join(root, "kit/config.json"), JSON.stringify({ look: { base } }));
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/make-layout.js"), join(root, "app/layouts/main.json"), join(root, "app/layouts"), join(root, "kit/config.json"), "--scene", "kamino"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);

  resetHost();
  for (const f of ["main.json", "scruffy.json"]) host.files[`/app/layouts/${f}`] = readFileSync(join(root, "app/layouts", f), "utf8");
  for (const f of ["config.json", "layout-source.json", "layout-focus-scruffy.json"]) host.files[`${KIT}/${f}`] = readFileSync(join(root, "kit", f), "utf8");
  host.layout = JSON.parse(host.files["/app/layouts/scruffy.json"]);
  host.shared = { layout: "scruffy" };
  host.layouts = ["scruffy"];
  host.props = { layout: "scruffy", scenes: "core" };
  host.agents = ["t1", "t2"].map((address) => ({ address, status: "working", since: null, focused: false, tab: `tab${address}`, tab_name: address, space: "s1", space_name: "alpha", pane: `p${address}`, seq: 1, app: "claude-code", title: address }));
  host.spaces = [{ id: "s1", tabs: [{ id: "tabt1" }, { id: "tabt2" }] }];
  host.focused = { space: "s1", tab: "tabt1", pane: "pt1", terminal: "t1" };
  host.onRun = (a, args) => {
    if (a !== "layout.set") return;
    host.files["/app/layouts/scruffy.json"] = JSON.stringify(args.layout);
    delete host.files[STATE];
  };
  t.after(() => { host.onRun = null; });

  const cx = fakeCx();
  cx.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((done) => setImmediate(done)); }; // its loops on nextCommand never end
  const log = console.log;
  console.log = () => {};
  t.after(() => { console.log = log; });
  const view = new Signals();
  view.init({}, cx);
  await cx.settle();
  await cx.advance(11_000);

  /** layout.resize: the window has it now, the file `lag` ms from now, whatever happens to the layout meanwhile. */
  const resize = (px, lag) => {
    node(host.layout, "rail").size = { px };
    const text = JSON.stringify({ nodes: { rail: { size: { px } } } });
    cx.timer.after(lag, () => { host.files[STATE] = text; });
  };
  const rail = () => node(host.layout, "rail").size.px;
  const show = async (want) => {
    host.shared["kit.viewWant"] = want;
    await view.apply(cx);
    assert.equal(isGridTree(host.layout), want === "grid", want);
  };
  let gridPx = null;
  for (let trip = 0; trip < 50; trip++) {
    const focusPx = 300 + trip;
    const lag = [0, 200, 900, 2_500, 3_500][trip % 5];
    const said = `trip ${trip}, saved ${lag} ms later`;
    resize(focusPx, lag);
    await cx.advance(1_000);
    assert.equal(rail(), focusPx, `${said}: focus, before it is left`);
    await show("grid");
    if (gridPx !== null) assert.equal(rail(), gridPx, `${said}: the grid's own width`);
    await cx.advance(3_000);
    gridPx = 200 + trip;
    resize(gridPx, lag);
    await cx.advance(trip % 2 ? 100 : 3_000);
    await show("focus");
    assert.equal(rail(), focusPx, `${said}: the focus view's own width`);
    await cx.advance(3_000);
    assert.equal(rail(), focusPx, `${said}: and it stays`);
  }
});
