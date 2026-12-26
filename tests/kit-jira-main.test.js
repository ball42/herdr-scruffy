// kit-jira's main.js under a stubbed Herdr: what it publishes and when, that
// it writes nothing unless `addons` lists it, a missing acli, and failures.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: KitJira } = await import("../herdr/mods/kit-jira/main.js");
const { readAddon } = await import("../herdr/mods/herdr-signals/addons.js");

const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

const CFG = "/home/test/.config/herdr-kit/config.json";
const SITE = "https://example.atlassian.net";
const SEARCH = JSON.stringify([{ key: "ACME-1645", fields: { summary: "Retry the upload", status: { name: "In Progress", statusCategory: { key: "indeterminate" } } } }]);
const MINE = JSON.stringify([{ key: "ACME-3", fields: { summary: "Third", status: { name: "Review", statusCategory: { key: "indeterminate" } } } }]);
const PR = { number: 1645, url: "https://github.com/o/r/pull/1645", state: "OPEN", draft: false, review: null, checks: "pass" };
const BASE = { addons: ["kit-jira"], acli: "/x/acli", jira_url: SITE };
const searches = () => host.execs.filter(([, a]) => a[2] === "search" && a[4].startsWith("key in"));
const mineCalls = () => host.execs.filter(([, a]) => a[2] === "search" && !a[4].startsWith("key in"));

function acliOk(cmd, args) {
  if (args[2] === "search") return { code: 0, stdout: args[4].startsWith("key in") ? SEARCH : MINE, stderr: "" };
  return { code: 0, stdout: "", stderr: "" };
}

async function start({ exec = async (c, a) => acliOk(c, a), cfg = BASE } = {}) {
  resetHost();
  host.exec = exec;
  if (cfg !== null) host.files[CFG] = typeof cfg === "string" ? cfg : JSON.stringify(cfg);
  host.shared["herdr-kit"] = { agents: [{ address: "t1", name: "ACME-1645 #1645", rawHint: "hint", pr: PR, session: "s1", status: "working" }] };
  const cx = fakeCx();
  const view = new KitJira();
  const started = host.now;
  view.init({}, cx);
  await cx.settle();
  return { cx, view, started };
}
const last = (key) => host.shared[key];
const read = (since) => readAddon({ badges: last("kit.addon.badges"), rows: last("kit.addon.rows") }, since);

async function quietly(fn) {
  const logs = [];
  const log = console.log;
  console.log = (m) => logs.push(String(m));
  try {
    await fn(logs);
  } finally {
    console.log = log;
  }
}

test("unlisted in addons, kit-jira writes no shared key and runs no acli", async () => {
  for (const cfg of [null, "{", { acli: "/x/acli", jira_url: SITE }, { addons: ["kit-other"], acli: "/x/acli" }]) {
    const { cx, view } = await start({ cfg });
    await cx.advance(10 * 60_000);
    view.render(cx);
    await cx.settle();
    assert.deepEqual(host.sets, [], JSON.stringify(cfg));
    assert.deepEqual(host.execs, [], JSON.stringify(cfg));
  }
});

test("listed: empty values first, then badges inside 5 s; my tickets stay off by default", async () => {
  const { cx, started } = await start();
  assert.deepEqual(host.sets.map(([k]) => k).sort(), ["kit.addon.badges", "kit.addon.rows", "kit.jira"]);
  assert.deepEqual(last("kit.addon.badges"), { at: started, items: {} });
  assert.deepEqual(last("kit.addon.rows"), { at: started, items: [] });
  await cx.advance(2000);
  await cx.advance(2000);
  const got = read(started);
  assert.deepEqual(got.badges.t1, {
    text: "In Progress · #1645 ● · Retry the upload", short: "ACME-1645 In Progress", url: `${SITE}/browse/ACME-1645`, tone: "bright",
  });
  assert.deepEqual(got.rows, []);
  assert.ok(last("kit.addon.badges").at - started <= 5000);
  assert.equal(mineCalls().length, 0, "no my-tickets search unless jira_mine is on");
  assert.ok(!host.sets.some(([k]) => k === "kit.addon.buttons" || k === "kit.addon.press"), "never buttons or presses");
});

test("jira_mine on: the config's JQL, as rows for tickets no Claude is on", async () => {
  const { cx, started } = await start({ cfg: { ...BASE, jira_mine: true, jira_mine_jql: "assignee = currentUser() AND project = ACME" } });
  await cx.advance(4000);
  assert.equal(mineCalls()[0][1][4], "assignee = currentUser() AND project = ACME");
  assert.deepEqual(read(started).rows, [{ id: "ACME-3", text: "ACME-3 · Review", sub: "Third", url: `${SITE}/browse/ACME-3` }]);
  await cx.advance(5 * 60_000);
  assert.equal(mineCalls().length, 2, "every 5 minutes");
});

test("every key is republished with a fresh stamp well inside 60 s", async () => {
  const { cx } = await start();
  await cx.advance(4000);
  const before = host.now;
  await cx.advance(20_000);
  for (const k of ["kit.addon.badges", "kit.addon.rows", "kit.jira"]) assert.ok(last(k).at > before, `${k} republished`);
});

test("badges follow the current model, not one read earlier", async () => {
  const { cx, view } = await start();
  await cx.advance(4000);
  host.shared["herdr-kit"] = { agents: [{ address: "t9", name: "other work", rawHint: null, pr: null }] };
  view.render(cx);
  await cx.settle();
  assert.deepEqual(last("kit.addon.badges").items, {}, "the old address's badge is gone at once");
});

test("jira_projects: a key outside the list is never searched", async () => {
  const { cx } = await start({ cfg: { ...BASE, jira_projects: ["OPS"] } });
  await cx.advance(10_000);
  assert.equal(searches().length, 0);
  host.shared["herdr-kit"].agents.push({ address: "t2", name: "OPS-4 x", rawHint: null, pr: null });
  await cx.advance(2000);
  assert.deepEqual(searches().map(([, a]) => a[4]), ["key in (OPS-4)"]);
});

test("jira_publish off: only kit.jira is written, carrying the tickets, badges and rows", async () => {
  const { cx, view } = await start({ cfg: { ...BASE, jira_publish: false, jira_mine: true } });
  await cx.advance(4000);
  view.render(cx);
  await cx.settle();
  await cx.advance(60_000);
  assert.deepEqual([...new Set(host.sets.map(([k]) => k))], ["kit.jira"]);
  const f = last("kit.jira");
  assert.deepEqual(f.tickets, { "ACME-1645": { status: "In Progress", category: "indeterminate", summary: "Retry the upload" } });
  assert.deepEqual(f.keys, { t1: "ACME-1645" });
  assert.equal(f.badges.t1.short, "ACME-1645 In Progress");
  assert.deepEqual(f.rows.map((r) => r.id), ["ACME-3"]);
});

test("no acli path set: Homebrew's, then /usr/local's, then PATH's; all missing turns it off, logged once", async () => {
  await quietly(async (logs) => {
    const { cx, started } = await start({
      cfg: { addons: ["kit-jira"], jira_mine: true },
      exec: async () => { throw new Error("No such file or directory (os error 2)"); },
    });
    await cx.advance(20_000);
    const tried = [...new Set(host.execs.map(([c]) => c))];
    assert.deepEqual(tried, ["/opt/homebrew/bin/acli", "/usr/local/bin/acli", "acli"]);
    const calls = host.execs.length;
    await cx.advance(10 * 60_000);
    assert.equal(host.execs.length, calls, "no more acli calls");
    assert.equal(logs.filter((m) => m.includes("acli not found")).length, 1, "logged once");
    assert.deepEqual(read(started), { badges: {}, rows: [], buttons: [] });
  });
});

test("the first place that runs is kept", async () => {
  const { cx, started } = await start({
    cfg: { addons: ["kit-jira"], jira_url: SITE },
    exec: async (c, a) => { if (c === "/opt/homebrew/bin/acli") throw new Error("spawn ENOENT"); return acliOk(c, a); },
  });
  await cx.advance(8000);
  assert.equal(read(started).badges.t1.short, "ACME-1645 In Progress");
  await cx.advance(5 * 60_000);
  assert.equal(host.execs.filter(([c]) => c === "/opt/homebrew/bin/acli").length, 1);
  assert.ok(host.execs.filter(([c]) => c === "/usr/local/bin/acli").length >= 5);
});

test("a configured acli that is missing turns Jira off at once", async () => {
  await quietly(async (logs) => {
    const { cx } = await start({ exec: async () => { throw new Error("spawn /x/acli ENOENT"); } });
    await cx.advance(10 * 60_000);
    assert.deepEqual([...new Set(host.execs.map(([c]) => c))], ["/x/acli"]);
    assert.equal(host.execs.length, 1);
    assert.equal(logs.filter((m) => m.includes("acli not found (tried /x/acli)")).length, 1);
  });
});

test("a timeout is not a missing acli: logged once per change of error, retried at the cadence", async () => {
  await quietly(async (logs) => {
    let err = "timed out after 30000 ms";
    const { cx } = await start({ exec: async (c, a) => { if (a[2] === "search" && err) throw new Error(err); return acliOk(c, a); } });
    await cx.advance(2000);
    assert.equal(searches().length, 1);
    await cx.advance(60_000);
    assert.equal(searches().length, 2, "retried a minute later");
    assert.equal(logs.filter((m) => m.includes("search failed") && m.includes("timed out")).length, 1, "the same error logged once");
    err = "machine unreachable";
    await cx.advance(60_000);
    assert.equal(logs.filter((m) => m.includes("search failed") && m.includes("unreachable")).length, 1, "a new error is logged");
    assert.equal(logs.filter((m) => m.includes("not found")).length, 0, "acli is not turned off");
    err = null;
    await cx.advance(62_000);
    assert.equal(last("kit.addon.badges").items.t1.short, "ACME-1645 In Progress", "badges come back");
  });
});

test("one unknown key fails the batch: each key is searched alone, and the good ones still badge", async () => {
  await quietly(async (logs) => {
    const { cx, started } = await start({
      exec: async (c, a) => {
        if (a[2] === "search" && a[4].includes("UTF-8")) return { code: 1, stdout: "", stderr: "The value 'UTF-8' does not exist for the field 'key'." };
        return acliOk(c, a);
      },
    });
    host.shared["herdr-kit"].agents.push({ address: "t2", name: "UTF-8 notes", rawHint: null, pr: null });
    await cx.advance(4000);
    assert.equal(read(started).badges.t1.short, "ACME-1645 In Progress");
    assert.equal(read(started).badges.t2, undefined);
    assert.deepEqual(searches().map(([, a]) => a[4]), ["key in (ACME-1645,UTF-8)", "key in (ACME-1645)", "key in (UTF-8)"]);
    await cx.advance(120_000);
    assert.equal(logs.filter((m) => m.includes("no ticket for UTF-8") && m.includes("jira_projects")).length, 1, "logged once");
  });
});

// acli that knows ACME-1645, and ACME-7 once `made` is set; any other key in a search fails it.
function jira(made = () => false) {
  return async (c, a) => {
    if (a[2] !== "search" || !a[4].startsWith("key in")) return acliOk(c, a);
    const keys = a[4].slice("key in (".length, -1).split(",");
    const unknown = keys.find((k) => k !== "ACME-1645" && !(k === "ACME-7" && made()));
    if (unknown) return { code: 1, stdout: "", stderr: `The value '${unknown}' does not exist for the field 'key'.` };
    const rows = keys.map((k) => ({ key: k, fields: { summary: k === "ACME-7" ? "Seventh" : "Retry the upload", status: { name: "In Progress", statusCategory: { key: "indeterminate" } } } }));
    return { code: 0, stdout: JSON.stringify(rows), stderr: "" };
  };
}

test("a key that fails alone is left out of the batch: one search a minute, and it is asked about alone every 15 minutes", async () => {
  await quietly(async (logs) => {
    const { cx, started } = await start({ exec: jira() });
    host.shared["herdr-kit"].agents.push({ address: "t2", name: "UTF-8 notes", rawHint: null, pr: null });
    await cx.advance(4000);
    assert.equal(searches().length, 3, "the batch, then each key alone");
    host.execs.length = 0;
    await cx.advance(10 * 60_000);
    assert.deepEqual([...new Set(searches().map(([, a]) => a[4]))], ["key in (ACME-1645)"], "the bad key is left out");
    assert.equal(searches().length, 10, "one search a minute, no fan-out");
    assert.equal(read(started).badges.t1.short, "ACME-1645 In Progress");
    host.execs.length = 0;
    await cx.advance(6 * 60_000);
    assert.equal(searches().filter(([, a]) => a[4] === "key in (UTF-8)").length, 1, "asked about alone once, 15 minutes on");
    assert.equal(logs.filter((m) => m.includes("no ticket for UTF-8")).length, 1, "logged once");
  });
});

test("a bad key that turns into a ticket badges at its next solo look, then joins the batch", async () => {
  await quietly(async () => {
    let made = false;
    const { cx, started } = await start({ exec: jira(() => made) });
    host.shared["herdr-kit"].agents.push({ address: "t2", name: "ACME-7 new work", rawHint: null, pr: null });
    await cx.advance(4000);
    assert.equal(read(started).badges.t2, undefined);
    made = true;
    await cx.advance(16 * 60_000);
    assert.equal(read(started).badges.t2.short, "ACME-7 In Progress");
    host.execs.length = 0;
    await cx.advance(60_000);
    assert.deepEqual(searches().map(([, a]) => a[4]), ["key in (ACME-1645,ACME-7)"]);
  });
});

test("a bad key is forgotten once no Claude is named after it", async () => {
  await quietly(async () => {
    const { cx } = await start({ exec: jira() });
    const agents = host.shared["herdr-kit"].agents;
    agents.push({ address: "t2", name: "UTF-8 notes", rawHint: null, pr: null });
    await cx.advance(4000);
    agents.pop();
    await cx.advance(2000);
    agents.push({ address: "t2", name: "UTF-8 notes", rawHint: null, pr: null });
    host.execs.length = 0;
    await cx.advance(2000);
    assert.deepEqual(searches().map(([, a]) => a[4]), ["key in (ACME-1645,UTF-8)", "key in (ACME-1645)", "key in (UTF-8)"], "a fresh look");
  });
});

test("names that only look like keys, and no real ticket: one fan-out, then nothing but the 15-minute looks", async () => {
  await quietly(async () => {
    const { cx } = await start({ exec: jira() });
    host.shared["herdr-kit"].agents = [
      { address: "t1", name: "UTF-8 notes", rawHint: null, pr: null },
      { address: "t2", name: "GPT-4 tries", rawHint: null, pr: null },
    ];
    await cx.advance(4000);
    assert.equal(searches().length, 3, "the batch, then each key alone");
    host.execs.length = 0;
    await cx.advance(10 * 60_000);
    assert.equal(searches().length, 0, "no fan-out every minute");
    await cx.advance(6 * 60_000);
    assert.deepEqual(searches().map(([, a]) => a[4]).sort(), ["key in (GPT-4)", "key in (UTF-8)"]);
  });
});

test("one name alone that Jira rejects: not searched every minute", async () => {
  await quietly(async () => {
    const { cx } = await start({ exec: jira() });
    host.shared["herdr-kit"].agents = [{ address: "t1", name: "UTF-8 notes", rawHint: null, pr: null }];
    await cx.advance(4000);
    host.execs.length = 0;
    await cx.advance(10 * 60_000);
    assert.equal(searches().length, 0);
    assert.deepEqual(last("kit.jira").tickets, {});
    host.shared["herdr-kit"].agents.push({ address: "t2", name: "ACME-1645 x", rawHint: null, pr: null });
    await cx.advance(4000);
    assert.equal(last("kit.addon.badges").items.t2.short, "ACME-1645 In Progress", "a real key added later badges");
  });
});

test("a key whose own search fails with no word on the key keeps its badge and stays in the batch", async () => {
  await quietly(async () => {
    let flaky = false;
    const base = jira();
    const { cx, started } = await start({
      exec: async (c, a) => (flaky && a[4] === "key in (ACME-1645)" ? { code: 1, stdout: "", stderr: "timed out" } : base(c, a)),
    });
    await cx.advance(4000);
    host.shared["herdr-kit"].agents.push({ address: "t2", name: "UTF-8 notes", rawHint: null, pr: null });
    flaky = true;
    await cx.advance(2000);
    assert.equal(read(started).badges.t1.short, "ACME-1645 In Progress", "the last ticket is kept");
    flaky = false;
    host.execs.length = 0;
    await cx.advance(60_000);
    assert.deepEqual(searches().map(([, a]) => a[4]), ["key in (ACME-1645)"], "still batched, the rejected key left out");
  });
});

test("an outage names no key, so none is marked bad: the next minute tries the whole batch", async () => {
  await quietly(async () => {
    const { cx } = await start({ exec: async (c, a) => (a[2] === "search" ? { code: 1, stdout: "", stderr: "unauthorized" } : acliOk(c, a)) });
    host.shared["herdr-kit"].agents.push({ address: "t2", name: "ACME-7 x", rawHint: null, pr: null });
    await cx.advance(4000);
    host.execs.length = 0;
    await cx.advance(60_000);
    assert.equal(searches()[0][1][4], "key in (ACME-1645,ACME-7)");
  });
});

test("a failed search keeps the last tickets", async () => {
  let fail = false;
  const { cx } = await start({ exec: async (c, a) => (fail && a[2] === "search" ? { code: 1, stdout: "", stderr: "unauthorized" } : acliOk(c, a)) });
  await cx.advance(4000);
  fail = true;
  await quietly(async () => cx.advance(120_000));
  assert.equal(last("kit.addon.badges").items.t1.short, "ACME-1645 In Progress");
});

test("kit.jira's good_at is the last turn Jira answered: an outage moves at but not good_at", async () => {
  let fail = false;
  const { cx } = await start({
    cfg: { ...BASE, jira_publish: false },
    exec: async (c, a) => (fail && a[2] === "search" ? { code: 1, stdout: "", stderr: "unauthorized" } : acliOk(c, a)),
  });
  assert.equal(last("kit.jira").good_at, null, "no search yet");
  await cx.advance(4000);
  const good = last("kit.jira").good_at;
  assert.equal(typeof good, "number");
  fail = true;
  await quietly(async () => cx.advance(15 * 60_000));
  const f = last("kit.jira");
  assert.equal(f.good_at, good, "the failed turns leave good_at alone");
  assert.ok(f.at - good >= 14 * 60_000, "while at stays fresh");
  assert.equal(f.tickets["ACME-1645"].status, "In Progress", "and the last tickets are kept");
  fail = false;
  await cx.advance(60_000);
  assert.ok(last("kit.jira").good_at > good, "a good turn moves it on");
});

test("one key's search fails without naming it: the turn isn't good, so good_at stays", async () => {
  const two = { address: "t2", name: "ACME-7 other", rawHint: "", session: "s2", status: "working" };
  let outage = false;
  const { cx } = await start({
    cfg: { ...BASE, jira_publish: false },
    exec: async (c, a) => {
      if (a[2] !== "search") return acliOk(c, a);
      if (a[4].includes(",")) return { code: 1, stdout: "", stderr: "bad batch" };
      if (a[4].includes("ACME-7")) return outage ? { code: 1, stdout: "", stderr: "timeout" } : { code: 0, stdout: "[]", stderr: "" };
      return acliOk(c, a);
    },
  });
  host.shared["herdr-kit"].agents.push(two);
  await quietly(async () => cx.advance(4000));
  const good = last("kit.jira").good_at;
  assert.equal(typeof good, "number");
  outage = true;
  await quietly(async () => cx.advance(60_000));
  assert.equal(last("kit.jira").good_at, good);
});

test("a failed my-tickets search is retried in a minute, then every 5 minutes", async () => {
  let fail = true;
  await quietly(async () => {
    const { cx } = await start({
      cfg: { ...BASE, jira_mine: true },
      exec: async (c, a) => (fail && a[2] === "search" && !a[4].startsWith("key in") ? { code: 1, stdout: "", stderr: "offline" } : acliOk(c, a)),
    });
    await cx.advance(2000);
    assert.equal(mineCalls().length, 1);
    fail = false;
    await cx.advance(62_000);
    assert.equal(mineCalls().length, 2, "retried a minute later");
    await cx.advance(4 * 60_000);
    assert.equal(mineCalls().length, 2, "then on the 5-minute cadence");
  });
});

test("a non-zero exit is logged once and retried", async () => {
  await quietly(async (logs) => {
    const { cx } = await start({ exec: async (c, a) => (a[2] === "search" ? { code: 1, stdout: "", stderr: "unauthorized" } : acliOk(c, a)) });
    await cx.advance(2000 + 120_000);
    assert.ok(searches().length >= 3, "keeps trying");
    assert.equal(logs.filter((m) => m.includes("unauthorized") && m.includes("search")).length, 1);
  });
});

test("a bad jira_url is logged and badges go out without a link", async () => {
  await quietly(async (logs) => {
    const { cx, started } = await start({ cfg: { ...BASE, jira_url: "example.atlassian.net" } });
    await cx.advance(4000);
    assert.equal(logs.filter((m) => m.includes("jira_url")).length, 1);
    assert.equal(read(started).badges.t1.url, undefined);
    assert.equal(read(started).badges.t1.short, "ACME-1645 In Progress");
  });
});

const clock = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

test("jira_publish on: a badge whose last good search is over 10 min old says stale and its time, dimmed", async () => {
  let fail = false;
  const { cx, started } = await start({
    exec: async (c, a) => (fail && a[2] === "search" ? { code: 1, stdout: "", stderr: "unauthorized" } : acliOk(c, a)),
  });
  await cx.advance(4000);
  const good = last("kit.jira").good_at;
  assert.equal(read(started).badges.t1.tone, "bright");
  fail = true;
  await quietly(async () => cx.advance(9 * 60_000));
  assert.ok(!read(started).badges.t1.text.includes("stale"), "not yet: 9 minutes");
  await quietly(async () => cx.advance(2 * 60_000));
  const b = read(started).badges.t1;
  assert.equal(b.text, `In Progress · #1645 ● · Retry the upload · ⟳ stale · Jira as of ${clock(good)}`);
  assert.equal(b.tone, "dim");
  assert.equal(b.short, "ACME-1645 In Progress", "the short form keeps its key");
  assert.ok(!last("kit.jira").badges.t1.text.includes("stale"), "the feed's badges stay plain: a reader marks its own");
  fail = false;
  await cx.advance(60_000);
  assert.equal(read(started).badges.t1.text, "In Progress · #1645 ● · Retry the upload", "a good turn clears it");
});

test("my-work rows: kit.jira carries mine_good_at, and published rows say stale once it is over 10 min old", async () => {
  let fail = false;
  const { cx, started } = await start({
    cfg: { ...BASE, jira_mine: true },
    exec: async (c, a) => (fail && a[2] === "search" && !a[4].startsWith("key in") ? { code: 1, stdout: "", stderr: "unauthorized" } : acliOk(c, a)),
  });
  assert.equal(last("kit.jira").mine_good_at, null, "no mine search yet");
  await cx.advance(4000);
  const good = last("kit.jira").mine_good_at;
  assert.equal(typeof good, "number");
  fail = true;
  await quietly(async () => cx.advance(11 * 60_000));
  const f = last("kit.jira");
  assert.equal(f.mine_good_at, good, "failed mine searches leave it alone");
  assert.equal(f.rows[0].text, "ACME-3 · Review", "the feed's rows stay plain");
  assert.equal(read(started).rows[0].text, `ACME-3 · Review · ⟳ stale · Jira as of ${clock(good)}`);
  assert.ok(!read(started).badges.t1.text.includes("stale"), "the badge searches still answer, so badges stay fresh");
  fail = false;
  await cx.advance(60_000);
  assert.ok(last("kit.jira").mine_good_at > good);
  assert.equal(read(started).rows[0].text, "ACME-3 · Review");
});

test("herdr-signals starting again gets the badges back within one tick", async () => {
  const { cx } = await start();
  await cx.advance(4000);
  const since = host.now + 500; // between two ticks
  await cx.advance(500);
  host.shared["kit.addon.since"] = since;
  assert.deepEqual(read(since).badges, {}, "what was sent before is ignored");
  await cx.advance(2000);
  assert.deepEqual(Object.keys(read(since).badges), ["t1"]);
});
