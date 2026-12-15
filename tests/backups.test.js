// Install's backups: each copy under its source's name, the newest few of each file kept, and a
// command that puts one back (scripts/backups.mjs). merge-config.js writes Claude's and Herdr's
// files straight into their source folders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { KEEP, backUp, backupsOf, restoreLines, sourceOf, tidy } from "../scripts/backups.mjs";

const script = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "backups.mjs");
const mergeConfig = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "merge-config.js");

function scratch(t) {
  const home = mkdtempSync(join(tmpdir(), "kit backups-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dir = join(home, ".config", "herdr-kit", "backup");
  const app = join(home, ".config", "herdr-app");
  mkdirSync(dir, { recursive: true });
  mkdirSync(app, { recursive: true });
  const put = (rel, body) => {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body);
    return p;
  };
  const read = (rel) => readFileSync(join(dir, rel), "utf8");
  return { home, dir, app, put, read, places: { home, app, kit: join(home, ".config", "herdr-kit") } };
}
const stamp = (n) => String(20261101000000 + n);
const CLAUDE = '{"theme":"dark","hooks":{},"permissions":{}}';
const HERDR = '{"theme":{"dark":"x"},"font_size":15}';

test("a copy core left at the top of a stamp folder is filed under its source", (t) => {
  const s = scratch(t);
  s.put(`${stamp(1)}/settings.json`, CLAUDE);
  s.put(`${stamp(1)}/keys.json`, "{}");
  s.put(`${stamp(2)}/settings.json`, HERDR);
  s.put(`${stamp(2)}/themes/mine.json`, "t");
  s.put(`${stamp(2)}/codex-telemetry.mjs`, "c");
  tidy(s.dir);
  assert.equal(s.read(`${stamp(1)}/claude/settings.json`), CLAUDE);
  assert.equal(s.read(`${stamp(1)}/herdr-app/keys.json`), "{}");
  assert.equal(s.read(`${stamp(2)}/herdr-app/settings.json`), HERDR);
  assert.equal(s.read(`${stamp(2)}/herdr-app/themes/mine.json`), "t");
  assert.equal(s.read(`${stamp(2)}/herdr-kit/codex-telemetry.mjs`), "c");
  assert.deepEqual(readdirSync(join(s.dir, stamp(1))).sort(), ["claude", "herdr-app"]);
});

test("a settings.json that isn't readable JSON is filed as Claude's, the only file core copies by that name", (t) => {
  const s = scratch(t);
  s.put(`${stamp(1)}/settings.json`, "{nope");
  tidy(s.dir);
  assert.equal(s.read(`${stamp(1)}/claude/settings.json`), "{nope");
});

test("Claude's and Herdr's settings.json from one stamp both survive, and filing again changes nothing", (t) => {
  const s = scratch(t);
  s.put(`${stamp(1)}/settings.json`, CLAUDE);
  s.put(`${stamp(1)}/herdr-app/settings.json`, HERDR);
  tidy(s.dir);
  tidy(s.dir);
  assert.equal(s.read(`${stamp(1)}/claude/settings.json`), CLAUDE);
  assert.equal(s.read(`${stamp(1)}/herdr-app/settings.json`), HERDR);
});

test("a later copy from the same second doesn't replace the first", (t) => {
  const s = scratch(t);
  s.put(`${stamp(1)}/claude/settings.json`, "first");
  s.put(`${stamp(1)}/settings.json`, "second");
  tidy(s.dir);
  assert.equal(s.read(`${stamp(1)}/claude/settings.json`), "first");
});

test("pruning keeps the newest copies of each file, so a busy file never pushes out another's", (t) => {
  const s = scratch(t);
  s.put(`${stamp(0)}/claude/settings.json`, CLAUDE);
  for (let i = 1; i <= KEEP + 3; i++) s.put(`${stamp(i)}/herdr-app/keys.json`, String(i));
  const out = tidy(s.dir);
  assert.equal(out.removed, 3);
  assert.ok(existsSync(join(s.dir, stamp(0), "claude", "settings.json")));
  assert.deepEqual([1, 2, 3].filter((i) => existsSync(join(s.dir, stamp(i)))), [], "an emptied stamp folder goes too");
  assert.equal(s.read(`${stamp(4)}/herdr-app/keys.json`), "4");
});

test("a mod folder is one backup, kept and pruned whole", (t) => {
  const s = scratch(t);
  for (let i = 1; i <= KEEP + 1; i++) {
    s.put(`${stamp(i)}/herdr-app/mods/kit-day/main.js`, String(i));
    s.put(`${stamp(i)}/herdr-app/mods/kit-day/mod.json`, "{}");
  }
  assert.equal(tidy(s.dir).removed, 1);
  assert.ok(!existsSync(join(s.dir, stamp(1))));
  assert.deepEqual(readdirSync(join(s.dir, stamp(2), "herdr-app", "mods", "kit-day")).sort(), ["main.js", "mod.json"]);
});

test("nothing outside a stamp folder is touched, and no backup folder is no error", (t) => {
  const s = scratch(t);
  s.put("tatusline.sh.20261111062730", "mine");
  s.put("by-hand/settings.json", CLAUDE);
  tidy(s.dir);
  assert.equal(s.read("tatusline.sh.20261111062730"), "mine");
  assert.equal(s.read("by-hand/settings.json"), CLAUDE);
  assert.deepEqual(tidy(join(s.home, "none")), { files: 0, removed: 0 });
});

test("the restore command puts the newest copy back, through a path with a space", (t) => {
  const s = scratch(t);
  s.put(`${stamp(1)}/herdr-app/settings.json`, "old");
  s.put(`${stamp(2)}/herdr-app/settings.json`, "new");
  writeFileSync(join(s.app, "settings.json"), "broken");
  const [item] = backupsOf(s.dir);
  assert.equal(item.name, "herdr-app/settings.json");
  assert.deepEqual(item.stamps, [stamp(2), stamp(1)]);
  execFileSync("bash", ["-ec", restoreLines(s.dir, item, s.places).join("\n")]);
  assert.equal(readFileSync(join(s.app, "settings.json"), "utf8"), "new");
});

test("restoring a file the kit has since linked takes the link out, and never writes through it", (t) => {
  const s = scratch(t);
  const kits = join(s.home, "kit-theme.json");
  writeFileSync(kits, "kit");
  mkdirSync(join(s.app, "themes"));
  symlinkSync(kits, join(s.app, "themes", "mine.json"));
  s.put(`${stamp(1)}/herdr-app/themes/mine.json`, "mine");
  const [item] = backupsOf(s.dir);
  execFileSync("bash", ["-ec", restoreLines(s.dir, item, s.places).join("\n")]);
  assert.equal(readFileSync(kits, "utf8"), "kit");
  assert.ok(!lstatSync(join(s.app, "themes", "mine.json")).isSymbolicLink());
  assert.equal(readFileSync(join(s.app, "themes", "mine.json"), "utf8"), "mine");
});

test("a linked ~/.claude/settings.json is restored through its link, which stays", (t) => {
  const s = scratch(t);
  mkdirSync(join(s.home, ".claude"));
  const real = join(s.home, "claude-kit.json");
  writeFileSync(real, "broken");
  symlinkSync(real, join(s.home, ".claude", "settings.json"));
  s.put(`${stamp(1)}/claude/settings.json`, CLAUDE);
  const [item] = backupsOf(s.dir);
  execFileSync("bash", ["-ec", restoreLines(s.dir, item, s.places).join("\n")]);
  assert.equal(readFileSync(real, "utf8"), CLAUDE);
  assert.ok(lstatSync(join(s.home, ".claude", "settings.json")).isSymbolicLink());
});

test("list names each file's newest backup, its command and the older stamps; tidy says what it keeps", (t) => {
  const s = scratch(t);
  const env = { ...process.env, HOME: s.home, HERDR_APP_HOME: s.app };
  const run = (...a) => spawnSync(process.execPath, [script, ...a], { env, encoding: "utf8" });
  assert.match(run("list").stdout, /no backups yet/);
  s.put(`${stamp(1)}/claude/settings.json`, CLAUDE);
  const newest = s.put(`${stamp(2)}/claude/settings.json`, CLAUDE);
  const out = run("list").stdout;
  assert.ok(out.includes(`cp -pR '${newest}' '${join(s.home, ".claude", "settings.json")}'`), out);
  assert.ok(out.includes(stamp(1)), out);
  assert.match(run("tidy").stdout, new RegExp(`kept the last ${KEEP} backups of each file`));
  assert.equal(run("nope").status, 2);
});

test("sourceOf names where a file lives: ~/.claude, Herdr's home or the kit's, else nothing", (t) => {
  const s = scratch(t);
  assert.deepEqual(sourceOf(join(s.home, ".claude", "settings.json"), s.places), { source: "claude", rel: "settings.json" });
  assert.deepEqual(sourceOf(join(s.app, "themes", "mine.json"), s.places), { source: "herdr-app", rel: "themes/mine.json" });
  assert.deepEqual(sourceOf(join(s.places.kit, "config.json"), s.places), { source: "herdr-kit", rel: "config.json" });
  assert.equal(sourceOf(join(s.home, "elsewhere.json"), s.places), null);
  assert.equal(sourceOf(join(s.home, ".claude-other", "settings.json"), s.places), null);
});

test("backUp keeps a file's path under its source, and the first copy of a second wins", (t) => {
  const s = scratch(t);
  const f = join(s.app, "themes", "mine.json");
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, "one");
  backUp(f, "herdr-app", s.dir, stamp(1), "themes/mine.json");
  writeFileSync(f, "two");
  backUp(f, "herdr-app", s.dir, stamp(1), "themes/mine.json");
  assert.equal(s.read(`${stamp(1)}/herdr-app/themes/mine.json`), "one");
});

test("merge-config backs up Claude's settings.json under claude/ and Herdr's keys.json under herdr-app/", (t) => {
  const s = scratch(t);
  const env = { ...process.env, HOME: s.home, HERDR_APP_HOME: s.app };
  mkdirSync(join(s.home, ".claude"));
  const settings = join(s.home, ".claude", "settings.json");
  writeFileSync(settings, CLAUDE);
  writeFileSync(join(s.app, "keys.json"), '{"keys":{}}');
  for (const args of [["hooks", settings, "node /x/name-hook.mjs"], ["keys", join(s.app, "keys.json")]]) {
    const r = spawnSync(process.execPath, [mergeConfig, ...args], { env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  }
  // Two runs: their stamps are one second's, or two when the clock ticks between them.
  const found = readdirSync(s.dir).flatMap((stamp) => readdirSync(join(s.dir, stamp)).map((source) => [source, stamp]));
  assert.deepEqual(found.map(([source]) => source).sort(), ["claude", "herdr-app"]);
  const at = Object.fromEntries(found);
  assert.equal(s.read(`${at.claude}/claude/settings.json`), CLAUDE);
  assert.equal(s.read(`${at["herdr-app"]}/herdr-app/keys.json`), '{"keys":{}}');
});
