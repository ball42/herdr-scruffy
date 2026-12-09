// Every mod's init() and render() under Herdr's check: `herdr-app check` runs both for real, and
// the stubs throw where Herdr's own would (track_focus without a FocusHandle, for one).
// CI has no herdr-app, so this is what fails a regression there.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, existsSync } from "node:fs";

const MODS = new URL("../herdr/mods/", import.meta.url);
const THEME = JSON.stringify({ background: "#101010", foreground: "#eeeeee", muted: "#999999", border: "#333333", hover: "#222222", dim: "#777777", working: "#aaaa00", raised: "#181818", accent: "#4488ff" });
// Herdr gives each mod a localStorage (kit-tabs keeps its panels there).
globalThis.localStorage ??= (() => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; })();
// A link-only mod has no main.js, so there is nothing for the check to start.
const views = readdirSync(MODS).filter((m) => existsSync(new URL(`${m}/main.js`, MODS)));

for (const name of views) {
  test(`${name} inits and renders while herdr-app is checking`, async () => {
    const { default: Mod } = await import(new URL(`${name}/main.js`, MODS));
    if (typeof Mod !== "function") return; // a link-only or headless mod: nothing to render
    resetHost();
    host.themeJson = THEME;
    host.checking = true;
    const cx = fakeCx();
    const view = new Mod();
    await view.init?.({}, cx);
    if (view.render) assert.ok(view.render(cx), `${name} render returned nothing`);
  });
}
