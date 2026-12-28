#!/usr/bin/env bash
# Link herdr-scruffy's mods, themes and pictures into Herdr's home so the clone stays the record.
#   ./install.sh          link everything (backs up any regular file it replaces), a line a step,
#                         ending on what to do next; --verbose lists every link too
#   ./install.sh --check  report links that drifted (exit 1 on any), then what each feature that needs something
#                         outside Herdr can do right now, ending on one summary line; --verbose lists every ok line too
#   ./install.sh --uninstall  remove the Claude hooks (name and card), Codex's Run card hook and the prompt tap, our keys, the kit layout and
#                             the links install made in Herdr's home, and restore the status line install wrapped.
#                             Real files, links to anywhere else and config.json stay. --verbose lists the links
#   --hooks / --no-hooks  add the Claude Code hooks without asking / skip them. With neither, install
#                         asks once on a terminal and skips without one. When an overlay script
#                         exists and neither is given, install behaves as --hooks.
#                         With the hooks, install also wraps Claude Code's status line so ctx-tap
#                         gets fed (claude/statusline.mjs), unless something already feeds it.
#                         While run_cards is on they also bring the card hook, and Codex's Run card
#                         hook when Codex is on this Mac.
# HERDR_KIT_UPDATE=1 (scripts/update.sh sets it) means an update: with neither hook flag, install
# never asks. It behaves as --hooks when the kit's name hook is in the Claude settings, the scruffyherdr
# plugin is enabled or an overlay script exists, and else skips the hooks. Without an overlay it
# doesn't wrap a status line that isn't wrapped, nor add a card hook beside the plugin or Codex's hook.
# Any other argument, or two modes, prints the usage and exits 2 before anything is touched.
# When an overlay script exists (HERDR_KIT_PRIVATE, else private/install.sh: its add-ons, settings,
# keys, config keys and the pictures and glyph layers in herdr/ beside it that replace the kit's),
# install, --check and --uninstall run it last. The contract: docs/addons.md, Overlays.
# Bash 3.2 compatible (macOS default).
set -eu

REPO="$(cd "$(dirname "$0")" && pwd)"

usage() {
  cat >&2 <<'EOF'
usage: ./install.sh [--check | --uninstall] [--hooks | --no-hooks] [--verbose]
  (no mode)    link everything and build the scruffy layout
  --check      report links that drifted (exit 1 on any), then a summary line
  --verbose    list every link, or with --check every ok line, too
  --uninstall  remove the Claude hooks, the kit keys, the kit layout and the links
  --hooks      add the Claude Code hooks without asking
  --no-hooks   skip the Claude Code hooks
EOF
}

# Read the arguments before anything else runs, so an unknown one (a typo, or the old --export)
# prints the usage and exits 2 having touched nothing.
# --hooks / --no-hooks / --verbose can sit anywhere; at most one mode, --check or --uninstall.
HOOKS_FLAG=""
MODE=""
VERBOSE=""
for arg in "$@"; do
  case "$arg" in
    --verbose) VERBOSE=1 ;;
    --hooks) [ "$HOOKS_FLAG" = "no" ] || HOOKS_FLAG=yes ;;
    --no-hooks) HOOKS_FLAG=no ;;
    --check|--uninstall)
      if [ -n "$MODE" ]; then
        echo "install.sh: one mode at a time ($MODE, then $arg)" >&2
        usage
        exit 2
      fi
      MODE="$arg"
      ;;
    *)
      echo "install.sh: unknown argument: $arg" >&2
      usage
      exit 2
      ;;
  esac
done
[ -n "$MODE" ] || MODE=install

SRC="$REPO/herdr"
APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
KIT_HOME="$HOME/.config/herdr-kit"
# restart_ask, restart_due, restart_say: what still waits for a Herdr restart.
. "$REPO/scripts/restart.sh"
# links_to, has_line: what every link points at, read in one go.
. "$REPO/scripts/links.sh"
# KIT_LAYOUTS: the generated layout, scruffy (herdr-signals/scenes.js KIT_LAYOUT); the scene and the view live inside it.
# LEGACY_LAYOUTS: the layouts older installs generated: each scene's focus and grid pair, "kit" / "kit-grid",
# and the one layout under its old name, scruffyherdr.
# OLD_KIT_LAYOUT: that old name (scenes.js OLD_KIT_LAYOUT), one of LEGACY_LAYOUTS.
{
  read -r KIT_LAYOUTS || true
  read -r LEGACY_LAYOUTS || true
  read -r OLD_KIT_LAYOUT || true
} <<EOF
$(node "$REPO/scripts/make-layout.js" --names 2>/dev/null || true)
EOF
# The overlay's script (docs/addons.md, Overlays): HERDR_KIT_PRIVATE names it, else private/install.sh.
PRIVATE="${HERDR_KIT_PRIVATE:-$REPO/private/install.sh}"
HOOK_CMD="node \"$REPO/claude/name-hook.mjs\""
TOOL_END_CMD="sh \"$REPO/claude/tool-end.sh\""
CARD_CMD="node \"$REPO/claude/card-hook.mjs\""
# The name hook only writes its file and tells Claude nothing, so every event runs
# async: Claude never waits on node's startup, which takes ~150 ms on a quiet Mac
# and past Claude's 30 s hook timeout on a loaded one. The card hook stays
# synchronous: its Stop answer is what makes Claude rewrite a reply, and its
# UserPromptSubmit answer hands Claude the rail's open Run cards.
# SessionEnd is the one exception: Claude is on its way out, and an async hook may
# go with it, so it waits (Claude Code gives it 1.5 s at most).
# PermissionRequest and PreToolUse also carry a 5 s timeout and onFailure=continue.
# Claude Code ignores both on an async hook today, but under Code Mode a PreToolUse
# hook that doesn't finish refuses the tool call, so should one ever run in the
# foreground, a stuck name hook lets the call go ahead within 5 s
# (the lock waits 1.5 s at most, node's start the rest) instead of refusing it.
# PostToolUse, for the AskUserQuestion tool alone, says a question was answered, and
# Interrupt that it was dismissed (Claude Code 2.1.335 on; it ignores async there).
NAME_EVENTS=SessionStart:async,UserPromptSubmit:async,Stop:async,Notification:async,PermissionRequest:async:timeout=5:onFailure=continue,PreToolUse:async:timeout=5:onFailure=continue,PostToolUse:async:timeout=5:matcher=AskUserQuestion,Interrupt:timeout=5,SubagentStart:async,SubagentStop:async,SessionEnd
# Every other tool's end matters only while a permission prompt waits (its own tool's end says it was
# answered), so those two events run a few lines of sh, which start the name hook only then.
TOOL_END_EVENTS=PostToolUse:async:timeout=5,PostToolUseFailure:async:timeout=5
# Claude waits on the card hook, and its own work is well under a second, so 10 s instead of Claude's
# 30 only cuts off a node that can't get going on a busy Mac.
CARD_EVENTS=SessionStart:timeout=10,UserPromptSubmit:timeout=10,Stop:timeout=10
CLAUDE_SETTINGS="$HOME/.claude/settings.json"
# The status line install replaced, kept for statusline.mjs and for --uninstall.
STATUS_PREV="$KIT_HOME/statusline-prev.json"

# What install and --uninstall print: a line a step. "✓" is done; "!" is something the person should know (a
# failure, a warning, a file of theirs that moved), which --verbose never decides; detail prints only with it.
done_line() { echo "✓ $1"; }
note_line() { echo "! $1"; }
detail() { [ -z "$VERBOSE" ] || echo "  $1"; }
# A path as a person reads it: ~ for HOME.
tilde() {
  case "$1" in
    "$HOME"/*) printf '~/%s\n' "${1#"$HOME"/}" ;;
    *) printf '%s\n' "$1" ;;
  esac
}
# What the kit's scripts said, a line at a time: "updated <file>" is a detail, the rest is for the person.
said() {
  printf '%s\n' "$1" | while IFS= read -r line; do
    case "$line" in
      "") ;;
      "updated "*) detail "$line" ;;
      *) note_line "$line" ;;
    esac
  done
}
plural() { [ "$1" -eq 1 ] || echo s; }
# What to do next, numbered, the last thing printed.
NEXT=""
next_step() {
  NEXT="$NEXT$1
"
}
print_next() {
  [ -n "$NEXT" ] || return 0
  echo
  echo "Next:"
  printf '%s' "$NEXT" | awk '{ print "  " NR ". " $0 }'
}
# The Claude settings couldn't be read or written: what to do about it, said once.
SETTINGS_SAID=""
settings_step() {
  [ -z "$SETTINGS_SAID" ] && command -v node >/dev/null 2>&1 || return 0
  SETTINGS_SAID=1
  why=""
  node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$CLAUDE_SETTINGS" 2>/dev/null || why=" (it isn't valid JSON)"
  next_step "Fix $(tilde "$CLAUDE_SETTINGS")$why, then run ./install.sh again."
}

# "fresh" when ctx-tap (the only writer there) wrote a ctx file in the last 24 hours, else "stale".
ctx_fresh() {
  if [ -d "$KIT_HOME/ctx" ] && [ -n "$(find "$KIT_HOME/ctx" -type f -mtime -1 2>/dev/null | head -n 1)" ]; then
    echo fresh
  else
    echo stale
  fi
}

# facts: what the user config and Claude's settings say, each "yes" or "no" (empty without node):
#   RUN_CARDS    the config has run_cards: true (the card hook rides on it)
#   NAME_PLUGIN  the settings enable the scruffyherdr Claude Code plugin (.claude-plugin/, a gallery install's way in),
#                which carries the name hook itself
#   NAME_HOOK    the settings run this checkout's name hook (quoted, or unquoted as older installs wrote it)
# One node start reads all three. A later call starts it again only when either file's text has changed since.
RUN_CARDS=""
NAME_PLUGIN=""
NAME_HOOK=""
FACTS_FROM=""
facts() {
  command -v node >/dev/null 2>&1 || return 0
  { facts_now="$(cat "$KIT_HOME/config.json" || true; echo "=="; cat "$CLAUDE_SETTINGS" || true)"; } 2>/dev/null
  [ "$facts_now" != "$FACTS_FROM" ] || return 0
  FACTS_FROM="$facts_now"
  facts_said="$(node -e '
const [config, settings, ...own] = process.argv.slice(1);
const say = (file, test) => { try { return test(JSON.parse(require("fs").readFileSync(file, "utf8"))) ? "yes" : "no"; } catch { return "no"; } };
console.log(say(config, (c) => c.run_cards === true),
  say(settings, (s) => Object.entries(s.enabledPlugins ?? {}).some(([k, v]) => v === true && k.split("@")[0] === "scruffyherdr")),
  say(settings, (s) => Object.values(s.hooks ?? {}).flat().some((e) => (e?.hooks ?? []).some((h) => own.includes(h?.command)))));
' "$KIT_HOME/config.json" "$CLAUDE_SETTINGS" "$HOOK_CMD" "node $REPO/claude/name-hook.mjs" 2>/dev/null || true)"
  read -r RUN_CARDS NAME_PLUGIN NAME_HOOK <<EOF
$facts_said
EOF
}

# Whether this checkout's card hook is in the Claude settings (JSON-escaped there, so its path is looked for).
card_hook_in() { grep -qF "$REPO/claude/card-hook.mjs" "$CLAUDE_SETTINGS" 2>/dev/null; }

# Codex's Run card hook goes in Codex's own hooks.json (scripts/codex-hooks.mjs), only on a Mac with a
# Codex folder. One the person put in config.toml instead is theirs: a second copy would run twice.
CODEX_DIR="${CODEX_HOME:-$HOME/.codex}"
CODEX_HOOKS="$CODEX_DIR/hooks.json"
codex_hooks() { node "$REPO/scripts/codex-hooks.mjs" "$1" "$CODEX_HOOKS" "$REPO/codex/run-card-hook.mjs" "${2:-}"; }
codex_inline() { grep -q '^[^#]*/codex/run-card-hook\.mjs' "$CODEX_DIR/config.toml" 2>/dev/null; }

# The prompt tap (claude/prompt-tap): a Claude Code hooks module that records whether a person
# typed in a session's prompt box or it shows Claude Code's dim suggestion, which the screen can't
# tell apart (Sleep reads it). Claude Code loads a plugin folder it finds in ~/.claude/skills, so
# the hooks step links it there; --uninstall takes out only that link.
TAP_SRC="$REPO/claude/prompt-tap"
TAP_LINK="$HOME/.claude/skills/herdr-prompt-tap"
tap_ours() { [ -L "$TAP_LINK" ] && [ "$(readlink "$TAP_LINK")" = "$TAP_SRC" ]; }

# Every linked path, relative to herdr/: top-level files, theme, wallpaper, glyph layer and layout
# preview files, mod dirs.
# Herdr's settings.json belongs to private/, so a herdr/settings.json is a leftover (Herdr writes
# one through a dead link) and is never linked; nor is a mods/ folder without a mod.json.
# The Herdr gallery's files (herdr/ is the gallery folder, tests/gallery.test.js): an installing
# agent copies them by hand, so install never links them. Linking keys.json would replace the
# user's keys, and layouts/scruffy.json is the one install builds.
gallery_file() {
  case "$1" in
    keys.json|RECIPE.md|preview.png|layouts/scruffy.json) return 0 ;;
  esac
  return 1
}

targets() {
  (cd "$SRC" && for f in *; do [ -f "$f" ] && [ "$f" != settings.json ] && ! gallery_file "$f" && echo "$f"; done)
  if [ -d "$SRC/themes" ]; then
    (cd "$SRC" && for f in themes/*; do [ -f "$f" ] && echo "$f"; done)
  fi
  if [ -d "$SRC/backgrounds" ]; then
    (cd "$SRC" && for f in backgrounds/*; do [ -f "$f" ] && echo "$f"; done)
  fi
  # The scene picker's thumbnails, one folder deeper.
  if [ -d "$SRC/backgrounds/thumbs" ]; then
    (cd "$SRC" && for f in backgrounds/thumbs/*; do [ -f "$f" ] && echo "$f"; done)
  fi
  if [ -d "$SRC/layouts" ]; then
    (cd "$SRC" && for f in layouts/*; do [ -f "$f" ] && ! gallery_file "$f" && echo "$f"; done)
  fi
  # The needs-you glyphs' layer files (look.js glyphLayers), per file so an overlay can replace one.
  if [ -d "$SRC/glyphs" ]; then
    (cd "$SRC" && for f in glyphs/*; do [ -f "$f" ] && echo "$f"; done)
  fi
  if [ -d "$SRC/mods" ]; then
    (cd "$SRC" && for d in mods/*; do [ -f "$d/mod.json" ] && echo "$d"; done)
  fi
  return 0
}

# A picture or glyph layer an overlay puts over the kit's: dst links to herdr/<rel> beside the overlay's
# install script (private/herdr/ here, or an overlay folder outside this checkout named by
# HERDR_KIT_PRIVATE), that file is there and so is the script that links it. Install leaves it
# and --check calls it ok. $3 is what dst links to, already read (links_to).
OVERRIDES="$(dirname "$PRIVATE")/herdr"
overridden() {
  [ -n "$3" ] && [ -f "$PRIVATE" ] && [ "$3" = "$OVERRIDES/$2" ] && [ -f "$OVERRIDES/$2" ]
}
# The kit's own file is linked where the overlay has one to put over it: the overlay's install hasn't
# had its turn, or something put the kit's back.
not_overridden() {
  [ -f "$PRIVATE" ] && [ -f "$OVERRIDES/$2" ] && [ "$3" = "$SRC/$2" ] && [ "$OVERRIDES" != "$SRC" ]
}

# Herdr reloads assets saved under mods/ live, but new mod folders, themes and glyph art
# in glyphs/ only on a restart. glyphs_note: when the glyph links, or a file behind one, differ
# from what the last install saw (~/.config/herdr-kit/glyphs-seen), Herdr has to restart
# (restart_ask, scripts/restart.sh). It runs after the overlay script, so it sees its overrides
# too, and nothing in it stops the install.
glyphs_note() {
  [ -d "$APP_HOME/glyphs" ] || return 0
  set --
  for f in "$APP_HOME"/glyphs/*; do
    if [ -L "$f" ]; then set -- "$@" "$f"; fi
  done
  links_to "$@"
  # One cksum for all of them, or one each when a file behind a link is gone.
  sums=""
  [ $# -eq 0 ] || sums="$(cksum "$@" 2>/dev/null)" || sums=""
  now=""
  n=0
  while [ $# -gt 0 ]; do
    if [ -n "$sums" ]; then
      IFS= read -r sum || true
      rest="${sum#* }"
      sum="${sum%% *} ${rest%% *}"
    else
      sum="$({ cksum < "$1"; } 2>/dev/null || echo gone)"
    fi
    now="$now${now:+
}${1##*/} ${LINK_TO[n]} $sum"
    n=$((n + 1))
    shift
  done <<EOF
$sums
EOF
  seen=""
  [ -f "$KIT_HOME/glyphs-seen" ] && seen="$(cat "$KIT_HOME/glyphs-seen")"
  if [ "$now" != "$seen" ]; then
    # The reason first: a run cut short between the two asks again.
    if [ -z "$now" ] || restart_ask glyphs; then
      { mkdir -p "$KIT_HOME" && printf '%s\n' "$now" > "$KIT_HOME/glyphs-seen"; } 2>/dev/null || true
    fi
  fi
  return 0
}

# pictures_note: Herdr's own docs promise a live update only for a picture saved under mods/, so a scene picture
# redrawn behind its unchanged link counts as shown again only after a restart. When the file behind a link
# differs from what the last install saw (~/.config/herdr-kit/pictures-seen) Herdr has to restart. A picture
# under a new name was never drawn, so it asks for nothing. An install from before this record can't
# tell, so it asks. It runs after the overlay script and never stops the install, as glyphs_note.
pictures_note() {
  set --
  for f in "$APP_HOME"/backgrounds/* "$APP_HOME"/backgrounds/thumbs/*; do
    if [ -L "$f" ] && [ -f "$f" ]; then set -- "$@" "$f"; fi
  done
  [ $# -gt 0 ] || return 0
  now="$(cksum "$@" 2>/dev/null)" || return 0
  record="$KIT_HOME/pictures-seen"
  if [ -n "$FIRST" ]; then
    :
  elif [ ! -f "$record" ]; then
    restart_ask pictures || return 0
  elif [ -n "$(printf '%s\n' "$now" | awk '
    { sum = $1 " " $2; name = $0; sub(/^[0-9]+ [0-9]+ /, "", name) }
    FILENAME != "-" { was[name] = sum; next }
    (name in was) && was[name] != sum { print name; exit }' "$record" -)" ]; then
    restart_ask pictures || return 0
  fi
  { mkdir -p "$KIT_HOME" && printf '%s\n' "$now" > "$record"; } 2>/dev/null || true
  return 0
}

# restart_step: what Herdr still has to start for, one of the next steps: everything on a first install, else the mod
# folders it hasn't seen (a new kit mod after a pull, or the overlay's) by name, new glyph art, redrawn pictures and the
# overlay's scenes, each until Herdr has started since (scripts/restart.sh). An update prints a line a reason
# starting "restart Herdr" as well, for scripts/update.sh.
restart_step() {
  due="$(restart_due)"
  [ -n "$due" ] || return 0
  [ -z "${HERDR_KIT_UPDATE:-}" ] || restart_say lines "$due"
  # Herdr hasn't run yet: opening it is already the next step.
  [ -z "$BUILD_LATER" ] || return 0
  next_step "Quit and reopen Herdr, so it $(restart_say words "$due")."
}

# Keeps the newest few backups of each file and says how to put one back (scripts/backups.mjs). An
# overlay runs after core and backs up files of its own, so it tidies last instead (docs/addons.md).
tidy_backups() {
  [ -f "$PRIVATE" ] && return 0
  command -v node >/dev/null 2>&1 || return 0
  node "$REPO/scripts/backups.mjs" tidy || note_line "couldn't tidy the backups in $KIT_HOME/backup: they stay as they are"
  return 0
}

# The links install makes, or an older install made: each goes to its own place in this checkout's herdr/. A link of
# the person's into the checkout under another name isn't one, nor is a gallery file.
kit_links() {
  set -- "$APP_HOME"/* "$APP_HOME"/mods/* "$APP_HOME"/themes/* "$APP_HOME"/backgrounds/* "$APP_HOME"/backgrounds/thumbs/* "$APP_HOME"/glyphs/* "$APP_HOME"/layouts/*
  links_to "$@"
  i=0
  for dst in "$@"; do
    to="${LINK_TO[i]}"
    i=$((i + 1))
    [ -n "$to" ] || continue
    rel="${dst#"$APP_HOME"/}"
    if [ "$to" = "$SRC/$rel" ] && ! gallery_file "$rel"; then printf '%s\n' "$dst"; fi
  done
}

if [ "$MODE" = "--uninstall" ]; then
  GONE="" # something of the kit's was here
  LEFT="" # something of the kit's couldn't go
  CLAUDE_GONE=""
  command -v node >/dev/null 2>&1 || { LEFT=1; note_line "node not found: the hooks, the status line, the keys and the layout stay (install Node, then run this again)"; }
  if out="$(node "$REPO/scripts/merge-config.js" unwrapstatus "$CLAUDE_SETTINGS" node "$REPO" "$STATUS_PREV")"; then
    case "$out" in
      "") ;;
      "restored "*|"removed "*) GONE=1; done_line "$out" ;;
      *) note_line "$out" ;;
    esac
  else
    LEFT=1
    said "$out"
  fi
  if out="$(node "$REPO/scripts/merge-config.js" unhooks "$CLAUDE_SETTINGS" "$HOOK_CMD" -- "$TOOL_END_CMD" -- "$CARD_CMD")"; then
    said "$out"
    if [ -n "$out" ]; then GONE=1; CLAUDE_GONE=1; done_line "Removed the Claude Code hooks"; fi
  else
    LEFT=1
    said "$out"
  fi
  if [ -f "$CODEX_HOOKS" ]; then
    if out="$(codex_hooks remove)"; then
      said "$out"
      if [ -n "$out" ]; then GONE=1; done_line "Removed Codex's Run card hook"; fi
    else
      LEFT=1
    fi
  fi
  if tap_ours; then
    if rm -f "$TAP_LINK"; then GONE=1; CLAUDE_GONE=1; done_line "Removed the typing record"; else LEFT=1; note_line "couldn't remove $TAP_LINK"; fi
  fi
  if [ -f "$APP_HOME/keys.json" ]; then
    if out="$(node "$REPO/scripts/merge-config.js" unkeys "$APP_HOME/keys.json")"; then
      said "$out"
      if [ -n "$out" ]; then GONE=1; done_line "Removed the kit's keys from Herdr's keys.json"; fi
    else
      LEFT=1
      said "$out"
    fi
  fi
  [ -f "$PRIVATE" ] && { bash "$PRIVATE" --uninstall || true; }
  if [ -z "${HERDR_KIT_NO_SWITCH:-}" ] && command -v herdr-app >/dev/null 2>&1; then
    herdr-app do layout.switch --name main >/dev/null 2>&1 || true
  fi
  had=""
  for name in $KIT_LAYOUTS $LEGACY_LAYOUTS; do
    [ -e "$APP_HOME/layouts/$name.json" ] || continue
    if rm -f "$APP_HOME/layouts/$name.json"; then had=1; else LEFT=1; note_line "couldn't remove $APP_HOME/layouts/$name.json"; fi
  done
  if [ -n "$had" ]; then GONE=1; done_line "Removed the kit layout"; fi
  for f in "$KIT_HOME"/layout-focus*.json "$KIT_HOME/sizes.json" "$KIT_HOME/rotate.json" "$KIT_HOME/scene-favorites.json" "$KIT_HOME/hooks-away.json" "$KIT_HOME/glyphs-seen" "$KIT_HOME/pictures-seen" "$KIT_HOME/restart-asks" "$KIT_HOME"/polling/* "$KIT_HOME/update-source" "$KIT_HOME/update.lock" "$KIT_HOME/update-state" "$KIT_HOME/logs/update.log" "$KIT_HOME/logs/reopen.log" "$KIT_HOME/reopen-turn"; do
    [ -e "$f" ] || continue
    if rm -f "$f"; then GONE=1; else LEFT=1; note_line "couldn't remove $f"; fi
  done
  rmdir "$KIT_HOME/polling" 2>/dev/null || true
  # The links go after the overlay's script: one that puts a file of the kit's back over its own (docs/addons.md,
  # Overrides) made a link of the kit's.
  n=0
  while IFS= read -r dst; do
    [ -n "$dst" ] || continue
    if rm "$dst" 2>/dev/null; then n=$((n + 1)); detail "removed $dst"; else LEFT=1; note_line "couldn't remove $dst"; fi
  done <<EOF
$(kit_links)
EOF
  if [ "$n" -gt 0 ]; then
    GONE=1
    if [ -n "$VERBOSE" ]; then more=""; else more=" (--verbose lists them)"; fi
    done_line "Removed $n link$(plural "$n") from $(tilde "$APP_HOME")$more"
  fi
  # An overlay's own links are its script's to remove. Say what it left.
  if [ -f "$PRIVATE" ]; then
    ov="$(cd "$(dirname "$PRIVATE")" && pwd)"
    n=0
    for dst in "$APP_HOME"/* "$APP_HOME"/mods/* "$APP_HOME"/themes/* "$APP_HOME"/backgrounds/* "$APP_HOME"/backgrounds/thumbs/* "$APP_HOME"/glyphs/* "$APP_HOME"/layouts/*; do
      [ -L "$dst" ] || continue
      case "$(readlink "$dst")" in "$SRC"/*) ;; "$ov"/*) n=$((n + 1)); detail "left $dst" ;; esac
    done
    if [ "$n" -eq 1 ]; then
      note_line "1 link into the overlay at $ov stays: it is the overlay's own to remove"
    elif [ "$n" -gt 1 ]; then
      note_line "$n links into the overlay at $ov stay: they are the overlay's own to remove"
    fi
  fi
  kept_config=""
  [ ! -f "$KIT_HOME/config.json" ] || kept_config=" (your settings stay in $(tilde "$KIT_HOME/config.json"))"
  if [ -n "$GONE" ]; then
    [ -z "$kept_config" ] || done_line "Kept your settings: $(tilde "$KIT_HOME/config.json")"
    tidy_backups
    next_step "Quit and reopen Herdr, so it lets go of the kit's mods and themes."
    [ -z "$CLAUDE_GONE" ] || next_step "Restart any Claude Code sessions that are open, so they drop the hooks."
  elif [ -z "$LEFT" ]; then
    done_line "Nothing left to remove$kept_config"
  fi
  [ -z "$LEFT" ] || next_step "Fix what is marked ! above, then run ./install.sh --uninstall again."
  print_next
  exit 0
fi

if [ "$MODE" = "--check" ]; then
  # --check writes nothing and never touches the network. Every check is counted: a drift
  # or warn line always prints, an ok line only with --verbose, and the last line sums them up.
  drift=0
  n_ok=0
  n_drift=0
  n_warn=0
  drift_names=""
  # The paths reported as an overlay's override, or as drift, so the overlay's own ok or
  # DRIFT line for one is the same check, not a second one.
  overrides_seen=""
  drifts_seen=""
  # A path as the summary names it: under Herdr's home relative to it, else with ~ for HOME.
  short_name() {
    s="$1"
    case "$s" in
      "$APP_HOME"/*) s="${s#"$APP_HOME"/}" ;;
      "$HOME"/*) s="~/${s#"$HOME"/}" ;;
    esac
    printf '%s\n' "$s"
  }
  ok_line() {
    n_ok=$((n_ok + 1))
    [ -z "$VERBOSE" ] || echo "ok    $1"
  }
  # drift_line <name for the summary> <line>
  drift_line() {
    n_drift=$((n_drift + 1))
    drift=1
    drift_names="$drift_names${drift_names:+, }$1"
    echo "DRIFT $2"
  }
  warn_line() {
    n_warn=$((n_warn + 1))
    echo "warn  $1"
  }
  TARGETS="$(targets)"
  # shellcheck disable=SC2086
  app_links_to $TARGETS
  i=0
  for rel in $TARGETS; do
    dst="$APP_HOME/$rel"
    to="${LINK_TO[i]}"
    i=$((i + 1))
    if not_overridden "$dst" "$rel" "$to"; then
      drift_line "$rel" "$dst (the kit's own, not the overlay's: rerun ./install.sh)"
      drifts_seen="$drifts_seen$dst
"
    elif [ "$to" = "$SRC/$rel" ]; then
      ok_line "$dst"
    elif overridden "$dst" "$rel" "$to"; then
      ok_line "$dst (private override)"
      overrides_seen="$overrides_seen$dst
"
    else
      drift_line "$rel" "$dst"
      drifts_seen="$drifts_seen$dst
"
    fi
  done
  for name in $KIT_LAYOUTS; do
    lay="$APP_HOME/layouts/$name.json"
    if [ -f "$lay" ] && grep -q '"herdr-signals"' "$lay"; then
      ok_line "$lay"
    else
      drift_line "layouts/$name.json" "$lay (missing or without the signals strip: rerun ./install.sh)"
    fi
  done
  # Herdr can rewrite main.json after install (an update); the kit layouts are built from it.
  # Only the script's "changed" is drift: a node killed mid-compare on a loaded Mac is a warning.
  if [ -f "$APP_HOME/layouts/main.json" ] && command -v node >/dev/null 2>&1; then
    cmp_rc=0
    cmp_out="$(node "$REPO/scripts/make-layout.js" --changed "$APP_HOME/layouts/main.json" "$KIT_HOME/layout-source.json" 2>/dev/null)" || cmp_rc=$?
    if [ "$cmp_out" = "changed" ]; then
      drift_line "layouts/main.json" "$APP_HOME/layouts (Herdr's main layout changed since install: rerun ./install.sh)"
    elif [ "$cmp_rc" -ne 0 ]; then
      warn_line "couldn't compare Herdr's main layout with the one install built from (node exit $cmp_rc): rerun ./install.sh --check"
    fi
  fi
  # Exactly what install would write: every event, and async where it belongs.
  # The card hook only when run_cards is on. A settings file with no kit hook at all
  # means the hooks were declined: not drift.
  settings_name="$(short_name "$CLAUDE_SETTINGS")"
  facts
  CARDS="$RUN_CARDS"
  if [ "$NAME_PLUGIN" = "yes" ]; then
    # The plugin runs the name hook: a copy of install's beside it would run twice.
    # settings.json holds the command JSON-escaped, so look for its path, not its quotes.
    if grep -qF "$REPO/claude/name-hook.mjs" "$CLAUDE_SETTINGS"; then
      drift_line "$settings_name" "$CLAUDE_SETTINGS (the name hook runs twice: the scruffyherdr plugin's and install's; rerun ./install.sh)"
    elif [ "$CARDS" = "yes" ] && ! node "$REPO/scripts/merge-config.js" hooks-check "$CLAUDE_SETTINGS" "$CARD_CMD" "$CARD_EVENTS" 2>/dev/null; then
      drift_line "$settings_name" "$CLAUDE_SETTINGS (card hook missing or out of date: rerun ./install.sh)"
    elif [ "$CARDS" != "yes" ] && card_hook_in; then
      drift_line "$settings_name" "$CLAUDE_SETTINGS (card hook in, but run_cards is off: rerun ./install.sh)"
    else
      ok_line "$CLAUDE_SETTINGS (name hook from the scruffyherdr plugin)"
    fi
  elif [ ! -f "$CLAUDE_SETTINGS" ] || ! grep -q "name-hook.mjs" "$CLAUDE_SETTINGS"; then
    echo "skip  $CLAUDE_SETTINGS (no kit hooks: ./install.sh --hooks adds them)"
  elif [ "$CARDS" = "yes" ]; then
    if node "$REPO/scripts/merge-config.js" hooks-check "$CLAUDE_SETTINGS" "$HOOK_CMD" "$NAME_EVENTS" -- "$TOOL_END_CMD" "$TOOL_END_EVENTS" -- "$CARD_CMD" "$CARD_EVENTS" 2>/dev/null; then
      ok_line "$CLAUDE_SETTINGS (name and card hooks)"
    else
      drift_line "$settings_name" "$CLAUDE_SETTINGS (name or card hook missing or out of date: rerun ./install.sh)"
    fi
  elif card_hook_in; then
    drift_line "$settings_name" "$CLAUDE_SETTINGS (card hook in, but run_cards is off: rerun ./install.sh)"
  elif node "$REPO/scripts/merge-config.js" hooks-check "$CLAUDE_SETTINGS" "$HOOK_CMD" "$NAME_EVENTS" -- "$TOOL_END_CMD" "$TOOL_END_EVENTS" 2>/dev/null; then
    ok_line "$CLAUDE_SETTINGS (name hook)"
  else
    drift_line "$settings_name" "$CLAUDE_SETTINGS (name hook missing or out of date: rerun ./install.sh)"
  fi
  # Codex's Run card hook, on a Mac with Codex. Missing is drift only beside the Claude hooks: without
  # them the hooks were declined. With run_cards off nothing asks for it, but one that is there is checked.
  codex_said="" # what the feature report below is told
  if [ -d "$CODEX_DIR" ] && command -v node >/dev/null 2>&1; then
    codex_name="$(short_name "$CODEX_HOOKS")"
    listed=listed
    [ "$CARDS" != "yes" ] || listed=""
    if codex_inline; then
      codex_said=inline
      echo "skip  $CODEX_DIR/config.toml runs a Codex Run card hook of your own"
    else
      codex_out="$(codex_hooks check "$listed" 2>/dev/null || true)"
      codex_said="$(printf '%s\n' "$codex_out" | awk 'NR > 1 { printf "; " } { printf "%s", $0 }')"
      case "$codex_out" in
        "") warn_line "couldn't check Codex's hooks in $CODEX_HOOKS: rerun ./install.sh --check" ;;
        ok) ok_line "$CODEX_HOOKS (Codex's Run card hook)" ;;
        none)
          if [ "$CARDS" != "yes" ]; then :
          elif grep -qF "name-hook.mjs" "$CLAUDE_SETTINGS" 2>/dev/null || [ "$NAME_PLUGIN" = "yes" ]; then
            drift_line "$codex_name" "$CODEX_HOOKS (no Run card hook, so Codex gets no Run cards: ./install.sh --hooks adds it)"
          else
            echo "skip  $CODEX_HOOKS (no Run card hook, so Codex gets no Run cards: ./install.sh --hooks adds it)"
          fi
          ;;
        *) drift_line "$codex_name" "$CODEX_HOOKS (Codex's Run card hook $codex_said: rerun ./install.sh)" ;;
      esac
    fi
  fi
  # The prompt tap rides on the hooks: with none, it isn't looked for. The enabled plugin loads
  # it, so a link of install's beside it would load it twice.
  if [ "$NAME_PLUGIN" = "yes" ]; then
    if tap_ours; then
      drift_line "prompt tap" "$TAP_LINK (the prompt tap loads twice: the scruffyherdr plugin's and install's link; rerun ./install.sh)"
    else
      ok_line "prompt tap from the scruffyherdr plugin"
    fi
  elif tap_ours; then
    ok_line "$TAP_LINK (prompt tap)"
  elif [ -e "$TAP_LINK" ] || [ -L "$TAP_LINK" ]; then
    drift_line "prompt tap" "$TAP_LINK (not this checkout's prompt tap: move it away if it isn't yours, then rerun ./install.sh)"
  elif grep -qF "name-hook.mjs" "$CLAUDE_SETTINGS" 2>/dev/null || [ "$NAME_PLUGIN" = "yes" ]; then
    drift_line "prompt tap" "$TAP_LINK (missing: rerun ./install.sh)"
  fi
  # The status line wrap is reported, never drift: declining the hooks declines it too.
  status_state=""
  if [ -f "$CLAUDE_SETTINGS" ] && command -v node >/dev/null 2>&1; then
    status_state="$(node "$REPO/scripts/merge-config.js" statusstate "$CLAUDE_SETTINGS" node "$REPO" "$(ctx_fresh)" "$STATUS_PREV" 2>/dev/null || true)"
    case "$status_state" in
      wrapped) ok_line "status line wrapped: it feeds ctx-tap, then runs your old one" ;;
      wired) ok_line "status line already feeds ctx-tap" ;;
      moved) drift_line "status line" "status line wrapper points at another checkout: rerun ./install.sh" ;;
      notcommand) echo "skip  status line isn't a command (the context meters need a command status line)" ;;
      *) echo "skip  status line not wrapped (no context meters: ./install.sh --hooks wraps it)" ;;
    esac
  else
    echo "skip  status line not wrapped (no context meters: ./install.sh --hooks wraps it)"
  fi
  # kit-jira reads Jira through acli, and without one it only logs a line in Herdr. While
  # addons lists it, look where the mod looks (kit-jira/kit.js acliPlaces): the config's
  # "acli", else Homebrew's two folders, then acli on PATH. Herdr's PATH may be shorter than
  # this shell's, so an acli found only on PATH is a warning too.
  acli_said=""
  if command -v node >/dev/null 2>&1; then
    places="$(node --input-type=module -e '
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { readJiraConfig, acliPlaces } = await import(pathToFileURL(process.argv[1]).href);
let text = "";
try { text = readFileSync(process.argv[2], "utf8"); } catch {}
const { cfg, listed } = readJiraConfig(text);
if (listed) console.log(acliPlaces(cfg).join("\n"));
' "$SRC/mods/kit-jira/kit.js" "$KIT_HOME/config.json" 2>/dev/null || true)"
    if [ -n "$places" ]; then
      acli_at=""
      acli_path=""
      tried=""
      old_ifs="$IFS"
      IFS='
'
      set -f
      for p in $places; do
        case "$p" in
          */*)
            tried="$tried${tried:+, }$p"
            if [ -z "$acli_at$acli_path" ] && [ -f "$p" ] && [ -x "$p" ]; then acli_at="$p"; fi
            ;;
          *)
            tried="$tried${tried:+, }$p on PATH"
            if [ -z "$acli_at$acli_path" ]; then acli_path="$(command -v "$p" 2>/dev/null || true)"; fi
            ;;
        esac
      done
      set +f
      IFS="$old_ifs"
      if [ -n "$acli_at" ]; then
        acli_said="$acli_at"
        ok_line "acli at $acli_at (kit-jira)"
      elif [ -n "$acli_path" ]; then
        acli_said="path $acli_path"
        warn_line "kit-jira runs acli from Herdr's PATH, which may not reach $acli_path: set config \"acli\" to $acli_path"
      else
        acli_said=none
        warn_line "kit-jira is in addons, but acli wasn't found (tried $tried): install acli, or set config \"acli\" to its path"
      fi
    fi
  fi
  # Config alert_colors overrides that fail the deuteranopia checks warn; they aren't drift.
  if [ -f "$KIT_HOME/config.json" ]; then
    while IFS= read -r line; do
      if [ -n "$line" ]; then warn_line "$line"; fi
    done < <(node "$REPO/scripts/alert-check.mjs" "$KIT_HOME/config.json" 2>/dev/null || true)
  fi
  # The overlay's lines (docs/addons.md, Overlays), counted the same way. Its feature lines go in the report below.
  ov_features=""
  # Its exit code still decides: non-zero is drift, with or without a DRIFT line.
  if [ -f "$PRIVATE" ]; then
    ov_rc=0
    ov_out="$(bash "$PRIVATE" --check)" || ov_rc=$?
    ov_drift_before=$n_drift
    old_ifs="$IFS"
    IFS='
'
    set -f
    for line in $ov_out; do
      case "$line" in
        "ok "*)
          rest="${line#ok}"
          rest="${rest#"${rest%%[! ]*}"}"
          has_line "$overrides_seen" "$rest" && continue
          ok_line "$rest"
          ;;
        "DRIFT "*)
          rest="${line#DRIFT}"
          rest="${rest#"${rest%%[! ]*}"}"
          if has_line "$drifts_seen" "${rest%% (*}"; then
            printf '%s\n' "$line"
            continue
          fi
          drift_line "$(short_name "${rest%% (*}")" "$rest"
          ;;
        "warn "*)
          rest="${line#warn}"
          rest="${rest#"${rest%%[! ]*}"}"
          warn_line "$rest"
          ;;
        "feature	"*)
          ov_features="$ov_features$line
"
          ;;
        *) printf '%s\n' "$line" ;;
      esac
    done
    set +f
    IFS="$old_ifs"
    if [ "$ov_rc" -ne 0 ]; then
      drift=1
      [ "$n_drift" -gt "$ov_drift_before" ] || drift_line "the overlay's check" "the overlay's check failed (exit $ov_rc)"
    fi
  fi
  # What each feature that needs something outside Herdr can do right now (scripts/readiness.mjs). It counts
  # nothing: a feature that is off or can't be read isn't drift.
  if command -v node >/dev/null 2>&1; then
    hooks_said=no
    if [ "$NAME_PLUGIN" = "yes" ]; then hooks_said=plugin; elif [ "$NAME_HOOK" = "yes" ]; then hooks_said=yes; fi
    card_said=no
    if card_hook_in; then card_said=yes; fi
    printf '%s' "$ov_features" | node "$REPO/scripts/readiness.mjs" "$KIT_HOME" "hooks=$hooks_said" "card=$card_said" \
      "status=$status_state" "codexdir=$CODEX_DIR" "codexhook=$codex_said" "acli=$acli_said" "verbose=$VERBOSE" 2>/dev/null \
      || echo "Features: can't tell what each one needs (the report failed: node scripts/readiness.mjs)"
  else
    echo "Features: can't tell what each one needs without Node: install it, then ./install.sh --check again"
  fi
  # How many copies of the kit poll Herdr, from the mark each one leaves (scripts/copies.mjs). Always printed. Not
  # known is said so, and counts in nothing.
  copies_said="$(node "$REPO/scripts/copies.mjs" "$KIT_HOME" "$APP_HOME" 2>/dev/null || true)"
  case "$copies_said" in
    "ok "*)
      n_ok=$((n_ok + 1))
      echo "ok    ${copies_said#ok }"
      ;;
    "warn "*) warn_line "${copies_said#warn }" ;;
    "? "*) echo "?     ${copies_said#\? }" ;;
    *) echo "?     can't tell how many copies of the kit poll Herdr: the count failed (node scripts/copies.mjs)" ;;
  esac
  # The checkout against its upstream branch as last fetched (never fetched here): a merged
  # fix that was never pulled leaves every link ok. Nothing without a git checkout (a
  # download, which mustn't wake macOS's git installer) or without an upstream (a detached
  # HEAD, as in a submodule pinned at a tag).
  if [ -e "$REPO/.git" ] && command -v git >/dev/null 2>&1; then
    upstream="$(git -C "$REPO" rev-parse --abbrev-ref --symbolic-full-name '@{upstream}' 2>/dev/null || true)"
    if [ -n "$upstream" ]; then
      behind="$(git -C "$REPO" rev-list --count 'HEAD..@{upstream}' 2>/dev/null || true)"
      case "$behind" in
        ""|*[!0-9]*) ;;
        0)
          # The one ok line --check always prints: a stale checkout passes every other check.
          n_ok=$((n_ok + 1))
          echo "ok    checkout is up to date with $upstream (as last fetched)"
          ;;
        1) warn_line "checkout is 1 commit behind $upstream (as last fetched): git pull, then ./install.sh" ;;
        *) warn_line "checkout is $behind commits behind $upstream (as last fetched): git pull, then ./install.sh" ;;
      esac
    fi
  fi
  warns=""
  [ "$n_warn" -eq 0 ] || warns=" · $n_warn warning"
  [ "$n_warn" -le 1 ] || warns="${warns}s"
  if [ "$drift" -eq 0 ]; then
    echo "✓ $n_ok ok · 0 drift$warns"
  else
    echo "! $n_drift drift: $drift_names · $n_ok ok$warns"
  fi
  exit $drift
fi

# Whether to add the Claude Code hooks (the name hook, and the card hook when run_cards is on):
# HOOKS=yes|no, decided once here. A flag wins (--no-hooks over everything); an
# overlay's private/install.sh means yes; an update keeps what is there (KEEP: add nothing new);
# else ask on a terminal and skip without one.
HOOKS=no
KEEP=""
if [ "$HOOKS_FLAG" = "no" ]; then
  HOOKS=no
elif [ "$HOOKS_FLAG" = "yes" ] || [ -f "$PRIVATE" ]; then
  HOOKS=yes
elif [ -n "${HERDR_KIT_UPDATE:-}" ]; then
  facts
  if [ "$NAME_HOOK" = "yes" ] || [ "$NAME_PLUGIN" = "yes" ]; then
    HOOKS=yes
    KEEP=1
  fi
elif [ -t 0 ]; then
  codex_too=""
  facts
  if [ -d "$CODEX_DIR" ] && [ "$RUN_CARDS" = "yes" ]; then codex_too=" With run_cards on, Codex gets its Run card hook in $(tilde "$CODEX_HOOKS") too."; fi
  printf "The rail shows each Claude's name and question through a hook in ~/.claude/settings.json, and wraps your status line so the rail can show context use (your line still runs; both backed up first).$codex_too Add them? [Y/n] "
  answer=""
  # EOF (Ctrl-D) with nothing typed counts as no.
  if ! read -r answer; then
    echo
    [ -n "$answer" ] || answer=n
  fi
  case "$answer" in
    ""|Y|y|yes|Yes|YES) HOOKS=yes ;;
  esac
fi

# A first install: Herdr has no link to the brain mod yet, so every mod and theme is new to it.
FIRST=""
[ -L "$APP_HOME/mods/herdr-signals" ] || FIRST=1
# UTC, as merge-config.js stamps its backups, so the folders sort by age (scripts/backups.mjs).
stamp="$(date -u +%Y%m%d%H%M%S)"
# A link into herdr/ whose file has gone (settings.json and kit-day moved to
# private/) would leave Herdr reading nothing there, and one to a path install
# no longer links (a leftover herdr/settings.json, a mods/ folder without a
# mod.json) would load a stale copy: remove both.
TARGETS="$(targets)"
swept=0
set -- "$APP_HOME"/* "$APP_HOME"/mods/* "$APP_HOME"/themes/* "$APP_HOME"/backgrounds/* "$APP_HOME"/backgrounds/thumbs/* "$APP_HOME"/glyphs/* "$APP_HOME"/layouts/*
links_to "$@"
i=0
for dst in "$@"; do
  to="${LINK_TO[i]}"
  i=$((i + 1))
  case "$to" in
    "$SRC"/*)
      rel="${dst#"$APP_HOME"/}"
      if [ ! -e "$dst" ]; then
        rm "$dst"
        swept=$((swept + 1))
        detail "removed $dst (its file left herdr/)"
      elif ! has_line "$TARGETS" "$rel"; then
        rm "$dst"
        swept=$((swept + 1))
        detail "removed $dst (a leftover install no longer links)"
      fi
      ;;
  esac
done
[ "$swept" -eq 0 ] || done_line "Removed $swept old kit link$(plural "$swept") (--verbose lists them)"
# Old layouts whose files install keeps below; merge-config keeps their key sections too.
kept=""
# Mod names this run linked (the reload below skips them: a fresh link is already read).
MADE_MODS=""
n_links=0
n_made=0
taken=0
# shellcheck disable=SC2086
app_links_to $TARGETS
for rel in $TARGETS; do
  was="${LINK_TO[n_links]}"
  n_links=$((n_links + 1))
  dst="$APP_HOME/$rel"
  [ -d "${dst%/*}" ] || mkdir -p "${dst%/*}"
  # Nothing there yet: a mod folder Herdr hasn't loaded (a relink of one it has needs no restart).
  fresh=""
  [ -e "$dst" ] || [ -L "$dst" ] || fresh=1
  if [ -L "$dst" ]; then
    [ "$was" = "$SRC/$rel" ] && continue
    overridden "$dst" "$rel" "$was" && continue
    # A link of another checkout's (the clone moved, or a second one) is counted; any other is the person's.
    case "$was" in
      */herdr/"$rel") taken=$((taken + 1)); detail "took over $dst (it pointed to $was)" ;;
      *) note_line "Replaced your link $dst (it pointed to $was)" ;;
    esac
    rm "$dst"
  elif [ -e "$dst" ]; then
    # Back up outside Herdr's home: a renamed folder left under mods/ would
    # still load as a second copy of the mod.
    bak="$KIT_HOME/backup/$stamp/herdr-app/$rel"
    mkdir -p "$(dirname "$bak")"
    mv "$dst" "$bak"
    note_line "Moved your own $dst to $(tilde "$bak")"
  fi
  ln -s "$SRC/$rel" "$dst"
  n_made=$((n_made + 1))
  detail "linked $dst"
  case "$rel" in mods/*) MADE_MODS="$MADE_MODS ${rel#mods/}" ;; esac
  # Written down as it is linked: a run that fails later leaves the link, and the next one still has to ask.
  if [ -n "$FIRST" ]; then
    [ "$rel" != mods/herdr-signals ] || restart_ask first || true
  elif [ -n "$fresh" ]; then
    case "$rel" in mods/*) restart_ask mod "${rel#mods/}" || true ;; esac
  fi
done
if [ "$n_made" -eq 0 ]; then
  done_line "All $n_links mods, themes and pictures are linked into $(tilde "$APP_HOME")"
elif [ -n "$VERBOSE" ]; then
  done_line "Linked $n_made mods, themes and pictures into $(tilde "$APP_HOME")"
else
  done_line "Linked $n_made mods, themes and pictures into $(tilde "$APP_HOME") (--verbose lists them)"
fi
[ "$taken" -eq 0 ] || note_line "Took over $taken link$(plural "$taken") from another copy of the kit"

# Herdr hot-reloads a mod when one of its files is saved, but a git pull swaps
# the files in without that, so the old code kept running until a restart (on
# 2026-11-11, #56's day strip and #60's Run logs stayed off after a pull).
# Herdr watches the entries of its mods folder, not the files behind a link, so a
# touch on main.js is never seen (found 2026-11-30). Re-creating the link Herdr
# holds for each mod is an entry change: it reloads the mod at once. Only a link
# to this checkout's mod folder is touched; a real folder at the name is left alone.
# One ln makes them all anew, each taken out and put back in its turn.
if [ -d "$SRC/mods" ]; then
  set --
  for moddir in "$SRC"/mods/*/; do
    name="${moddir%/}"
    set -- "$@" "${name##*/}"
  done
  n=$#
  for name in "$@"; do set -- "$@" "$APP_HOME/mods/$name"; done
  shift "$n"
  links_to "$@"
  i=0
  for dst in "$@"; do
    shift
    name="${dst##*/}"
    to="${LINK_TO[i]}"
    i=$((i + 1))
    [ "$to" = "$SRC/mods/$name" ] || continue
    case " $MADE_MODS " in *" $name "*) continue ;; esac
    set -- "$@" "$to"
  done
  if [ $# -gt 0 ]; then
    ln -sf "$@" "$APP_HOME/mods/"
    done_line "Reloaded $# kit mods"
  fi
fi

mkdir -p "$KIT_HOME"
# When polling copies of the kit began to leave a mark, noted once: --check trusts a count of one only when Herdr has
# started since, as an older copy still running leaves none (scripts/copies.mjs).
if [ ! -s "$KIT_HOME/polling/since" ]; then
  { mkdir -p "$KIT_HOME/polling" && date +%s > "$KIT_HOME/polling/since"; } 2>/dev/null || true
fi
if [ ! -f "$KIT_HOME/config.json" ]; then
  (umask 077 && cp "$REPO/config.example.json" "$KIT_HOME/config.json")
  done_line "Created $(tilde "$KIT_HOME/config.json") (optional settings: docs/settings.md)"
fi
chmod 600 "$KIT_HOME/config.json"

# The kit is tested on a range of Herdr versions: TESTED_HERDR, the oldest (its main.json is in
# tests/fixtures), up to HERDR_BELOW, the first not covered. A Herdr patch release stays inside the range
# until one is known to break the kit: then set HERDR_BELOW to it, or raise TESTED_HERDR once the kit is
# fixed for it. Outside the range install warns and carries on; the mod API may have moved on.
TESTED_HERDR="0.1.21"
HERDR_BELOW="0.2.0"
# version_below <a> <b>: whether version a comes before b, comparing each dotted number as a number.
version_below() {
  local a=$1 b=$2 x y
  while [ -n "$a$b" ]; do
    x=${a%%.*} y=${b%%.*}
    case $a in *.*) a=${a#*.};; *) a="";; esac
    case $b in *.*) b=${b#*.};; *) b="";; esac
    [ $((10#${x:-0})) -lt $((10#${y:-0})) ] && return 0
    [ $((10#${x:-0})) -gt $((10#${y:-0})) ] && return 1
  done
  return 1
}
if command -v herdr-app >/dev/null 2>&1; then
  found_herdr="$(herdr-app --version 2>/dev/null | grep -Eo '[0-9]+\.[0-9]+\.[0-9]+' | head -1)"
  if [ -n "$found_herdr" ] && { version_below "$found_herdr" "$TESTED_HERDR" || ! version_below "$found_herdr" "$HERDR_BELOW"; }; then
    note_line "warning: tested with Herdr $TESTED_HERDR or newer, below $HERDR_BELOW; found $found_herdr"
  fi
fi

# The layout Herdr shows, from `herdr-app status` (read only; empty when Herdr
# is closed or herdr-app isn't on PATH).
status_layout() {
  command -v herdr-app >/dev/null 2>&1 || return 0
  said_status="$(herdr-app status 2>/dev/null || true)"
  [ -n "$said_status" ] || return 0
  printf '%s\n' "$said_status" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).layout??"")}catch{console.log("")}})' || true
}

# Herdr's shipped main layout rejects structural edits, so the signals strip
# lives in a generated personal layout, scruffy (Settings -> Look), with
# the config's "look" applied. Regenerate on every install. Older installs made
# the one layout as scruffyherdr, before that one focus and one grid layout per
# scene, and before that "kit" / "kit-grid": a window on one lands on scruffy in
# the same scene, view and sizes, and their files go. The shown layout's files
# go only once the window is verified on scruffy. Herdr's own layouts/.state
# files are left alone, except scruffyherdr's, which goes with its file.
OPEN_HINT=""
BUILD_LATER=""
if [ -f "$APP_HOME/layouts/main.json" ]; then
  if command -v node >/dev/null 2>&1; then
    # 1. The shown layout: Herdr's status (read only, even under HERDR_KIT_NO_SWITCH),
    # else shared.json's "layout", the one Herdr opens on next (Herdr's file, read only).
    shown="$(status_layout)"
    running=""
    [ -n "$shown" ] && running=1
    if [ -z "$shown" ] && [ -f "$APP_HOME/shared.json" ]; then
      shown="$(node -e 'try{const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(typeof j.layout==="string"?j.layout:"")}catch{console.log("")}' "$APP_HOME/shared.json")"
    fi
    # 2. The scene and view it showed. An old layout names both (scruffyherdr's
    # are in its file's tree); on scruffy itself the file keeps its scene and
    # the view comes from the file; on any other layout the file keeps its
    # scene, in focus.
    scene=""
    view=""
    legacy=""
    retired=""
    case " $LEGACY_LAYOUTS " in
      *" $shown "*)
        legacy=1
        pick_theme=""
        if [ "$shown" = "kit" ] || [ "$shown" = "kit-grid" ]; then
          [ -f "$APP_HOME/layouts/.state/kit.json" ] && pick_theme="$(node -e 'try{console.log(JSON.stringify(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).theme??""))}catch{console.log("")}' "$APP_HOME/layouts/.state/kit.json")"
        fi
        picked="$(node "$REPO/scripts/make-layout.js" --pick "$shown" "$pick_theme" "$APP_HOME/layouts/$shown.json" || true)"
        if [ -n "$picked" ]; then
          scene="${picked% *}"
          view="${picked#* }"
        fi
        ;;
      *)
        if [ -n "$shown" ] && [ "$shown" = "$KIT_LAYOUTS" ]; then
          view="$(node "$REPO/scripts/make-layout.js" --view "$APP_HOME/layouts/$KIT_LAYOUTS.json" || true)"
        elif [ -n "$shown" ] && [ "$(node "$REPO/scripts/make-layout.js" --retired "$APP_HOME/layouts/$shown.json" || true)" = "yes" ]; then
          # A second kit layout an overlay used to build: its strip does no work any more. The file is the overlay's to remove.
          retired=1
          view="$(node "$REPO/scripts/make-layout.js" --view "$APP_HOME/layouts/$shown.json" || true)"
        fi
        ;;
    esac
    # 3. Build, in the scene the window was on when it names one.
    # The first migration also keeps the old layout's panel sizes (--from; its .state is only read).
    built_rc=0
    if [ -n "$scene" ]; then
      built="$(node "$REPO/scripts/make-layout.js" "$APP_HOME/layouts/main.json" "$APP_HOME/layouts" "$KIT_HOME/config.json" --scene "$scene" --from "$shown")" || built_rc=$?
    else
      built="$(node "$REPO/scripts/make-layout.js" "$APP_HOME/layouts/main.json" "$APP_HOME/layouts" "$KIT_HOME/config.json")" || built_rc=$?
    fi
    if [ "$built_rc" -ne 0 ]; then
      [ -z "$built" ] || printf '%s\n' "$built"
      echo "install failed: couldn't build the $KIT_LAYOUTS layout" >&2
      exit "$built_rc"
    fi
    # "wrote <file> (<scene>)", and which shape of Herdr's own layout it was built from.
    printf '%s\n' "$built" | while IFS= read -r line; do
      case "$line" in
        "") ;;
        "wrote "*"("*")") on="${line##*\(}"; done_line "Built the $KIT_LAYOUTS layout, on ${on%)}"; detail "$line" ;;
        "Herdr's main layout has no status row"*) detail "$line" ;;
        *) note_line "$line" ;;
      esac
    done
    # 4. Land on scruffy, in the grid when the window was in one: from an
    # old kit layout (a retired one too), Herdr's main, or scruffy itself,
    # never from another layout of the user's. Best-effort: herdr-signals has to see the switch
    # before the grid request, hence the wait (scripts/view-seen.mjs, a second at most).
    landed=""
    if [ -n "$running" ] && [ -z "${HERDR_KIT_NO_SWITCH:-}" ]; then
      if [ -n "$legacy$retired" ] || [ "$shown" = "main" ] || [ "$shown" = "$KIT_LAYOUTS" ]; then
        herdr-app do layout.switch --name "$KIT_LAYOUTS" >/dev/null 2>&1 || true
        if [ "$view" = "grid" ]; then
          case "$(node "$REPO/scripts/view-seen.mjs" "$APP_HOME" "$KIT_LAYOUTS" 2>/dev/null || sleep 1)" in
            seen) detail "Herdr's strip saw the new layout: back to the grid" ;;
            *) detail "Herdr's strip said nothing of the new layout for a second: asked for the grid anyway" ;;
          esac
          herdr-app do herdr-signals.view-grid >/dev/null 2>&1 || true
        fi
        [ "$(status_layout)" = "$KIT_LAYOUTS" ] && landed=1
      fi
    fi
    # Not on scruffy now, nor reopening on it: say how to get there (after the restart hint).
    if [ -z "$landed" ] && [ "$shown" != "$KIT_LAYOUTS" ]; then
      OPEN_HINT=1
    fi
    # 5. The old layouts' files go, except the shown scene's pair until the
    # window is verified on scruffy (and all of them when the shown layout
    # is unknown). The kit's old Settings preview links go either way.
    keep_a=""
    keep_b=""
    if [ -n "$legacy" ] && [ -z "$landed" ]; then
      if [ -n "$OLD_KIT_LAYOUT" ] && [ "$shown" = "$OLD_KIT_LAYOUT" ]; then
        keep_a="$shown"; keep_b="$shown"
      else
        case "$shown" in
          kit|kit-grid) keep_a=kit; keep_b=kit-grid ;;
          *-grid) keep_a="${shown%-grid}"; keep_b="$shown" ;;
          *) keep_a="$shown"; keep_b="$shown-grid" ;;
        esac
      fi
    fi
    left=""
    kept=""
    for name in $LEGACY_LAYOUTS; do
      f="$APP_HOME/layouts/$name.json"
      if [ -f "$f" ]; then
        if [ -z "$shown" ] || [ "$name" = "$keep_a" ] || [ "$name" = "$keep_b" ]; then
          left="$left $name.json"
          kept="$kept $name"
        else
          rm -f "$f"
          done_line "Removed the old layout $name.json"
          # scruffy is the same layout renamed: its old click record goes with it.
          if [ -n "$OLD_KIT_LAYOUT" ] && [ "$name" = "$OLD_KIT_LAYOUT" ]; then rm -f "$APP_HOME/layouts/.state/$name.json"; fi
        fi
      fi
      svg="$APP_HOME/layouts/$name.svg"
      if [ -L "$svg" ]; then
        case "$(readlink "$svg")" in
          */herdr/layouts/"$name".svg) rm -f "$svg" ;;
        esac
      fi
    done
    if [ -n "$left" ]; then
      note_line "left$left: run ./install.sh again with Herdr open to finish the move"
      next_step "Open Herdr and run ./install.sh again while it is open: that finishes the move to $KIT_LAYOUTS."
    fi
  else
    note_line "node not found: skipped the kit layout and Claude Code's part (both need it)"
    next_step "Install Node, then run ./install.sh again."
  fi
else
  note_line "no kit layout yet: Herdr hasn't written its own, which it is built from"
  next_step "Open Herdr once, then run ./install.sh again: the layout is built from Herdr's own."
  BUILD_LATER=1
fi

# cmd-shift-g toggles the kit layout between focus and grid; the rest are the grid's spotlight and urgent keys.
# The old per-scene sections go where they still hold exactly the kit's bindings.
# Editing keys.json makes it yours to Herdr. A key you bound yourself is left alone (and printed).
if [ -f "$APP_HOME/keys.json" ]; then
  if out="$(HERDR_KIT_KEEP_LAYOUTS="$kept" node "$REPO/scripts/merge-config.js" keys "$APP_HOME/keys.json")"; then
    said "$out"
    case "$out" in
      *"updated $APP_HOME/keys.json"*)
        done_line "Added the kit's keys to Herdr's keys.json (cmd-. in Herdr lists every key)"
        note_line "Herdr now treats keys.json as yours, so it stops automatic shortcut upgrades for that file"
        ;;
      *) done_line "The kit's keys are in Herdr's keys.json (cmd-. in Herdr lists every key)" ;;
    esac
  else
    said "$out"
    note_line "skipped the kit's keys: $APP_HOME/keys.json couldn't be read as JSON"
    next_step "Fix $(tilde "$APP_HOME/keys.json"), then run ./install.sh again."
  fi
fi

# Claude hooks. The name hook tells the rail each session's /rename name. The
# card hook injects the card rules at SessionStart and blocks a badly formatted
# final message once on Stop so Claude rewrites it. Events: NAME_EVENTS and
# CARD_EVENTS at the top.
HOOKS_NEW="" # Claude sessions must restart to load what went in
# hooks_in <what they bring> <what merge-config said>
hooks_in() {
  said "$2"
  case "$2" in
    *"updated $CLAUDE_SETTINGS"*) HOOKS_NEW=1; done_line "Added the Claude Code hooks ($1) to $(tilde "$CLAUDE_SETTINGS")" ;;
    *) done_line "The Claude Code hooks ($1) are in $(tilde "$CLAUDE_SETTINGS")" ;;
  esac
}
skipped_hooks() {
  said "$1"
  note_line "skipped the Claude hooks: fix $CLAUDE_SETTINGS and run install.sh again"
  settings_step
}
# Codex's Run card hook. Codex skips a new or changed hook until the person trusts it, so an update
# (KEEP) adds none and changes only one that is broken.
codex_step() {
  [ -d "$CODEX_DIR" ] || return 0
  if codex_inline; then
    detail "$CODEX_DIR/config.toml runs a Codex Run card hook of your own: left alone"
    return 0
  fi
  op=tidy
  facts
  [ "$RUN_CARDS" != "yes" ] || op=add
  [ -z "$KEEP" ] || op=repair
  if ! out="$(codex_hooks "$op")"; then
    note_line "skipped Codex's Run card hook: fix $CODEX_HOOKS and run install.sh again"
    next_step "Fix $(tilde "$CODEX_HOOKS"), then run ./install.sh again."
    return 0
  fi
  said "$out"
  if [ -n "$out" ]; then
    done_line "Codex's Run card hook is new or changed in $(tilde "$CODEX_HOOKS")"
    next_step "In Codex, type /hooks and trust the Run card hook (Codex skips it until you do), then restart any Codex sessions that are open."
  elif [ "$op" = "add" ]; then
    done_line "Codex's Run card hook is in $(tilde "$CODEX_HOOKS")"
  elif [ "$RUN_CARDS" = "yes" ] && [ "$(codex_hooks check 2>/dev/null || true)" = "none" ]; then
    note_line "run_cards is on, but Codex has no Run card hook: ./install.sh --hooks adds it"
  fi
}
if [ "$HOOKS" = "yes" ]; then
  if ! mkdir -p "$(dirname "$CLAUDE_SETTINGS")" 2>/dev/null; then
    echo "install failed: couldn't make $(dirname "$CLAUDE_SETTINGS") for the Claude hooks" >&2
    [ ! -f "$PRIVATE" ] || echo "the overlay's install didn't run, so none of its changes went in" >&2
    exit 1
  fi
  # A settings file the hooks step creates has nothing of the user's to back up.
  settings_new=""
  [ -f "$CLAUDE_SETTINGS" ] || settings_new=1
  facts
  CARDS="$RUN_CARDS"
  if [ "$NAME_PLUGIN" = "yes" ]; then
    # The plugin runs the name hook, so install adds no second copy and takes out one it
    # added before. The card hook still rides on run_cards, but an update adds none.
    if out="$(node "$REPO/scripts/merge-config.js" unhooks "$CLAUDE_SETTINGS" "$HOOK_CMD" -- "$TOOL_END_CMD" \
      && if [ "$CARDS" = "yes" ] && { [ -z "$KEEP" ] || card_hook_in; }; then
        node "$REPO/scripts/merge-config.js" hooks "$CLAUDE_SETTINGS" "$CARD_CMD" "$CARD_EVENTS"
      else
        node "$REPO/scripts/merge-config.js" unhooks "$CLAUDE_SETTINGS" "$CARD_CMD"
      fi)"; then
      said "$out"
      [ -z "$out" ] || HOOKS_NEW=1
      done_line "the scruffyherdr plugin carries the name hook and the typing record, so install adds neither"
      if [ "$CARDS" = "yes" ] && ! card_hook_in; then note_line "run_cards is on, but the card hook isn't in: ./install.sh --hooks adds it"; fi
    else
      skipped_hooks "$out"
    fi
  elif [ "$CARDS" = "yes" ]; then
    if out="$(node "$REPO/scripts/merge-config.js" hooks "$CLAUDE_SETTINGS" "$HOOK_CMD" "$NAME_EVENTS" -- "$TOOL_END_CMD" "$TOOL_END_EVENTS" -- "$CARD_CMD" "$CARD_EVENTS")"; then
      hooks_in "names, questions and Run cards" "$out"
    else
      skipped_hooks "$out"
    fi
  else
    # run_cards off: the name hook only, and a card hook the kit added earlier goes.
    if out="$(node "$REPO/scripts/merge-config.js" hooks "$CLAUDE_SETTINGS" "$HOOK_CMD" "$NAME_EVENTS" -- "$TOOL_END_CMD" "$TOOL_END_EVENTS" \
      && node "$REPO/scripts/merge-config.js" unhooks "$CLAUDE_SETTINGS" "$CARD_CMD")"; then
      hooks_in "names and questions" "$out"
    else
      skipped_hooks "$out"
    fi
  fi
  # The prompt tap: a link of install's own (or a stray one to another place) is put right; a
  # folder or file the person put there is left alone. The enabled plugin loads the tap itself
  # (hooks/hooks.json's modules), so then install's own link goes and none is made.
  if [ "$NAME_PLUGIN" = "yes" ]; then
    if tap_ours; then rm -f "$TAP_LINK" || true; fi
  elif tap_ours; then
    :
  elif [ -e "$TAP_LINK" ] && [ ! -L "$TAP_LINK" ]; then
    note_line "skipped the typing record: $TAP_LINK is there and isn't a link (move it away, then rerun ./install.sh)"
  elif mkdir -p "$(dirname "$TAP_LINK")" 2>/dev/null && ln -sfn "$TAP_SRC" "$TAP_LINK" 2>/dev/null; then
    HOOKS_NEW=1
    done_line "Added the typing record for Claude Code, so Sleep can tell what you typed from a suggestion"
    detail "linked $TAP_LINK"
  else
    note_line "skipped the typing record: couldn't link $TAP_LINK"
  fi
  # Claude Code gives context use only to the status line command, so the rail's
  # context meters need the status line to feed ctx-tap. Wrap it (statusline.mjs runs
  # ctx-tap's write, then the old line unchanged), unless something already feeds
  # it: a line that names ctx-tap or a statusline.mjs (or Herdr Chat's line chained to
  # one), or a ctx file written in the last day. A status line that is not a command one is left alone too.
  if [ -n "$KEEP" ] && [ "$(node "$REPO/scripts/merge-config.js" statusstate "$CLAUDE_SETTINGS" node "$REPO" "$(ctx_fresh)" "$STATUS_PREV" 2>/dev/null || true)" = "unwrapped" ]; then
    note_line "status line not wrapped: an update leaves it alone (./install.sh --hooks wraps it)"
  elif out="$(HERDR_KIT_NO_BACKUP="$settings_new" node "$REPO/scripts/merge-config.js" wrapstatus "$CLAUDE_SETTINGS" node "$REPO" "$STATUS_PREV" "$(ctx_fresh)")"; then
    case "$out" in
      "") ;;
      *"isn't a command"*) note_line "$out" ;;
      *) done_line "$out" ;;
    esac
  else
    said "$out"
    note_line "skipped the status line: fix $CLAUDE_SETTINGS and run install.sh again"
    settings_step
  fi
else
  note_line "hooks skipped: rerun ./install.sh --hooks to add them"
fi

# An overlay's parts go on last, over the kit and after every core step that can fail, so a
# core that stops early leaves nothing of the overlay's behind: private/install.sh links its
# mods and Herdr's settings, adds its config keys and rebuilds the layout with the add-on blocks.
if [ -f "$PRIVATE" ]; then
  if ! bash "$PRIVATE" install; then
    echo "overlay install failed" >&2
    exit 1
  fi
fi
# The rest of the hooks step, after the overlay, which can have turned run_cards on.
if [ "$HOOKS" = "yes" ]; then
  facts
  if [ "$CARDS" != "yes" ] && [ -z "$KEEP" ] && [ "$RUN_CARDS" = "yes" ]; then
    if out="$(node "$REPO/scripts/merge-config.js" hooks "$CLAUDE_SETTINGS" "$CARD_CMD" "$CARD_EVENTS")"; then
      hooks_in "Run cards" "$out"
    else
      skipped_hooks "$out"
    fi
  fi
  codex_step
fi
# Only notes from here on, which never fail the install: they come after the overlay so
# glyphs_note sees its glyph overrides.
glyphs_note || true
pictures_note || true
restart_step
[ -z "$HOOKS_NEW" ] || next_step "Restart any Claude Code sessions that are open, so they load the hooks."
[ -z "$OPEN_HINT" ] || next_step "Open the layout: press cmd-shift-s in Herdr, or pick $KIT_LAYOUTS in Settings > Look."
tidy_backups
# The update button reads this record to find the checkout and the commit that is installed, so it
# is written after everything it vouches for, only by a run that got here. A core that is a submodule leaves it alone: its overlay
# records its own checkout (docs/addons.md, Overlays). Any other install first removes the older record,
# so one that can write none (no .git, no git) never leaves the button offering another checkout.
submodule=""
if [ -e "$REPO/.git" ]; then
  if command -v git >/dev/null 2>&1; then
    submodule="$(git -C "$REPO" rev-parse --show-superproject-working-tree 2>/dev/null || true)"
  elif [ -f "$REPO/.git" ] && grep -q '/modules/' "$REPO/.git"; then
    submodule=1
  fi
fi
if [ -z "$submodule" ]; then
  rm -f "$KIT_HOME/update-source" || true
  if [ -f "$REPO/scripts/update.sh" ] && [ -e "$REPO/.git" ]; then
    bash "$REPO/scripts/update.sh" record "$REPO" release || note_line "couldn't write the update record ($KIT_HOME/update-source)"
  fi
fi
print_next
# An overlay's own steps may still ask for something, so only an install without one can say this.
if [ -z "$NEXT" ] && [ ! -f "$PRIVATE" ]; then done_line "Done: nothing to restart"; fi
exit 0
