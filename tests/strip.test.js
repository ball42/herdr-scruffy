import { test } from "node:test";
import assert from "node:assert/strict";
import "./support/gpui-stub.js";

const { stripCounts, countLabels, digestLine } = await import("../herdr/mods/herdr-signals/strip.js");
const { sceneList } = await import("../herdr/mods/herdr-signals/scenes.js");
const T = { blocked: "#o", done: "#b", hover: "#h" };
const call = (el, name) => el.calls.find((c) => c[0] === name);

test("strip counts are buttons that go to the most urgent Claude", () => {
  let clicks = 0;
  const parts = stripCounts(T, { blocked: 2, done: 1 }, () => clicks++);
  assert.equal(parts.length, 2);
  assert.deepEqual(parts.map((p) => call(p, "id")[1]), ["strip-blocked", "strip-done"]);
  assert.deepEqual(parts.map((p) => call(p, "child")[1]), ["✋ 2 NEEDS YOU", "✓ 1 DONE"]);
  for (const p of parts) {
    assert.ok(call(p, "cursor_pointer"), "shows a pointer");
    assert.ok(call(p, "hover"), "has a hover state");
    call(p, "on_click")[1]();
  }
  assert.equal(clicks, 2);
});

test("strip counts: none when nothing needs you", () => {
  assert.deepEqual(stripCounts(T, { blocked: 0, done: 0 }, () => {}), []);
  assert.equal(stripCounts(T, { blocked: 0, done: 3 }, () => {}).length, 1);
});

const { blockedLabel, waitAge } = await import("../herdr/mods/herdr-signals/strip.js");
const { summary } = await import("../herdr/mods/herdr-signals/policy.js");

test("strip: no age under a minute, then minutes, then hours", () => {
  const now = 10_000_000;
  assert.equal(blockedLabel({ blocked: 1, oldest_since: now - 59_000 }, now), "✋ 1 NEEDS YOU");
  assert.equal(blockedLabel({ blocked: 2, oldest_since: now - 14 * 60_000 }, now), "✋ 2 NEEDS YOU · 14m");
  assert.equal(waitAge(now - 65 * 60_000, now), "1h 5m");
  assert.equal(waitAge(now - 120 * 60_000, now), "2h");
  assert.equal(blockedLabel({ blocked: 1, oldest_since: null }, now), "✋ 1 NEEDS YOU");
});

test("strip: the age is the longest wait among unsnoozed blocked Claudes", () => {
  const now = 10_000_000;
  const rows = [
    { address: "a", status: "blocked", attention: { since: now - 5 * 60_000 } },
    { address: "b", status: "blocked", attention: { since: now - 30 * 60_000 }, snoozed: true },
    { address: "c", status: "blocked", attention: { since: now - 9 * 60_000 } },
    { address: "d", status: "done", attention: { since: now - 90 * 60_000 } },
  ];
  const s = summary(rows);
  assert.equal(s.blocked, 2, "the snoozed Claude isn't counted");
  assert.equal(blockedLabel(s, now), "✋ 2 NEEDS YOU · 9m");
  const [el] = stripCounts(T, s, () => {}, 0, now);
  assert.equal(call(el, "child")[1], "✋ 2 NEEDS YOU · 9m");
});

test("strip: the asks count is a button too, for the next Claude with a card", () => {
  let asked = 0;
  const parts = stripCounts(T, { blocked: 0, done: 0 }, () => {}, 3, 0, () => asked++, "hoth");
  assert.equal(parts.length, 1);
  assert.equal(call(parts[0], "id")[1], "strip-asks");
  assert.equal(call(parts[0], "child")[1], "❄ 3 asks");
  assert.ok(call(parts[0], "cursor_pointer"));
  call(parts[0], "on_click")[1]();
  assert.equal(asked, 1);
});

test("strip: the asks count draws twin suns over a dune on Tatooine, the default scene", async () => {
  const { TONES } = await import("../herdr/mods/kit-rail/look.js");
  const kidsOf = (el) => el.calls.filter((c) => c[0] === "child").map((c) => c[1]);
  for (const [mode, background] of [["dark", "#14111f"], ["light", "#fbf5ef"]]) {
    const t = { ...T, background, foreground: "#f", accent: "#a" };
    for (const scene of ["tatooine", null, "endor-grid"]) {
      const [tat] = stripCounts(t, { blocked: 0, done: 0 }, () => {}, 1, 0, () => {}, scene);
      const [glyph, words] = kidsOf(call(tat, "child")[1]);
      assert.equal(words, "1 ask", `${scene}: a layout name or none falls back to Tatooine`);
      const parts = kidsOf(glyph);
      assert.deepEqual(parts.at(-1).calls[0], ["svg_path", "mods/kit-rail/dunes.svg"], "the dune line is drawn over the suns");
      assert.equal(call(parts.at(-1), "text_color")[1], TONES.tatooine[mode].dune, `${mode}: the rail's dune tone`);
      assert.deepEqual(parts.slice(0, -1).map((p) => call(p, "bg")[1]), [TONES.tatooine[mode].sun, "#o"], `${mode}: the rail's sun, then needs-you`);
    }
  }
  assert.ok(countLabels({ blocked: 0, done: 0 }, 0, 3, false, "tatooine").includes("☀☀ 00 asks"), "the fit budget measures the text glyph");
  const tat = sceneList().find((s) => s.key === "tatooine");
  assert.equal(tat.glyph, "☀☀", "the picker shows the text glyph");
});

test("strip: both drawn suns stay inside the glyph's box", () => {
  for (const background of ["#14111f", "#fbf5ef"]) {
    const [tat] = stripCounts({ ...T, background, foreground: "#f", accent: "#a" }, { blocked: 0, done: 0 }, () => {}, 1, 0, () => {}, "tatooine");
    const glyph = call(call(tat, "child")[1], "child")[1];
    const [w, h] = [call(glyph, "w")[1], call(glyph, "h")[1]];
    assert.deepEqual([w, h], [13, 12]);
    const suns = glyph.calls.filter((c) => c[0] === "child").map((c) => c[1]).slice(0, 2);
    for (const s of suns) {
      assert.equal(call(s, "loop"), undefined, "the strip's suns hold still, so where they are drawn is as low as they go");
      const [left, top, size] = ["left", "top", "size"].map((k) => call(s, k)[1]);
      assert.ok(left >= 0 && top >= 0 && left + size <= w && top + size <= h, `${left},${top} size ${size} leaves ${w} by ${h}`);
    }
  }
});

test("strip: the asks count shows a fir with a firefly on Endor", () => {
  const t = { ...T, foreground: "#f", accent: "#a" };
  const [hoth] = stripCounts(t, { blocked: 0, done: 0 }, () => {}, 1, 0, () => {}, "hoth");
  assert.equal(call(hoth, "child")[1], "❄ 1 ask", "the glyph follows the kit.scene key");
  const [end] = stripCounts(t, { blocked: 0, done: 0 }, () => {}, 2, 0, () => {}, "endor");
  const label = call(end, "child")[1];
  const kids = label.calls.filter((c) => c[0] === "child").map((c) => c[1]);
  assert.equal(kids[1], "2 asks");
  assert.equal(kids[0].calls.find((c) => c[0] === "child")[1].calls[0][1], "mods/kit-rail/tree.svg");
});

const { focusButton } = await import("../herdr/mods/herdr-signals/strip.js");
test("focus button: a short label while off, the full one while on", () => {
  const off = focusButton({ ...T, muted: "#m", foreground: "#f" }, null, 0, () => {}, "◎");
  assert.equal(call(off, "child")[1], "◎");
  assert.equal(call(focusButton({ ...T, muted: "#m", foreground: "#f" }, null, 0, () => {}), "child")[1], "◎ focus");
});

const { readyNext } = await import("../herdr/mods/herdr-signals/policy.js");
const { prReady, prMark } = await import("../herdr/mods/herdr-signals/prs.js");
const PR = { number: 7, state: "OPEN", draft: false, review: "APPROVED", checks: "pass" };
const row = (address, pr, over = {}) => ({ address, status: "done", pr, ...over });

test("prReady: open, not draft, approved, checks passing", () => {
  assert.equal(prReady(PR), true);
  assert.equal(prReady({ ...PR, checks: "fail" }), false);
  assert.equal(prReady({ ...PR, checks: "pending" }), false);
  assert.equal(prReady({ ...PR, draft: true }), false);
  assert.equal(prReady({ ...PR, state: "MERGED" }), false);
  assert.equal(prReady({ ...PR, state: "CLOSED" }), false);
  assert.equal(prReady({ ...PR, review: "CHANGES_REQUESTED" }), false);
  assert.equal(prReady(null), false);
});

test("prMark says ready only for a ready PR, else approved", () => {
  assert.equal(prMark(PR), "#7 ● ready");
  assert.equal(prMark({ ...PR, checks: "fail" }), "#7 ✕ approved");
});

test("summary counts ready among done; the strip shows READY apart from DONE", () => {
  const rows = [row("a", PR), row("b", null), row("c", { ...PR, checks: "fail" }), row("d", PR, { snoozed: true }), row("e", PR, { status: "working" })];
  const s = summary(rows);
  assert.equal(s.done, 3);
  assert.equal(s.ready, 1);
  const parts = stripCounts(T, s, () => {});
  assert.deepEqual(parts.map((p) => call(p, "child")[1]), ["✓ 2 DONE", "✓✓ 1 READY"]);
  assert.equal(call(parts[1], "id")[1], "strip-ready");
  assert.deepEqual(stripCounts(T, { blocked: 0, done: 1, ready: 1 }, () => {}).map((p) => call(p, "child")[1]), ["✓✓ 1 READY"]);
});

test("ready click goes to onReady", () => {
  let n = 0;
  const [el] = stripCounts(T, { blocked: 0, done: 1, ready: 1 }, () => {}, 0, 0, () => {}, null, () => n++);
  call(el, "on_click")[1]();
  assert.equal(n, 1);
});

test("readyNext picks the one after the focused ready Claude and wraps", () => {
  const rows = [row("a", PR), row("b", { ...PR, draft: true }), row("c", PR), row("d", PR)];
  assert.deepEqual(readyNext(rows, null), { count: 3, next: "a" });
  assert.equal(readyNext(rows, "a").next, "c");
  assert.equal(readyNext(rows, "c").next, "d");
  assert.equal(readyNext(rows, "d").next, "a");
  assert.equal(readyNext(rows, "b").next, "a");
  assert.deepEqual(readyNext([row("a", null)], null), { count: 0, next: null });
  assert.equal(readyNext([row("a", PR)], "a").next, "a");
});

test("every count's tooltip says what it counts, what a click does, and its key, at every width", () => {
  const now = 10_000_000;
  const s = { blocked: 2, done: 3, ready: 1, held: 1, oldest_since: now - 14 * 60_000 };
  for (const short of [false, true]) {
    for (const [keys, urgent, ask] of [[{ urgent: "⇧⌘U" }, " (⇧⌘U)", ""], [{ ask: "⌘J" }, "", " (⌘J)"], [undefined, "", ""]]) {
      const parts = stripCounts({ ...T, foreground: "#f", muted: "#m" }, s, () => {}, 2, now, () => {}, "hoth", () => {}, short, keys);
      const tips = Object.fromEntries(parts.map((p) => [call(p, "id")[1], p.calls.filter(([k]) => k === "tooltip").map(([, v]) => v)]));
      assert.deepEqual(tips, {
        "strip-blocked": [`2 agents can't go on without you, the longest waiting for 14m. Click to go to the most urgent one${urgent}.`],
        "strip-asks": [`2 agents have an ask for you: a command to run, a decision to make or a question to answer. Click to go to the next one${ask}.`],
        "strip-done": [`2 agents finished, and you haven't looked at them since. Click to go to the most urgent agent, one that needs you first${urgent}.`],
        "strip-ready": ["1 agent finished with its PR approved and checks passing. Click to go to the next one."],
        "strip-held": ["1 agent finished while you focus. It is listed when focus ends; a click here does nothing."],
      });
    }
  }
  const [one] = stripCounts(T, { blocked: 1, done: 0, oldest_since: now }, () => {}, 0, now);
  assert.equal(call(one, "tooltip")[1], "1 agent can't go on without you. Click to go to it.");
  const [done] = stripCounts(T, { blocked: 0, done: 1 }, () => {}, 0, now, undefined, null, undefined, true, { urgent: "⇧⌘U" });
  assert.equal(call(done, "tooltip")[1], "1 agent finished, and you haven't looked at it since. Click to go to it (⇧⌘U).");
  assert.match(call(digestLine(T, { until: 2, count: 1, minutes: "5m" }, 1, () => {}), "tooltip")[1], /Click to go to/);
});
