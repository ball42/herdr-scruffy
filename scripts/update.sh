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

CONF_DIR="$HOME/.config/herdr-kit"
RECORD="$CONF_DIR/update-source"
LOCK="$CONF_DIR/update.lock"
LOCKED=0
ROOT="" FOLLOW="" COMMIT="" BASE="" TARGET="" VERSION="" COUNT=0

do_record() {
  local root=${1-} follow=${2-} commit self tmp
  case $follow in release|main) ;; *) echo "usage: update.sh record <root> <release|main>" >&2; return 2;; esac
  command -v git >/dev/null 2>&1 || return 0
  [ -n "$root" ] && [ -e "$root/.git" ] || return 0
  root=$(cd "$root" 2>/dev/null && pwd) || return 0
  commit=$(git -C "$root" rev-parse HEAD 2>/dev/null) || return 0
  self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
  mkdir -p "$CONF_DIR" || return 0
  tmp=$(umask 077; mktemp "$CONF_DIR/.update-source.XXXXXX") || return 0
  printf 'root=%s\nfollow=%s\ncommit=%s\nscript=%s\n' "$root" "$follow" "$commit" "$self" >"$tmp" \
    && chmod 600 "$tmp" && mv -f "$tmp" "$RECORD" || { rm -f "$tmp"; return 0; }
  return 0
}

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
  [ -n "$ROOT" ] && [ -e "$ROOT/.git" ] || return 1
  case $FOLLOW in release|main) ;; *) return 1;; esac
}

fetch_origin() {
  GIT_TERMINAL_PROMPT=0 git -C "$ROOT" fetch --quiet --tags --no-recurse-submodules origin </dev/null
}

# Sets BASE, TARGET, VERSION, COUNT. Fails when there is nothing to install.
find_target() {
  local old new
  BASE="" TARGET="" VERSION="" COUNT=0
  cd "$ROOT" || return 1
  BASE=$COMMIT
  git cat-file -e "$BASE^{commit}" 2>/dev/null || BASE=$(git rev-parse HEAD 2>/dev/null) || return 1
  git rev-parse --verify -q origin/main >/dev/null || return 1
  if [ "$FOLLOW" = release ]; then
    VERSION=$(git tag -l 'v[0-9]*' --merged origin/main --no-merged "$BASE" --sort=-v:refname | head -n 1)
    [ -n "$VERSION" ] || return 1
    TARGET=$(git rev-parse "refs/tags/$VERSION^{commit}") || return 1
  else
    COUNT=$(git rev-list --count "$BASE..origin/main" -- . ':(exclude)docs' ':(exclude)*.md') || return 1
    [ "$COUNT" -gt 0 ] || return 1
    TARGET=$(git rev-parse origin/main) || return 1
    old=$(git rev-parse "$BASE:core" 2>/dev/null)
    new=$(git rev-parse "origin/main:core" 2>/dev/null)
    if [ -n "$new" ] && [ "$old" != "$new" ] && [ -e core/.git ]; then
      GIT_TERMINAL_PROMPT=0 git -C core fetch --quiet --tags </dev/null 2>/dev/null
      VERSION=$(git -C core describe --tags --exact-match "$new" 2>/dev/null)
    fi
  fi
  return 0
}

do_check() {
  {
    load_record || return 0
    export GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh} -o BatchMode=yes"
    fetch_origin
    find_target || return 0
    [ -n "$VERSION" ] && printf 'version=%s\n' "$VERSION"
    [ "$FOLLOW" = main ] && printf 'count=%s\n' "$COUNT"
  } 2>/dev/null
  return 0
}

release_lock() {
  [ "$LOCKED" = 1 ] && rm -rf "$LOCK"
  LOCKED=0
}

take_lock() {
  local pid
  mkdir -p "$CONF_DIR" || return 1
  if ! mkdir "$LOCK" 2>/dev/null; then
    pid=$(cat "$LOCK/pid" 2>/dev/null)
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
      rm -rf "$LOCK"
      mkdir "$LOCK" 2>/dev/null || return 1
    else
      return 1
    fi
  fi
  LOCKED=1
  echo $$ >"$LOCK/pid"
  return 0
}

# The terminal tab closes when the script exits, so keep what it said readable.
wait_close() {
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

do_run() {
  local branch edits cedits from to total
  take_lock || { refuse "an update is already running"; return 1; }
  trap release_lock EXIT
  trap 'exit 130' INT TERM
  load_record || { refuse "No install record yet. Run ./install.sh in the checkout first."; return 1; }
  cd "$ROOT" || { refuse "Cannot enter $ROOT."; return 1; }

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

  fetch_origin || { refuse "Could not fetch from origin."; return 1; }
  if ! find_target; then
    printf 'Already up to date. Press Enter to close.\n'
    wait_close
    return 0
  fi
  if ! git merge-base --is-ancestor HEAD "$TARGET" && ! git merge-base --is-ancestor "$TARGET" HEAD; then
    refuse "History has diverged from origin/main, so this can't fast-forward. Rebase or reset the local commits first."
    return 1
  fi

  from=$(git describe --tags --always "$BASE")
  to=${VERSION:-$(git rev-parse --short "$TARGET")}
  printf '%s → %s\n\n' "$from" "$to"
  git log --format='  · %s' -n 20 "$BASE..$TARGET"
  total=$(git rev-list --count "$BASE..$TARGET")
  [ "$total" -le 20 ] || printf '  and %s more\n' $((total - 20))
  printf '\nPress Enter to update, or Ctrl-C to leave things as they are.\n'
  read -r _ || return 130

  git merge --ff-only "$TARGET" || { fail "fast-forward"; return 1; }
  if [ -f .gitmodules ]; then
    git submodule update --init || { fail "submodule update"; return 1; }
  fi
  ./install.sh || { fail "install"; return 1; }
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
