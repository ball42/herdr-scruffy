// Share mode across the whole window: every surface is drawn with a real name in every place one can be, and no word
// on it (drawn, hovered or spoken) or in a toast says one. A name here is a word starting with "zq".
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { logToast } from "../herdr/mods/herdr-signals/launch.js";
import { buildSheet } from "../herdr/mods/kit-keys/keys.js";

const mod = async (m) => (await import(`../herdr/mods/${m}/main.js`)).default;
const [Spaces, Tabs, Pane, Rail, Jump, Readme, Update, Signals] = await Promise.all(["kit-spaces", "kit-tabs", "kit-pane", "kit-rail", "kit-jump", "kit-readme", "kit-update", "herdr-signals"].map(mod));
const Preview = await mod("kit-preview");
const { maskMachine, maskModel, openRunLog, spaceMasks } = await import("../herdr/mods/kit-rail/look.js");
globalThis.localStorage ??= { getItem: () => null, setItem() {} };

const THEME = { background: "#101010", foreground: "#ffffff", hover: "#33333380", raised: "#202020", chrome: "#101010", popover: "#111111", border: "#444444", muted: "#aaaaaa", dim: "#999999", accent: "#58a6ff", working: "#aaaaaa", blocked: "#fd9f01", selected: "#33333380" };
const SAID = new Set(["child", "tooltip", "accessibility_label"]);
/** Every word an element says: drawn, on hover, or to a screen reader. */
function said(el, out = []) {
  if (Array.isArray(el)) { for (const x of el) said(x, out); return out; }
  for (const [k, ...a] of el?.calls ?? []) {
    if (SAID.has(k)) out.push(...a.filter((x) => typeof x === "string"));
    if (k === "image" && typeof a[0] === "string") out.push(a[0]);
    if (k === "virtual_list") said(a[4]({ start: 0, end: a[1] }), out);
    for (const x of a) if (x && typeof x === "object") said(x, out);
  }
  return out;
}
const NAME = /zq/i;
const names = (el) => said(el).filter((x) => NAME.test(x));
/** Drawn by draw(share): says a name with share mode off (so the test can see one), and none with it on. */
function hides(where, draw) {
  assert.ok(names(draw(false)).length, `${where}: names show with share mode off`);
  const el = draw(true);
  assert.ok(said(el).length, where);
  assert.deepEqual(names(el), [], where);
  return said(el);
}
const cxOf = () => Object.assign(fakeCx(), { stop_propagation() {}, focus_handle: () => ({ focus() {}, blur() {}, is_focused: () => false }) });

/** Lets what init started get as far as it can: some of it never ends. */
const turns = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };

const agent = (n, status, extra = {}) => ({
  address: `t${n}`, tab: `tab${n}`, space: `s${n}`, space_name: `Zqspace${n}`, name: `zqname${n}`, status, hint: "zqhint", rawHint: "zqhint", session: "zqs",
  attention: { kind: status === "blocked" || status === "done" ? status : null, since: 1, pulse: false }, badge: { text: "zqbadge", tone: "bright", action: { id: "x", tip: "zqtip" } },
  pr: { number: 7, url: "https://zq.example/7", state: "OPEN", title: "zqpr" }, ask: status === "blocked" ? "zqask?" : null, ask_text: status === "done" ? "zqask?" : null, said: status === "done" ? "zqsaid" : null,
  asks: ["zqask"], menu: null, perm: null, tool: status === "working" ? "zqtool" : null, card: status === "working" ? null : "run", ctx_left: 40, model: null, subagents: 0, plan_progress: { done: 1, total: 2, file: "zqplan.md", next: "zqnext" },
  runs: status === "working" ? [] : [{ id: "r1", label: "zqrun", command: "ssh zqhost", state: null }], snoozed: false, settled: false, pinned: false, ...extra,
});
const MODEL = {
  v: 1, current_space: "s1", agents: [agent(1, "blocked"), agent(2, "done"), agent(3, "working"), agent(4, "away", { attention: { kind: null, since: null, pulse: false }, away: { machine: "zqmac", when: "3:40p", why: "zqwhy" } })],
  tabs: { tab1: { name: "zqname1", kind: "blocked" }, tab2: { name: "zqname2", kind: "done" }, tab3: { name: null, kind: null } }, rows: [{ id: "x", text: "zqrow", sub: "zqsub", url: "https://zq.example" }],
};
const PANES = [1, 2, 3].map((n) => ({ pane: `p${n}`, terminal: `t${n}`, tab: `tab${n}`, cwd: "/home/test/zqrepo", title: "zqtitle", name: "zqpane", status: "idle", zoomed: false, program: { name: "claude", agent: true } }));
function stage(share, props = {}) {
  resetHost();
  host.themeJson = JSON.stringify(THEME);
  host.props = props;
  host.panes = PANES;
  host.shared["herdr-kit"] = MODEL;
  host.shared["kit.share"] = share;
}

const GIT = { name: "zqrepo", branch: "zqbranch", ahead: 3, behind: 2, repo: "r", linked: false, top: "/w/zq", common: "/w/zq/.git" };
function sidebar(share, width) {
  stage(share);
  host.layout = { id: "root", children: [{ id: "sidebar", size: { px: width } }] };
  const space = (id, name, o = {}) => ({ id, name, status: null, active: false, tabs: [], folder: `/w/${id}`, ...o });
  host.spaces = [space("s0", "Zqempty"), space("s1", "Zqspace1", { active: true, status: "blocked" }), space("s2", "Zqspace2", { machine: "zqmac", status: "done" }), space("s3", "Zqspace3", { machine: "zqfar" })];
  host.shared["kit.favicons"] = true;
  host.shared["kit.strain"] = [{ text: "swap 98% full" }, { machine: "zqmac", text: "disk 96% full" }];
  host.shared["kit.machinesDown"] = [{ machine: "zqfar", when: "3:40p", why: "no route to zqfar" }];
  const v = new Spaces();
  v.init({}, cxOf());
  for (const s of host.spaces) v.git[JSON.stringify([s.machine ?? null, s.folder])] = { ...GIT, repo: s.id };
  v.icons["/w/zq"] = { file: "favicons/zqicon.png" };
  v.machines = [
    { name: "zqmac", state: "connected", keeps_running_after_logout: false }, { name: "zqattic", state: "asleep" }, { name: "zqcloud", state: "needs_login" },
    { name: "zqnew", state: "unreachable", why: 'a different core answers there ("x")' }, { name: "zqfar", state: "unreachable" },
  ];
  v.reconnecting = { zqbroken: { machine: { name: "zqbroken", state: "asleep" }, error: "Couldn't reach zqbroken." } };
  return v;
}

test("the spaces list: the rail's placeholders, a letter for each, and no repo, branch, icon or machine name", () => {
  for (const width of [420, 60]) {
    const got = hides(`the sidebar at ${width}px`, (share) => sidebar(share, width).render(cxOf()));
    // The rail letters the spaces of its agents first; one with no agent comes after them, wherever it is in the list.
    for (const letter of ["A", "B", "C", "E"]) assert.ok(got.includes(letter), `${width}px: ${letter} in ${got.join(" | ")}`);
    if (width === 420) for (const word of ["space A", "space B", "space E", "This computer", "machine 1", "⚠ disk 96% full"]) assert.ok(got.includes(word), `${word} in ${got.join(" | ")}`);
    assert.ok(got.some((x) => x.startsWith("space A, needs you, current space")), "the state is still said");
  }
});

test("the spaces list while sharing: the login command isn't shown, and Copy still copies the real one", () => {
  const v = sidebar(true, 420);
  const el = v.render(cxOf());
  const find = (e, id) => { for (const [, ...a] of e?.calls ?? []) for (const x of a.flat()) if (Array.isArray(x?.calls)) { if (x.calls.some(([k, y]) => k === "id" && y === id)) return x; const hit = find(x, id); if (hit) return hit; } return null; };
  const copy = find(el, "machine-login-copy-zqcloud");
  let got = null;
  copy.calls.find(([k]) => k === "on_click")[1]({}, { ...cxOf(), write_to_clipboard: (x) => { got = x; } });
  assert.equal(got, "hc machine login zqcloud");
});

test("spaceMasks: a space's placeholder is the one its agents' cards say, and every space has its own", () => {
  const cards = maskModel(MODEL, true).agents;
  const masks = spaceMasks(MODEL, [{ id: "s9" }, { id: "s2" }, { id: "s1" }]);
  for (const a of cards) assert.equal(masks.get(a.space), a.space_name);
  assert.equal(masks.get("s9"), "space E");
  assert.equal(new Set(masks.values()).size, masks.size);
  assert.equal(spaceMasks(null, [{ id: "a" }]).get("a"), "space A");
  assert.equal(maskMachine(0), "machine 1");
});

test("the tab bar", () => {
  hides("the tab bar", (share) => {
    stage(share);
    host.spaces = [{ id: "s1", active: true, tabs: [1, 2, 3].map((n) => ({ id: `tab${n}`, name: "zqtab", status: null, active: n === 1 })) }];
    host.layout = { id: "root", children: [] };
    const v = new Tabs();
    v.init({}, cxOf());
    return v.render(cxOf());
  });
});

test("a pane's header and a grid tile's, wide and narrow, with its ⋯", () => {
  for (const props of [{ pane: "p1" }, { pane: "p2" }, { pane: "p3" }, "t1", "t2"]) for (const width of [null, 900, 260]) hides(JSON.stringify([props, width]), (share) => {
    stage(share, props);
    if (typeof props === "string") host.shared["kit.view"] = "grid";
    const v = new Pane();
    v.init({}, cxOf());
    if (width) v.width = width;
    return v.render(cxOf());
  });
});

test("the menu a header's ⋯ opens", () => {
  for (const menu of ["pane", "tile"]) hides(menu, (share) => {
    stage(share, { menu, pane: "p1", terminal: "t1", overlay: "ov1" });
    if (menu === "tile") host.shared["kit.view"] = "grid";
    const v = new Pane();
    v.init({}, cxOf());
    return v.render(cxOf());
  });
});

test("the dialog that shows a set of Run cards, when sharing starts with it open", () => {
  hides("the preview", (share) => {
    stage(share, { overlay: "ov1", address: "t1", steps: [{ id: "r1", label: "zqrun", command: "ssh zqhost", step: 1, of: 2 }, { id: "r2", label: "zqrun2", command: "ls", step: 2, of: 2 }] });
    const v = new Preview();
    const cx = cxOf();
    cx.spawn = () => {}; // its command loop never ends here
    v.init({}, cx);
    return v.render(cx);
  });
});

test("a plain terminal's header, whose title can hold a path or a command", () => {
  hides("a shell", (share) => {
    stage(share, { pane: "p9" });
    host.panes = [{ ...PANES[0], pane: "p9", terminal: "t9", program: null }];
    const v = new Pane();
    v.init({}, cxOf());
    return v.render(cxOf());
  });
});

test("the rail, full and as the strip under a spotlight", () => {
  for (const props of [{}, { strip: true }, { compact: true }]) hides(`the rail ${JSON.stringify(props)}`, (share) => {
    stage(share, props);
    const v = new Rail();
    v.init({}, cxOf());
    v.width = 420;
    return v.render(cxOf());
  });
});

test("the jump picker", () => {
  hides("the picker", (share) => {
    stage(share, { overlay: "ov1" });
    const v = new Jump();
    v.init({}, cxOf());
    return v.render(cxOf());
  });
});

test("a README tab's title says no path; its text is the tab's own, like a terminal's", async () => {
  for (const file of ["/home/test/zqrepo/README.md", "/home/test/zqrepo/gone.md"]) {
    const at = async (share) => {
      stage(share, { file });
      host.files = { "/home/test/zqrepo/README.md": "# Hello" };
      const v = new Readme();
      const cx = cxOf();
      v.init({}, cx);
      await turns();
      return [v.render(cx)]; // in a list: an element answers to every name, "then" too
    };
    const [off, on] = [await at(false), await at(true)];
    hides(file, (share) => (share ? on : off));
  }
});

test("the update dialog hides the checkout even before the checkout has answered", () => {
  stage(true, { overlay: "ov1", root: "/opt/zqclone", script: "/opt/zqclone/scripts/update.sh" });
  const v = new Update();
  v.root = "/opt/zqclone"; // as init takes it from the props; the command loop it starts never ends here
  assert.equal(v.words("Run git pull in /opt/zqclone first"), "Run git pull in folder hidden first");
  host.shared["kit.share"] = false;
  assert.match(v.words("Run git pull in /opt/zqclone first"), /zqclone/);
});

test("the update dialog hides the branch the checkout is on", () => {
  stage(true, { overlay: "ov1", root: "/opt/zqclone", script: "/opt/zqclone/scripts/update.sh" });
  const v = new Update();
  v.root = "/opt/zqclone";
  const said = (branch) => `Not on main (on ${branch}). Switch to main, then update again.`; // update.sh's words
  for (const branch of ["zqclient", "zq/fix-(1)"]) assert.equal(v.words(said(branch)), "Not on main (on another branch). Switch to main, then update again.");
  assert.equal(v.words(said("a detached HEAD")), said("a detached HEAD"));
  v.root = null; // before the checkout has answered
  assert.doesNotMatch(v.words(said("zqclient")), /zq/);
  host.shared["kit.share"] = false;
  assert.equal(v.words(said("zqclient")), said("zqclient"));
});

test("the strip: an add-on's button keeps its label, and its tooltip waits", async () => {
  const at = async (share) => {
    stage(share);
    host.files = { "/home/test/.config/herdr-kit/config.json": JSON.stringify({ addons: ["kit-x"] }) };
    const v = new Signals();
    const cx = cxOf();
    const log = console.log;
    console.log = () => {};
    try {
      v.init({}, cx);
      await turns();
      host.shared["kit.share"] = share;
      host.shared["kit.addon.buttons"] = { at: Date.now() + 1000, items: [{ id: "day", glyph: "◷", label: "day", tip: "Open zqproject" }] };
      v.stripButtons = () => host.shared["kit.addon.buttons"].items;
      return [v.render(cx)]; // in a list: an element answers to every name, "then" too
    } finally { console.log = log; }
  };
  const [off, on] = [await at(false), await at(true)];
  const got = hides("the strip", (share) => (share ? on : off));
  assert.ok(got.some((x) => /day/.test(x)));
});

test("the key sheet: text a key types into the terminal is hidden, and can't be found by typing it", () => {
  const keys = [{ section: "global", keys: "cmd-1", action: "send:ssh zqhost" }, { section: "global", keys: "cmd-t", action: "tab.new" }];
  assert.match(JSON.stringify(buildSheet(keys)), NAME);
  assert.doesNotMatch(JSON.stringify(buildSheet(keys, "", true)), NAME);
  assert.ok(JSON.stringify(buildSheet(keys, "", true)).includes("Type your own text"));
  assert.ok(!JSON.stringify(buildSheet(keys, "zqhost", true)).includes("your own text"));
});

test("toasts: a log that didn't open says no path, and a Run that didn't start no label", () => {
  assert.match(logToast("Gone.", "/home/zq/x.log").body, NAME);
  assert.doesNotMatch(logToast("Gone.", "/home/zq/x.log", true).body, NAME);
  for (const share of [false, true]) {
    stage(share);
    host.panes = [];
    const notes = [];
    openRunLog("t1", "/home/zq/x.log", { panes: () => [], shared: (k) => host.shared[k], setShared() {}, run() {}, notify: (n) => notes.push(n) }, "zqrun");
    assert.equal(NAME.test(JSON.stringify(notes)), !share);
    const v = new Signals();
    host.shared["kit.afterView"] = { view: "focus", address: "t1", argv: ["x"], at: Date.now(), launch: { key: "t1:r1", label: "zqrun", at: Date.now() } };
    host.notes.length = 0;
    v.runAfter("focus");
    assert.equal(host.notes.length, 1);
    assert.equal(NAME.test(JSON.stringify(host.notes)), !share, JSON.stringify(host.notes));
  }
});
