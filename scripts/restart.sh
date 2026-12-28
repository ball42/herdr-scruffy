# What still waits for a Herdr restart, for install.sh, update.sh and an overlay's script (docs/addons.md, Overlays), which set
# APP_HOME (Herdr's home) and KIT_HOME (~/.config/herdr-kit) and source this. Bash 3.2 compatible (macOS default).
#
# Herdr loads some things only when it starts: new mod folders, glyph art, a picture redrawn under its old name, the
# scene file a strip was started with. One rule for all of them: a reason is written down with the time of the change,
# and every install asks for the restart until Herdr has started since. Then it goes by itself.
#
# restart-asks has a line a reason: "<epoch seconds> <kind> [name]". The kinds: first (a first install), mod <name>,
# glyphs, pictures, scenes, scenes-gone.
RESTART_ASKS="$KIT_HOME/restart-asks"
RESTART_UNSAVED="" # reasons that couldn't be written down: asked for by this run alone

# herdr_started: when the last Herdr of this home started, in epoch seconds, or nothing when that can't be read.
# Herdr makes its socket anew at each start, so the socket's time is the start's, a second late at most.
herdr_started() { /usr/bin/stat -f %m "$APP_HOME/herdr-app.sock" 2>/dev/null || true; }

# restart_ask <kind> [name]: Herdr has to start again for this. A reason already there gets the newer time.
# It returns 1 when it couldn't write it down, so a caller keeps its own record as it was.
restart_ask() {
  ask="$*"
  line="$(date +%s) $ask"
  if { mkdir -p "$KIT_HOME" \
    && { [ ! -f "$RESTART_ASKS" ] || awk -v ask="$ask" '{ was = $0; sub(/^[0-9]+ /, "", was) } was != ask' "$RESTART_ASKS"; } > "$RESTART_ASKS.new" \
    && printf '%s\n' "$line" >> "$RESTART_ASKS.new" \
    && mv -f "$RESTART_ASKS.new" "$RESTART_ASKS"; } 2>/dev/null; then
    return 0
  fi
  RESTART_UNSAVED="$RESTART_UNSAVED$line
"
  return 1
}

# restart_since: of the lines on stdin, "<epoch seconds> <what>", those Herdr hasn't started since. This is the rule:
# with no start time to read, every one is still due, and a start in the second of the change doesn't count.
restart_since() { awk -v started="$(herdr_started)" 'NF > 1 && (started == "" || $1 + 0 >= started + 0)'; }

# restart_waiting: the reasons Herdr hasn't started since, a line each, without those of a mod that is gone again. It
# writes nothing, so update.sh can ask while an install runs.
restart_waiting() {
  { cat "$RESTART_ASKS" 2>/dev/null || true; printf '%s' "$RESTART_UNSAVED"; } | restart_since \
    | while read -r at kind name; do
      if [ "$kind" = mod ] && [ ! -e "$APP_HOME/mods/$name" ]; then continue; fi
      echo "$at $kind${name:+ $name}"
    done
}

# restart_due: restart_waiting's lines; the other reasons leave the record.
restart_due() {
  due="$(restart_waiting)"
  if [ -n "$due" ]; then
    printf '%s\n' "$due"
    { printf '%s\n' "$due" > "$RESTART_ASKS.new" && mv -f "$RESTART_ASKS.new" "$RESTART_ASKS"; } 2>/dev/null || true
  else
    rm -f "$RESTART_ASKS" 2>/dev/null || true
  fi
}

# restart_say <words|lines> <what restart_due printed>. words: the end of "Quit and reopen Herdr, so it ...".
# lines: "restart Herdr to ...", a line a reason, which update.sh reads out of its log for the update dialog and the
# on-update hook (an update runs under the older updater, so how they start stays).
# A first install's "the new mods, themes and glyph art" stands for the mods and the glyph art by name.
restart_say() {
  printf '%s\n' "$2" | awk -v how="$1" '
    $2 == "mod" { mods = mods " " $3 }
    { is[$2] = 1 }
    function say(verb, what) {
      if (how == "lines") print "restart Herdr to " verb " " what
      else out = out (out == "" ? "" : ", and ") (verb == "load" && loads++ && what !~ /scenes/ ? "" : verb "s ") what
    }
    END {
      if (is["first"]) say("load", "the new mods, themes and glyph art")
      else {
        if (mods != "") say("load", "the new mods:" mods)
        if (is["glyphs"]) say("load", "new glyph art")
      }
      if (is["scenes"]) say("load", "the new scenes")
      if (is["scenes-gone"]) say("drop", "the old scenes")
      if (is["pictures"]) say("show", "the scene pictures as they are now")
      if (how != "lines") print out
    }'
}
