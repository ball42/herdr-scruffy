// Each scene script draws the same picture at any size. scripts/scene-sizes.py renders them all at half size and
// records how far each is from the committed picture, with both files' sha256; drawing them all takes minutes, so
// here the record is checked, and one scene is really drawn where Python has Pillow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCENES } from "../herdr/mods/herdr-signals/scenes.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOOL = join(ROOT, "scripts/scene-sizes.py");
const read = (p) => readFileSync(join(ROOT, p));
const sha = (p) => createHash("sha256").update(read(p)).digest("hex");
const python = (...args) => spawnSync("python3", ["-I", "-B", ...args], { encoding: "utf8" });
const skip = python("-c", "import PIL").status !== 0 && "needs Pillow";

// Stars, sparks and streaks a pixel or two wide differ a little (Kessel's dust: 34 and 3.5%). Something drawn
// elsewhere is far past both: Utapau with a size-dependent draw count is over 160 and 36%.
const LIMIT = { worst: 45, moved: 5 };
const same = (m) => m.worst <= LIMIT.worst && m.moved <= LIMIT.moved;

test("scene-sizes: every picture was measured as it and its script are now, and is the same picture at half size", () => {
  const record = JSON.parse(read("scripts/scene-sizes.json"));
  const names = Object.values(SCENES).flatMap((s) => [s.walls.dark, s.walls.light]).map((w) => w.replace("backgrounds/", ""));
  assert.deepEqual(Object.keys(record).sort(), [...names].sort());
  for (const name of names) {
    const script = name.replace(/(-day)?\.jpg$/, "");
    const again = `rerun python3 -I scripts/scene-sizes.py ${script}`;
    assert.equal(record[name].script, sha(`scripts/${script}.py`), `${script}.py changed: ${again}`);
    assert.equal(record[name].picture, sha(`herdr/backgrounds/${name}`), `${name} changed: ${again}`);
    assert.ok(same(record[name]), `${name} is another picture at half size: ${JSON.stringify(record[name])}`);
  }
});

const compare = (a, b) => {
  const r = python(TOOL, "--compare", a, b);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

test("scene-sizes: Utapau is the same picture at both sizes, and a size-dependent draw count is caught", { skip }, () => {
  const d = mkdtempSync(join(tmpdir(), "sizes-"));
  try {
    const source = read("scripts/utapau.py").toString();
    const broken = source.replace("while x <= tw + 12:", "while x <= tw * S + 12:");
    assert.notEqual(broken, source, "bedded()'s loop was found");
    mkdirSync(join(d, "scripts"));
    writeFileSync(join(d, "scripts/broken.py"), broken);
    for (const flags of [[], ["--day"]]) {
      const draw = (script, out, ...size) => {
        const r = python(script, ...flags, join(d, out), ...size);
        assert.equal(r.status, 0, r.stderr);
        return join(d, out);
      };
      const full = draw(join(ROOT, "scripts/utapau.py"), "full.jpg", "3024", "1964");
      const good = compare(draw(join(ROOT, "scripts/utapau.py"), "half.jpg", "1512", "982"), full);
      assert.ok(same(good), `${flags}: ${JSON.stringify(good)}`);
      const bad = compare(draw(join(d, "scripts/broken.py"), "broken.jpg", "1512", "982"), full);
      assert.ok(!same(bad), `${flags}: a broken one passes, ${JSON.stringify(bad)}`);
    }
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("scene-sizes: utapau.py has no line over 120 characters", () => {
  const long = read("scripts/utapau.py").toString().split("\n").flatMap((l, i) => (l.length > 120 ? [i + 1] : []));
  assert.deepEqual(long, []);
});
