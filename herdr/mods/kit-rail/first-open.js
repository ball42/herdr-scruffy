// What the rail says to someone who has just installed: that agents show up here by themselves, and,
// while Claude Code's hooks are missing (herdr-signals/hooks-note.js decides), the command that adds
// them. Both only draw: the view passes what a press does.
import { h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { ORANGE, pill } from "./look.js";
import { ground } from "./tray.js";

export const HOOKS_COMMAND = "./install.sh --hooks";
/** The empty rail's first button: where the keyboard goes when there is no row to go to. */
export const FIRST_STOP = "first-keys";

const line = (text, t, size = 12) => div().w_full().text_size(size).text_color(t.foreground).child(text);
const card = (id, t) => v_flex().id(id).w_full().p(8).gap(5).rounded(6).bg(ground(t));
const title = (text, t) => line(text, t, 12.5).font_semibold();

/** The rail with no agents: what to do, and the key sheet. `key` is the sheet's keycaps, or null when none is bound. */
export function emptyCard(t, key, { keys, scenes }) {
  return card("rail-first", t)
    .child(title("No agents yet", t))
    .child(line("Start one in any terminal here: claude, codex or another agent Herdr tracks.", t))
    .child(line("It shows up on this rail by itself, and gets an outline when it needs you.", t))
    .child(h_flex().pt(3).gap(6).flex_wrap()
      .child(pill(t, FIRST_STOP, `${key ?? "⌨"} Every key`, keys, t.foreground, "Show every key"))
      .child(pill(t, "first-scene", "◐ Pick a scene", scenes, t.foreground)));
}

/** The missing-hooks card. `folder` is where install was run, or null when it isn't known (or names are hidden). */
export function hooksCard(t, { folder, copied, font }, { copy, away }) {
  const command = div().w_full().px(6).py(4).rounded(4).border(1).border_color(t.border).text_size(11.5).text_color(t.foreground).child(HOOKS_COMMAND);
  return card("rail-hooks", t).border(1).border_color(ORANGE)
    .child(title("⚠ Claude Code hooks are off", t))
    .child(line("Names, questions and context can't show until they're added.", t))
    .child(line(`In ${folder ?? "the herdr-scruffy folder"}, run:`, t))
    .child(font ? command.font_family(font) : command)
    .child(h_flex().pt(3).gap(6).flex_wrap()
      .child(pill(t, "hooks-copy", copied ? "✓ Copied" : "Copy", copy, t.foreground, "Copy the command that adds the hooks"))
      .child(pill(t, "hooks-away", "✕ Not now", away, t.foreground, "Not now: put this away for good")));
}
