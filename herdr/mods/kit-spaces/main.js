// Workspace spaces: stable colored avatars, worktrees under their checkout,
// grouped by machine when more than one is known. After a space's name, the repo
// its first terminal is in now, only where unusual: branch, ahead/behind. Each
// avatar carries its most urgent Claude's state, and a 24-hour activity line
// sits under the name. Click to switch, right-click for its menu, drag to reorder.
//
// kit-spaces: derived from Herdr's shipped `spaces` mod (Herdr 0.1.18), which is
// under the Apache License 2.0 (LICENSE beside this file). herdr-scruffy changed
// it: rows give up the activity line, then the ↑N/↓N counts, then the
// repo·branch text, before the name is cut, and snug their padding below 200px;
// each avatar (a repo's mapped icon or own favicon when it has one) wears its space's state as a
// ring and glyph, in the scene's colours (look.js); the compact rail shows the
// avatars instead of indexes; init and render write nothing while Herdr checks
// the mod; what can be pressed has a role and a spoken name; share mode shows
// the rail's placeholders for spaces and machines, with no repo, branch or icon,
// and a right-click then opens the kit's own short menu. The row, rail, colour and activity logic is fit.js.
//
// On Herdr's newer main layout this mod is three blocks, `{part}`: "spaces" (the list), and "top" and "foot", the
// sidebar's two ends (ends.js). With no part it is the list as the classic layout has it.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, Avatar, AvatarImage, AvatarFallback } from "gpui-base";
import { spaces, machines, panes, agents, run, openOverlay, exec, hc, props, theme, shared, setShared, watchFolder, window, layout, checking, appHome, home, readTextFile } from "herdr";
import {
  AVATAR, BADGE, BAR_GAP, BAR_W, RAIL_CELL, RING_GAP, RING_WIDTH, SPARK_H, TAIL_GAP, TAIL_SIZE,
  barHeight, barHour, barLabel, bestInk, faviconCandidates, faviconFile, fnv, hourBars, isRail, mix, mostUrgent, quietInk,
  activityCommand, deepIcons, iconMapPath, ICON_PATHSPECS, mappedIcon, parseIconMap, railCell as railFor, ringFor, rowFit, sidebarWidth, slugOf, spaceAvatar, sparkFits, spacing, tileFill, turnsBySlug, turnsToday,
  staleIcons, strainFor, strainLabel, strainTip,
} from "./fit.js";
import { BLUE, INK, ORANGE, awayText, awayTip, maskMachine, shareMenu, spaceMasks, useTheme } from "./look.js";
import { CURRENT_TINT, barTheme, tintOf } from "./bars.js";
import { footRow, overList, topRow, underList } from "./ends.js";

export { glyph, tone } from "./fit.js";

// The sidebar's width (null when not set in px). The rail goes by it, not a flag:
// dragging its edge narrows it too.
const width = () => sidebarWidth(layout());

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
const rowHeight = ({ tree }) => (tree ? 28 : 30);
// A row with its activity line (or "quiet today") under the name.
const SPARK_ROW = 40;
// Gives something the pointer can press its role and spoken name, with its state in words.
const spokenButton = (el, say) => el.role("button").accessibility_label(say);
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;
// The activity line's turns are read this often (never in render), by config `activity_command`.
const ACTIVITY_EVERY = 180000;
// A repo's favicon is looked for again this often (a changed file gets a new cached copy).
const FAVICON_EVERY = 300000;
// Copies no repo here uses are looked for once a day, and go once they are a day old: another mod may use one it
// made (docs/addons.md), and a repo closed for the afternoon keeps its own.
const PRUNE_EVERY = 86400000;
const PRUNE_AGE_MIN = "+1440";
// A space with no turns today dims, and its tile and the bars' quiet ink take this.
const DIM = 0.55;

// The first of its arguments that is a file: its path and mtime, one per line. One exec per repo.
const FIND_ICON = 'for p in "$@"; do if [ -f "$p" ] && [ -s "$p" ] && [ -r "$p" ]; then printf "%s\\n" "$p"; stat -f %m "$p" 2>/dev/null || stat -c %Y "$p"; exit 0; fi; done';
// Copies $1 to $2 under Herdr's home (an SVG as is, anything else as a 64px PNG through sips),
// drops the older copies of the same icon ($3*), and says ok once $2 is there.
const COPY_ICON = [
  'src=$1; dest=$2; old=$3',
  'if [ ! -s "$dest" ]; then',
  '  mkdir -p "${dest%/*}" || exit 1',
  '  tmp="$dest.$$.part"', // its own: another mod may copy the same icon at this moment
  '  case "$dest" in *.svg) cp "$src" "$tmp" ;; *) sips -s format png -Z 64 "$src" --out "$tmp" >/dev/null 2>&1 ;; esac',
  '  if [ -s "$tmp" ]; then mv -f "$tmp" "$dest"; else rm -f "$tmp"; exit 1; fi',
  '  for f in "$old"*; do case "$f" in "$dest"|*.part) ;; *) rm -f "$f" ;; esac; done', // never another copy's .part, still being written
  'fi',
  'echo ok',
].join("\n");

/** The same local time a calendar day earlier (not 24 hours: a DST day is 23 or 25). */
const dayBefore = (ms) => {
  const d = new Date(ms);
  d.setDate(d.getDate() - 1);
  return d.getTime();
};
/** `YYYY-MM-DD` for the local day `ms` falls in. */
const localDay = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

export default class KitSpaces extends View {
  init(_props, cx) {
    this.part = props()?.part ?? null;
    if (this.part === "top" || this.part === "foot") return; // drawn from what Herdr says at each render
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.scroll = ScrollHandle.new(); // the list's position: the active space is brought into view through it
    this.activeAt = -1; // the active space's place among the list's children (headers and rows), -1 when not drawn
    this.machines = [];
    this.turns = null; // Claude Code project folder -> its turns' times (epoch s), today's and yesterday's; null: none read
    this.turnsAt = 0; // when they were last asked for
    this.yesterday = null; // { day, turns } for the day before, read once a day per command
    this.today = null; // { day, turns } from the last good read of today
    this.icons = {}; // a local repo's top -> { at, file: its cached icon under Herdr's home, or null, sure: the last look could tell }
    this.prunedAt = -Infinity; // when unused copies were last looked for
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    try { this.folded = new Set(JSON.parse(localStorage.getItem("machines.folded") ?? "[]")); } catch { this.folded = new Set(); }
    // `herdr-app check` runs init for real: no machine list, git or timers then.
    if (checking()) return;
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => this.refreshMachines(cx));
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => this.checkNew(cx));
    this.refreshActivity(cx);
    // Both look again only when due; the config keys they follow can arrive after this starts.
    cx.timer.every(15000, (cx) => {
      this.refreshActivity(cx);
      this.refreshIcons(cx);
    });
  }

  // Claude turns per project for today and yesterday, from config `activity_command` (kit.activity,
  // `{day}` in its arguments the date): one exec each ACTIVITY_EVERY, two on a new day. With no
  // command there is no line; a failed read keeps the last turns.
  refreshActivity(cx) {
    const argv = activityCommand(shared("kit.activity"));
    if (!argv) {
      if (this.turns) cx.notify();
      this.turns = null;
      this.yesterday = null;
      this.turnsFor = null;
      return;
    }
    const now = Date.now();
    const tag = JSON.stringify(argv);
    const same = this.turnsFor === tag;
    if (this.readingTurns || (same && now - this.turnsAt < ACTIVITY_EVERY) || window()?.visible === false) return;
    this.readingTurns = true;
    this.turnsAt = now;
    if (!same) {
      this.turns = null;
      this.yesterday = null;
      this.today = null;
    }
    this.turnsFor = tag;
    cx.spawn(async (cx) => {
      const read = async (day) => {
        const [cmd, ...args] = argv.map((a) => a.replaceAll("{day}", day));
        const r = await exec(cmd, args, { timeout: 60000 });
        if (r.code !== 0) throw new Error(r.stderr);
        return turnsBySlug(JSON.parse(r.stdout));
      };
      // Each day on its own: one failing keeps the other, and the last good read of it.
      const before = localDay(dayBefore(now));
      let yesterday = this.yesterday, today = this.today;
      if (yesterday?.day !== before) {
        try { yesterday = { day: before, turns: await read(before) }; } catch {}
      }
      try { today = { day: localDay(now), turns: await read(localDay(now)) }; } catch {}
      this.readingTurns = false;
      // The command went while this read ran: its turns are no longer wanted. (A changed command is
      // caught by the next tick, which sees it differ and clears them.)
      if (this.turnsFor !== tag) return;
      this.yesterday = yesterday?.day === before ? yesterday : null;
      this.today = today?.day === localDay(now) ? today : null;
      // Today decides "quiet": without a good read of it the last turns stay (or there is no line).
      if (this.today) {
        const all = { ...(this.yesterday?.turns ?? {}) };
        for (const [slug, times] of Object.entries(this.today?.turns ?? {})) all[slug] = [...(all[slug] ?? []), ...times];
        this.turns = all;
      }
      cx.notify();
    });
  }

  // Each local repo's icon, looked for at most every FAVICON_EVERY and copied into Herdr's home,
  // where image() can reach it (it resolves paths there; an absolute path is refused). In order: the
  // one config `space_icons` maps it to, a favicon in the usual folders, any tracked file that looks like one.
  refreshIcons(cx) {
    if (shared("kit.favicons") !== true) return this.publishIcons([]);
    if (this.findingIcons) return;
    const now = Date.now();
    const mapPath = iconMapPath(shared("kit.spaceIcons"), home());
    // Another map: every repo is looked for again now.
    if (mapPath !== this.iconMap) for (const icon of Object.values(this.icons)) icon.at = 0;
    this.iconMap = mapPath;
    const repos = new Map(Object.entries(this.git).filter(([k, g]) => g?.top && JSON.parse(k)[0] === null).map(([, g]) => [g.top, g.common]));
    const tops = [...repos.keys()]
      .filter((top) => now - (this.icons[top]?.at ?? 0) > FAVICON_EVERY);
    if (!tops.length) return;
    this.findingIcons = true;
    cx.spawn(async (cx) => {
      try {
        const text = mapPath ? await readTextFile(mapPath).catch(() => null) : null;
        const mapped = text ? parseIconMap(text, mapPath, home()) : {};
        for (const top of tops) {
          const was = this.icons[top]?.file ?? null;
          this.icons[top] = { at: Date.now(), file: was, sure: false };
          try {
            const own = mappedIcon(mapped, top, repos.get(top));
            const near = await this.findIcon([...(own ? [own] : []), ...faviconCandidates(top)]);
            const hit = near ?? await this.findDeep(top);
            const sure = near !== undefined && hit !== undefined && !(mapPath && text === null);
            if (!hit) { this.icons[top].file = null; this.icons[top].sure = sure; continue; }
            const { path, mtime } = hit;
            const file = faviconFile(path, mtime);
            // Run even when the name is unchanged: the copy is a no-op while it's there, and remade if it went.
            const home = appHome();
            const copy = await exec("/bin/sh", ["-c", COPY_ICON, "sh", path, `${home}/${file}`, `${home}/favicons/${fnv(path)}-`]);
            this.icons[top].file = copy.code === 0 && copy.stdout.trim() === "ok" ? file : null;
            this.icons[top].sure = sure && this.icons[top].file !== null;
          } catch {
            this.icons[top].file = null;
          }
        }
        await this.pruneIcons().catch(() => {}); // it can wait for the next pass
      } finally {
        this.findingIcons = false;
        this.publishIcons(repos.keys());
        cx.notify();
      }
    });
  }

  // The icons the local repos in the list use, or null while that isn't known for every one of them:
  // no list, a space whose git hasn't answered, a repo whose icon couldn't be looked for.
  iconsInUse() {
    const sp = spaces(), ps = panes();
    if (!sp.length) return null;
    const used = [];
    for (const s of sp) {
      if (s.machine || !place(s, ps)) continue;
      const key = where(s, ps);
      if (!(key in this.git) || this.unsure.has(key)) return null;
      const top = this.git[key]?.top;
      if (!top) continue;
      if (!this.icons[top]?.sure) return null;
      if (this.icons[top].file) used.push(this.icons[top].file);
    }
    return used;
  }

  // Removes the cached copies no repo in the list uses any more. Nothing else in the folder is touched.
  async pruneIcons() {
    const now = Date.now();
    if (checking() || now - this.prunedAt < PRUNE_EVERY || !this.iconsInUse()) return;
    const dir = `${appHome()}/favicons`;
    const r = await exec("find", [dir, "-maxdepth", "1", "-type", "f", "-mmin", PRUNE_AGE_MIN]);
    const used = this.iconsInUse(); // asked again: a space may have opened meanwhile
    if (r.code !== 0 || !used) return;
    this.prunedAt = now;
    const stale = staleIcons(r.stdout.split("\n"), dir, used);
    if (!stale.length) return;
    // A closed space's repo is looked at afresh when it opens again: its icon may be among these.
    const inUse = new Set(used);
    for (const [top, icon] of Object.entries(this.icons)) if (!inUse.has(icon.file)) delete this.icons[top];
    await exec("rm", ["-f", "--", ...stale]);
  }

  // What was found, for other mods (docs/addons.md): shared `space.icons`, a local repo's
  // top -> its cached icon under Herdr's home. Written only when it changed.
  publishIcons(tops) {
    const icons = {};
    for (const top of [...tops].sort()) if (this.icons[top]?.file) icons[top] = this.icons[top].file;
    if (JSON.stringify(icons) !== JSON.stringify(shared("space.icons") ?? {})) setShared("space.icons", icons);
  }

  // The first of `paths` that is a file, { path, mtime }, or null; undefined when the look itself failed.
  async findIcon(paths) {
    const r = await exec("/bin/sh", ["-c", FIND_ICON, "sh", ...paths]);
    if (r.code !== 0) return undefined;
    const [path, mtime] = r.stdout.split("\n");
    return path && /^\d+$/.test(mtime ?? "") ? { path, mtime } : null;
  }

  // The best icon anywhere in the repo, from git's index alone: no walk of the worktree. Answers as findIcon does.
  async findDeep(top) {
    const r = await exec("git", ["ls-files", "-z", "--", ...ICON_PATHSPECS], { cwd: top, timeout: 10000 });
    if (r.code !== 0) return undefined;
    const files = deepIcons(r.stdout.split("\0")).slice(0, 20);
    return files.length ? this.findIcon(files.map((f) => `${top}/${f}`)) : null;
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes());
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now)) cx.notify();
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try { const r = await hc(["machine", "ls", "--json"]); if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary); } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      this.refreshIcons(cx);
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else {
          this.git[key] = null;
          this.unsure.delete(key);
        }
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git`, top, common: repo };
      this.git[key] = info;
      this.unsure.delete(key); // not before the answer: until then what it said is still in doubt
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  menu(w) {
    if (this.masks) { openOverlay(shareMenu("space", { id: w.id })); return; }
    // A popup is as tall as its items; height is only the most.
    openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: w.id } } });
  }

  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => machines().some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered() {
    const sp = spaces(), ps = panes();
    const ready = (w) => this.shown.has(w.id) || where(w, ps) in this.git || Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[where(w, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, machines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (!checking() && (this.ordering?.key !== key || this.orderingDue(Date.now()))) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  // What the list calls a space, its avatar's letter, and a machine: their own names, or while sharing the rail's
  // placeholders (look.js spaceMasks). Everything drawn, hovered or spoken here takes a name from these.
  nameOf(w) { return this.masks ? this.masks.get(w.id) ?? "space" : w.name; }
  letterOf(w) { return this.masks ? this.nameOf(w).split(" ").at(-1) : spaceAvatar(w.name); }
  machineOf(m) { return this.masks && m ? this.machineMasks?.get(m) ?? "a machine" : m; }

  // A strained machine's line (herdr-signals' kit.strain, strain.js): under its header, or with no headers
  // at the top naming the machine; on the narrow rail a ⚠ cell whose tooltip says it. [] when all is well.
  strainLine(t, collapsed, m, headed) {
    const text = strainFor(shared("kit.strain"), m);
    if (!text) return [];
    const id = `machine-strain-${m ?? "local"}`;
    const said = this.machineOf(m);
    if (collapsed) {
      return [railCell(div().id(id).w(RAIL_CELL).h(20).flex().items_center().justify_center().text_size(12).text_color(t.needsInk ?? ORANGE)
        .tooltip(strainTip(text, said)).child("⚠"))];
    }
    return [div().id(id).flex_none().pl(headed ? 28 : 8).pr(8).pb(4).text_size(11).text_color(t.needsInk ?? ORANGE).truncate()
      .tooltip(strainTip(text, said)).child(strainLabel(text, said, headed))];
  }

  // The machine `m` (as the list calls it) when Herdr can't reach it, else null: {machine, when, why}. The reason can name a host, so sharing leaves it out. herdr-signals' kit.machinesDown
  // says since when; where it isn't loaded, Herdr's own list still says that it is.
  down(m, machine) {
    if (!m || this.rebuilt(machine)) return null;
    const feed = shared("kit.machinesDown");
    const d = Array.isArray(feed) ? feed.find((x) => x?.machine === m && typeof x.when === "string") : null;
    const as = (when, why) => ({ machine: this.machineOf(m), when, why: this.masks ? null : why ?? null });
    if (d) return as(d.when, d.why ?? machine?.why);
    return machine?.state === "unreachable" ? as(null, machine.why) : null;
  }

  // Its line, where a strained machine's goes: an unreachable one's strain isn't known.
  downLine(t, collapsed, d) {
    const id = `machine-down-${d.machine}`;
    const [text, tip] = [awayText(d, "it"), awayTip(d)];
    if (collapsed) return railCell(div().id(id).w(RAIL_CELL).h(20).flex().items_center().justify_center().text_size(12).text_color(t.foreground).tooltip(tip).child("⊘"));
    return div().id(id).flex_none().pl(28).pr(8).pb(4).text_size(11).text_color(t.foreground).truncate().tooltip(tip).child(text);
  }

  // The rows, under a header per machine once one isn't this computer.
  grouped(t, collapsed, sidebar) {
    const rows = this.ordered();
    const draw = (r) => (collapsed ? this.compact(r, t) : this.row(r, t, sidebar));
    // Where the active space's row lands among the children this returns: the list scrolls by its direct
    // children, and machine headers, login notes and loading rows count too.
    this.activeAt = -1;
    let before = 0;
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    this.machineMasks = new Map(remote.map((m, i) => [m, maskMachine(i)]));
    const loading = m => {
      const layout = machines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || spaces().some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…");
    if (!remote.length) {
      const strain = this.strainLine(t, collapsed, null, false);
      if (loading(null) && !rows.length) return [...strain, loadingRow(null)];
      const active = rows.findIndex(r => r.w.active);
      this.activeAt = active < 0 ? -1 : active + strain.length;
      return [...strain, ...rows.map(draw)];
    }
    const machineNames = [null, ...remote];
    return machineNames.flatMap((m) => {
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      const said = this.machineOf(m); // what is drawn and spoken; `m` is what is asked for
      const repair = this.reconnecting[m];
      const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const loginSaid = this.masks ? "command hidden while you share" : login; // Copy still copies the real one
      const wrong = repair?.error ? (this.masks ? "Couldn't connect." : repair.error) : null;
      const down = login || repair ? null : this.down(m, machine);
      const folded = this.folded.has(m);
      const icon = svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(13).flex_none();
      const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.chrome).bg(connected && !down ? t.ansi2 : t.dim);
      const there = said ?? "this computer";
      const link = rebuilt ? "rebuilt" : login ? "needs a login" : down ? awayText(down, "it").slice(2) : connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ");
      const act = collapsed && login ? "opens the machine settings" : `list ${folded ? "folded" : "open"}`;
      const head = spokenButton(h_flex().id(`machine-${m ?? "local"}`), `${said ?? "This computer"}, ${link}, ${act}`).h(26).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().text_size(11).text_color(t.dim)
        .when(!collapsed && Boolean(down), el => el.tooltip(awayTip(down)))
        .when(collapsed, el => el.mt(4).w(RAIL_CELL).justify_center().rounded(6).tooltip(login ? (this.masks ? `${said} needs a login. Click for its settings.` : `${m} needs a login: run ${login}. Click for Copy.`) : down ? awayTip(down) : m ? `${said} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}` : "This computer"))
        .cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => {
          if (collapsed && login) { run("app.settings", { section: "machines" }); return; }
          folded ? this.folded.delete(m) : this.folded.add(m);
          localStorage.setItem("machines.folded", JSON.stringify([...this.folded]));
          cx.notify();
        })
        .when(machine?.keeps_running_after_logout === false, el => el.child(spokenButton(div().id(`machine-logout-${m}`), `Agents on ${said} stop when you disconnect: see the fix`)
          .flex_none().text_color(t.blocked).tooltip("Agents stop when you disconnect. Click for the fix.")
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠")))
        .when(!collapsed, el => el.child(icon))
        .when(collapsed, el => el.child(div().relative().flex_none().child(icon).when(Boolean(m), el => el.child(badge))))
        .when(!collapsed, el => el.child(div().flex_1().truncate().child(said ?? "This computer"))
          .when(!connected && !rebuilt && !login && !down, el => el.child(div().flex_none().child((machine?.state ?? "asleep").replace(/_/g, " "))))
          .when(rebuilt, el => el.child(h_flex().flex_none().gap(3).items_center()
            .child(div().max_w(140).truncate().child(wrong || "rebuilt ·"))
            .child(spokenButton(div().id(`machine-connect-${m}`), `${repair?.busy ? "Connecting" : "Connect"} to the new ${said}${wrong ? `. ${wrong}` : ""}`).text_color(wrong ? t.blocked : t.muted)
              .hover(s => s.text_color(t.foreground))
              .tooltip(wrong || "This machine was rebuilt or replaced. Click to connect to the new one.")
              .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
              .child(repair?.busy ? "Connecting…" : "Connect"))))
          .when(connected && !down, el => el.child(spokenButton(div().id(`machine-add-${m ?? "local"}`), `New space on ${there}`).flex_none().px(4).rounded(4).hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: m ?? "" }); }).child("+")))
          .child(div().size(6).rounded(3).flex_none().bg(connected && !down ? t.ansi2 : t.dim))
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none()));
      const empty = spokenButton(h_flex().id(`machine-new-${m ?? "local"}`), `New space on ${there}`).h(28).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().rounded(7)
        .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => run("space.new", { machine: m ?? "" }))
        .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${there}`)
          .child(h_flex().size(18).rounded(5).border_1().border_color(t.dim).items_center().justify_center()
            .child(svg("mods/workspace-chrome/plus.svg").size(10))))
        .when(!collapsed, el => el.child(svg("mods/workspace-chrome/plus.svg").size(12)).child("New space there"));
      if (!collapsed && rebuilt) { before += 1; return [head]; }
      const cell = collapsed ? railCell : (el) => el;
      const guidance = !collapsed && login ? [v_flex().px(8).pb(6).gap(3).flex_none()
        .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(loginSaid).text_size(11).text_color(t.muted).child(loginSaid))
          .child(spokenButton(div().id(`machine-login-copy-${m}`), `${this.copiedLogin === login ? "Copied" : "Copy"} the login command for ${said}`).flex_none().px(5).py(2).rounded(4)
            .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
            .child(this.copiedLogin === login ? "Copied" : "Copy")))] : [];
      const strain = down ? [this.downLine(t, collapsed, down)] : this.strainLine(t, collapsed, m, true);
      const items = [cell(head), ...strain, ...guidance, ...(folded ? [] : mine.length ? mine.map(draw) : down ? [] : [loading(m) ? loadingRow(m) : cell(empty)])];
      const first = folded ? -1 : mine.findIndex(r => r.w.active);
      if (first >= 0) this.activeAt = before + 1 + strain.length + guidance.length + first;
      before += items.length;
      return items;
    });
  }

  // The tail after the name: what rowFit kept at this width ("herdr \u00b7 spike \u21912 \u21931").
  // It starts from nothing and takes only the room the whole name leaves, so the
  // name is cut only once the tail is gone; its text truncates before its counts.
  gitTail(fit, t) {
    return h_flex()
      .flex_1()
      .min_w(0)
      .overflow_hidden()
      .gap(TAIL_GAP)
      .justify_end()
      .items_center()
      .text_size(TAIL_SIZE)
      .text_color(t.dim)
      .when(Boolean(fit.where), (el) => el.child(div().min_w(0).truncate().child(fit.where)))
      .children(fit.counts.map((c) => div().flex_none().text_color(c.startsWith("\u2191") ? t.ansi2 : t.ansi1).child(c)));
  }

  // A tile's face: the repo's cached favicon over its letter (the letter shows when the image can't), or the letter alone.
  // A `dim` one's fill is taken toward the bar's own colour, solid, so its letter still reads; a favicon fades.
  face(letter, hue, icon, t, dim) {
    const fill = dim ? mix(t.background, hue, DIM) : hue;
    const ink = bestInk(fill);
    if (!icon) {
      return h_flex().size(AVATAR).flex_none().rounded(5).bg(fill).items_center().justify_center()
        .text_size(10.5).font_bold().text_color(ink).child(letter);
    }
    return Avatar.new().size(AVATAR).flex_none().rounded(5).overflow_hidden()
      .image(dim ? AvatarImage.new(icon).size_full().opacity(DIM) : AvatarImage.new(icon).size_full())
      .fallback(AvatarFallback.new().size_full().bg(fill).items_center().justify_center()
        .text_size(10.5).font_bold().text_color(ink).child(letter));
  }

  // `face` (`size` px square) in its state: a ring past a surface gap (dashed while working), a
  // corner badge holding the state's glyph, and faded when `dim` (a tile dims itself: face). `id`, when given, names the
  // frame so it can say the state on hover.
  stateFrame(face, size, ring, t, dim, id = null) {
    const out = RING_GAP + RING_WIDTH;
    return div().relative().size(size).flex_none()
      .when(Boolean(id && ring.word), (el) => el.id(id).tooltip(ring.word))
      .when(Boolean(ring.ring) && !ring.dashed, (el) => el.child(div().absolute().left(-out).top(-out).size(size + 2 * out)
        .rounded(5 + out).border_2().border_color(ring.ring)))
      .when(Boolean(ring.ring) && ring.dashed, (el) => el.child(div().absolute().left(1 - out).top(1 - out).size(size + 2 * out - 2)
        .rounded(4 + out).border_1().border_dashed().border_color(ring.ring)))
      .child(dim ? face.opacity(DIM) : face)
      .when(Boolean(ring.badge), (el) => el.child(h_flex().absolute().right(-6).bottom(-6).size(BADGE + 4).rounded(BADGE)
        .border_2().border_color(t.background).bg(ring.badge).items_center().justify_center()
        .text_size(7.5).font_bold().text_color(ring.badgeInk).child(ring.glyph)));
  }

  // The current space's mark: a faint accent tint and the accent bar at its left edge.
  current(el, t, radius) {
    return el.child(div().absolute().inset_0().rounded(radius).bg(t.accent).opacity(CURRENT_TINT))
      .child(div().absolute().left(0).top(7).bottom(7).w(3).rounded(3).bg(t.accent));
  }

  // The 24-hour line: one neutral ink, the current hour bright, each hour's turns on hover.
  spark(id, bars, t) {
    const { max, now } = this.view;
    const ink = t.muted ?? t.foreground;
    return h_flex().h(SPARK_H).flex_none().items_end().gap(BAR_GAP).children(bars.map((n, i) => {
      const nowBar = i === bars.length - 1;
      return div().id(`spark-${id}-${i}`).w(BAR_W).h(SPARK_H).flex_none().flex().items_end()
        .tooltip(barLabel(barHour(i, now), n))
        .child(div().w(BAR_W).h(barHeight(n, max)).rounded(1).bg(nowBar ? t.foreground : ink).opacity(nowBar ? 1 : n ? 0.5 : 0.16));
    }));
  }

  // A space's favicon, while the config allows them, it's on this computer and nobody else is watching: a logo names its project.
  iconOf(w, g) {
    return this.view.icons && !this.masks && !w.machine && g?.top ? (this.icons[g.top]?.file ?? null) : null;
  }

  // A space as a screen reader says it: "alpha, needs you, current space, on studio".
  spoken(w) {
    const down = this.view.down.has(w.machine);
    const on = this.machineOf(w.machine);
    const state = down ? `can't reach ${on}` : this.view.rings[w.id]?.word || (this.view.status[w.id] ? "state not known" : "no agents");
    return [this.nameOf(w), state, w.active && "current space", w.machine && !down && `on ${on}`].filter(Boolean).join(", ");
  }

  row({ w, i, g: git, tree }, bar, sidebar) {
    const on = w.active;
    const t = on ? this.inked(true) : bar; // the current row's words sit on its accent too
    const fromIndex = this.pressed === null ? -1 : spaces().findIndex(s => s.id === this.pressed);
    const colors = shared("space.colors") ?? {};
    const g = this.masks ? null : git; // its repo and branch are names too
    const name = this.nameOf(w);
    const fill = tileFill(colors[w.id], t);
    const gap = spacing(sidebar);
    const fit = rowFit({ width: sidebar, name, git: g, tree: Boolean(tree) });
    const tail = Boolean(fit.where) || fit.counts.length > 0;
    const ring = this.view.rings[w.id] ?? ringFor(null, t, this.view.tones);
    const spark = this.view.sparks[w.id] ?? null;
    const quiet = Boolean(spark?.quiet);
    const line = Boolean(spark) && sparkFits({ width: sidebar, name, git: g, tree: Boolean(tree) });
    // A quiet space dims only while nothing in it is asking, done or working.
    const dim = ring.dim || (quiet && !ring.ring);
    const ink = dim ? quietInk(t) : t.foreground;
    return spokenButton(v_flex(), this.spoken(w))
      .relative()
      .id(`space-${w.id}`)
      .px(gap.row)
      .h(line ? SPARK_ROW : rowHeight({ tree }))
      .flex_none()
      .justify_center()
      .rounded(8)
      .when(on, (el) => this.current(el, t, 8))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      // Dragged: a dashed outline. A fade would take its words under 4.5:1.
      .when(this.pressed === w.id && this.over !== w.id, (el) => el.child(div().id("space-dragged").absolute().inset_0().rounded(8).border_1().border_dashed().border_color(t.foreground)))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(fromIndex < i, line => line.bottom(0))
          .when(fromIndex > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        const source = spaces().find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.pressed !== null && this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        }
        cx.notify();
      })
      // A click, not the button coming up: a screen reader's press is a click too.
      .on_click(() => run("space.select", { id: w.id }))
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .gap(gap.gap)
          .items_center()
          .when(Boolean(tree), el => el.pl(gap.indent).child(this.stateFrame(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim), 13, ring, t, dim, `state-${w.id}`)))
          .when(!tree, el => el.child(this.stateFrame(this.face(this.letterOf(w), fill, this.iconOf(w, g), t, dim), AVATAR, ring, t, false, `state-${w.id}`)))
          .child(v_flex().flex_1().min_w(0).gap(3)
            .child(h_flex().min_w(0).gap(gap.gap).items_center()
              // The name keeps its whole width while a tail is shown (rowFit checked it fits); alone, it truncates.
              .child(div().flex_initial().min_w(0).truncate().text_color(ink).child(name))
              .when(tail, el => el.child(this.gitTail(fit, t))))
            .when(line, el => el.child(quiet
              ? div().text_size(10).text_color(quietInk(t)).child("quiet today")
              : this.spark(w.id, spark.bars, t)))),
      );
  }

  // A rail cell: the space's avatar in its state, as its full row shows it, the name and state on hover.
  compact({ w, g }, t) {
    const cell = railFor({ name: this.nameOf(w), status: w.id in this.view.status ? this.view.status[w.id] : w.status, color: (shared("space.colors") ?? {})[w.id], active: w.active }, t, this.view.tones);
    const quiet = Boolean(this.view.sparks[w.id]?.quiet);
    const dim = cell.ring.dim || (quiet && !cell.ring.ring);
    return railCell(spokenButton(h_flex(), this.spoken(w))
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(30)
      .rounded(6)
      .items_center()
      .justify_center()
      .tooltip(cell.label)
      .when(cell.active, (el) => this.current(el, t, 6))
      .when(!cell.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => run("space.select", { id: w.id }))
      .child(this.stateFrame(this.face(this.letterOf(w), cell.fill, this.iconOf(w, g), t, dim), AVATAR, cell.ring, t, false)));
  }

  // What every row reads this render: each space's state and ring, its activity line, the line's scale.
  prepare(t, sp) {
    const now = Date.now();
    const tones = { orange: ORANGE, blue: BLUE, ink: INK };
    const by = {};
    const down = new Set((Array.isArray(shared("kit.machinesDown")) ? shared("kit.machinesDown") : []).map((d) => d?.machine));
    // One that stopped without finishing waits on you, though Herdr calls it done (docs/addons.md).
    const stopped = new Set((shared("herdr-kit")?.agents ?? []).filter((a) => a.stopped && !a.snoozed).map((a) => a.address));
    for (const a of agents()) (by[a.space] ??= []).push(stopped.has(a.address) && a.status !== "working" ? "blocked" : a.status);
    const ps = this.turns ? panes() : [];
    const view = { now, tones, down, status: {}, rings: {}, sparks: {}, max: 1, icons: shared("kit.favicons") === true };
    const hour = new Date(now).setMinutes(0, 0, 0); // the local hour's start: half-hour zones too
    if (this.memo?.turns !== this.turns || this.memo.hour !== hour) this.memo = { turns: this.turns, hour, lines: new Map() };
    const memo = this.memo;
    for (const s of sp) {
      const status = s.machine && down.has(s.machine) ? null : mostUrgent([s.status, ...(by[s.id] ?? [])]); // what it was last known to do isn't what it does
      view.status[s.id] = status;
      view.rings[s.id] = ringFor(status, t, tones);
      if (!this.turns || s.machine) continue;
      const g = this.git[where(s, ps)];
      const slugs = new Set([place(s, ps), g?.top].filter(Boolean).map(slugOf));
      // Kept until the turns or the hour change: a render walks no turn lists.
      const key = [...slugs].sort().join("\n");
      let spark = memo.lines.get(key);
      if (!spark) {
        const times = [...slugs].flatMap((k) => this.turns[k] ?? []);
        spark = { bars: hourBars(times, now), quiet: turnsToday(times, now) === 0 };
        memo.lines.set(key, spark);
      }
      view.sparks[s.id] = spark;
      view.max = Math.max(view.max, ...spark.bars);
    }
    this.view = view;
  }

  render() {
    const plain = theme();
    useTheme(plain, shared("kit.scene"), shared("kit.tones"));
    // Words that read on the sidebar's glass (bars.js), and on the current row's accent over it.
    const tint = tintOf(layout(), "sidebar");
    this.inked = (current) => barTheme(plain, tint, { current, needs: ORANGE });
    const t = this.inked(false);
    const sidebar = width();
    if (this.part === "top") return topRow(t, sidebar);
    if (this.part === "foot") return footRow(t, sidebar, shared("kit.share") === true);
    const collapsed = isRail(sidebar);
    const onSheet = this.part === "spaces";
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const sp = spaces();
    this.masks = shared("kit.share") === true ? spaceMasks(shared("herdr-kit"), sp) : null; // set while sharing alone
    const ids = new Set(sp.map(p => p.id));
    const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = c => Object.values(kept).filter(v => v === c).length;
      kept[p.id] = palette.reduce((best, c) => uses(c) < uses(best) ? c : best);
      changed = true;
    }
    if (changed && !checking()) setShared("space.colors", kept);
    this.prepare(plain, sp);
    const list = this.grouped(t, collapsed, sidebar);
    // Bring the active space into view when it, or its place in the list, changes; a row already in view stays put.
    const active = sp.find(p => p.active)?.id;
    if (active !== this.revealed || this.activeAt !== this.revealedAt) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      if (this.activeAt >= 0) this.scroll.scroll_to_item(this.activeAt);
    }
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      // The glass's top edge, in the scene's accent (dress.js tints the glass itself, from the scene's panel colour).
      // On the newer layout the top row is over it, with no edge between them.
      .when(!onSheet, el => el.child(div().h(1).flex_none().bg(t.accent).opacity(0.45)))
      .children(onSheet ? overList(t, sidebar) : [])
      .child(h_flex().h(31).pl(16).pr(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .when(collapsed, el => el.pl(0).pr(0).justify_center())
        .when(!collapsed, el => el.child("Spaces"))
        .child(spokenButton(div().id("space-new"), "New space").size(26).flex_none().flex().items_center().justify_center().rounded(6).hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click(() => run("space.new")).child(svg("mods/workspace-chrome/plus.svg").size(14))))
      .child(v_flex().flex_1().min_h(0).px(collapsed ? 0 : spacing(sidebar).list).pb(14).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        // A block above (another mod's) growing, or the window resizing, shrinks this list and can push the active space out.
        .on_size_change((_size, cx) => { if (this.activeAt >= 0) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); } })
        .on_mouse_up("left", (_e, cx) => { this.pressed = null; cx.notify(); })
        .children(list))
      .children(onSheet ? underList(t, sidebar) : []);
  }
}
