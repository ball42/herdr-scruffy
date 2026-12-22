#!/bin/sh
# Claude Code runs this at the end of every tool (PostToolUse, PostToolUseFailure). The name hook only
# wants the end of one that put up a permission prompt, so node starts only while a prompt is waiting:
# name-hook.mjs keeps ~/.config/herdr-kit/perm/<terminal>.<names file> for as long as one is.
[ -n "${HC_TERMINAL_ID:-}" ] || exit 0
for f in "$HOME/.config/herdr-kit/perm/$HC_TERMINAL_ID".*; do
  [ -e "$f" ] && exec node "${0%/*}/name-hook.mjs" tool-end
done
exit 0
