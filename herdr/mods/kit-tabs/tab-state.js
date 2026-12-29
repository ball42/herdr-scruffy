// What a tab says of itself, the same on the bar, on a count of hidden tabs and in their list. Pure.
import { maskTab, tabKind } from "./look.js";

const KIND_WORDS = { blocked: "needs you", done: "done" };

/**
 * A reader of the active space's tabs: (tab, its place among them) -> {name, kind, asleep, away, working, needs, words, program}.
 * `model` is the kit's, masked already when `share`; `panes` is Herdr's.
 */
export function tabReader(model, panes, share) {
  const kitTabs = model?.tabs ?? {};
  const agents = model?.agents ?? [];
  // A tab is snoozed when its row says so, or when every Claude in it is.
  const asleepIn = (id) => kitTabs[id]?.snoozed === true || (agents.some((a) => a.tab === id) && agents.filter((a) => a.tab === id).every((a) => a.snoozed));
  return (c, i) => {
    const program = panes.find((p) => p.tab === c.id && p.program?.agent)?.program ?? panes.find((p) => p.tab === c.id)?.program;
    const kit = kitTabs[c.id];
    const away = kit?.away === true;
    const kind = kit?.away ? null : tabKind(kit?.kind, c.status);
    const asleep = asleepIn(c.id);
    const working = c.status === "working" && !kit?.away;
    // Sharing: a one-Claude tab shows its Claude's placeholder, any other "Tab N".
    const name = share ? kit?.name ?? maskTab(i) : kit?.name ?? (/^tb\d+$/.test(c.name) ? program?.name ?? "Terminal" : c.name);
    // The marks drawn on it, in words: "needs you", "done, snoozed".
    const state = kit?.away ? "offline" : KIND_WORDS[kind] ?? (c.status === "working" ? "working" : null);
    const words = [state, Boolean(kind) && asleep && "snoozed"].filter(Boolean);
    return { name, kind, asleep, away, working, pulse: kit?.pulse ?? false, needs: kind === "blocked" && !asleep, words, program };
  };
}
