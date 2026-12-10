#!/bin/bash
# Find, show and install a newer version of this kit's checkout.
#
#   update.sh record <root> <release|main>   write the install record
#   update.sh check                          print version=<tag> and/or count=<n> when an update is ready
#   update.sh run                            interactive: show what changed, wait for Enter, then update
#
# The record is $HOME/.config/herdr-kit/update-source: root, follow, the
# installed commit and this script's path. Updates only fast-forward.
# Bash 3.2 compatible. Everything is a function and the last line is one
# statement, so Bash has read the whole file before a pull rewrites it.
#
# The run lock is an flock on fd 9 of $HOME/.config/herdr-kit/update.lock, a
# plain file that is never deleted: the kernel drops the lock when the shell
# dies, however it dies. Commands that can outlive the run close fd 9 (9>&-).
# With no perl there is no lock.
#
# HERDR_KIT_FETCH_LIMIT: seconds the check gives each fetch (default 20).
# A run sets HERDR_KIT_UPDATE=1 for install.sh, which then never asks about the Claude hooks.

CONF_DIR="$HOME/.config/herdr-kit"
RECORD="$CONF_DIR/update-source"
LOCK="$CONF_DIR/update.lock"
MODE=run
ROOT="" FOLLOW="" COMMIT="" BASE="" TARGET="" VERSION="" COUNT=0 PIN_OLD=""

do_record() {
  local root=${1-} follow=${2-} commit self tmp
  case $follow in release|main) ;; *) echo "usage: update.sh record <root> <release|main>" >&2; return 2;; esac
  command -v git >/dev/null 2>&1 || return 0
  [ -n "$root" ] && [ -e "$root/.git" ] || return 0
  root=$(cd "$root" 2>/dev/null && pwd) || return 0
  commit=$(git -C "$root" rev-parse HEAD 2>/dev/null) || return 0
  self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
  mkdir -p "$CONF_DIR" 2>/dev/null || return 1
  tmp=$(umask 077; mktemp "$CONF_DIR/.update-source.XXXXXX" 2>/dev/null) || return 1
  printf 'root=%s\nfollow=%s\ncommit=%s\nscript=%s\n' "$root" "$follow" "$commit" "$self" >"$tmp" 2>/dev/null \
    && chmod 600 "$tmp" && mv -f "$tmp" "$RECORD" 2>/dev/null || { rm -f "$tmp"; return 1; }
  return 0
}

# Returns 1 with no usable record, 2 when the checkout it names (ROOT) is gone.
load_record() {
  local line
  ROOT="" FOLLOW="" COMMIT=""
  [ -f "$RECORD" ] || return 1
  while IFS= read -r line || [ -n "$line" ]; do
    case $line in
      root=*) ROOT=${line#root=};;
      follow=*) FOLLOW=${line#follow=};;
      commit=*) COMMIT=${line#commit=};;
    esac
  done <"$RECORD"
  [ -n "$ROOT" ] || return 1
  [ -e "$ROOT/.git" ] || return 2
  case $FOLLOW in release|main) ;; *) return 1;; esac
}

# The check never prompts and says nothing; a run may ask the person at the
# terminal for a password and shows git's own errors. On a network that drops
# packets a fetch hangs past the caller's 60 s, so the check gives each one 20 s
# and answers from the last fetch. Its output goes to /dev/null because an ssh
# that outlives git would otherwise hold the check's stdout open.
# Past the limit git gets SIGTERM, on which it removes its lock files, and SIGKILL 2 s later.
# With no perl there is no limit.
fetch_in() {
  if [ "$MODE" = check ]; then
    set -- git -C "$1" fetch --quiet --tags --no-recurse-submodules origin
    command -v perl >/dev/null 2>&1 && set -- perl -e '
      my $limit = shift;
      $SIG{CHLD} = "DEFAULT";
      my $pid = fork;
      exec @ARGV or exit 127 unless $pid;
      my $asked;
      $SIG{ALRM} = sub { kill($asked++ ? "KILL" : "TERM", $pid); alarm 2 };
      alarm $limit;
      waitpid $pid, 0;
      exit($? & 127 ? 128 + ($? & 127) : $? >> 8);
    ' "${HERDR_KIT_FETCH_LIMIT:-20}" "$@"
    GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/usr/bin/false "$@" </dev/null >/dev/null 2>&1
  else
    git --no-pager -C "$1" fetch --tags --no-recurse-submodules origin 9>&-
  fi
}

# The first plain version (v1.2.3) among the tags on stdin: the only kind the button shows.
first_version() {
  grep -E '^v[0-9]+(\.[0-9]+)*$' | head -n 1
}

# Sets BASE, TARGET, VERSION, COUNT, PIN_OLD. Fails when there is nothing to install.
find_target() {
  local old new
  BASE="" TARGET="" VERSION="" COUNT=0 PIN_OLD=""
  cd "$ROOT" || return 1
  BASE=$COMMIT
  git cat-file -e "$BASE^{commit}" 2>/dev/null || BASE=$(git rev-parse HEAD 2>/dev/null) || return 1
  git rev-parse --verify -q origin/main >/dev/null || return 1
  if [ "$FOLLOW" = release ]; then
    VERSION=$(git tag -l 'v[0-9]*' --merged origin/main --no-merged "$BASE" --sort=-v:refname | first_version)
    [ -n "$VERSION" ] || return 1
    TARGET=$(git rev-parse "refs/tags/$VERSION^{commit}") || return 1
  else
    COUNT=$(git rev-list --count "$BASE..origin/main" -- . ':(exclude)docs' ':(exclude)*.md') || return 1
    [ "$COUNT" -gt 0 ] || return 1
    TARGET=$(git rev-parse origin/main) || return 1
    old=$(git rev-parse "$BASE:core" 2>/dev/null)
    new=$(git rev-parse "origin/main:core" 2>/dev/null)
    if [ -n "$new" ] && [ "$old" != "$new" ] && [ -e core/.git ]; then
      fetch_in core 2>/dev/null
      VERSION=$(git -C core tag --points-at "$new" --sort=-v:refname 2>/dev/null | first_version)
      [ -n "$VERSION" ] && PIN_OLD=$old
    fi
  fi
  return 0
}

do_check() {
  MODE=check
  {
    local ssh_cmd
    load_record || return 0
    ssh_cmd=${GIT_SSH_COMMAND:-$(git -C "$ROOT" config core.sshCommand 2>/dev/null)}
    export GIT_SSH_COMMAND="${ssh_cmd:-ssh} -o BatchMode=yes"
    fetch_in "$ROOT"
    find_target || return 0
    [ -n "$VERSION" ] && printf 'version=%s\n' "$VERSION"
    [ "$FOLLOW" = main ] && printf 'count=%s\n' "$COUNT"
  } 2>/dev/null
  return 0
}

release_lock() {
  { exec 9>&-; } 2>/dev/null
  return 0
}

take_lock() {
  local rc
  mkdir -p "$CONF_DIR" || return 0
  { exec 9>>"$LOCK"; } 2>/dev/null || return 0
  command -v perl >/dev/null 2>&1 || return 0
  perl -e 'use Fcntl ":flock"; open(my $f, ">&=", 9) or exit 2; flock($f, LOCK_EX | LOCK_NB) or exit 1; exit 0'
  rc=$?
  [ "$rc" -eq 1 ] && return 1
  return 0
}

# The terminal tab closes when the script exits, so keep what it said readable.
wait_close() {
  release_lock
  read -r _ || true
}

refuse() {
  printf '%s\nPress Enter to close.\n' "$1"
  wait_close
  return 1
}

fail() {
  printf 'Update failed: %s. Press Enter to close.\n' "$1"
  wait_close
  return 1
}

# Checked before the prompt and again after it: the checkout can change while
# the person reads. Refuses (and waits for Enter) with the reason.
preflight() {
  local branch edits cedits
  branch=$(git symbolic-ref --short -q HEAD)
  [ "$branch" = main ] || { refuse "Not on main (on ${branch:-a detached HEAD}). Switch to main, then update again."; return 1; }
  edits=$(git status --porcelain --untracked-files=no --ignore-submodules=all)
  [ -z "$edits" ] || { refuse "Edits to tracked files stop the update. Commit or stash them first:
$edits"; return 1; }
  if [ -e core/.git ]; then
    cedits=$(git -C core status --porcelain --untracked-files=no)
    [ -z "$cedits" ] || { refuse "Edits inside core/ stop the update. Commit or stash them first:
$cedits"; return 1; }
  fi
  return 0
}

do_run() {
  local from to total
  MODE=run
  take_lock || { refuse "An update is already running."; return 1; }
  load_record
  case $? in
    0) ;;
    2) refuse "The checkout at $ROOT is gone. Run ./install.sh in the one you use now."; return 1;;
    *) refuse "No install record yet. Run ./install.sh in the checkout first."; return 1;;
  esac
  cd "$ROOT" || { refuse "Cannot enter $ROOT."; return 1; }
  preflight || return 1

  fetch_in "$ROOT" || { refuse "Could not fetch from origin."; return 1; }
  if ! find_target; then
    printf 'Already up to date. Press Enter to close.\n'
    wait_close
    return 0
  fi
  if ! git merge-base --is-ancestor HEAD "$TARGET" && ! git merge-base --is-ancestor "$TARGET" HEAD; then
    refuse "History has diverged from origin/main, so this can't fast-forward. Rebase or reset the local commits first."
    return 1
  fi

  if [ -n "$PIN_OLD" ]; then
    from=$(git -C core describe --tags --exact-match "$PIN_OLD" 2>/dev/null || echo "${PIN_OLD:0:7}")
  else
    from=$(git describe --tags --always "$BASE")
  fi
  to=${VERSION:-$(git rev-parse --short "$TARGET")}
  printf '%s\n%s → %s\n\n' "$ROOT" "$from" "$to"
  git --no-pager log --format='  · %s' -n 20 "$BASE..$TARGET"
  total=$(git rev-list --count "$BASE..$TARGET")
  [ "$total" -le 20 ] || printf '  and %s more\n' $((total - 20))
  # An Enter typed during the fetch must not accept the prompt unread.
  if [ -t 0 ] && command -v perl >/dev/null 2>&1; then
    perl -MPOSIX -e 'POSIX::tcflush(0, TCIFLUSH)' 2>/dev/null
  fi
  printf '\nPress Enter to update, or Ctrl-C to leave things as they are.\n'
  read -r _ || return 130
  preflight || return 1

  git merge --ff-only "$TARGET" 9>&- || { fail "fast-forward"; return 1; }
  if [ -f .gitmodules ]; then
    git submodule update --init 9>&- || { fail "submodule update"; return 1; }
  fi
  HERDR_KIT_UPDATE=1 ./install.sh 9>&- || { fail "install"; return 1; }
  printf 'Updated to %s. Press Enter to close.\n' "$to"
  wait_close
  return 0
}

main() {
  case ${1-} in
    record) shift; do_record "$@";;
    check) do_check;;
    run) do_run;;
    *) echo "usage: update.sh record <root> <release|main> | check | run" >&2; return 2;;
  esac
}

main "$@"; exit $?
