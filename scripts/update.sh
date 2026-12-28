#!/bin/bash
# Find, show and install a newer version of this kit's checkout.
#
#   update.sh record <root> <release|main>   write the install record
#   update.sh check                          print version=<tag> and/or count=<n> when an update is ready, and
#                                            pin=same when it changes an overlay's own parts alone; then
#                                            fetch=failed when a fetch failed (the answer is the last fetch's),
#                                            or problem=<reason> when there is no telling
#   update.sh run                            interactive: show what changed, wait for Enter, then update
#   update.sh show                           print what an update would do, from the last fetch
#   update.sh apply <sha> [latest]           update to that commit in the background; prints busy when it can't have
#                                            the lock, and with latest, changed when <sha> isn't what show offers now
#   update.sh state                          print how the last apply went, or where it is now
#   update.sh changes <root> <from> <to>     print from=, to=, total= and what changed between two commits of an
#                                            overlay's checkout, from what is already fetched; pin=same as check's
#
# The record is $HOME/.config/herdr-kit/update-source: root, follow, the
# installed commit and this script's path. Updates only fast-forward.
# Bash 3.2 compatible. Everything is a function and the last line is one
# statement, so Bash has read the whole file before a pull rewrites it.
#
# show, state and the state file are key=value lines; a value is the rest of its line.
#   show   root=, then refuse=<reason>, or none=1, current=<version> and commit=<sha> when up to date, or from=, to=,
#          target=<sha>, total=<changes> and what changed. Always exits 0.
#   state  step=download|install|done|failed, target=, from=, to=, total=, log=, what changed, and restart=
#          on done while Herdr hasn't restarted since (restart.sh), or reason= on failed. Nothing before the first
#          apply. The state file's restart= is install's own line, as it was when the update ended.
# What changed is one group=<name> line per version, newest first, each followed by its change=<text> lines: the
# version's release notes, from its annotated tag's message, or with none there its commits' subjects. An
# overlay's own commits are the last group, without one that only moves the core pin and copies core's files.
# All of it comes from the last fetch.
# apply writes them to update-state beside the record, and its output to logs/update.log. An apply that
# prints busy or changed has started nothing and written to neither.
#
# The run lock is an flock on fd 9 of $HOME/.config/herdr-kit/update.lock, a
# plain file that is never deleted: the kernel drops the lock when the shell
# dies, however it dies. Commands that can outlive the run close fd 9 (9>&-). install.sh runs under a
# perl that keeps fd 9 until install ends (locked_install), so a killed update never frees the lock early.
# apply hands fd 9, lock held, to the worker it starts. With no perl there is no lock.
# apply waits for a held lock, unless the state says an update is running; run and state only try it.
#
# When an update has finished or failed, by run or apply, $HOME/.config/herdr-kit/on-update runs once if it is an
# executable file: yours to write, the kit never makes or removes it. It gets key=value lines on stdin: step=done|failed, at=
# (the step a failed one had reached: start, download or install), from=, to=, target=, total=, seconds= when known,
# log= for an apply, restart= or reason=, and what changed. It runs on its own, after the result is written and
# without the lock: the update never waits for it, and its exit code is ignored. Its output goes to logs/update.log.
#
# HERDR_KIT_FETCH_LIMIT: seconds the check gives each fetch (default 20).
# HERDR_KIT_LOCK_WAIT: whole seconds apply waits for a held lock (default 3). The dialog gives all of apply 60 s.
# HERDR_KIT_DOWNLOAD_LIMIT: seconds apply gives the submodule update (default 120).
# HERDR_KIT_SHELL_LIMIT: seconds apply gives the login shell it asks for a PATH with node (default 15).
# run and apply set HERDR_KIT_UPDATE=1 for install.sh, which then never asks about the Claude hooks.

CONF_DIR="$HOME/.config/herdr-kit"
RECORD="$CONF_DIR/update-source"
LOCK="$CONF_DIR/update.lock"
STATE="$CONF_DIR/update-state"
LOG="$CONF_DIR/logs/update.log"
HOOK="$CONF_DIR/on-update"
OWN_CHANGES="Your kit's own changes"
UNRELEASED="Not in a release yet"
MODE=run
ROOT="" FOLLOW="" COMMIT="" BASE="" TARGET="" VERSION="" COUNT=0 PIN_OLD="" PIN_SAME=""
FROM="" TO="" TOTAL="" CHANGES="" AT="" REASON="" LOCKED="" FETCH_FAILED=""

script_path() {
  printf '%s/%s\n' "$(cd "$(dirname "$0")" && pwd)" "$(basename "$0")"
}

do_record() {
  local root=${1-} follow=${2-} commit self tmp
  case $follow in release|main) ;; *) echo "usage: update.sh record <root> <release|main>" >&2; return 2;; esac
  command -v git >/dev/null 2>&1 || return 0
  [ -n "$root" ] && [ -e "$root/.git" ] || return 0
  root=$(cd "$root" 2>/dev/null && pwd) || return 0
  commit=$(git -C "$root" rev-parse HEAD 2>/dev/null) || return 0
  self=$(script_path)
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

# For git with nobody at a terminal: it fails where it would ask for a password.
never_ask() {
  local ssh_cmd
  ssh_cmd=${GIT_SSH_COMMAND:-$(git -C "$ROOT" config core.sshCommand 2>/dev/null)}
  export GIT_SSH_COMMAND="${ssh_cmd:-ssh} -o BatchMode=yes"
  export GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/usr/bin/false
}

# limited <seconds> <command...>: runs the command in a process group of its own. Past the limit the
# whole group, a fetch's ssh too, gets SIGTERM, on which git removes its lock files, and SIGKILL
# 2 s later; the exit code is then 124. With no perl there is no limit. It closes fd 9 itself: a 9>&-
# on a call to a function leaves Bash's saved copy of the lock open in what the function starts.
limited() {
  command -v perl >/dev/null 2>&1 || { shift; "$@" 9>&-; return; }
  perl -e '
    my $limit = shift;
    $SIG{CHLD} = "DEFAULT";
    defined(my $pid = fork) or exit 127;
    unless ($pid) { setpgrp(0, 0); exec @ARGV or exit 127 }
    setpgrp($pid, $pid);
    my $late;
    $SIG{ALRM} = sub { kill($late++ ? "KILL" : "TERM", -$pid); alarm 2 };
    alarm $limit;
    waitpid $pid, 0;
    my $status = $?;
    alarm 0;
    exit($status & 127 ? 128 + ($status & 127) : $status >> 8) unless $late;
    for (1 .. 20) { kill(0, -$pid) or exit 124; select(undef, undef, undef, 0.1) }
    kill("KILL", -$pid);
    exit 124;
  ' "$@" 9>&-
}

# The check never prompts and says nothing; a run may ask the person at the
# terminal for a password and shows git's own errors. On a network that drops
# packets a fetch hangs past the caller's 60 s, so the check gives each one 20 s
# and answers from the last fetch.
fetch_in() {
  if [ "$MODE" = check ]; then
    limited "${HERDR_KIT_FETCH_LIMIT:-20}" git -C "$1" fetch --quiet --tags --no-recurse-submodules origin </dev/null >/dev/null 2>&1 \
      || { FETCH_FAILED=1; return 1; }
  else
    git --no-pager -C "$1" fetch --tags --no-recurse-submodules origin 9>&-
  fi
}

# The first plain version (v1.2.3) among the tags on stdin: the only kind the button shows.
first_version() {
  grep -E '^v[0-9]+(\.[0-9]+)*$' | head -n 1
}

# The installed commit, or HEAD when the record's is gone.
find_base() {
  BASE=$COMMIT
  git cat-file -e "$BASE^{commit}" 2>/dev/null || BASE=$(git rev-parse HEAD 2>/dev/null)
}

# The plain version a core commit goes by: a tag on it, else the newest one under it. Empty for none.
core_version() {
  local v
  v=$(git -C core tag --points-at "$1" --sort=-v:refname 2>/dev/null | first_version)
  [ -n "$v" ] || v=$(git -C core tag --merged "$1" --sort=-v:refname 2>/dev/null | first_version)
  printf '%s\n' "$v"
}

# Sets VERSION, the plain version tag TARGET goes by: its own, or following main that of the core pin.
# Following main, PIN_OLD is then the pin it moves from, and PIN_SAME is 1 for a move of the kit alone. A pin moved
# to a commit with no tag of its own names no version. show and apply name it from the tags already here.
name_target() {
  local old new
  VERSION="" PIN_OLD="" PIN_SAME=""
  if [ "$FOLLOW" = release ]; then
    VERSION=$(git tag --points-at "$TARGET" --sort=-v:refname | first_version)
    return 0
  fi
  old=$(git rev-parse "$BASE:core" 2>/dev/null)
  new=$(git rev-parse "$TARGET:core" 2>/dev/null)
  [ -n "$new" ] && [ -e core/.git ] || return 0
  if [ "$old" != "$new" ]; then
    case $MODE in check|run) fetch_in core 2>/dev/null;; esac
    VERSION=$(git -C core tag --points-at "$new" --sort=-v:refname 2>/dev/null | first_version)
  else
    VERSION=$(core_version "$new")
    PIN_SAME=1
  fi
  [ -n "$VERSION" ] || return 0
  PIN_OLD=$old
}

# Sets BASE, TARGET, VERSION, COUNT, PIN_OLD. Returns 1 when there is nothing newer, and 2, with
# REASON, when there is no telling.
find_target() {
  local tags tag
  TARGET="" VERSION="" COUNT=0 PIN_OLD="" PIN_SAME=""
  REASON="git could not compare this checkout with origin/main."
  cd "$ROOT" || return 2
  git rev-parse --verify -q origin/main >/dev/null || {
    REASON="This checkout has no origin/main to compare with. Check its origin remote, then fetch."
    return 2
  }
  find_base || return 2
  if [ "$FOLLOW" = release ]; then
    tags=$(git tag -l 'v[0-9]*' --merged origin/main --no-merged "$BASE" --sort=-v:refname) || return 2
    tag=$(printf '%s\n' "$tags" | first_version)
    [ -n "$tag" ] || return 1
    TARGET=$(git rev-parse "refs/tags/$tag^{commit}") || return 2
  else
    COUNT=$(git rev-list --count "$BASE..origin/main" -- . ':(exclude)docs' ':(exclude)*.md') || return 2
    [ "$COUNT" -gt 0 ] || return 1
    TARGET=$(git rev-parse origin/main) || return 2
  fi
  name_target
}

# A version's release notes as change= lines: its annotated tag's message, one line for each bullet or paragraph,
# without the version it opens with. Nothing for a lightweight tag, or a message that is only the version.
release_notes() {
  [ "$(git -C "$1" cat-file -t "refs/tags/$2" 2>/dev/null)" = tag ] || return 0
  git -C "$1" for-each-ref --format='%(contents)' "refs/tags/$2" 2>/dev/null | awk -v tag="$2" '
    function flush() { if (item != "") print "change=" item; item = "" }
    /^-----BEGIN [A-Z]+ SIGNATURE-----/ { exit }
    { sub(/\r$/, "") }
    NR == 1 && index($0, tag) == 1 { $0 = substr($0, length(tag) + 1); sub(/^[ \t:-]+/, "") }
    /^[ \t]*$/ { flush(); next }
    /^[ \t]*[-*][ \t]/ { flush(); sub(/^[ \t]*[-*][ \t]+/, "") }
    { sub(/^[ \t]+/, ""); item = item (item == "" ? "" : " ") $0 }
    END { flush() }
  '
}

# Prints a group= line and the change= lines on stdin, or nothing when there are none.
group() {
  local lines
  lines=$(cat)
  [ -z "$lines" ] || printf 'group=%s\n%s\n' "$1" "$lines"
}

# version_groups <repo> <old> <new>: a group for each plain version in new and not in old, newest first, after
# one for the commits past the newest.
version_groups() {
  local repo=$1 old=$2 new=$3 v next notes
  set -- $(git -C "$repo" tag --merged "$new" --no-merged "$old" --sort=-v:refname 2>/dev/null | grep -E '^v[0-9]+(\.[0-9]+)*$')
  git -C "$repo" log --no-merges --format='change=%s' "$new" --not "$old" ${1+"refs/tags/$1"} 2>/dev/null | group "$UNRELEASED"
  while [ $# -gt 0 ]; do
    v=$1 next=${2-}
    shift
    notes=$(release_notes "$repo" "$v")
    [ -n "$notes" ] || notes=$(git -C "$repo" log --no-merges --format='change=%s' "refs/tags/$v" --not "$old" ${next:+"refs/tags/$next"} 2>/dev/null)
    printf '%s\n' "$notes" | group "$v"
  done
}

# Whether an overlay's commit moves the core pin and brings nothing of its own beside it: every other file it
# changes, docs aside, is then one of the new core's, byte for byte, such as a module the overlay keeps a copy of.
only_moves_pin() {
  local pin
  pin=$(git rev-parse -q --verify "$1:core" 2>/dev/null) || return 1
  [ "$pin" != "$(git rev-parse -q --verify "$1^:core" 2>/dev/null)" ] || return 1
  {
    git -C core ls-tree -r "$pin"
    git diff-tree -r --no-commit-id --no-renames "$1" -- . ':(exclude)docs' ':(exclude)*.md' ':(exclude)core'
  } 2>/dev/null | awk '/^:/ { n++; if (!($4 in core)) own = 1; next } { core[$3] = 1 } END { exit !(n && !own) }'
}

# An overlay's own commits from BASE to TARGET as change= lines, without those the core versions' notes cover.
own_changes() {
  local sha subject
  git log --no-merges --format='%H %s' "$BASE..$TARGET" -- . ':(exclude)docs' ':(exclude)*.md' ':(exclude)core' | while read -r sha subject; do
    only_moves_pin "$sha" || printf 'change=%s\n' "$subject"
  done
}

# What changed from BASE to TARGET, as group= and change= lines.
list_changes() {
  local old="" new="" found
  if [ "$FOLLOW" = main ] && [ -e core/.git ]; then
    old=$(git rev-parse -q --verify "$BASE:core" 2>/dev/null)
    new=$(git rev-parse -q --verify "$TARGET:core" 2>/dev/null)
  fi
  found=$(
    if [ -z "$new" ]; then
      version_groups . "$BASE" "$TARGET"
    elif [ "$old" = "$new" ] || { git -C core cat-file -e "$old^{commit}" && git -C core cat-file -e "$new^{commit}"; } 2>/dev/null; then
      [ "$old" = "$new" ] || version_groups core "$old" "$new"
      own_changes | group "$OWN_CHANGES"
    fi
  )
  # A pin not fetched yet or moved back, or commits that are all docs or merges: the commits as they are.
  [ -n "$found" ] || found=$(git log --format='change=%s' "$BASE..$TARGET" | group "$OWN_CHANGES")
  printf '%s\n' "$found"
}

# Sets FROM, TO, CHANGES and TOTAL, the words for the move from BASE to TARGET. Following main, FROM and TO name
# a core version, the same one when only the kit's own parts change.
describe_change() {
  if [ -n "$PIN_OLD" ]; then
    FROM=$(core_version "$PIN_OLD")
    [ -n "$FROM" ] || FROM=${PIN_OLD:0:7}
  else
    FROM=$(git describe --tags --always "$BASE")
  fi
  TO=${VERSION:-$(git rev-parse --short "$TARGET")}
  CHANGES=$(list_changes)
  TOTAL=$(printf '%s\n' "$CHANGES" | grep -c '^change=')
  return 0
}

do_check() {
  local rc
  MODE=check
  {
    load_record || return 0
    never_ask
    fetch_in "$ROOT"
    find_target
    rc=$?
    if [ "$rc" -eq 0 ]; then
      [ -n "$VERSION" ] && printf 'version=%s\n' "$VERSION"
      [ "$FOLLOW" = main ] && printf 'count=%s\n' "$COUNT"
      [ -n "$VERSION" ] && [ -n "$PIN_SAME" ] && printf 'pin=same\n'
    fi
    [ -n "$FETCH_FAILED" ] && printf 'fetch=failed\n'
    [ "$rc" -eq 2 ] && printf 'problem=%s\n' "$(one_line "$REASON")"
  } 2>/dev/null
  return 0
}

# The version installed, for show's none=1: following main with a core, the pin's; else the commit's tag.
current_version() {
  local pin v=""
  if [ "$FOLLOW" = main ] && [ -e core/.git ]; then
    pin=$(git rev-parse "$BASE:core" 2>/dev/null) && v=$(core_version "$pin")
  fi
  [ -n "$v" ] || v=$(git describe --tags --always "$BASE" 2>/dev/null)
  printf '%s\n' "$v"
}

# Fails only when another update holds the lock. LOCKED is 1 when this shell now does, and empty
# when there is no telling.
take_lock() {
  local rc
  LOCKED=""
  mkdir -p "$CONF_DIR" || return 0
  { exec 9>>"$LOCK"; } 2>/dev/null || return 0
  command -v perl >/dev/null 2>&1 || return 0
  perl -e 'use Fcntl ":flock"; open(my $f, ">&=", 9) or exit 2; flock($f, LOCK_EX | LOCK_NB) or exit 1; exit 0'
  rc=$?
  [ "$rc" -eq 1 ] && return 1
  [ "$rc" -eq 0 ] && LOCKED=1
  return 0
}

# take_lock for apply: a person has pressed Update, so a lock held for a moment (by state, or a run about to
# end) is waited for. Fails at once when an update is running.
wait_lock() {
  local looks=${HERDR_KIT_LOCK_WAIT-}
  case $looks in ''|*[!0123456789]*) looks=3;; esac
  looks=$((10#$looks * 5))
  until take_lock; do
    if unfinished || [ "$looks" -le 0 ]; then return 1; fi
    looks=$((looks - 1))
    sleep 0.2
  done
}

refuse() {
  printf '%s\n' "$1"
  return 1
}

# Joins a reason's lines for a key=value line: "first:" and its list read on, other lines get a comma.
one_line() {
  printf '%s\n' "$1" | awk 'NF { sub(/^[ \t]+/, ""); printf "%s%s", sep, $0; sep = /:$/ ? " " : ", " }'
}

# These three set REASON and fail when an update can't go on; run, show and apply each say it their way.
open_checkout() {
  load_record
  case $? in
    0) ;;
    2) REASON="The checkout at $ROOT is gone. Run ./install.sh in the one you use now."; return 1;;
    *) REASON="No install record yet. Run ./install.sh in the checkout first."; return 1;;
  esac
  cd "$ROOT" || { REASON="Cannot enter $ROOT."; return 1; }
}

# run checks this before the prompt and again after it, and apply after show: the checkout can
# change while the person reads.
preflight() {
  local branch edits
  branch=$(git symbolic-ref --short -q HEAD)
  [ "$branch" = main ] || { REASON="Not on main (on ${branch:-a detached HEAD}). Switch to main, then update again."; return 1; }
  edits=$(git status --porcelain --untracked-files=no --ignore-submodules=all)
  [ -z "$edits" ] || { REASON="Edits to tracked files stop the update. Commit or stash them first:
$edits"; return 1; }
  if [ -e core/.git ]; then
    edits=$(git -C core status --porcelain --untracked-files=no)
    [ -z "$edits" ] || { REASON="Edits inside core/ stop the update. Commit or stash them first:
$edits"; return 1; }
  fi
  return 0
}

# Needs TO (describe_change). HEAD already at TARGET is fine: a failed install left it there. Past
# it, install would put in something other than what was shown.
can_forward() {
  [ "$(git rev-parse HEAD)" = "$TARGET" ] && return 0
  git merge-base --is-ancestor HEAD "$TARGET" && return 0
  if git merge-base --is-ancestor "$TARGET" HEAD; then
    REASON="This checkout is already past $TO. Run ./install.sh in it to install what is there."
  else
    REASON="History has diverged from origin/main, so this can't fast-forward. Rebase or reset the local commits first."
  fi
  return 1
}

# A value written for a shell. Backslashes, not quotes: the dialog shows the home folder as ~, which
# a quote would stop from working.
shell_word() {
  printf '%s\n' "$1" | LC_ALL=C sed 's/[][ '\''"\`$&|;<>(){}*?!#~^]/\\&/g'
}

# The command that runs this update in a terminal. A terminal doesn't inherit the dialog's
# HERDR_APP_HOME, so a home other than the default one goes in front of it.
by_hand() {
  local app=${HERDR_APP_HOME-}
  while [ "${app%/}" != "$app" ]; do app=${app%/}; done
  if [ -n "$app" ] && [ "$app" != "$HOME/.config/herdr-app" ]; then
    printf 'HERDR_APP_HOME=%s ' "$(shell_word "$app")"
  fi
  printf 'bash %s run\n' "$(shell_word "$(script_path)")"
}

# Without node, install skips the layout and still ends well. Herdr's PATH may lack the node a
# person's startup files add, so this asks their login shell for its PATH, once, and puts it after
# the one here. The answer is a marked line, since startup files print too, from a /bin/sh that
# shell starts, so it needn't be a POSIX one. It goes through a file: a pipe would wait for whatever
# the startup files leave running. With no perl there is no limit, so no asking.
find_node() {
  local shell=${SHELL:-/bin/zsh} out found=""
  command -v node >/dev/null 2>&1 && return 0
  if command -v perl >/dev/null 2>&1 && out=$(mktemp); then
    echo "No node on PATH. Asking $shell for its own."
    limited "${HERDR_KIT_SHELL_LIMIT:-15}" "$shell" -lic "/bin/sh -c 'printf \"\\nherdr-kit-path=%s\\n\" \"\$PATH\"'" </dev/null >"$out" 2>/dev/null
    # C locale: startup files may print bytes that aren't UTF-8, which stop sed in a UTF-8 one.
    found=$(LC_ALL=C sed -n 's/^herdr-kit-path=//p' "$out" | LC_ALL=C tail -n 1)
    rm -f "$out"
  fi
  PATH="$PATH${found:+:$found}"
  command -v node >/dev/null 2>&1 && return 0
  REASON="Update failed: node isn't on the PATH Herdr gives its programs. To update, run this in a terminal: $(by_hand)"
  return 1
}

# Nobody can press Ctrl-C on an apply, so it has a limit; a run has none.
update_submodules() {
  if [ "$MODE" = apply ]; then
    limited "${HERDR_KIT_DOWNLOAD_LIMIT:-120}" git submodule update --init
  else
    git submodule update --init 9>&-
  fi
  case $? in
    0) return 0;;
    124) REASON="Update failed: the download took too long. To update with no limit, run this in a terminal: $(by_hand)";;
    *) REASON="Update failed: submodule update.";;
  esac
  return 1
}

# Moves the checkout to TARGET and runs its install. Sets REASON when a step fails.
install_target() {
  git merge --ff-only "$TARGET" 9>&- || { REASON="Update failed: fast-forward."; return 1; }
  if [ -f .gitmodules ]; then
    update_submodules || return 1
  fi
  [ "$(git rev-parse HEAD)" = "$TARGET" ] || {
    REASON="Update failed: something else moved the checkout. Look for updates again."
    return 1
  }
  AT=install
  if [ "$MODE" = apply ]; then
    write_state install || echo "Could not write the install step to $STATE. The update goes on."
  fi
  HERDR_KIT_UPDATE=1 locked_install || { REASON="Update failed: install."; return 1; }
}

# Runs ./install.sh while a perl holds the lock's fd 9 for it and waits: an update killed while install
# runs keeps the lock until install ends, so no second update starts beside it. Install gets no fd 9,
# so nothing it leaves running holds the lock. With no perl there is no lock to hold.
locked_install() {
  command -v perl >/dev/null 2>&1 || { ./install.sh 9>&-; return; }
  perl -MPOSIX -e '
    $SIG{CHLD} = "DEFAULT";
    defined(my $pid = fork) or exit 127;
    unless ($pid) { POSIX::close(9); exec @ARGV or exit 127 }
    waitpid $pid, 0;
    exit($? & 127 ? 128 + ($? & 127) : $? >> 8);
  ' ./install.sh
}

do_run() {
  MODE=run
  take_lock || refuse "An update is already running." || return 1
  fail_dead # or the dialog would show that update as running for as long as the prompt waits
  { open_checkout && preflight; } || refuse "$REASON" || return 1
  fetch_in "$ROOT" || refuse "Could not fetch from origin." || return 1
  find_target
  case $? in
    0) ;;
    1) printf 'Already up to date.\n'; return 0;;
    *) refuse "$REASON"; return 1;;
  esac
  describe_change
  can_forward || refuse "$REASON" || return 1

  if [ "$FROM" = "$TO" ]; then printf '%s\n%s\n' "$ROOT" "$TO"; else printf '%s\n%s → %s\n' "$ROOT" "$FROM" "$TO"; fi
  printf '%s\n' "$CHANGES" | awk '/^group=/ { print "\n" substr($0, 7) } /^change=/ { print "  · " substr($0, 8) }'
  # An Enter typed during the fetch must not accept the prompt unread.
  if [ -t 0 ] && command -v perl >/dev/null 2>&1; then
    perl -MPOSIX -e 'POSIX::tcflush(0, TCIFLUSH)' 2>/dev/null
  fi
  printf '\nPress Enter to update, or Ctrl-C to leave things as they are.\n'
  read -r _ || return 130
  AT=download SECONDS=0
  { preflight && can_forward && install_target; } || { run_event failed | tell_hook; refuse "$REASON"; return 1; }
  run_event done | tell_hook
  printf 'Updated to %s.\n' "$TO"
}

# Reads only: git status must not take the index lock an update may need at that moment.
do_show() {
  local ready=1
  MODE=show
  export GIT_OPTIONAL_LOCKS=0
  {
    { open_checkout && preflight; } || ready=""
    printf 'root=%s\n' "$ROOT"
    if [ -n "$ready" ]; then
      find_target
      case $? in
        0) describe_change; can_forward || ready="";;
        1) printf 'none=1\ncurrent=%s\ncommit=%s\n' "$(current_version)" "$BASE"; return 0;;
        *) ready="";;
      esac
    fi
    [ -n "$ready" ] || { printf 'refuse=%s\n' "$(one_line "$REASON")"; return 0; }
    printf 'from=%s\nto=%s\ntarget=%s\ntotal=%s\n%s\n' "$FROM" "$TO" "$TARGET" "$TOTAL" "$CHANGES"
  } 2>/dev/null
  return 0
}

# The same words for two commits of any checkout of an overlay: for a release note of its own.
do_changes() {
  [ $# -eq 3 ] && cd "$1" 2>/dev/null && BASE=$(git rev-parse -q --verify "$2^{commit}") && TARGET=$(git rev-parse -q --verify "$3^{commit}") \
    || { echo "usage: update.sh changes <root> <from commit> <to commit>" >&2; return 2; }
  MODE=show FOLLOW=main
  name_target
  describe_change
  printf 'from=%s\nto=%s\ntotal=%s\n' "$FROM" "$TO" "$TOTAL"
  [ -z "$PIN_SAME" ] || printf 'pin=same\n'
  printf '%s\n' "$CHANGES"
}

# Replaces the state file with stdin, in one rename: a reader never sees half of it.
put_state() {
  local tmp
  tmp=$(umask 077; mktemp "$CONF_DIR/.update-state.XXXXXX") || return 1
  cat >"$tmp" && mv -f "$tmp" "$STATE" || { rm -f "$tmp"; return 1; }
}

# write_state <step> [<key> <value>]: an empty value leaves its line out.
write_state() {
  {
    printf 'step=%s\ntarget=%s\nfrom=%s\nto=%s\ntotal=%s\nlog=%s\n' "$1" "$TARGET" "$FROM" "$TO" "$TOTAL" "$LOG"
    [ -z "$CHANGES" ] || printf '%s\n' "$CHANGES"
    [ -z "${3-}" ] || printf '%s=%s\n' "$2" "$(one_line "$3")"
  } | put_state
}

# Ends an apply on REASON, whole in the log and on one line in the state.
fail_apply() {
  printf '%s\n' "$REASON" >>"$LOG"
  write_state failed reason "$REASON" || return 1
  { cat "$STATE"; printf 'at=%s\nseconds=%s\n' "$AT" "$SECONDS"; } | tell_hook
}

# A run's outcome as the hook's lines: a run writes no state and no log.
run_event() {
  printf 'step=%s\nat=%s\ntarget=%s\nfrom=%s\nto=%s\ntotal=%s\nseconds=%s\n%s\n' "$1" "$AT" "$TARGET" "$FROM" "$TO" "$TOTAL" "$SECONDS" "$CHANGES"
  [ "$1" != failed ] || printf 'reason=%s\n' "$(one_line "$REASON")"
}

# Starts the on-update hook, if there is one, with stdin as its stdin. Called once for each outcome, under the
# lock and after the state says it; the hook itself gets no lock, and nothing waits for it.
tell_hook() {
  local event
  { [ -f "$HOOK" ] && [ -x "$HOOK" ]; } || { cat >/dev/null; return 0; }
  event=$(umask 077; mktemp "$CONF_DIR/.update-event.XXXXXX") || { cat >/dev/null; return 0; }
  cat >"$event"
  mkdir -p "${LOG%/*}"
  (exec 9>&- 8<"$event"; DETACH_IN=/dev/fd/8 detach "$HOOK")
  rm -f "$event"
  return 0
}

# Runs a command in a session of its own, writing to the log: installing reloads the Herdr mod that
# started the update, and Herdr's exec waits for every process that holds its pipes. With no perl it
# gets a process group of its own and ignores the hangup. DETACH_IN is its stdin, else nothing.
detach() {
  local in=${DETACH_IN:-/dev/null}
  if command -v perl >/dev/null 2>&1; then
    perl -MPOSIX -e '
      $SIG{CHLD} = "DEFAULT";
      defined(my $pid = fork) or exit 1;
      exit 0 if $pid;
      POSIX::setsid();
      exec @ARGV or exit 127;
    ' "$@" <"$in" >>"$LOG" 2>&1
  else
    # Bash can report setpgid before the child's redirections take effect.
    # Capture job-control diagnostics at the launcher too.
    {
      set -m
      (trap '' HUP; exec "$@") <"$in" >>"$LOG" 2>&1 &
      set +m
    } 2>>"$LOG"
  fi
}

# The checks and the first state are in before this returns; the rest is do_worker's. The dialog can
# close right after it starts this, so all that a press of its buttons needs is in here.
do_apply() {
  local sha=${1-} self
  case $sha in *[!0123456789abcdef]*) sha="";; esac
  [ $# -le 1 ] || { [ $# -eq 2 ] && [ "$2" = latest ]; } || sha=""
  [ "${#sha}" -eq 40 ] || { echo "usage: update.sh apply <full commit sha> [latest]" >&2; return 2; }
  MODE=apply TARGET=$sha AT=start
  self=$(script_path)
  wait_lock || { echo busy; return 0; }
  if [ $# -eq 2 ] && [ "$(do_show | sed -n 's/^target=//p')" != "$sha" ]; then echo changed; return 0; fi
  mkdir -p "${LOG%/*}" && (umask 077; : >"$LOG") || return 1
  open_checkout || { fail_apply; return; }
  if ! git merge-base --is-ancestor "$TARGET" origin/main 2>/dev/null; then
    REASON="Commit ${TARGET:0:7} isn't on origin/main, so there is nothing to update to."
    fail_apply
    return
  fi
  find_base
  name_target
  describe_change
  write_state download || return 1
  { preflight && can_forward; } || { fail_apply; return; }
  never_ask
  detach /bin/bash "$self" worker "$TARGET" "$FROM" "$TO" "$TOTAL" || { REASON="The update could not start."; fail_apply; }
}

# The detached half of an apply, started in the checkout with the lock held on fd 9. Its own Bash
# reads this file whole before the merge rewrites it.
do_worker() {
  MODE=apply TARGET=$1 FROM=$2 TO=$3 TOTAL=$4 AT=download
  CHANGES=$(grep -E '^(group|change)=' "$STATE") # do_apply's, in the state it wrote
  # The shell can take seconds, so the checkout is looked at again.
  { find_node && preflight && can_forward && install_target; } || { fail_apply; return 1; }
  write_state done restart "$(grep '^restart Herdr' "$LOG")" || return 1
  { cat "$STATE"; printf 'seconds=%s\n' "$SECONDS"; } | tell_hook
}

unfinished() {
  grep -qE '^step=(download|install)$' "$STATE" 2>/dev/null
}

# Once this shell has the lock (LOCKED), an unfinished state is an update that died: says so in the state file.
fail_dead() {
  local at
  { [ -n "$LOCKED" ] && unfinished; } || return 0
  at=$(sed -n 's/^step=//p' "$STATE")
  { sed 's/^step=.*/step=failed/' "$STATE"; printf 'reason=The update stopped before it finished.\n'; } | put_state || return 1
  { cat "$STATE"; printf 'at=%s\n' "$at"; } | tell_hook
}

# fail_dead reads the file again once the lock is held: the update can end in between.
do_state() {
  [ -f "$STATE" ] || return 0
  if unfinished && take_lock; then fail_dead; fi
  if grep -q '^step=done$' "$STATE" && [ -f "$(dirname "$0")/restart.sh" ]; then say_done; else cat "$STATE"; fi
}

# A finished update's state, with restart= as it is now: the file has the one install printed, which stays there after
# Herdr has restarted. What waits is install's own list (restart.sh), so an install by hand since counts too. An older
# kit wrote none: its line counts from the time the state was written.
say_done() {
  local state at waits
  state=$(cat "$STATE")
  at=$(/usr/bin/stat -f %m "$STATE" 2>/dev/null)
  APP_HOME=${HERDR_APP_HOME:-$HOME/.config/herdr-app} KIT_HOME=$CONF_DIR
  . "$(dirname "$0")/restart.sh"
  waits=$(one_line "$(restart_say lines "$(restart_waiting)")")
  if [ -z "$waits" ] && [ -n "$(echo "${at:-0} update" | restart_since)" ]; then
    waits=$(printf '%s\n' "$state" | sed -n 's/^restart=//p')
  fi
  printf '%s\n' "$state" | grep -v '^restart='
  [ -z "$waits" ] || printf 'restart=%s\n' "$waits"
}

main() {
  case ${1-} in
    record) shift; do_record "$@";;
    check) do_check;;
    run) do_run;;
    show) do_show;;
    apply) shift; do_apply "$@";;
    worker) shift; do_worker "$@";;
    state) do_state;;
    changes) shift; do_changes "$@";;
    *) echo "usage: update.sh record <root> <release|main> | check | run | show | apply <sha> [latest] | state | changes <root> <from> <to>" >&2; return 2;;
  esac
}

main "$@"; exit $?
