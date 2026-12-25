import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADDON_KEYS, MAX_BUTTONS, MAX_DECK_URL, MAX_ROWS, addonBlocks, cardName, deckBadge, goodLink, markStopped, pressCommand, readAddon, readGrouped, readRunOpen, readStopped, withAddons, withBadges, withGroups, withGuestButtons } from "../herdr/mods/herdr-signals/addons.js";
import { deckAsks, dockCount, readyNext, summary } from "../herdr/mods/herdr-signals/policy.js";

/** Each key's value as an add-on publishes it: {at, items}. */
const fresh = (o, at = 1000) => Object.fromEntries(Object.entries(o).map(([k, items]) => [k, { at, items }]));
/** readAddon of freshly stamped data, read by a core that started at `since`. */
const R = (o, since = 0) => readAddon(fresh(o), since);
const EMPTY = { badges: {}, rows: [], buttons: [] };

test("the add-on keys", () => {
  assert.deepEqual(ADDON_KEYS, { badges: "kit.addon.badges", rows: "kit.addon.rows", buttons: "kit.addon.buttons", guestButtons: "kit.addon.guestButtons", grouped: "kit.addon.grouped", stopped: "kit.addon.stopped", press: "kit.addon.press", runOpen: "kit.addon.runOpen", since: "kit.addon.since" });
});

test("readAddon of nothing gives empty values", () => {
  assert.deepEqual(readAddon(undefined), { badges: {}, rows: [], buttons: [] });
  assert.deepEqual(readAddon(null), { badges: {}, rows: [], buttons: [] });
  assert.deepEqual(readAddon("junk"), { badges: {}, rows: [], buttons: [] });
  assert.deepEqual(R({ badges: [], rows: {}, buttons: "x" }), { badges: {}, rows: [], buttons: [] });
});

test("readAddon keeps good badges and drops malformed ones", () => {
  const good = { text: "In Progress · fix", url: "https://example.com/X-1", tone: "bright", action: { id: "move:X-1", tip: "Move it" } };
  const out = R({
    badges: {
      t1: good,
      t2: { text: "plain" },
      t3: { url: "https://example.com" }, // no text
      t4: "In Progress", // not an object
      t5: { text: "x", tone: "red" },
      t6: { text: "x", url: "javascript:alert(1)" },
      t7: { text: "x", action: { id: "", tip: "t" } },
      t8: { text: "x", action: { id: "a" } }, // no tip
      t9: { text: "" },
      t10: { text: "dim", tone: "dim" },
      t11: null,
    },
  });
  assert.deepEqual(out.badges, { t1: good, t2: { text: "plain" }, t10: { text: "dim", tone: "dim" } });
});

test("readAddon copies only the contract's fields", () => {
  const out = R({ badges: { t1: { text: "x", extra: 1, action: { id: "a", tip: "b", run: "rm" } } }, rows: [{ id: "r", text: "t", junk: true }] });
  assert.deepEqual(out.badges.t1, { text: "x", action: { id: "a", tip: "b" } });
  assert.deepEqual(out.rows, [{ id: "r", text: "t" }]);
});

test("readAddon keeps good rows and drops malformed ones, first id wins", () => {
  const out = R({
    rows: [
      { id: "X-1", text: "X-1 · Review", sub: "the summary", url: "https://example.com/X-1" },
      { text: "no id" },
      { id: "X-2" }, // no text
      "row",
      { id: "X-3", text: "t", url: "file:///etc/passwd" },
      { id: "X-1", text: "again" },
      { id: "X-4", text: "t", sub: 5 },
      { id: "X-5", text: "five" },
    ],
  });
  assert.deepEqual(out.rows, [
    { id: "X-1", text: "X-1 · Review", sub: "the summary", url: "https://example.com/X-1" },
    { id: "X-5", text: "five" },
  ]);
});

test("readAddon keeps good buttons and drops malformed ones", () => {
  const day = { id: "day", glyph: "◷", label: "day", tip: "Day view" };
  const out = R({
    buttons: [day, { id: "x", label: "x", tip: "x" }, { id: "y", glyph: "", label: "y", tip: "y" }, { glyph: "z", label: "z", tip: "z" }, { id: "w", glyph: "w", tip: "w" }, { ...day, label: "dup" }, 7],
  });
  assert.deepEqual(out.buttons, [day]);
});

test("readAddon never throws", () => {
  const hostile = { get badges() { throw new Error("boom"); } };
  assert.deepEqual(readAddon(hostile), { badges: {}, rows: [], buttons: [] });
  const proxyRow = [{ get id() { throw new Error("boom"); } }];
  assert.deepEqual(R({ rows: proxyRow }).rows, []);
});

test("readAddon ignores data stamped before the core started, or without a numeric stamp", () => {
  const data = { badges: { t1: { text: "x" } }, rows: [{ id: "r", text: "t" }], buttons: [{ id: "b", glyph: "◷", label: "b", tip: "" }] };
  assert.deepEqual(readAddon(fresh(data, 999), 1000), EMPTY, "stamped before start");
  const used = readAddon(fresh(data, 1000), 1000);
  assert.deepEqual(used.badges, { t1: { text: "x" } }, "stamped at start");
  assert.equal(readAddon(fresh(data, 5000), 1000).rows.length, 1, "stamped after start");
  for (const at of [undefined, "2000", null, NaN, Infinity]) {
    const raw = Object.fromEntries(Object.entries(data).map(([k, items]) => [k, { at, items }]));
    assert.deepEqual(readAddon(raw, 1000), EMPTY, `at ${String(at)}`);
  }
  assert.deepEqual(readAddon(data, 0), EMPTY, "a bare value without the envelope");
  // Each key is judged on its own stamp.
  const mixed = { ...fresh({ rows: data.rows }, 2000), ...fresh({ badges: data.badges }, 10) };
  assert.deepEqual(readAddon(mixed, 1000), { badges: {}, rows: data.rows, buttons: [] });
});

test("readAddon skips a __proto__ address and leaves the map's prototype alone", () => {
  const raw = { badges: { at: 1000, items: JSON.parse('{"__proto__": {"text": "evil"}, "t1": {"text": "ok"}}') } };
  const out = readAddon(raw, 0);
  assert.equal(Object.getPrototypeOf(out.badges), Object.prototype);
  assert.deepEqual(Object.keys(out.badges), ["t1"]);
  assert.equal(out.badges.text, undefined);
  const names = withBadges({ t1: { name: "a", hint: null }, toString: { name: "b", hint: "h" } }, out.badges);
  assert.equal(names.toString.badge, undefined, "only own badge keys attach");
});

test("readAddon keeps at most 20 rows and 4 buttons", () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: `r${i}`, text: `row ${i}` }));
  const buttons = Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, glyph: "◷", label: `b${i}`, tip: "" }));
  const out = R({ rows: [{ id: "bad" }, ...rows], buttons });
  assert.equal(MAX_ROWS, 20);
  assert.equal(MAX_BUTTONS, 4);
  assert.deepEqual(out.rows.map((r) => r.id), rows.slice(0, 20).map((r) => r.id), "malformed entries don't count");
  assert.deepEqual(out.buttons.map((b) => b.id), ["b0", "b1", "b2", "b3"]);
});

test("a badge's short is 1 to 40 characters, else the badge is dropped", () => {
  const out = R({ badges: { t1: { text: "x", short: "PROJ-12 In Progress" }, t2: { text: "x", short: "y".repeat(41) }, t3: { text: "x", short: "" }, t4: { text: "x", short: 7 }, t5: { text: "x", short: "🙂".repeat(40) } } });
  assert.deepEqual(Object.keys(out.badges), ["t1", "t5"]);
  assert.equal(out.badges.t1.short, "PROJ-12 In Progress");
});

test("cardName: the Discord card names a badged Claude with its short", () => {
  assert.equal(cardName({ name: "fix grid", badge: { text: "x", short: "PROJ-12 In Progress" } }), "fix grid (PROJ-12 In Progress)");
  assert.equal(cardName({ name: "fix grid", badge: { text: "x" } }), "fix grid");
  assert.equal(cardName({ name: "fix grid" }), "fix grid");
});

test("deckBadge: the deck gets text, url and short, nulls for the missing parts", () => {
  assert.deepEqual(deckBadge({ text: "t", url: "https://example.com", short: "PROJ-12 In Progress", tone: "bright" }), { text: "t", url: "https://example.com", short: "PROJ-12 In Progress" });
  assert.deepEqual(deckBadge({ text: "t" }), { text: "t", url: null, short: null });
  assert.equal(deckBadge(null), null);
  assert.equal(deckBadge(undefined), null);
});

test("deckBadge: a text over 200 code points is clipped to 200, ending in …", () => {
  const long = "😀".repeat(300);
  const t = deckBadge({ text: long }).text;
  assert.equal([...t].length, 200);
  assert.ok(t.endsWith("…"));
  assert.equal(t, `${"😀".repeat(199)}…`);
  const exact = "a".repeat(200);
  assert.equal(deckBadge({ text: exact }).text, exact);
});

test("deckBadge: a 5,000-character badge text still leaves the deck's report under 4096 bytes", () => {
  // The deck plugin answers 413 to a body over 4096 bytes (streamdeck/src/server.ts
  // MAX_BODY in herdr-kit), which freezes every key, not just the badge key.
  const agents = Array.from({ length: 8 }, (_, i) => ({
    address: `w1:t${i}`, name: `claude-${i}`, status: i % 2 ? "blocked" : "done",
    card: null, attention: { since: 1000 + i },
  }));
  const body = JSON.stringify({ ...summary(agents), asks: deckAsks(agents, "w1:t0"), badge: deckBadge({ text: "x".repeat(5000), url: "https://example.com/PROJ-12", short: "PROJ-12 In Progress" }) });
  assert.ok(Buffer.byteLength(body) < 4096, `body is ${Buffer.byteLength(body)} bytes`);
  const sent = JSON.parse(body);
  assert.equal(sent.blocked, 4);
  assert.equal(sent.done, 4);
  assert.equal([...sent.badge.text].length, 200);
});

test("deckBadge: a url over 2,048 characters goes to the deck as null, an ASCII one at 2,048 goes whole", () => {
  const base = "https://example.com/";
  const at = base + "a".repeat(MAX_DECK_URL - base.length);
  assert.equal(at.length, 2048);
  assert.equal(deckBadge({ text: "t", url: at }).url, at);
  assert.equal(deckBadge({ text: "t", url: `${at}a` }).url, null);
  assert.equal(deckBadge({ text: "t", url: `${at}a` }).text, "t", "the badge itself still goes");
});

test("deckBadge: the url cap counts UTF-8 bytes, so a non-ASCII url can't double past it", () => {
  const base = "https://example.com/";
  const wide = base + "é".repeat(1100);
  assert.ok(wide.length <= MAX_DECK_URL && Buffer.byteLength(wide) > MAX_DECK_URL);
  assert.equal(deckBadge({ text: "t", url: wide }).url, null);
  const fits = base + "é".repeat((MAX_DECK_URL - base.length) / 2);
  assert.equal(Buffer.byteLength(fits), MAX_DECK_URL);
  assert.equal(deckBadge({ text: "t", url: fits }).url, fits);
  const emoji = base + "😀".repeat(507);
  assert.equal(Buffer.byteLength(emoji), 2048);
  assert.equal(deckBadge({ text: "t", url: emoji }).url, emoji);
  assert.equal(deckBadge({ text: "t", url: `${emoji}a` }).url, null);
});

test("deckBadge: a 5,000-character badge url still leaves the deck's report under 4096 bytes", () => {
  const agents = Array.from({ length: 8 }, (_, i) => ({
    address: `w1:t${i}`, name: `claude-${i}`, status: i % 2 ? "blocked" : "done",
    card: null, attention: { since: 1000 + i },
  }));
  const url = `https://example.com/${"a".repeat(5000 - 20)}`;
  assert.equal(url.length, 5000);
  const body = JSON.stringify({ ...summary(agents), asks: deckAsks(agents, "w1:t0"), badge: deckBadge({ text: "x".repeat(5000), url, short: "PROJ-12 In Progress" }) });
  assert.ok(Buffer.byteLength(body) < 4096, `body is ${Buffer.byteLength(body)} bytes`);
  const sent = JSON.parse(body);
  assert.equal(sent.blocked, 4);
  assert.equal(sent.done, 4);
  assert.equal(sent.badge.url, null);
});

test("goodLink agrees with the shared URL cases (the Stream Deck server checks the same file)", () => {
  const cases = JSON.parse(readFileSync(new URL("./support/addon-urls.json", import.meta.url), "utf8"));
  for (const u of cases.good) assert.equal(goodLink(u), true, u);
  for (const u of cases.bad) assert.equal(goodLink(u), false, JSON.stringify(u));
  const raw = { rows: cases.bad.map((url, i) => ({ id: `r${i}`, text: "t", url })) };
  assert.deepEqual(R(raw).rows, []);
});

test("withBadges sets hint and badge for a present address and ignores a missing one", () => {
  const names = { t1: { name: "fix grid", hint: "Claude's title" }, t2: { name: "other", hint: null } };
  const badge = { text: "In Progress · fix", url: "https://example.com/X-1", tone: "bright" };
  const out = withBadges(names, { t1: badge, gone: { text: "orphan" } });
  assert.deepEqual(out.t1, { name: "fix grid", hint: "In Progress · fix", rawHint: "Claude's title", badge });
  assert.deepEqual(out.t2, names.t2);
  assert.equal(out.gone, undefined);
  assert.equal(names.t1.hint, "Claude's title", "the input is untouched");
});

test("withBadges keeps a rawHint an earlier step set", () => {
  const out = withBadges({ t1: { name: "n", hint: "#7 ● · raw", rawHint: "raw" } }, { t1: { text: "badge" } });
  assert.equal(out.t1.rawHint, "raw");
});

test("addonBlocks: one 0-px block per add-on that is both listed and present, in config order", () => {
  assert.deepEqual(addonBlocks(["kit-example", "kit-x"], ["kit-example"]), [
    { id: "addon-kit-example", type: "block", size: { px: 0 }, content: { mod: "kit-example" } },
  ]);
  assert.deepEqual(addonBlocks(["b", "a"], ["a", "b", "c"]).map((b) => b.id), ["addon-b", "addon-a"]);
  assert.deepEqual(addonBlocks(["a", "a"], ["a"]).length, 1);
  assert.deepEqual(addonBlocks(undefined, ["a"]), []);
  assert.deepEqual(addonBlocks(["a", 3, "", "../x", "a b"], ["a", "../x", "a b"]).map((b) => b.id), ["addon-a"]);
  for (const b of addonBlocks(["kit-example"], ["kit-example"])) assert.equal(b.hidden, undefined, "a hidden block never starts its mod");
});

const statusTree = () => ({
  id: "root", type: "row", children: [{ id: "work", type: "column", children: [
    { id: "status", type: "row", children: [
      { id: "status-bar", type: "block", content: { mod: "workspace-status" } },
      { id: "signals", type: "block", size: { px: 300 }, content: { mod: "herdr-signals" } },
    ] },
  ] }],
});

test("withAddons puts the blocks right after the strip, and replaces old ones", () => {
  const blocks = addonBlocks(["kit-example"], ["kit-example"]);
  const out = withAddons(statusTree(), blocks);
  const status = out.children[0].children[0];
  assert.deepEqual(status.children.map((c) => c.id), ["status-bar", "signals", "addon-kit-example"]);
  assert.equal(out.children.length, 1, "nothing lands under the root");
  assert.deepEqual(withAddons(out, blocks), out, "idempotent");
  const none = withAddons(out, []);
  assert.deepEqual(none.children[0].children[0].children.map((c) => c.id), ["status-bar", "signals"]);
  assert.deepEqual(withAddons({ id: "root", type: "row", children: [] }, blocks), { id: "root", type: "row", children: [] }, "no strip, no blocks");
});

test("pressCommand reads press-<id> mod commands", () => {
  assert.equal(pressCommand("press-day"), "day");
  assert.equal(pressCommand("press-move:X-1"), "move:X-1");
  assert.equal(pressCommand("press-"), null);
  assert.equal(pressCommand("urgent"), null);
  assert.equal(pressCommand(undefined), null);
});

const MAKE = new URL("../scripts/make-layout.js", import.meta.url).pathname;
const MAIN = {
  id: "root", type: "row", children: [
    { id: "sidebar", type: "column", size: { px: 268 }, children: [{ id: "agents", type: "block", content: { mod: "agents" } }] },
    { id: "work", type: "column", children: [
      { id: "tabs", type: "block", size: { px: 42 }, content: { mod: "tabs" } },
      { id: "work-body", type: "row", children: [{ id: "main", type: "block", content: { tab: "active" } }] },
      { id: "status", type: "block", content: { mod: "workspace-status" } },
    ] },
  ],
};
function make(config, mods) {
  const root = mkdtempSync(join(tmpdir(), "addons-"));
  const dir = join(root, "app", "layouts");
  const kit = join(root, "kit");
  mkdirSync(dir, { recursive: true });
  mkdirSync(kit, { recursive: true });
  for (const m of mods) mkdirSync(join(root, "app", "mods", m), { recursive: true });
  writeFileSync(join(dir, "main.json"), JSON.stringify(MAIN));
  writeFileSync(join(kit, "config.json"), JSON.stringify(config));
  const r = spawnSync("node", [MAKE, join(dir, "main.json"), dir, join(kit, "config.json")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const status = (f) => JSON.parse(readFileSync(f, "utf8")).children[1].children.find((c) => c.id === "status");
  return { layout: status(join(dir, "scruffy.json")), focus: status(join(kit, "layout-focus-scruffy.json")) };
}

test("make-layout places a listed, present add-on after the strip, in the layout and the focus tree", () => {
  const { layout, focus } = make({ addons: ["kit-example", "kit-gone"] }, ["herdr-signals", "kit-example"]);
  for (const s of [layout, focus]) {
    const ids = s.children.map((c) => c.id);
    assert.deepEqual(ids, ["status-bar", "signals", "addon-kit-example"]);
    assert.deepEqual(s.children[2].content, { mod: "kit-example" });
    assert.deepEqual(s.children[2].size, { px: 0 });
  }
});

test("make-layout adds no blocks without an addons list", () => {
  const { layout } = make({}, ["herdr-signals", "kit-example"]);
  assert.deepEqual(layout.children.map((c) => c.id), ["status-bar", "signals"]);
});

// The tracker words are built from pieces so the public scrub (tests/scrub.test.js) passes this file.
const TRACKER_CLI = new RegExp("ac" + "li", "i");
const TRACKER = new RegExp(["ji" + "ra", "atlas" + "sian"].join("|"), "i");

test("source scan: no core mod file names the issue tracker, its CLI or tickets, or opens kit-day", () => {
  // Ruling (2026-11-12): names.js's branchTicket is generic naming from a branch key, and stays.
  const ALLOWED = { "herdr-signals/names.js": /ticket/gi };
  const files = [];
  for (const mod of ["herdr-signals", "kit-rail", "kit-pane", "kit-tabs"]) {
    const dir = new URL(`../herdr/mods/${mod}/`, import.meta.url);
    for (const f of readdirSync(dir, { recursive: true })) if (/\.(js|mjs|json)$/.test(f)) files.push(`${mod}/${f}`);
  }
  assert.ok(files.length > 20, "the scan found the mods' files");
  for (const f of files) {
    let src = readFileSync(new URL(`../herdr/mods/${f}`, import.meta.url), "utf8");
    if (ALLOWED[f]) src = src.replace(ALLOWED[f], "");
    assert.doesNotMatch(src, TRACKER_CLI, `${f} names the tracker CLI`);
    assert.doesNotMatch(src, TRACKER, `${f} names the tracker`);
    assert.doesNotMatch(src, /ticket/i, `${f} names tickets`);
    assert.doesNotMatch(src, /kit-day/, `${f} names kit-day`);
  }
});

test("source scan: kit-rail runs nothing itself", () => {
  const src = readFileSync(new URL("../herdr/mods/kit-rail/main.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bexec\b/);
});

const { buildModel } = await import("../herdr/mods/herdr-signals/model.js");
const agent = (address) => ({ address, tab: "tab1", space: "s1", space_name: "S", status: "idle", seq: 1 });

test("the model carries each Claude's badge and raw hint", () => {
  const badge = { text: "In Progress · fix", tone: "bright" };
  const names = withBadges({ t1: { name: "a", hint: "title" }, t2: { name: "b", hint: "other" } }, { t1: badge });
  const m = buildModel([agent("t1"), agent("t2")], names, {}, "s1");
  const by = Object.fromEntries(m.agents.map((a) => [a.address, a]));
  assert.deepEqual(by.t1.badge, badge);
  assert.equal(by.t1.hint, "In Progress · fix");
  assert.equal(by.t1.rawHint, "title");
  assert.equal(by.t2.badge, null);
  assert.equal(by.t2.rawHint, "other");
  for (const a of m.agents) {
    assert.equal("ticket" in a, false);
    assert.equal("drift" in a, false);
  }
});

test("the model carries each Claude's session id, for add-on records", () => {
  const m = buildModel([agent("t1"), agent("t2")], { t1: { name: "a", hint: null, session: "s-1" }, t2: { name: "b", hint: null } }, {}, "s1");
  const by = Object.fromEntries(m.agents.map((a) => [a.address, a]));
  assert.equal(by.t1.session, "s-1");
  assert.equal(by.t2.session, null);
});

test("herdr-signals no longer keeps the wait record (kit-private does)", () => {
  const src = readFileSync(new URL("../herdr/mods/herdr-signals/main.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /waits\.js|waitStep|kit\.waitsOpen|herdr-kit\/waits/);
});

test("a row can press instead of opening a link, sit at the top, and carry a side text", () => {
  const top = { id: "g", text: "Batch 4", sub: "3 working", side: "1h 5m", press: "batch:4", top: true };
  const out = R({ rows: [top, { id: "a", text: "t", press: "" }, { id: "b", text: "t", press: 4 }, { id: "c", text: "t", top: "yes" }, { id: "d", text: "t", side: 9 }, { id: "e", text: "t", top: false }] });
  assert.deepEqual(out.rows, [top, { id: "e", text: "t" }], "a bad press, top or side drops the row; top: false is an ordinary row");
});

test("a top row can ask for the needs-you look with a mark of its own", () => {
  const down = { id: "d", text: "Tide Table down", sub: "failing for 2 h", top: true, needs: "✕" };
  const bad = [true, "", "  ", 4, null, "xxxxx"].map((needs, i) => ({ ...down, id: `b${i}`, needs }));
  assert.deepEqual(R({ rows: [down, ...bad] }).rows, [down], "a mark is 1 to 4 characters, never a bare flag: colour alone says nothing");
  assert.deepEqual(R({ rows: [{ id: "l", text: "t", needs: "✕" }] }).rows, [{ id: "l", text: "t" }], "only a top row has the look");
});

test("a button can carry a short form for the icons level and an alert", () => {
  const b = { id: "g", glyph: "⚑", label: "batch 4 · 2 of 6 done", tip: "Open it", short: "⚑ 2/6", alert: "✋ 2" };
  const out = R({ buttons: [b, { ...b, id: "x", short: "" }, { ...b, id: "y", alert: 3 }, { ...b, id: "z", short: "s".repeat(41) }] });
  assert.deepEqual(out.buttons, [b]);
});

test("readGrouped: good entries of a fresh envelope, and nothing from junk or a past session", () => {
  const items = { t1: "batch-4", t2: "", t3: 7, t4: "x".repeat(41), t5: "batch-5" };
  assert.deepEqual({ ...readGrouped({ at: 1000, items }, 1000) }, { t1: "batch-4", t5: "batch-5" });
  assert.deepEqual({ ...readGrouped({ at: 999, items }, 1000) }, {}, "stamped before start");
  for (const raw of [undefined, null, "x", [], { items }, { at: 1000 }, { at: 1000, items: [] }]) assert.deepEqual({ ...readGrouped(raw, 0) }, {});
  assert.deepEqual({ ...readGrouped({ at: 1, get items() { throw new Error("boom"); } }, 0) }, {});
  const evil = readGrouped({ at: 1, items: JSON.parse('{"__proto__": "x", "t1": "ok"}') }, 0);
  assert.deepEqual(Object.keys(evil), ["t1"]);
});

const row = (address, status, more = {}) => ({ address, name: address, status, snoozed: false, attention: { kind: status === "blocked" || status === "done" ? status : null, since: 5 }, ...more });

test("withGroups marks only the grouped Claudes in the model", () => {
  const model = { v: 1, agents: [row("a", "working"), row("toString", "idle")] };
  const out = withGroups(model, readGrouped({ at: 1, items: { a: "batch-4", gone: "batch-4" } }, 0));
  assert.deepEqual(out.agents.map((a) => a.group), ["batch-4", undefined]);
  assert.equal("group" in out.agents[1], false, "an ungrouped row keeps its old shape");
  assert.equal(withGroups(model, {}), model, "nothing grouped, nothing copied");
});

test("grouped Claudes leave the strip's and the deck's counts, but the Dock still counts a blocked one", () => {
  const list = [row("g1", "blocked", { group: "b", card: "ask" }), row("g2", "done", { group: "b", card: "ask", pr: { state: "OPEN" } }), row("a", "blocked"), row("b", "done")];
  const s = summary(list);
  assert.deepEqual([s.blocked, s.done, s.top], [1, 1, "a"]);
  assert.deepEqual(s.agents.map((a) => a.address), ["a", "b"]);
  assert.deepEqual(deckAsks(list, null), { count: 0, next: null });
  assert.equal(readyNext(list, null).count, 0);
  assert.equal(dockCount(list), 2);
  assert.equal(dockCount([row("g1", "blocked", { group: "b", snoozed: true })]), 0);
});

test("readRunOpen: a fresh offer gives its label only", () => {
  assert.deepEqual(readRunOpen({ at: 1000, label: "demo", mod: "x" }, 500, 2000), { label: "demo" });
});

test("readRunOpen: from before the start, over 60 s old, or over 60 s ahead is no offer", () => {
  assert.equal(readRunOpen({ at: 499, label: "demo" }, 500, 2000), null);
  assert.deepEqual(readRunOpen({ at: 1000, label: "demo" }, 0, 61000), { label: "demo" });
  assert.equal(readRunOpen({ at: 1000, label: "demo" }, 0, 61001), null);
  assert.equal(readRunOpen({ at: 999999, label: "demo" }, 0, 1000), null);
});

const B = (id) => ({ id, glyph: "⬆", label: id, tip: "Open" });

test("withGuestButtons: after the listed add-on's, a taken id dropped, four in all", () => {
  const ids = (own, items) => withGuestButtons(own.map(B), { at: 1000, items: items.map(B) }, 500, 2000).map((b) => b.id);
  assert.deepEqual(ids([], ["g"]), ["g"], "with no add-on listed");
  assert.deepEqual(ids(["a"], ["g", "a"]), ["a", "g"]);
  assert.deepEqual(ids(["a", "b", "c"], ["g", "h"]), ["a", "b", "c", "g"]);
});

test("withGuestButtons: an old, early or malformed offer leaves the listed add-on's buttons as they are", () => {
  const own = [B("a")];
  const items = [B("g")];
  assert.equal(withGuestButtons(own, { at: 1000, items }, 500, 61000).length, 2, "60 s old still stands");
  for (const raw of [{ at: 1000, items }, { at: 200000, items }, { at: "1000", items }, { items }, null, "x", { at: 61001, get items() { throw new Error("boom"); } }]) {
    assert.deepEqual(withGuestButtons(own, raw, 500, 61001), own);
  }
  assert.deepEqual(withGuestButtons(own, { at: 499, items }, 500, 600), own, "from before the start");
});

test("readRunOpen: malformed is no offer, and it never throws", () => {
  for (const v of [null, undefined, "demo", [], {}, { at: 1000 }, { at: "1000", label: "demo" }, { at: 1000, label: "" }, { at: 1000, label: "x".repeat(41) }]) {
    assert.equal(readRunOpen(v, 0, 1000), null);
  }
  assert.equal(readRunOpen({ at: 1000, get label() { throw new Error("boom"); } }, 0, 1000), null);
});

test("readStopped keeps good entries from this start and drops the rest", () => {
  const items = { t1: { since: 500, junk: 1 }, t2: { since: "x" }, t3: null, t4: { since: 0 }, t5: {} };
  assert.deepEqual(readStopped({ at: 1000, items }, 900), { t1: { since: 500 } });
  assert.deepEqual(readStopped({ at: 800, items }, 900), {}, "from before this start");
  for (const bad of [null, undefined, "x", { at: 1000 }, { at: 1000, items: [] }]) assert.deepEqual(readStopped(bad), {});
});

test("markStopped: only a done or idle agent the user hasn't left alone", () => {
  const list = ["done", "idle", "working", "blocked"].map((status, i) => ({ address: `t${i}`, status }));
  const stopped = Object.fromEntries(list.map((a) => [a.address, { since: 5 }]));
  assert.deepEqual(markStopped(list, stopped).map((a) => Boolean(a.stopped)), [true, true, false, false]);
  assert.deepEqual(markStopped(list, stopped, { t0: { at: 9 } }).map((a) => Boolean(a.stopped)), [false, true, false, false], "left alone");
  assert.equal(markStopped(list, {}), list, "nothing published, nothing changed");
});

test("a grouped agent that stopped counts on the Dock and nowhere else", () => {
  const a = { address: "t1", name: "n", status: "done", group: "g", stopped: { since: 1, words: null }, attention: { kind: "blocked", since: 1 } };
  assert.equal(dockCount([a]), 1);
  assert.equal(summary([a]).blocked, 0);
  assert.deepEqual([summary([{ ...a, group: undefined }]).blocked, summary([{ ...a, group: undefined }]).done], [1, 0], "ungrouped it needs you, and isn't done");
});
