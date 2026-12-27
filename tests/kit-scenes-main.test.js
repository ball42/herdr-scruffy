// kit-scenes' main.js in a stubbed window: the list and its search, favorites, the day and night preview, what
// applies a scene and what never does, and what a screen reader hears.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { call, walk, windowed } from "./support/dialog-window.js";
import { words } from "./support/ink.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SCENES, sceneList } from "../herdr/mods/herdr-signals/scenes.js";
import { withLook } from "../herdr/mods/herdr-signals/preview-look.js";
import { glassTint } from "../herdr/mods/herdr-signals/glass.js";

const { default: KitScenes } = await import("../herdr/mods/kit-scenes/main.js");
const PANELS = JSON.parse(readFileSync(new URL("./fixtures/theme-panels.json", import.meta.url), "utf8"));
const realNow = Date.now;
Date.now = () => host.now;
process.on("exit", () => { Date.now = realNow; });

/** themes() as Herdr gives it: each scene theme's panels and the colours its file names. */
const THEMES = Object.values(SCENES).flatMap((s) => Object.values(s.theme)).map((name) => {
  const { ansi, colors } = JSON.parse(readFileSync(new URL(`../herdr/themes/${name}.json`, import.meta.url), "utf8"));
  return { name, light: name.endsWith("-day"), colors: { border: "#808080", ...Object.fromEntries(ansi.map((c, i) => [`ansi${i}`, c])), ...colors, ...PANELS[name] } };
});
const colorsOf = (name) => THEMES.find((t) => t.name === name).colors;
const KEYS = Object.keys(SCENES);
const extra = (key, label, status) => ({ ...withLook(sceneList({ [key]: { ...SCENES.hoth, label, status } }), {})[0], key });
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

async function open({ scene = "endor", theme = "endor-night", shared = {}, scenes = withLook(sceneList(SCENES), {}) } = {}) {
  resetHost();
  host.themeJson = JSON.stringify(colorsOf(theme));
  host.themes = THEMES;
  host.props = { overlay: "ov1" };
  Object.assign(host.shared, { "kit.scenes": scenes, "kit.scene": scene, "kit.appearance": "system", "kit.rotate": { choice: "off", minutes: 0 } }, shared);
  const cx = fakeCx();
  cx.settle = flush; // the command loop never ends
  const u = await windowed(cx, () => { const v = new KitScenes(); v.init({}, cx); return v; }, flush);
  u.cx = cx;
  u.click = async (id) => { const el = u.byId(id); assert.ok(el, `${id} is drawn`); call(el, "on_click")({ click_count: 1 }, cx); u.draw(); await cx.advance(1); await flush(); u.draw(); };
  u.rest = async (ms = 1000) => { await cx.advance(ms); u.draw(); };
  u.rows = () => walk(u.root).filter((e) => call(e, "role") === "list_box_option");
  u.names = () => u.rows().map((e) => call(e, "id").replace("scene-", ""));
  u.here = () => u.rows().filter((e) => call(e, "aria_selected") === true).map((e) => call(e, "id").replace("scene-", ""));
  u.said = (id) => call(u.byId(id), "accessibility_label");
  u.texts = () => walk(u.root).flatMap((e) => e.calls.filter(([k]) => k === "child").map(([, c]) => c)).filter((c) => typeof c === "string");
  u.pictures = () => walk(u.root).map((e) => call(e, "image_path")).filter(Boolean);
  return u;
}
const SETS = ["kit.sceneWant", "kit.appearanceWant", "kit.rotateWant"];
/** Nothing was asked of herdr-signals. */
const untouched = (why) => assert.deepEqual(host.sets.filter(([k]) => SETS.includes(k)), [], why);

test("it opens on the shown scene with the keyboard on the list, all eighteen listed in catalog order", async () => {
  const u = await open();
  assert.equal(u.at(), "(dialog)");
  assert.deepEqual(u.names(), KEYS);
  assert.deepEqual(u.here(), ["endor"]);
  assert.ok(u.texts().includes("All scenes"));
  untouched();
});

test("down moves the selection and the preview with it, and nothing is applied until Enter", async () => {
  const u = await open();
  await u.key("down");
  await u.key("down");
  assert.deepEqual(u.here(), ["dagobah"]);
  assert.ok(u.texts().includes("≈ Dagobah"));
  untouched("moving");
  assert.deepEqual(host.closed, []);
  await u.key("enter");
  assert.equal(host.shared["kit.sceneWant"], "dagobah:auto");
  assert.deepEqual(host.closed, ["ov1"]);
});

test("a click on a scene only selects it; Use this scene applies it", async () => {
  const u = await open();
  await u.click("scene-kessel");
  assert.deepEqual(u.here(), ["kessel"]);
  untouched("a click selects");
  assert.deepEqual(host.closed, []);
  await u.click("scene-use");
  assert.equal(host.shared["kit.sceneWant"], "kessel:auto");
  assert.deepEqual(host.closed, ["ov1"]);
});

test("Cancel and esc close with nothing asked, whatever was moved, searched, starred or previewed", async () => {
  for (const leave of [(u) => u.click("scene-cancel"), (u) => u.key("escape")]) {
    const u = await open();
    await u.key("down"); await u.click("look-day"); await u.click("scene-favorite");
    await u.type("hoth"); await u.key("down");
    await leave(u);
    assert.deepEqual(host.closed, ["ov1"]);
    untouched();
  }
});

test("the scene already shown says so in place of the button, and Enter on it just closes; a kept look can still be let go", async () => {
  const u = await open();
  assert.equal(u.byId("scene-use"), undefined);
  assert.ok(u.texts().includes("● Shown now"));
  await u.key("enter");
  untouched();
  assert.deepEqual(host.closed, ["ov1"]);
  const kept = await open({ shared: { "kit.scenePin": "day" } });
  assert.ok(kept.byId("scene-use"));
  assert.ok(kept.texts().includes("this scene is kept in its day look"));
  await kept.key("enter");
  assert.equal(host.shared["kit.sceneWant"], "endor:auto");
});

test("typing a scene's name finds it from the list, as in the jump picker, and changes no setting, star or look", async () => {
  for (const k of KEYS) {
    const u = await open({ scene: k === "endor" ? "hoth" : "endor" });
    const name = SCENES[k].label.toLowerCase();
    for (const c of name) await u.key(c === " " ? "space" : c);
    assert.equal(u.v.search.value(), name, "the box shows what was typed");
    assert.ok(u.names().includes(k), `${name}: ${u.names()}`);
    assert.equal(u.at(), "(dialog)", "the keyboard stays on the list, so its rows are read out");
    untouched(name);
    assert.deepEqual(host.shared["kit.sceneFavorites"] ?? [], []);
    assert.equal(u.said("look-night"), "Night pictures, selected");
    assert.deepEqual(host.closed, []);
  }
});

test("no single key that types changes a setting, a star or the look, on the list or on a button; it goes to the search", async () => {
  for (const c of "abcdefghijklmnopqrstuvwxyz0123456789") {
    for (const stop of [null, "Day pictures", "Rotate: Hourly"]) {
      const u = await open();
      while (stop && u.at() !== stop) await u.key("tab");
      await u.key(c);
      assert.equal(u.v.search.value(), c);
      assert.equal(u.at(), "(dialog)", "Enter now uses the match, not the button left behind");
      untouched(`${c} on ${stop}`);
      assert.deepEqual(host.shared["kit.sceneFavorites"] ?? [], []);
      assert.equal(u.said("look-night"), "Night pictures, selected");
    }
  }
});

test("typing on the list: backspace takes back a letter, Enter uses the match, a chord types nothing", async () => {
  const u = await open();
  await u.type("hox"); await u.key("backspace");
  assert.equal(u.v.search.value(), "ho");
  assert.deepEqual(u.here(), ["hoth"]);
  call(u.root, "on_key_down")({ keystroke: "cmd-a", key_char: "a" }, u.cx);
  call(u.root, "on_key_down")({ keystroke: "alt-r", key_char: "®" }, u.cx);
  assert.equal(u.v.search.value(), "ho");
  await u.key("enter");
  assert.equal(host.shared["kit.sceneWant"], "hoth:auto");
  assert.deepEqual(host.sets.filter(([k]) => k === "kit.appearanceWant" || k === "kit.rotateWant"), []);
  const v = await open();
  await v.key("backspace"); await v.key("space");
  assert.equal(v.v.search.value(), "", "nothing to take back, and a first space finds nothing");
});

test("space on a button is the button's, never a letter", async () => {
  const u = await open();
  await u.type("ho");
  while (u.at() !== "Day pictures") await u.key("tab");
  await u.key("space");
  assert.equal(u.v.search.value(), "ho");
  assert.equal(u.at(), "Day pictures");
});

test("the hint says typing finds, Tab reaches the rest, and names no letter", async () => {
  const u = await open();
  const hint = u.texts().find((x) => x.includes("esc cancels"));
  assert.match(hint, /^type to find · /);
  assert.match(hint, /tab/);
  assert.doesNotMatch(hint, /f star|n\/d|a\/r/);
});

test("search: / or a click reaches it, letters type and are no shortcut there, and the first match is selected", async () => {
  const u = await open();
  await u.key("/");
  assert.equal(u.at(), "Find a scene by name");
  await u.type("bespin");
  assert.equal(u.v.search.value(), "bespin");
  assert.deepEqual(u.names(), ["bespin"]);
  assert.deepEqual(u.here(), ["bespin"]);
  untouched("n and d and a and r and f are letters here");
  assert.deepEqual(host.shared["kit.sceneFavorites"] ?? [], []);
  const v = await open();
  await v.click("scene-find");
  assert.equal(v.at(), "Find a scene by name");
});

test("search: Enter in the box uses the selected match; down goes on to the list, where / comes back", async () => {
  const u = await open();
  await u.key("/"); await u.type("ho"); await u.key("enter");
  assert.equal(host.shared["kit.sceneWant"], "hoth:auto");
  const v = await open();
  await v.key("/"); await v.type("a");
  const names = v.names();
  assert.ok(names.length > 1, names.join());
  await v.key("down");
  assert.equal(v.at(), "(dialog)", "the list has the keyboard, so its rows are read out");
  assert.deepEqual(v.here(), [names[1]]);
  await v.key("/");
  assert.equal(v.at(), "Find a scene by name");
});

test("search: the clear button is there only with something typed, and clearing keeps the selection", async () => {
  const u = await open();
  assert.equal(u.byId("scene-clear"), undefined);
  await u.key("/"); await u.type("kes");
  assert.equal(u.said("scene-clear"), "Clear the search");
  await u.key("tab");
  assert.equal(u.at(), "Clear the search");
  await u.key("enter");
  assert.deepEqual(u.names(), KEYS);
  assert.deepEqual(u.here(), ["kessel"]);
  assert.equal(u.at(), "Find a scene by name", "the button went, so the keyboard is back in the box");
  untouched();
});

test("search: no match says so and offers them all; Enter then applies nothing", async () => {
  const u = await open();
  await u.key("/"); await u.type("zzz");
  assert.deepEqual(u.names(), []);
  assert.ok(u.texts().includes("No scene matches “zzz”"));
  await u.key("enter");
  await u.key("down");
  untouched();
  assert.deepEqual(host.closed, []);
  assert.ok(u.texts().includes("✦ Endor"), "the preview keeps its scene");
  assert.equal(u.byId("scene-use"), undefined, "nor by the button");
  assert.equal(u.byId("scene-favorite"), undefined);
  await u.click("scene-show-all");
  assert.deepEqual(u.names(), KEYS);
  const v = await open();
  await v.key("down"); await v.type("zzz");
  assert.equal(v.byId("scene-use"), undefined, "a scene not shown now, and not in the list");
  v.v.press("enter", v.cx);
  untouched();
  assert.deepEqual(host.shared["kit.sceneFavorites"] ?? [], []);
});

test("favorites: the row's star and the ★ button both star; they list first in the order starred and stay selected", async () => {
  const u = await open();
  await u.click("scene-favorite");
  await u.click("scene-star-kessel");
  assert.deepEqual(u.here(), ["endor"], "starring another row selects nothing");
  await u.click("scene-hoth");
  await u.click("scene-favorite");
  assert.deepEqual(host.shared["kit.sceneFavorites"], ["endor", "kessel", "hoth"]);
  assert.deepEqual(u.names().slice(0, 3), ["endor", "kessel", "hoth"]);
  assert.deepEqual(u.names().slice(3), KEYS.filter((k) => !["endor", "kessel", "hoth"].includes(k)));
  assert.deepEqual(u.here(), ["hoth"]);
  assert.ok(u.texts().includes("★ Favorites"));
  await u.click("scene-favorite");
  assert.deepEqual(host.shared["kit.sceneFavorites"], ["endor", "kessel"]);
  untouched();
});

test("favorites: a picker opened later lists them, and a scene since gone stays starred", async () => {
  const u = await open({ shared: { "kit.sceneFavorites": ["gone", "naboo"] } });
  assert.equal(u.names()[0], "naboo");
  await u.click("scene-favorite");
  assert.deepEqual(host.shared["kit.sceneFavorites"], ["gone", "naboo", "endor"]);
});

test("preview: day and night both show, each with a sample terminal, a waiting row and a done row", async () => {
  const u = await open();
  for (const mode of ["night", "day"]) {
    const pane = u.byId(`preview-${mode}`);
    const said = words(pane, { bg: "#000000", ink: "#ffffff", opacity: 1 }).map((w) => w.text).join(" | ");
    for (const w of ["tests passed", "waiting 1m", "done 5m ago", "✋", "✓"]) assert.ok(said.includes(w), `${mode}: ${w} in ${said}`);
  }
});

test("preview: the rail's real colours: its glass over the picture, the card fill, the needs-you and done outlines", async () => {
  const u = await open({ scene: "hoth" });
  await u.click("scene-mustafar");
  for (const [mode, key] of [["night", "dark"], ["day", "light"]]) {
    const c = colorsOf(SCENES.mustafar.theme[key]);
    const fills = walk(u.byId(`preview-${mode}`)).map((e) => call(e, "bg"));
    const edges = walk(u.byId(`preview-${mode}`)).map((e) => call(e, "border_color"));
    assert.ok(fills.includes(glassTint("mustafar", mode === "day", 0.8, "rail")), "the rail's glass");
    assert.ok(fills.includes(`${c.background}73`), "a terminal at 45%");
    assert.ok(fills.includes(c.raised), "the card");
    assert.ok(edges.includes(SCENES.mustafar.needs[key]), "needs you");
    assert.ok(edges.includes(c.done), "done");
  }
});

test("preview: every word on a card and on the Night and Day buttons reads 4.5:1, in every scene", async () => {
  const u = await open();
  let n = 0;
  for (const k of KEYS) {
    await u.click(`scene-${k}`);
    for (const mode of ["night", "day"]) {
      for (const id of [`sample-rail-${mode}`, `look-${mode}`]) {
        // The rail's glass can lie over any picture; the cards and the button are solid.
        for (const bg of ["#000000", "#ffffff"]) for (const w of words(u.byId(id), { bg, ink: "#808080", opacity: 1 })) {
          if (!/[\p{L}\p{N}]/u.test(w.text)) continue; // a mark beside its word
          assert.ok(w.ratio >= 4.5, `${k} ${mode}: "${w.text}" ${w.ratio.toFixed(2)}`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 36 * 6);
});

test("the dialog's own words read 4.5:1 in every scene's theme", async () => {
  for (const { name } of THEMES) {
    const u = await open({ theme: name, shared: { "kit.sceneFavorites": ["endor"] } });
    const bg = colorsOf(name).background;
    for (const id of ["scene-side", "scene-head", "scene-settings"]) {
      for (const w of words(u.byId(id), { bg, ink: colorsOf(name).foreground, opacity: 1 })) {
        if (/[\p{L}\p{N}]/u.test(w.text)) assert.ok(w.ratio >= 4.5, `${name}: "${w.text}" ${w.ratio.toFixed(2)}`);
      }
    }
  }
});

test("large pictures load only for a scene the keyboard rests on; the list draws small ones", async () => {
  const u = await open();
  const large = () => u.pictures().filter((p) => !p.includes("/thumbs/"));
  assert.deepEqual(large(), [], "none at once");
  assert.equal(u.pictures().length, 18 + 2, "a small one a row, and two standing in for the large");
  for (let i = 0; i < 10; i++) { await u.key("down"); assert.deepEqual(large(), []); }
  await u.rest();
  assert.deepEqual(large(), [SCENES[u.here()[0]].walls.dark, SCENES[u.here()[0]].walls.light]);
  await u.key("up");
  assert.deepEqual(large(), [], "moving on drops them");
});

test("Night and Day: a click chooses the list's pictures, and nothing else", async () => {
  const u = await open();
  const list = () => walk(u.byId("scene-list")).map((e) => call(e, "image_path")).filter(Boolean);
  assert.ok(list().every((p) => !p.endsWith("-day.jpg")));
  assert.equal(u.said("look-night"), "Night pictures, selected");
  assert.equal(u.said("look-day"), "Day pictures");
  await u.click("look-day");
  assert.ok(list().every((p) => p.endsWith("-day.jpg")));
  assert.equal(u.said("look-day"), "Day pictures, selected");
  assert.equal(call(u.byId("look-day"), "aria_selected"), true);
  assert.equal(call(u.byId("look-night"), "aria_selected"), false);
  await u.click("look-night");
  assert.equal(u.said("look-night"), "Night pictures, selected");
  untouched();
});

test("Night and Day by keyboard: Enter switches the look and applies nothing, and the arrows, Return and Escape go on as before", async () => {
  const u = await open();
  while (u.at() !== "Day pictures") await u.key("tab");
  await u.key("enter");
  assert.equal(u.at(), "Day pictures, selected", "the keyboard stays, and the new state is in the name");
  assert.equal(u.said("look-night"), "Night pictures");
  await u.key("down");
  assert.equal(u.at(), "(dialog)");
  assert.equal(u.said("scene-hoth"), "Hoth, day pictures");
  untouched("moving and previewing");
  assert.deepEqual(host.closed, []);
  await u.key("enter");
  assert.equal(host.shared["kit.sceneWant"], "hoth:auto");
  assert.deepEqual(host.closed, ["ov1"]);
});

test("the pictures follow the look on screen until Night or Day is chosen", async () => {
  const u = await open({ theme: "endor-day" });
  assert.equal(u.said("look-day"), "Day pictures, selected");
  host.themeJson = JSON.stringify(colorsOf("endor-night"));
  u.draw();
  assert.equal(u.said("look-night"), "Night pictures, selected");
  await u.click("look-day");
  assert.equal(u.said("look-day"), "Day pictures, selected");
});

test("spoken: the list, each row, the search box, the star, Night and Day, Use and Cancel each have a role, a name and a state", async () => {
  const u = await open({ shared: { "kit.sceneFavorites": ["endor"] } });
  assert.equal(call(u.root, "role"), "dialog");
  assert.equal(call(u.root, "accessibility_label"), "Scene picker");
  assert.equal(call(u.byId("scene-list"), "role"), "list_box");
  assert.equal(u.said("scene-list"), "Scenes");
  assert.equal(u.rows().length, 18);
  assert.equal(u.said("scene-endor"), "Endor, favorite, shown now, night pictures");
  assert.equal(u.said("scene-hoth"), "Hoth");
  const active = () => u.rows().filter((e) => e.calls.some(([k]) => k === "aria_active_descendant")).map((e) => call(e, "id"));
  assert.deepEqual(active(), ["scene-endor"], "the row a screen reader reads while the list has the keyboard");
  assert.equal(u.said("scene-favorite"), "Favorite: Endor, selected");
  assert.equal(call(u.byId("scene-favorite"), "aria_selected"), true);
  await u.click("scene-hoth");
  assert.deepEqual(active(), ["scene-hoth"]);
  assert.equal(u.said("scene-hoth"), "Hoth, night pictures");
  assert.equal(u.said("scene-favorite"), "Favorite: Hoth");
  assert.equal(u.said("scene-star-hoth"), "Favorite: Hoth");
  assert.equal(u.said("scene-use"), "Use this scene: Hoth");
  assert.equal(u.said("scene-cancel"), "Cancel: keep the scene as it is");
  for (const id of ["scene-favorite", "scene-use", "scene-cancel", "look-night", "look-day"]) {
    const el = u.byId(id);
    assert.equal(call(el, "role"), "button", id);
    assert.equal(call(el, "tab_index"), 0, id);
    assert.ok(call(el, "focus"), `${id} shows the keyboard`);
  }
});

test("Tab goes round the search box, the scene's buttons, the looks and the settings, in reading order", async () => {
  const u = await open();
  await u.key("down");
  const seen = await u.go("tab", 14);
  assert.deepEqual(seen, [
    "Find a scene by name", "Favorite: Hoth", "Cancel: keep the scene as it is", "Use this scene: Hoth", "Night pictures, selected", "Day pictures",
    "Appearance: Follow Mac, selected", "Appearance: Light", "Appearance: Dark",
    "Rotate: Off, selected", "Rotate: Hourly", "Rotate: Every 4 hours", "Rotate: Daily", "(dialog)",
  ]);
  untouched("Tab alone changes nothing");
});

test("Enter on a button is the button's; an arrow then goes back to the scenes", async () => {
  const u = await open();
  while (u.at() !== "Appearance: Light") await u.key("tab");
  await u.key("enter");
  assert.equal(host.shared["kit.appearanceWant"], "light");
  assert.equal(host.shared["kit.sceneWant"] ?? null, null);
  assert.deepEqual(host.closed, []);
  await u.key("down");
  assert.equal(u.at(), "(dialog)");
  assert.deepEqual(u.here(), ["hoth"]);
});

test("a favorite in words and shape: its star is filled and the button says so", async () => {
  const u = await open();
  const word = () => u.byId("scene-favorite").calls.filter(([k]) => k === "child").map(([, c]) => c).join("");
  assert.equal(word(), "☆ Add to favorites");
  while (u.at() !== "Favorite: Endor") await u.key("tab");
  await u.key("enter");
  assert.equal(word(), "★ Favorite");
  assert.equal(call(u.byId("scene-star-endor"), "child"), "★");
  assert.equal(call(u.byId("scene-star-hoth"), "child"), "☆");
});

test("an overlay's scenes are listed after core's under More scenes; a declined one says so, a shown one too", async () => {
  const scenes = [...withLook(sceneList(SCENES), {}), extra("no", "Nope", "declined"), extra("tri", "Trial", "trial")];
  const u = await open({ scenes, scene: "no" });
  assert.deepEqual(u.names(), [...KEYS, "tri", "no"]);
  assert.deepEqual(u.here(), ["no"], "it opens on the shown scene");
  const row = words(u.byId("scene-no"), { bg: "#000000", ink: "#ffffff", opacity: 1 }).map((w) => w.text);
  assert.ok(row.includes("declined") && row.includes("shown"), row.join());
  assert.ok(u.texts().includes("More scenes"));
});

test("the selected row is scrolled to: on opening, on a move, and when a star moves it", async () => {
  const u = await open({ scene: "utapau" });
  assert.equal(u.v.scroll.scrolled.at(-1), 18, "seventeen scenes and a heading above it");
  await u.key("home");
  assert.equal(u.v.scroll.scrolled.at(-1), 0, "the heading over the first shows too");
  await u.key("end");
  await u.click("scene-favorite");
  assert.equal(u.v.scroll.scrolled.at(-1), 0, "it is the first favorite now");
  // A lower group's first row: asking for the heading over it could leave the row itself under the fold.
  await u.key("down");
  assert.deepEqual(u.here(), ["tatooine"]);
  assert.equal(u.v.scroll.scrolled.at(-1), 3, "a heading, the favorite, a heading, then the row");
  const v = await open({ scenes: [...withLook(sceneList(SCENES), {}), extra("tri", "Trial", "trial")] });
  await v.key("end");
  assert.equal(v.v.scroll.scrolled.at(-1), 20, "the row, not its heading at 19");
});

test("close frees the scroll handle and the search box, and leaves a newer picker's flag alone", async () => {
  const u = await open();
  assert.equal(host.shared["kit.scenesOpen"], "ov1");
  const { scroll, search } = u.v;
  await u.v.close();
  assert.ok(scroll.released && search.released);
  assert.equal(host.shared["kit.scenesOpen"], null);
  const v = await open();
  host.shared["kit.scenesOpen"] = "ov2";
  await v.v.close();
  assert.equal(host.shared["kit.scenesOpen"], "ov2");
  await v.rest(); // a large picture still due draws nothing and throws nothing
});

test("the Appearance and Rotate rows: the setting shown by shape and word, a choice asked for and shown at once", async () => {
  const u = await open({ shared: { "kit.appearance": "dark", "kit.rotate": { choice: "daily", minutes: 45 } } });
  const word = (id) => call(u.byId(id), "child");
  assert.deepEqual(["system", "light", "dark"].map((k) => word(`appearance-${k}`)), ["Follow Mac", "Light", "● Dark"]);
  assert.equal(word("rotate-custom"), "Every 45 min");
  await u.click("appearance-system");
  assert.equal(host.shared["kit.appearanceWant"], "system");
  assert.equal(word("appearance-system"), "● Follow Mac", "before herdr-signals has written it");
  await u.click("appearance-light");
  assert.equal(host.shared["kit.appearanceWant"], "light");
  await u.click("rotate-custom");
  assert.equal(host.shared["kit.rotateWant"], "custom");
  await u.rest(3_500);
  assert.equal(word("appearance-dark"), "● Dark", "it never landed, so the setting as it is");
  assert.deepEqual(host.closed, []);
});

test("scenes published by an older herdr-signals, with no colours to show, still list and draw", async () => {
  const bare = sceneList(SCENES).map(({ theme, ...s }) => s);
  const u = await open({ scenes: bare });
  assert.equal(u.names().length, 18);
  await u.rest();
  assert.ok(u.byId("preview-night"));
  const none = await open({ scenes: null });
  assert.deepEqual(none.names(), []);
  await none.key("enter");
  await none.key("f");
  await none.key("backspace");
  untouched();
});
