// Every mod's init() and render() under Herdr's check: `herdr-app check` runs both for real, and
// the stubs throw where Herdr's own would (track_focus without a FocusHandle, for one).
// CI has no herdr-app, so this is what fails a regression there.
import { host, fakeCx, resetHost } from "./support/herdr-stub.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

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

// Herdr gives init() no props for a layout block: they come from props(). A mod that reads its argument works in a
// dialog and is empty in the layout, so here the argument throws at any touch.
const untouchable = (name) => {
  const no = (what) => () => { throw new Error(`${name} reads init()'s argument (${what}): read props() instead`); };
  return new Proxy({}, { get: no("get"), has: no("has"), ownKeys: no("ownKeys"), getOwnPropertyDescriptor: no("ownKeys") });
};
/** The name a main.js gives init()'s first argument, when anything but init()'s own list names it; else null. */
export function usesInitArg(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
  const list = /^\s+(?:async )?init\(([^)]*)\)\s*\{/m.exec(code)?.[1] ?? "";
  const first = list.replace(/,\s*\w+\s*$/, "").trim();
  if (!first || (first === list.trim() && first === "cx")) return null;
  if (!/^\w+$/.test(first)) return first; // taken apart or given a default: that reads it
  return code.match(new RegExp(`\\b${first}\\b`, "g")).length > 1 ? first : null;
}

for (const name of views) {
  test(`${name} takes its block's props from props(), never from init()'s argument`, async () => {
    const { default: Mod } = await import(new URL(`${name}/main.js`, MODS));
    if (typeof Mod !== "function") return;
    assert.equal(usesInitArg(readFileSync(new URL(`${name}/main.js`, MODS), "utf8")), null);
    const log = console.log;
    console.log = () => {};
    try {
      for (const checking of [true, false]) {
        resetHost();
        host.themeJson = THEME;
        host.checking = checking;
        const view = new Mod();
        await view.init?.(untouchable(name), fakeCx());
      }
    } finally { console.log = log; }
  });
}

test("the props guard sees an argument that is read, spread, taken apart or passed on", () => {
  const mod = (list, body = "") => `export default class A extends View {\n  init(${list}) {\n    ${body}\n  }\n}`;
  for (const [list, body] of [["p, cx", "this.a = p?.layout;"], ["p, cx", "const q = props() ?? p;"], ["{ layout }, cx", ""], ["p = {}, cx", ""], ["p", "use(p)"]]) {
    assert.ok(usesInitArg(mod(list, body)), `${list}: ${body}`);
  }
  for (const [list, body] of [["_props, cx", "this.a = props()?.layout; // _props is empty"], ["", ""], ["cx", "cx.notify()"]]) assert.equal(usesInitArg(mod(list, body)), null, list);
  assert.throws(() => untouchable("a").layout, /a reads init\(\)'s argument/);
  assert.throws(() => ({ ...untouchable("a") }), /init\(\)'s argument/);
});
