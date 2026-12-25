// Install's backups, ~/.config/herdr-kit/backup/<stamp>/ (UTC). Each copy sits under the name of
// where it came from, so two files called settings.json never share a path:
//   claude/       ~/.claude (settings.json)
//   codex/        ~/.codex, or $CODEX_HOME (hooks.json)
//   herdr-app/    Herdr's home (settings.json, keys.json, a replaced mod, theme or picture)
//   herdr-kit/    ~/.config/herdr-kit (an overlay's own files)
// merge-config.js and install.sh write there directly. Older installs wrote their copies at the top
// of the stamp folder, with no source: tidy files those, then keeps the newest KEEP copies of each
// file. It counts per file, not per folder, so many keys.json copies never push out the only copy
// of something else.
//   node scripts/backups.mjs list   each file's newest backup and the command that puts it back
//   node scripts/backups.mjs tidy   file and prune (install.sh runs it last, or its overlay does)
// Only folders named by a stamp (14 digits) are touched.
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const KEEP = 10;
const SOURCES = ["claude", "codex", "herdr-app", "herdr-kit"];

/** A backup folder's name for now: UTC, as core's merge-config stamps its own. */
export const stampNow = () => new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);

/** The places backups come from: HOME, Codex's home, Herdr's home and the kit's config folder. */
export function placesNow(env = process.env, home = homedir()) {
  return { home, codex: env.CODEX_HOME || join(home, ".codex"), kit: join(home, ".config", "herdr-kit"), app: env.HERDR_APP_HOME || join(home, ".config", "herdr-app") };
}

// An overlay may name its places without Codex's.
const codexHome = (places) => places.codex ?? join(places.home, ".codex");

/** Which source folder `file` belongs under, and its path there; null for a file outside them all. */
export function sourceOf(file, places = placesNow()) {
  const tops = [["claude", join(places.home, ".claude")], ["codex", codexHome(places)], ["herdr-app", places.app], ["herdr-kit", places.kit]];
  for (const [source, top] of tops) {
    const rel = relative(top.replace(/\/+$/, ""), file);
    if (rel && !rel.startsWith("..") && !rel.startsWith(sep)) return { source, rel: rel.split(sep).join("/") };
  }
  return null;
}

/** Copies `file` to `<dir>/<stamp>/<source>/<rel>` (its name by default); the first copy of a second wins. */
export function backUp(file, source, dir, stamp = stampNow(), rel = basename(file)) {
  const to = join(dir, stamp, source, rel);
  if (existsSync(to)) return to;
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(file, to);
  return to;
}

const names = (d) => { try { return readdirSync(d).sort(); } catch { return []; } };
const isDir = (p) => lstatSync(p).isDirectory();
const stampsIn = (dir) => names(dir).filter((n) => /^\d{14}$/.test(n) && isDir(join(dir, n)));

// Older installs copied only Claude's settings.json to the top of a stamp folder, but an older overlay
// moved Herdr's there: Herdr's theme is an object where Claude's is a string.
function settingsSource(file) {
  try {
    const theme = JSON.parse(readFileSync(file, "utf8"))?.theme;
    return theme !== null && typeof theme === "object" ? "herdr-app" : "claude";
  } catch {
    return "claude";
  }
}

function legacySource(file) {
  if (basename(file) === "settings.json") return settingsSource(file);
  return basename(file) === "codex-telemetry.mjs" ? "herdr-kit" : "herdr-app";
}

// Moves `from` under `to`, joining folders; a file already there is the second's first copy and stays.
function moveInto(from, to) {
  if (!existsSync(to)) {
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
  } else if (isDir(from) && isDir(to)) {
    for (const n of names(from)) moveInto(join(from, n), join(to, n));
    rmdirSync(from);
  } else {
    rmSync(from, { recursive: true });
  }
}

// The backups in one source folder, as paths under it: a file each, a mod folder whole.
function itemsIn(top, rel = "") {
  return names(join(top, rel)).flatMap((n) => {
    const r = rel ? `${rel}/${n}` : n;
    return isDir(join(top, r)) && rel !== "mods" ? itemsIn(top, r) : [r];
  });
}

/** Every backed-up file: `{ source, rel, name, stamps }`, its stamps newest first. */
export function backupsOf(dir) {
  const found = new Map();
  for (const stamp of stampsIn(dir).reverse()) {
    for (const source of SOURCES) {
      for (const rel of itemsIn(join(dir, stamp, source))) {
        const name = `${source}/${rel}`;
        if (!found.has(name)) found.set(name, { source, rel, name, stamps: [] });
        found.get(name).stamps.push(stamp);
      }
    }
  }
  return [...found.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
}

function dropEmpty(d) {
  for (const n of names(d)) if (isDir(join(d, n))) dropEmpty(join(d, n));
  if (!names(d).length) rmdirSync(d);
}

/** Files the copies with no source, then prunes; returns how many files have backups and how many copies went. */
export function tidy(dir, keep = KEEP) {
  for (const stamp of stampsIn(dir)) {
    const at = join(dir, stamp);
    for (const n of names(at)) if (!SOURCES.includes(n)) moveInto(join(at, n), join(at, legacySource(join(at, n)), n));
  }
  const items = backupsOf(dir);
  let removed = 0;
  for (const { name, stamps } of items) {
    for (const stamp of stamps.slice(keep)) {
      rmSync(join(dir, stamp, name), { recursive: true });
      removed += 1;
    }
  }
  if (removed) for (const stamp of stampsIn(dir)) dropEmpty(join(dir, stamp));
  return { files: items.length, removed };
}

const quote = (s) => `'${s.replaceAll("'", "'\\''")}'`;
const isLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

/**
 * The shell lines that put an item's newest backup back. A link of the kit's at that path goes
 * first, so the copy never lands in a checkout; Claude's settings.json and Codex's hooks.json may be the
 * user's own link (a dotfiles repo), so those are written through.
 */
export function restoreLines(dir, item, places) {
  const home = { claude: join(places.home, ".claude"), codex: codexHome(places), "herdr-app": places.app, "herdr-kit": places.kit }[item.source];
  const to = join(home, item.rel);
  const copy = `cp -pR ${quote(join(dir, item.stamps[0], item.name))} ${quote(to)}`;
  return !["claude", "codex"].includes(item.source) && isLink(to) ? [`rm ${quote(to)}`, copy] : [copy];
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const places = placesNow();
  const dir = join(places.kit, "backup");
  const self = realpathSync(process.argv[1]);
  const op = process.argv[2];
  if (process.argv.length !== 3 || !["list", "tidy"].includes(op)) {
    console.error("usage: backups.mjs list | tidy");
    process.exit(2);
  }
  if (op === "tidy") {
    const { files, removed } = tidy(dir);
    if (files) console.log(`kept the last ${KEEP} backups of each file in ${dir}${removed ? `, removed ${removed} older` : ""} (to put one back: node ${self} list)`);
  } else {
    const items = backupsOf(dir);
    if (!items.length) console.log(`no backups yet in ${dir}`);
    for (const item of items) {
      const [newest, ...older] = item.stamps;
      console.log(`# ${item.name}: newest ${newest}${older.length ? `, older ${older.join(" ")}` : ""}`);
      for (const line of restoreLines(dir, item, places)) console.log(line);
      console.log("");
    }
  }
}
