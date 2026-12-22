// scripts/demo/preview.py draws the gallery picture, herdr/preview.png, from the
// repo's own scenes, and records what it drew from in scripts/demo/preview.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";

const { default: Rail } = await import("../herdr/mods/kit-rail/main.js");
const { parsePermission } = await import("../herdr/mods/kit-rail/answer.js");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts/demo/preview.py");
const PICTURE = join(ROOT, "herdr/preview.png");
const record = () => JSON.parse(readFileSync(join(ROOT, "scripts/demo/preview.json"), "utf8"));
const run = (...args) => spawnSync("python3", ["-I", "-B", SCRIPT, ...args], { encoding: "utf8" });
const REMAKE = "remake it: python3 -I scripts/demo/preview.py";

// Drawing needs Pillow and macOS's own fonts; the record checks need neither.
const canDraw = process.platform === "darwin" && spawnSync("python3", ["-c", "import PIL"]).status === 0;
const skip = !canDraw && "needs Pillow on a Mac";

test("preview: the scene count in the picture is the number of scenes the kit ships", () => {
  const n = Object.keys(SCENES).length;
  assert.equal(record().drawn.count, `${n} scenes, day and night`, REMAKE);
  for (const [key, s] of Object.entries(SCENES)) {
    for (const wall of [s.walls.dark, s.walls.light]) assert.ok(existsSync(join(ROOT, "herdr", wall)), `${key}: ${wall}`);
  }
});

test("preview: the scenes' names, pictures and colours are the ones the picture was drawn from", () => {
  const r = run("--facts");
  assert.equal(r.status, 0, r.stderr);
  const now = JSON.parse(r.stdout);
  assert.deepEqual(record().drawn, now, REMAKE);
  assert.ok(Object.keys(now.scenes).length >= 4, "at least three framed scenes beside the full one");
  for (const [key, s] of Object.entries(now.scenes)) {
    assert.equal(s.label, SCENES[key].label);
    assert.equal(s.needs, SCENES[key].needs.dark);
  }
});

test("preview: the card's answers are the rows the rail draws for that question", () => {
  resetHost();
  host.themeJson = JSON.stringify({ foreground: "#ffffff", muted: "#aaaaaa", dim: "#888888", background: "#000000" });
  const r = new Rail();
  r.init({}, fakeCx());
  const perm = parsePermission("Bash command\n\n  npm test -- radar\n\nDo you want to proceed?\n❯ 1. Yes\n  2. Yes, and don't ask again for npm test commands\n  3. No, and tell Claude what to do differently (esc)\n");
  const a = { address: "t1", name: "radar overlay", status: "blocked", attention: { kind: "blocked", since: null }, perm: { tool: "Bash", detail: "npm test -- radar" }, runs: [] };
  r.answer.open = { address: "t1", key: "k", q: 0, answers: [], shown: null, tail: [], perm };
  const rows = [];
  const text = (el) => (typeof el === "string" ? [el] : Array.isArray(el) ? el.flatMap(text) : (el?.calls ?? []).filter(([k]) => k === "child" || k === "children").flatMap(([, x]) => text(x)));
  const walk = (el) => {
    if (Array.isArray(el)) return el.forEach(walk);
    if (!Array.isArray(el?.calls)) return;
    if (el.calls.some(([k, v]) => k === "id" && /^perm-t1-\d+$/.test(v))) rows.push(text(el));
    else for (const [, ...args] of el.calls) args.forEach(walk);
  };
  walk(r.expanded(a, JSON.parse(host.themeJson)));
  assert.equal(rows.length, 3);
  assert.deepEqual(record().drawn.answers, rows, REMAKE);
});

test("preview: herdr/preview.png is the picture the record was written with", () => {
  assert.equal(record().picture, createHash("sha256").update(readFileSync(PICTURE)).digest("hex"), REMAKE);
});

test("preview: the script names no path outside the repo", () => {
  assert.doesNotMatch(readFileSync(SCRIPT, "utf8"), /expanduser|["'](?:~|\/)[^"']/);
});

test("preview: an unknown flag is refused, and draws nothing", () => {
  const before = statSync(PICTURE).mtimeMs;
  const r = run("--nope");
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /usage: preview\.py/);
  assert.equal(statSync(PICTURE).mtimeMs, before);
});

test("preview: a fresh drawing is 1600x1000, small, bare of metadata, and the checked-in picture", { skip }, () => {
  const d = mkdtempSync(join(tmpdir(), "preview-"));
  try {
    const out = join(d, "out.png");
    const was = readFileSync(join(ROOT, "scripts/demo/preview.json"), "utf8");
    const r = run(out);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(ROOT, "scripts/demo/preview.json"), "utf8"), was, "a drawing elsewhere leaves the record alone");
    const bytes = readFileSync(out);
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1600, 1000]);
    assert.ok(bytes.length <= 400 * 1024, `${bytes.length} bytes`);
    for (const chunk of ["tEXt", "iTXt", "zTXt", "eXIf", "tIME"]) assert.equal(bytes.includes(chunk), false, chunk);
    // Another Mac's fonts and Pillow differ by a hair, so not byte for byte. At
    // the gallery card's width, no 20 px square may differ by more than a little:
    // a moved card, a changed word or another scene does.
    const worst = Number(execFileSync("python3", ["-I", "-c", `import sys
from PIL import Image, ImageChops
a, b = (Image.open(p).convert("RGB").resize((400, 250), Image.BOX) for p in sys.argv[1:3])
d = ImageChops.difference(a, b).resize((20, 13), Image.BOX)
print(max(hi for lo, hi in d.getextrema()))`, out, PICTURE], { encoding: "utf8" }));
    assert.ok(worst <= 12, `a square differs by ${worst}; ${REMAKE}`);
    assert.equal(existsSync(join(ROOT, "scripts/demo/__pycache__")), false);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
