// Scruffy's choices in Herdr's Settings, Look: the layout's root `options` (Herdr's
// AGENTS.md, Layout options). Herdr draws them, keeps what was chosen in its own
// settings.json under layouts.scruffy, and lays a choice's `set` over the layout, so a
// rebuild or an update never loses one. A default has no `set`: it is the layout as built.
// Each is a choice, not a switch: Herdr draws a switch as a colour and a side, and a
// choice says its state in words. dress.js declares them on every tree it dresses. Pure.
import { isNewer } from "./panes.js";

/** The strip's width when it is cut to who needs you: "✋ 12", the asks count, a ⚠ and the ⋯ that brings the rest back. */
export const NEEDS_ONLY_PX = 164;

/** The strip's button for a rail that is put away. */
export const RAIL_BUTTON = { id: "show-rail", glyph: "◨", label: "show rail", short: "◨ rail", tip: "The agent rail is hidden. Click to show it.", say: "Show the agent rail" };

const pane = (field, value) => ({ main: { content: { pane: { [field]: value } } } });

// `node` is the node a choice's `set` patches. `always`: listed even in a tree without that node (the grid replaces
// `main`), with no `set`, since Herdr refuses a patch that names a missing node. So does a tab block with no `pane`
// of its own, whose look a patch can change but not add. `newer`: on Herdr's newer main layout alone. `cards`: for
// Cards only, so it says so where there is another kind of pane, and sets nothing while One sheet is on.
const CARDS_ONLY = " Cards only: One sheet has square panes and a thin line.";
const CHOICES = {
  // No `set`: panes.js lays it.
  panes: {
    node: "main", always: true, newer: true, label: "Panes", description: "Cards are rounded, with gaps. One sheet is square panes with a thin line between them, and the tab you are on joins its pane. The grid is the same in both.", default: "cards",
    choices: [["cards", "Cards"], ["sheet", "One sheet"]],
  },
  pane_gaps: {
    node: "main", always: true, cards: true, label: "Pane gaps", description: "Space between split panes. The grid has its own.", default: "8",
    choices: [["off", "Off"], ["4", "4"], ["8", "8"], ["12", "12"]],
    set: { off: pane("gap", 0), 4: pane("gap", 4), 12: pane("gap", 12) },
  },
  pane_corners: {
    node: "main", always: true, cards: true, label: "Pane corners", description: "The corners of split panes. The grid has its own.", default: "round",
    choices: [["round", "Round"], ["slight", "Slight"], ["square", "Square"]],
    set: { slight: pane("radius", 4), square: pane("radius", 0) },
  },
  // The newer layout's alone (config look.base): kit-spaces and kit-tabs read it (their sidebar.js), so there is no `set`.
  sidebar_button: {
    node: "sidebar-top", label: "Sidebar button", description: "What the button at the top of the sidebar does. Hidden, a button in the tab bar brings it back.", default: "rail",
    choices: [["rail", "Fold to a rail"], ["hide", "Hide"]],
  },
  rail: {
    node: "rail", label: "Agent rail", description: "The list of agents on the right. cmd-alt-r shows or hides it too.", default: "show",
    choices: [["show", "Show"], ["hide", "Hide"]],
    set: { hide: { rail: { hidden: true } } },
  },
  strip: {
    // Made small, never hidden: a hidden block doesn't start its mod, and this one runs the rest of the kit.
    node: "signals", label: "Status strip", description: "The counts, meters and buttons at the bottom right. Needs you only keeps just the agents waiting for you.", default: "full",
    choices: [["full", "Full"], ["needs", "Needs you only"]],
    set: { needs: { signals: { size: { px: NEEDS_ONLY_PX } } } },
  },
};

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const find = (n, id) => (!isObj(n) ? null : n.id === id ? n : (n.children ?? []).map((c) => find(c, id)).find(Boolean) ?? null);

/** A copy of `tree` declaring the choices, each patching only a node the tree has. `panes` is the kind of panes it is laid with. */
export function withOptions(tree, panes = "cards") {
  const options = {};
  const onNewer = isNewer(tree);
  for (const [key, { node, always, newer, cards, choices, set, ...rest }] of Object.entries(CHOICES)) {
    if (newer && !onNewer) continue;
    const n = find(tree, node);
    const there = n !== null && (node !== "main" || isObj(n.content?.pane));
    if (!there && !always) continue;
    if (cards && onNewer) rest.description += CARDS_ONLY;
    const sets = there && set && !(cards && onNewer && panes === "sheet");
    options[key] = { kind: "choice", ...rest, choices: choices.map(([value, label]) => ({ value, label })), ...(sets ? { set: JSON.parse(JSON.stringify(set)) } : {}) };
  }
  return { ...tree, options };
}

/** What is chosen for the parts the kit draws or lays itself, from layoutOptions(): {panes, rail, strip}, the defaults for anything else. */
export function layoutChoices(chosen) {
  const of = (key) => (CHOICES[key].choices.some(([v]) => v === chosen?.[key]) ? chosen[key] : CHOICES[key].default);
  return { panes: of("panes"), rail: of("rail"), strip: of("strip") };
}

/** Whether the rail is on screen: neither the choice nor a click of Herdr's own (layout.hide) has put it away. A tree with no rail misses none. */
export function railShown(tree, chosen) {
  const rail = find(tree, "rail");
  return !rail || (layoutChoices(chosen).rail === "show" && !rail.hidden);
}
