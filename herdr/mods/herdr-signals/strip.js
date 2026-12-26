// The bottom strip's counts: "✋ 2 NEEDS YOU · 14m", "3 asks" behind the scene's
// glyph (twin suns over a dune on Tatooine, a fir with fireflies on Endor, a
// typed one elsewhere) and "✓ 1 DONE".
// Each is a button: blocked and done go to the most urgent Claude, asks to the
// next Claude with an open card, ready to the next with a merge-ready PR
// (main.js passes onUrgent, onAsks and onReady).
import { div, image, svg } from "gpui-kit";
import { focusLabel, focusOn, heldLabel } from "./focus.js";
import { isLight } from "./grid.js";
import { asksText, sceneFor } from "./scenes.js";
import { ICON_PX, METER_TEXT, tighterReading } from "./strip-fit.js";

// kit-rail's tree and dune line, the ones its fireflies and suns glyphs draw.
const TREE_SVG = "mods/kit-rail/tree.svg";
const DUNES_SVG = "mods/kit-rail/dunes.svg";

// Under a minute the age is noise: a prompt you are about to answer.
const AGE_AFTER_MS = 60_000;

/** "14m", "1h 5m": how long ago `since` was, in the rail's and deck's words. null under a minute. */
export function waitAge(since, now) {
  if (typeof since !== "number" || now - since < AGE_AFTER_MS) return null;
  const m = Math.floor((now - since) / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}

/** The blocked count's text: "✋ 2 NEEDS YOU", with " · 14m" once the oldest has waited a minute. */
export function blockedLabel(s, now) {
  const age = waitAge(s.oldest_since, now);
  return `✋ ${s.blocked} NEEDS YOU${age ? ` · ${age}` : ""}`;
}

/** Gives something the pointer can press its role and spoken name, which carries its state in words: a glyph is read out by its own long name. */
export const spokenButton = (el, say) => el.role("button").accessibility_label(say);

const agentsWord = (n) => `${n} ${n === 1 ? "agent" : "agents"}`;
const clickTo = (where, key) => `Click to go to ${where}${key ? ` (${key})` : ""}.`;

/** Each count's tooltip: what it counts, then what a click does, with its key's keycaps when it has one. */
const TIPS = {
  blocked(s, now, key) {
    const age = waitAge(s.oldest_since, now);
    const one = s.blocked === 1;
    return `${agentsWord(s.blocked)} can't go on without you${age ? `, ${one ? "" : "the longest "}waiting for ${age}` : ""}. ${clickTo(one ? "it" : "the most urgent one", key)}`;
  },
  asks: (n, key) => `${agentsWord(n)} ${n === 1 ? "has" : "have"} an ask for you: a command to run, a decision to make or a question to answer. ${clickTo(n === 1 ? "it" : "the next one", key)}`,
  done(s, n, key) {
    // The click is the most urgent agent's, so a blocked one comes before any of these.
    const where = s.blocked > 0 ? "the most urgent agent, one that needs you first" : s.done === 1 ? "it" : "the first one";
    return `${agentsWord(n)} finished, and you haven't looked at ${n === 1 ? "it" : "them"} since. ${clickTo(where, key)}`;
  },
  ready: (n, key) => `${agentsWord(n)} finished with ${n === 1 ? "its PR" : "their PRs"} approved and checks passing. ${clickTo("the next one", key)}`,
  held: (n) => `${agentsWord(n)} finished while you focus. ${n === 1 ? "It is" : "They are"} listed when focus ends; a click here does nothing.`,
};

/** Each count as a screen reader says it: the tooltip's words are too many to hear on every pass. */
const SAYS = {
  blocked(s, now) {
    const age = waitAge(s.oldest_since, now);
    return `${agentsWord(s.blocked)} ${s.blocked === 1 ? "needs" : "need"} you${age ? `, ${s.blocked === 1 ? "" : "the longest "}waiting for ${age}` : ""}`;
  },
  asks: (n) => `${agentsWord(n)} ${n === 1 ? "has" : "have"} an ask for you`,
  done: (n) => `${agentsWord(n)} finished`,
  ready: (n) => `${agentsWord(n)} ready to merge`,
};

/**
 * The counts as buttons. Blocked and done go to the most urgent Claude
 * (`onUrgent`); the asks count goes to the next Claude with an open card
 * (`onAsks`, falling back to `onUrgent`). `scene` is the kit.scene key, for the asks glyph.
 * `keys` is the keycaps of the keys that do the same: {urgent, ask, ready} (view-key.js countKeys).
 */
export function stripCounts(t, s, onUrgent, asks = 0, now = Date.now(), onAsks = onUrgent, scene = null, onReady = onUrgent, short = false, keys = {}) {
  const count = (id, color, text, go, tip, say) => spokenButton(div().id(id), say).flex_none().px(4).rounded(4).cursor_pointer().text_color(color)
    .hover((st) => st.bg(t.hover))
    .on_click((_e, cx) => go(cx))
    .tooltip(tip)
    .child(text);
  const out = [];
  if (s.blocked > 0) out.push(count("strip-blocked", t.blocked, short ? `✋ ${s.blocked}` : blockedLabel(s, now), onUrgent, TIPS.blocked(s, now, keys.urgent), SAYS.blocked(s, now)));
  if (asks > 0) out.push(count("strip-asks", t.foreground, asksLabel(t, asks, scene, short), onAsks, TIPS.asks(asks, keys.ask), SAYS.asks(asks)));
  const ready = s.ready ?? 0;
  // Ready is a subset of done, shown apart so one Claude isn't counted twice.
  if (s.done - ready > 0) out.push(count("strip-done", t.done, doneLabel(s, short), onUrgent, TIPS.done(s, s.done - ready, keys.urgent), SAYS.done(s.done - ready)));
  if (ready > 0) out.push(count("strip-ready", t.done, readyLabel(ready, short), onReady, TIPS.ready(ready, keys.ready), SAYS.ready(ready)));
  // Focus mode holds done Claudes: shown, but muted and not a button.
  if (s.held > 0) out.push(div().id("strip-held").px(4).text_color(t.muted).tooltip(TIPS.held(s.held)).child(heldLabel(s.held)));
  return out;
}

/** "✓ 2 DONE": finished Claudes, not counting the ready ones. */
export const doneLabel = (s, short = false) => `✓ ${s.done - (s.ready ?? 0)}${short ? "" : " DONE"}`;

/** "✓✓ 1 READY": finished with an approved PR and passing checks. The doubled tick and the word tell it from DONE without colour. */
export const readyLabel = (n, short = false) => `✓✓ ${n}${short ? "" : " READY"}`;

/**
 * The count strings the left group draws at a level, for the fit budget. `short` (icons) is the
 * glyph and number alone: ✋ 2, ☀☀ 3, ✓ 1, ✓✓ 1 (the glyphs carry the state, as the words do in full).
 * Asks and ready use two-digit stand-ins, so the budget errs wide.
 */
export function countLabels(s, now, asks, short, scene = null) {
  const glyph = asksText(sceneFor(scene).asks);
  const ready = s.ready ?? 0;
  return [
    s.blocked > 0 ? (short ? `✋ ${s.blocked}` : blockedLabel(s, now)) : null,
    asks > 0 ? `${glyph} 00${short ? "" : " asks"}` : null,
    s.done - ready > 0 ? doneLabel(s, short) : null,
    ready > 0 ? readyLabel(0, short).replace("0", "00") : null,
    s.held > 0 ? heldLabel(s.held) : null,
  ];
}

/** The focus toggle: "◎ focus", or "◎ focusing 23m" (in the foreground colour) while on. */
export function focusButton(t, focus, now, onToggle, short = null) {
  const on = focusOn(focus);
  const say = `Focus mode, ${on ? focusLabel(focus, now).replace("◎ focusing ", "on for ").replace("◎ focusing", "on") : "off"}`;
  return spokenButton(div().id("focus-toggle"), say).px(8).rounded(4).cursor_pointer().text_color(on ? t.foreground : t.muted)
    .hover((st) => st.text_color(t.foreground))
    .tooltip(on ? "Finished agents are held until focus ends. Click to end focus." : "Hold finished agents' alerts; blocked ones still alert.")
    .child(on || short === null ? focusLabel(focus, now) : short)
    .on_click(() => onToggle());
}

/** The share toggle: "◍ share", or "◍ sharing" (in the foreground colour) while names are masked. `short` is the narrower text (strip-fit.js). */
export function shareButton(t, on, onToggle, short = null) {
  return spokenButton(div().id("share-toggle"), on ? "Share mode, on: names are hidden" : "Share mode, off").px(8).rounded(4).cursor_pointer().text_color(on ? t.foreground : t.muted)
    .hover((st) => st.text_color(t.foreground))
    .tooltip(on ? "Names are hidden for sharing the screen. Herdr's own menus and boxes may still show some. Click to stop sharing." : "Hide names (spaces, tabs, agents, questions, commands) for a screen share or screenshot. Herdr's own menus and boxes may still show some.")
    .child(on || short === null ? (on ? "◍ sharing" : "◍ share") : short)
    .on_click(() => onToggle());
}

/** The one-minute digest line after focus ends; a click goes to the first finished Claude. Null once expired. */
export function digestLine(t, digest, now, onGo) {
  if (!digest || now >= digest.until) return null;
  return spokenButton(div().id("focus-digest"), `${agentsWord(digest.count)} finished while you focused, ${digest.minutes}`).px(4).rounded(4).cursor_pointer().text_color(t.done)
    .hover((st) => st.bg(t.hover))
    .on_click((_e, cx) => onGo(cx))
    .tooltip(`What finished while focus mode was on. ${clickTo("the first of them")}`)
    .child(`✓ ${digest.count} finished while you focused (${digest.minutes})`);
}

/**
 * "3 asks" behind the scene's glyph: on Tatooine two suns, pale and needs-you, setting
 * over a dune line; on Endor a small fir with a firefly; elsewhere the typed glyph
 * ("❄ 3 asks"). `scene` is a scene key; unknown or null gives the default scene's glyph.
 */
export function asksLabel(t, asks, scene = null, short = false) {
  const words = short ? `${asks}` : `${asks} ${asks === 1 ? "ask" : "asks"}`;
  const glyph = sceneFor(scene).asks;
  if (glyph === "suns") {
    const own = sceneFor(scene).strip?.[isLight(t.background) ? "light" : "dark"] ?? {};
    const sun = (left, top, color) => div().absolute().left(left).top(top).size(5).rounded(5).bg(color);
    const suns = div().relative().flex_none().w(13).h(12)
      .child(sun(1, 3, own.sun ?? t.foreground))
      .child(sun(6, 3, t.blocked))
      .child(svg(DUNES_SVG).absolute().left(0).top(0).size(12).text_color(own.dune ?? t.accent));
    return div().flex().items_center().gap(4).child(suns).child(words);
  }
  if (glyph !== "fireflies") return `${glyph} ${words}`;
  const fir = div().relative().flex_none().w(12).h(12)
    .child(svg(TREE_SVG).absolute().left(0).top(0).w(8).h(12).text_color(t.accent))
    .child(div().absolute().left(8).top(1).size(4).rounded(4).bg(t.blocked));
  return div().flex().items_center().gap(4).child(fir).child(words);
}

const BAR_W = 36;

/**
 * A 4px rounded track with a fill `used` percent wide, in text tokens: muted, or the needs-you orange over the threshold.
 * `mark` (0 to 100) draws a tick across the track there, in the foreground colour: the week's even line (usage.js weekPace).
 */
function usageBar(t, used, over, mark = null, markId = "strip-usage-pace") {
  const track = div().relative().flex_none().w(BAR_W).h(4).rounded(2)
    .child(div().absolute().inset_0().rounded(2).bg(t.muted).opacity(0.2));
  if (used > 0) track.child(div().absolute().left_0().top_0().bottom_0().w(`${used}%`).rounded(2).bg(over ? t.blocked : t.muted));
  if (Number.isFinite(mark)) {
    const at = Math.round(Math.min(100, Math.max(0, mark)));
    track.child(div().id(markId).absolute().left(`${at}%`).top(-3).w(2).h(10).rounded(1).bg(t.foreground));
  }
  return track;
}

/**
 * The usage item: "5h 14%" with its bar, "out ~3:40p" when the pace runs out,
 * then "wk 50%". Muted; orange with a glyph over a threshold; when the reading is
 * stale its bars fade and its words turn dim and italic, never faded: they still read. Null without a meter (usage.js usageView). `tight` (the
 * icons level) draws only the tighter of 5h and wk; the tooltip keeps both.
 * `provider` names the meter in its tooltip and, when `labelled`, as a word; `opts.icon`
 * ({path, tint}) draws the provider's icon instead (providerIcon), `opts.note` adds
 * a line to the tooltip (what the strip left out for room).
 */
export function usageItem(t, view, compact = false, provider = null, labelled = true, tight = false, opts = {}) {
  if (!view) return null;
  const shown = tight ? tighterReading(view) : view;
  if (view.stale) t = { ...t, muted: t.dim };
  const part = (w) => div().text_color(w.over ? t.blocked : t.muted).child(w.text);
  const bar = (...a) => (view.stale ? usageBar(t, ...a).opacity(0.5) : usageBar(t, ...a));
  const tip = [provider ? `${provider} usage\n${view.tip}` : view.tip, opts.note].filter(Boolean).join("\n");
  const el = div().id(opts.id ?? "strip-usage").flex().flex_none().items_center().gap(compact ? 4 : 6).px(compact ? 0 : 4).tooltip(tip);
  if (opts.icon) el.child(providerIcon(t, opts.icon));
  else if (provider && labelled) el.child(div().text_color(t.muted).child(provider));
  if (shown.five) {
    el.child(part(shown.five));
    if (!compact && shown.five.used !== null) el.child(bar(shown.five.used, shown.five.over));
  }
  if (view.out && !compact) el.child(div().text_color(t.blocked).child(view.out));
  if (shown.five && shown.week && !compact) el.child(div().text_color(t.muted).child("·"));
  if (shown.week) {
    // The week's pace (usage.js withPace): a bar with the even line's mark, and while ahead "5 ahead, out Sat 11a";
    // compact, the out time rides on the figure ("⚠ wk 72%, out Sat 11a").
    const w = shown.week;
    el.child(part(compact && w.short ? { ...w, text: w.short } : w));
    if (!compact && w.used !== null && Number.isFinite(w.even)) el.child(bar(w.used, w.over, w.even, `${opts.id ?? "strip-usage"}-pace`));
    if (!compact && w.note) el.child(div().text_color(t.blocked).child(w.note));
  }
  return view.stale ? el.italic() : el;
}

/**
 * A provider's icon at ICON_PX: Herdr's program icon (`{path, tint}` as Program gives them). A one-colour
 * glyph (`tint`) takes the muted text colour; the rest keep their own colours.
 */
export function providerIcon(t, icon) {
  const el = icon.tint ? svg(icon.path).text_color(t.muted) : image(icon.path);
  return el.flex_none().w(ICON_PX).h(ICON_PX);
}

/** Context left belongs to the focused Codex session, independently of quota. */
export function codexContextItem(t, left, compact) {
  if (left === null) return div().id("strip-codex-context").flex_none().text_color(t.muted)
    .tooltip("Waiting for context from the focused Codex session").child(METER_TEXT.ctxWaiting);
  if (!Number.isInteger(left) || left < 0 || left > 100) return null;
  const el = div().id("strip-codex-context").flex().flex_none().items_center().gap(6)
    .tooltip(`Codex context remaining: ${left}%`)
    .child(div().text_color(left <= 15 ? t.blocked : t.muted).child(METER_TEXT.ctx(left)));
  return compact ? el : el.child(usageBar(t, left, left <= 15));
}
