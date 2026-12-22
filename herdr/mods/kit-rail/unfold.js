// Reading a Run before it runs, the rail's side: what the buttons say, and the dialog a set opens in
// (kit-preview). Pure.
import { runText } from "./look.js";

/** The rail's width in px from which these buttons carry words; the default rail (260) shows their short form. */
export const WORDS_FROM = 340;

const lineCount = (command) => String(command).split("\n").length;

/** The button that unfolds a card: "▸ All 4 lines", or "▸ 4" on a narrow rail. */
export function showLabel(command, wide) {
  const n = lineCount(command);
  return n > 1 ? (wide ? `▸ All ${n} lines` : `▸ ${n}`) : wide ? "▸ Show" : "▸";
}

/** The same, spoken. */
export function showSay(label, command) {
  const n = lineCount(command);
  return `Show the whole command of ${label}${n > 1 ? `, ${n} lines` : ""}`;
}

/** The button that opens a set's dialog. */
export const readLabel = (n, wide) => (wide && n > 1 ? `⤢ Read all ${n}` : "⤢ Read");
export const readSay = (n) => (n > 1 ? `Read all ${n} steps before you run them` : "Read the step before you run it");

const PREVIEW_W = 640;
export const PREVIEW_MAX_H = 600;
const AROUND = 190; // the heading, the line under it and the buttons
const STEP = 50; // a step's label and the padding of its box
const LINE = 21;
const LINE_CHARS = 72; // about what fits on one line of a command

/** The dialog's size in px for `steps`: as tall as they need, up to PREVIEW_MAX_H, where they scroll. */
export function previewSize(steps) {
  const lines = (command) => command.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / LINE_CHARS)), 0);
  const height = AROUND + steps.reduce((h, r) => h + STEP + LINE * lines(runText(r)), 0);
  return { width: PREVIEW_W, height: Math.min(PREVIEW_MAX_H, height) };
}

/** What openOverlay takes to show `steps` of the agent at `address`: their text goes with it, so what is read is what runs. */
export function previewSpec(address, steps) {
  return {
    mod: "kit-preview", kind: "dialog", ...previewSize(steps),
    props: { address, steps: steps.map((r) => ({ id: r.id, label: r.label, command: runText(r), step: r.step, of: r.of })) },
  };
}
