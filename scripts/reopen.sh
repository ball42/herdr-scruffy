#!/bin/bash
# The safety net behind herdr-signals.restart, the kit's one command that restarts Herdr (the update dialog's button).
#
#   reopen.sh                          watch the Herdr of this home (HERDR_APP_HOME) from now on, in the background
#   reopen.sh watch <turn> <pid> <program> [<pid>...]   that background half
#
# Herdr restarts itself: it has macOS open it again and quits. When macOS still counts the old Herdr as running at
# that moment, nothing opens and Herdr stays gone. So the command runs this first. It finds the Herdr that has this
# home's socket and leaves a helper of its own session behind, which outlives Herdr. The helper waits for that Herdr
# to end (30 s at most), gives a new one 6 s to show up, and with none there opens the same app, once. It opens
# nothing when a Herdr of this home is running again, whoever opened it, or when the old one never quit.
# It prints watching, or no Herdr found. What the helper did is in ~/.config/herdr-kit/logs/reopen.log.
# Bash 3.2 compatible (macOS default).

APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
SOCK="$APP_HOME/herdr-app.sock"
KIT_HOME="$HOME/.config/herdr-kit"
LOG="$KIT_HOME/logs/reopen.log"
TURN="$KIT_HOME/reopen-turn" # the latest press: an older press's helper opens nothing
STEP=0.5        # seconds between looks
QUIT_LOOKS=60   # looks at a Herdr that hasn't quit. Longer would reopen one the person quits on purpose, after a restart that didn't happen
BACK_LOOKS=12   # looks for a new one
LIMIT=120       # seconds, whatever hangs
PATH="$PATH:/usr/bin:/bin:/usr/sbin:/sbin"

program_of() { ps -o comm= -p "$1" 2>/dev/null; }

# The processes that have this home's socket open.
socket_pids() { lsof -t "$SOCK" 2>/dev/null; }

# This person's processes running that program.
pids_of() {
  ps -xo pid=,comm= 2>/dev/null | while read -r pid program; do
    [ "$program" != "$1" ] || echo "$pid"
  done
}

# Runs a command in a session of its own, so it outlives Herdr, and ends it after LIMIT seconds. With no perl it gets
# a process group of its own, ignores the hangup and has only the looks to end it.
detach() {
  if command -v perl >/dev/null 2>&1; then
    perl -MPOSIX -e '
      my $limit = shift;
      $SIG{CHLD} = "DEFAULT";
      defined(my $pid = fork) or exit 1;
      exit 0 if $pid;
      POSIX::setsid();
      $SIG{ALRM} = "DEFAULT";
      alarm $limit;
      exec @ARGV or exit 127;
    ' "$LIMIT" "$@" </dev/null >>"$LOG" 2>&1
  else
    {
      set -m
      (trap '' HUP; exec "$@") </dev/null >>"$LOG" 2>&1 &
      set +m
    } 2>>"$LOG"
  fi
}

start() {
  local pid program="" others=""
  for pid in $(socket_pids); do
    program=$(program_of "$pid")
    case $program in */*.app/Contents/MacOS/*) break;; esac
    program=""
  done
  [ -n "$program" ] || { echo "no Herdr found"; return 0; }
  # The same app can be open for another home too: those were there before, so they are not the new one.
  others=$(pids_of "$program" | grep -vx "$pid")
  mkdir -p "${LOG%/*}" && echo "$(date '+%F %T') watching $pid" >"$LOG" && echo $$ >"$TURN" || return 1
  detach /bin/bash "$0" watch $$ "$pid" "$program" $others || return 1
  echo watching
}

# end <what happened>: the helper's last word.
end() {
  if my_turn; then rm -f "$TURN"; fi
  echo "$(date '+%F %T')"
  echo "end: $1"
  exit 0
}

my_turn() { [ "$(cat "$TURN" 2>/dev/null)" = "$turn" ]; }

# Whether a Herdr of this home is running that isn't the old one: by its socket, or, before it has one, by its program.
is_back() {
  local pid found
  for pid in $(socket_pids) $(pids_of "$program"); do
    case " $old $others " in *" $pid "*) continue;; esac
    # Another folder's Herdr counts, a program of the old one's that still holds the socket doesn't.
    found=$(program_of "$pid")
    [ "${found##*/}" != "${program##*/}" ] || return 0
  done
  return 1
}

watch() {
  turn=$1 old=$2 program=$3
  shift 3
  others="$*"
  local app=${program%/Contents/MacOS/*} looks=0
  while [ "$(program_of "$old")" = "$program" ]; do
    [ $looks -lt $QUIT_LOOKS ] || end "Herdr didn't quit"
    looks=$((looks + 1))
    sleep $STEP
  done
  looks=0
  until is_back; do
    if [ $looks -ge $BACK_LOOKS ]; then
      my_turn || end "a later press took over"
      [ -d "$app" ] || end "$app is gone"
      # open hands its own environment on. A Herdr of the default home has no HERDR_APP_HOME, as from the Dock.
      [ "${APP_HOME%/}" != "$HOME/.config/herdr-app" ] || unset HERDR_APP_HOME
      # Without -n, macOS opens no second copy, should one have started this very moment. With another home's Herdr
      # running from the same app it would only bring that one to the front.
      open ${others:+-n} "$app" || end "open failed"
      end "opened $app"
    fi
    looks=$((looks + 1))
    sleep $STEP
  done
  end "Herdr is back"
}

case ${1-} in
  "") start;;
  watch) shift; watch "$@";;
  *) echo "usage: reopen.sh" >&2; exit 2;;
esac
exit $?
