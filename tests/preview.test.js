// scripts/demo/preview.py joins three scene shots of the staged kit into the
// gallery picture, herdr/preview.png, with two diagonal cuts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts/demo/preview.py");
const hasPil = spawnSync("python3", ["-c", "import PIL"]).status === 0;
// -B: importing preview.py must not leave a __pycache__ in the repo.
const py = (code, ...args) => execFileSync("python3", ["-I", "-B", "-c", code, ...args], { encoding: "utf8" });

// Solid shots: red, green, blue (2560x1600; blue RGBA, as a shot may be), and a smaller green.
function shots() {
  const d = mkdtempSync(join(tmpdir(), "preview-"));
  py(`import sys
from PIL import Image
d = sys.argv[1]
Image.new("RGB", (2560, 1600), (220, 30, 30)).save(d + "/r.png")
Image.new("RGB", (2560, 1600), (30, 200, 30)).save(d + "/g.png")
Image.new("RGBA", (2560, 1600), (30, 30, 220, 255)).save(d + "/b.png")
Image.new("RGB", (2400, 1500), (30, 200, 30)).save(d + "/g2.png")`, d);
  return d;
}

const PROBE = `import sys
sys.path.insert(0, sys.argv[1])
import json
from PIL import Image
import preview
im = Image.open(sys.argv[2])
rgb = im.convert("RGB")
print(json.dumps({"size": im.size, "mode": im.mode, "keys": sorted(im.info.keys()),
  "px": [rgb.getpixel((40, 500)), rgb.getpixel((800, 500)), rgb.getpixel((1560, 500))],
  "cuts": preview.cuts(1600, 1000)}))`;

const probe = (out) => JSON.parse(py(PROBE, join(ROOT, "scripts/demo"), out));
const dominant = ([r, g, b]) => (r > g && r > b ? "red" : g > r && g > b ? "green" : "blue");

test("preview: three shots become one 1600x1000 picture, left to right", { skip: !hasPil && "no Pillow" }, () => {
  const d = shots();
  const out = join(d, "out.png");
  execFileSync("python3", ["-I", SCRIPT, out, join(d, "r.png"), join(d, "g.png"), join(d, "b.png")]);
  const p = probe(out);
  assert.deepEqual(p.size, [1600, 1000]);
  assert.ok(["P", "RGB"].includes(p.mode), p.mode);
  assert.deepEqual(p.px.map(dominant), ["red", "green", "blue"]);
  assert.ok(statSync(out).size <= 400 * 1024, `${statSync(out).size} bytes`);
  const bytes = readFileSync(out);
  assert.equal(bytes.subarray(bytes.length - 8, bytes.length - 4).toString(), "IEND", "nothing after IEND");
  // No text chunks or other metadata (the scrub test's rule).
  for (const chunk of ["tEXt", "iTXt", "zTXt", "eXIf"]) assert.equal(bytes.includes(Buffer.from(chunk)), false, chunk);
});

test("preview: two cuts lean right at the top and stay inside 20% to 80% of the width", { skip: !hasPil && "no Pillow" }, () => {
  const d = shots();
  const out = join(d, "out.png");
  execFileSync("python3", ["-I", SCRIPT, out, join(d, "r.png"), join(d, "g.png"), join(d, "b.png")]);
  const { cuts } = probe(out);
  assert.equal(cuts.length, 2);
  for (const [top, bottom] of cuts) {
    assert.ok(top > bottom, `top ${top} > bottom ${bottom}`);
    for (const x of [top, bottom]) assert.ok(x >= 320 && x <= 1280, `${x} inside`);
  }
  assert.ok(cuts[0][0] < cuts[1][0] && cuts[0][1] < cuts[1][1], "left cut first");
});

test("preview: the cuts blend the shots, with no light seam", { skip: !hasPil && "no Pillow" }, () => {
  const d = shots();
  const out = join(d, "out.png");
  execFileSync("python3", ["-I", SCRIPT, out, join(d, "r.png"), join(d, "g.png"), join(d, "b.png")]);
  const mid = JSON.parse(py(`import sys, json
sys.path.insert(0, sys.argv[1])
from PIL import Image
import preview
im = Image.open(sys.argv[2]).convert("RGB")
(t1, b1), (t2, b2) = preview.cuts(*im.size)
y = im.height // 2
print(json.dumps([im.getpixel(((t1 + b1) // 2, y)), im.getpixel(((t2 + b2) // 2, y))]))`, join(ROOT, "scripts/demo"), out));
  const [rg, gb] = mid;
  assert.ok(rg[0] > 60 && rg[1] > 60 && rg[2] < 120, `red-green mix at the first cut: ${rg}`);
  assert.ok(gb[1] > 60 && gb[2] > 60 && gb[0] < 120, `green-blue mix at the second cut: ${gb}`);
});

test("preview: a shot of another size is scaled to fit", { skip: !hasPil && "no Pillow" }, () => {
  const d = shots();
  const out = join(d, "out.png");
  execFileSync("python3", ["-I", SCRIPT, out, join(d, "r.png"), join(d, "g2.png"), join(d, "b.png")]);
  const p = probe(out);
  assert.deepEqual(p.size, [1600, 1000]);
  assert.deepEqual(p.px.map(dominant), ["red", "green", "blue"]);
});

test("preview: the picture keeps the shots' shape, 1600 wide", { skip: !hasPil && "no Pillow" }, () => {
  const d = mkdtempSync(join(tmpdir(), "preview-"));
  py(`import sys
from PIL import Image
for n, c in (("a", (220, 30, 30)), ("b", (30, 200, 30)), ("c", (30, 30, 220))):
    Image.new("RGB", (2400, 1540), c).save(sys.argv[1] + "/" + n + ".png")`, d);
  const out = join(d, "out.png");
  execFileSync("python3", ["-I", SCRIPT, out, join(d, "a.png"), join(d, "b.png"), join(d, "c.png")]);
  assert.deepEqual(probe(out).size, [1600, 1027]);
});

test("preview: the tests leave no __pycache__ in the repo", { skip: !hasPil && "no Pillow" }, () => {
  const d = shots();
  const out = join(d, "out.png");
  execFileSync("python3", ["-I", SCRIPT, out, join(d, "r.png"), join(d, "g.png"), join(d, "b.png")]);
  probe(out);
  assert.equal(existsSync(join(ROOT, "scripts/demo/__pycache__")), false);
});

test("preview: noise still saves under 400 KB, or fails saying the size", { skip: !hasPil && "no Pillow" }, () => {
  const d = mkdtempSync(join(tmpdir(), "preview-"));
  py(`import sys, os
from PIL import Image
for n in "abc":
    Image.frombytes("RGB", (1600, 1000), os.urandom(1600 * 1000 * 3)).save(sys.argv[1] + "/" + n + ".png")`, d);
  const out = join(d, "out.png");
  const r = spawnSync("python3", ["-I", SCRIPT, out, join(d, "a.png"), join(d, "b.png"), join(d, "c.png")], { encoding: "utf8" });
  if (r.status === 0) assert.ok(statSync(out).size <= 400 * 1024);
  else assert.match(r.stderr, /preview\.png is \d+ bytes, over 409600/);
});
