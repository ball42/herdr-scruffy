#!/usr/bin/env bash
# Tests for install.sh. Runs in throwaway HOME / HERDR_APP_HOME dirs.
set -u
# Keep hidden installer prompts off the terminal in every case.
exec </dev/null
[ ! -t 0 ] || { echo "unexpected terminal input" >&2; exit 1; }
REPO="$(cd "$(dirname "$0")/.." && pwd)"
# Every throwaway dir (each case's HOME and HERDR_APP_HOME, the stub bins) is made by tmpd under
# one root, which the exit trap removes, failing and interrupted runs included. macOS mktemp
# ignores TMPDIR without a template, so tmpd names the root; TMPDIR points there for the rest.
TEST_TMP="$(mktemp -d)"
trap 'chmod -R u+w "$TEST_TMP" 2>/dev/null; rm -rf "$TEST_TMP"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export TMPDIR="$TEST_TMP"
tmpd() { mktemp -d "$TEST_TMP/tmp.XXXXXXXXXX"; }
FAILS=0
pass() { echo "ok   $1"; }
fail() { echo "FAIL $1"; FAILS=$((FAILS + 1)); }

fresh() {
  export HERDR_KIT_NO_SWITCH=1
  export HOME="$(tmpd)"
  export HERDR_APP_HOME="$(tmpd)"
  unset CODEX_HOME
  # Herdr writes its main layout on first launch; most tests assume it ran.
  mkdir -p "$HERDR_APP_HOME/layouts"
  echo '{"id":"root","type":"column","children":[{"id":"work-body","type":"row","children":[{"id":"main","type":"block","content":{"tab":"active"}}]},{"id":"status","type":"block","content":{"mod":"workspace-status"}}]}' > "$HERDR_APP_HOME/layouts/main.json"
}

# Herdr starts: it makes its socket anew. A start in the same second as a change doesn't count as after it, hence the wait.
herdr_starts() {
  sleep 1.1
  rm -f "$HERDR_APP_HOME/herdr-app.sock"
  : > "$HERDR_APP_HOME/herdr-app.sock"
}

# prints a JSON value (or a string) at a dotted path in a JSON file
jget() {
  node -e 'const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
const v = process.argv[2].split(".").reduce((o, k) => (o == null ? undefined : o[k]), s);
console.log(v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v));' "$1" "$2"
}
# links the theme into the app home, and private/'s settings when private/ is there
# (the public repo has no private/: those tests skip there)
HAS_PRIVATE=""
[ -f "$REPO/private/install.sh" ] && HAS_PRIVATE=1
fresh
"$REPO/install.sh" >/dev/null 2>&1
for f in herdr/themes/github-dark-colorblind.json ${HAS_PRIVATE:+private/settings.json}; do
  rel="${f#*/}"
  if [ -L "$HERDR_APP_HOME/$rel" ] && [ "$(readlink "$HERDR_APP_HOME/$rel")" = "$REPO/$f" ]; then
    pass "links $rel"
  else
    fail "links $rel"
  fi
done

# links each mod directory, the kit's and private/'s
# (a leftover folder without a mod.json isn't linked: see "leftovers" below)
for d in "$REPO"/herdr/mods/*/ "$REPO"/private/mods/*/; do
  [ -f "$d/mod.json" ] || continue
  name="$(basename "$d")"
  if [ -L "$HERDR_APP_HOME/mods/$name" ] && [ "$(readlink "$HERDR_APP_HOME/mods/$name")" = "${d%/}" ]; then pass "links mod $name"; else fail "links mod $name"; fi
done

# creates private config from the example
CFG="$HOME/.config/herdr-kit/config.json"
if [ -f "$CFG" ] && [ "$(stat -f %Lp "$CFG")" = "600" ]; then
  pass "config created with mode 600"
else
  fail "config created with mode 600"
fi

# idempotent: second run makes no backups and keeps links
"$REPO/install.sh" >/dev/null 2>&1
if ls -d "$HOME"/.config/herdr-kit/backup/* >/dev/null 2>&1; then fail "idempotent rerun"; else pass "idempotent rerun"; fi

# does not overwrite an existing config
echo '{"discord_webhook":"keep-me"}' > "$CFG"
"$REPO/install.sh" >/dev/null 2>&1
if grep -q keep-me "$CFG"; then pass "keeps existing config"; else fail "keeps existing config"; fi

# --check passes on a clean install
if "$REPO/install.sh" --check --verbose >/dev/null 2>&1; then pass "check clean"; else fail "check clean"; fi

# --check warns, without drift, about an alert colour that fails the deuteranopia checks
cp "$CFG" "$CFG.keep"
echo '{"alert_colors":{"needs":"#58a6ff","scenes":{"hoth":{"needs":"#ffe5de"}}}}' > "$CFG"
OUT="$("$REPO/install.sh" --check 2>&1)"; RC=$?
if [ $RC -eq 0 ] && echo "$OUT" | grep -q "warn  alert_colors: tatooine night needs-you #58a6ff is within" \
  && ! echo "$OUT" | grep -q "alert_colors: hoth night"; then pass "check warns on an unsafe alert colour"; else fail "check warns on an unsafe alert colour"; echo "$OUT" | tail -5; fi
mv "$CFG.keep" "$CFG"
if ! "$REPO/install.sh" --check 2>&1 | grep -q "alert_colors"; then pass "check is quiet with no alert colours"; else fail "check is quiet with no alert colours"; fi

# the gallery's files (herdr/keys.json, RECIPE.md, preview.png, layouts/scruffy.json) are never linked
if [ ! -L "$HERDR_APP_HOME/keys.json" ] && [ ! -e "$HERDR_APP_HOME/RECIPE.md" ] && [ ! -e "$HERDR_APP_HOME/preview.png" ] \
  && [ ! -L "$HERDR_APP_HOME/layouts/scruffy.json" ] && ! "$REPO/install.sh" --check --verbose 2>&1 | grep -qE "RECIPE|preview.png"; then
  pass "the gallery files stay unlinked, and check doesn't ask for them"
else
  fail "the gallery files stay unlinked, and check doesn't ask for them"
fi

# --check flags a link replaced by a regular file (private/'s settings.json, else a theme)
LINKED=themes/github-dark-colorblind.json
[ -n "$HAS_PRIVATE" ] && LINKED=settings.json
rm "$HERDR_APP_HOME/$LINKED"
echo '{}' > "$HERDR_APP_HOME/$LINKED"
OUT="$("$REPO/install.sh" --check --verbose 2>&1)"; RC=$?
if [ $RC -ne 0 ] && echo "$OUT" | grep -q "DRIFT .*$LINKED"; then
  pass "check reports drift"
else
  fail "check reports drift"
fi

# backs up a pre-existing regular file
fresh
mkdir -p "$(dirname "$HERDR_APP_HOME/$LINKED")"
echo "{}" > "$HERDR_APP_HOME/$LINKED"
"$REPO/install.sh" >/dev/null 2>&1
if ls "$HOME/.config/herdr-kit/backup/"*/herdr-app/"$LINKED" >/dev/null 2>&1 && [ -L "$HERDR_APP_HOME/$LINKED" ]; then
  pass "backs up existing file"
else
  fail "backs up existing file"
fi

# generates the one kit layout from Herdr's main layout when present, and drops the old kit ones
fresh
mkdir -p "$HERDR_APP_HOME/layouts"
echo '{"id":"root","type":"column","children":[{"id":"status","type":"block","content":{"mod":"workspace-status"}}]}' > "$HERDR_APP_HOME/layouts/main.json"
echo '{}' > "$HERDR_APP_HOME/layouts/kit.json"
echo '{"layout":"main"}' > "$HERDR_APP_HOME/shared.json"   # Herdr closed on main
"$REPO/install.sh" >/dev/null 2>&1
if grep -q '"herdr-signals"' "$HERDR_APP_HOME/layouts/scruffy.json" 2>/dev/null \
  && grep -q '"tatooine-night"' "$HERDR_APP_HOME/layouts/scruffy.json" \
  && [ ! -e "$HERDR_APP_HOME/layouts/endor.json" ] && [ ! -e "$HERDR_APP_HOME/layouts/tatooine-grid.json" ] \
  && [ -f "$HOME/.config/herdr-kit/layout-focus-scruffy.json" ]; then
  pass "generates the scruffy layout and layout-focus-scruffy.json"
else
  fail "generates the scruffy layout and layout-focus-scruffy.json"
fi
if [ -e "$HERDR_APP_HOME/layouts/kit.json" ]; then fail "removes the old kit layout"; else pass "removes the old kit layout"; fi

# a rebuild keeps the layout's scene and its panel sizes
fresh
"$REPO/install.sh" >/dev/null 2>&1
L="$HERDR_APP_HOME/layouts/scruffy.json"
node -e 'const f=process.argv[1],t=JSON.parse(require("fs").readFileSync(f,"utf8"));t.theme={light:"hoth-day",dark:"hoth-night"};
const walk=(n)=>{if(n.id==="rail")n.size={px:300};(n.children||[]).forEach(walk)};walk(t);require("fs").writeFileSync(f,JSON.stringify(t))' "$L"
"$REPO/install.sh" >/dev/null 2>&1
if grep -q '"hoth-night"' "$L" && node -e 'const t=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
const find=(n)=>n.id==="rail"?n:(n.children||[]).map(find).find(Boolean);process.exit(find(t).size.px===300?0:1)' "$L"; then
  pass "reinstall keeps the scene and the rail size"
else
  fail "reinstall keeps the scene and the rail size"
fi
rm -f "$L"
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "DRIFT .*layouts/scruffy.json"; then
  pass "check reports a missing scruffy layout"
else
  fail "check reports a missing scruffy layout"
fi

# A fake herdr-app: `status` reports the layout in $FAKEBIN/shown (exit 2 when
# $FAKEBIN/down exists, as with Herdr closed); `do` logs to $DOLOG, and
# `do layout.switch --name X` lands unless $FAKEBIN/stuck exists.
FAKEBIN="$(tmpd)"
DOLOG="$FAKEBIN/do.log"
cat > "$FAKEBIN/herdr-app" <<FAKE
#!/bin/sh
if [ "\$1" = "--version" ]; then
  [ -f "$FAKEBIN/version" ] && echo "herdr-app \$(cat "$FAKEBIN/version")"; exit 0
fi
if [ "\$1" = "status" ]; then
  [ -f "$FAKEBIN/down" ] && exit 2
  printf '{"layout":"%s"}\n' "\$(cat "$FAKEBIN/shown")"; exit 0
fi
if [ "\$1" = "do" ]; then
  shift; echo "\$*" >> "$DOLOG"
  if [ "\$1" = "layout.switch" ] && [ ! -f "$FAKEBIN/stuck" ]; then
    echo "\$3" > "$FAKEBIN/shown"
    # herdr-signals sees the switch and says which view it finds, unless $FAKEBIN/deaf exists.
    [ -f "$FAKEBIN/deaf" ] || printf '{"layout":"%s","kit.view":"focus"}' "\$3" > "\$HERDR_APP_HOME/shared.json"
  fi
  # It drops a grid request that comes before it has seen the switch.
  if [ "\$1" = "herdr-signals.view-grid" ] && grep -q '"kit.view":"focus"' "\$HERDR_APP_HOME/shared.json" 2>/dev/null; then
    printf '{"layout":"%s","kit.view":"grid"}' "\$(cat "$FAKEBIN/shown")" > "\$HERDR_APP_HOME/shared.json"
  fi
  exit 0
fi
exit 0
FAKE
chmod +x "$FAKEBIN/herdr-app"
# fake <shown layout>: a fresh home with Herdr "running" on that layout, switching allowed
fake() {
  fresh
  unset HERDR_KIT_NO_SWITCH
  rm -f "$FAKEBIN/down" "$FAKEBIN/stuck" "$FAKEBIN/deaf"
  echo "$1" > "$FAKEBIN/shown"
  : > "$DOLOG"
}
run_fake() { PATH="$FAKEBIN:$PATH" "$REPO/install.sh" 2>&1; }
# rail <layout.json>: the rail's px
rail() {
  node -e 'const t=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
const find=(n)=>n.id==="rail"?n:(n.children||[]).map(find).find(Boolean);console.log(find(t)?.size?.px ?? "")' "$1"
}
LD_OLD='{"theme":{"light":"naboo-day","dark":"naboo-night"}}'

# moves an install off the 20 scene layouts: their JSONs and preview links go, Herdr's .state stays
fake main
export HERDR_KIT_NO_SWITCH=1
LD="$HERDR_APP_HOME/layouts"
mkdir -p "$LD/.state"
echo "$LD_OLD" > "$LD/naboo.json"
echo "$LD_OLD" > "$LD/naboo-grid.json"
echo '{"nodes":{"rail":{"size":{"px":321}}}}' > "$LD/.state/naboo.json"
echo '{"theme":{"light":"x","dark":"y"}}' > "$LD/.state/naboo-grid.json"
ln -s "$REPO/herdr/layouts/naboo.svg" "$LD/naboo.svg"
ln -s "$REPO/herdr/layouts/naboo-grid.svg" "$LD/naboo-grid.svg"
ln -s /elsewhere/endor.svg "$LD/endor.svg"
echo '<svg/>' > "$LD/my-own.svg"
S1="$(cat "$LD/.state/naboo.json")"; S2="$(cat "$LD/.state/naboo-grid.json")"
run_fake >/dev/null
if [ ! -e "$LD/naboo.json" ] && [ ! -e "$LD/naboo-grid.json" ] && [ -f "$LD/scruffy.json" ]; then
  pass "migration removes the old scene layouts not on screen"
else
  fail "migration removes the old scene layouts not on screen"
fi
if [ "$(cat "$LD/.state/naboo.json")" = "$S1" ] && [ "$(cat "$LD/.state/naboo-grid.json")" = "$S2" ] \
  && [ ! -e "$LD/.state/scruffy.json" ]; then
  pass "migration leaves .state alone"
else
  fail "migration leaves .state alone"
fi
if [ ! -L "$LD/naboo.svg" ] && [ ! -L "$LD/naboo-grid.svg" ] && [ -f "$LD/my-own.svg" ] && [ -L "$LD/endor.svg" ] && [ -L "$LD/scruffy.svg" ]; then
  pass "migration removes only herdr-kit's per-scene preview links"
else
  fail "migration removes only herdr-kit's per-scene preview links"
fi
if [ ! -s "$DOLOG" ]; then pass "HERDR_KIT_NO_SWITCH sends no commands"; else fail "HERDR_KIT_NO_SWITCH sends no commands"; fi

# Herdr open in the grid: install asks for the grid again as soon as herdr-signals has seen the switch, and the window ends there
in_grid() {
  fake scruffy
  export HERDR_KIT_NO_SWITCH=1
  "$REPO/install.sh" >/dev/null 2>&1
  unset HERDR_KIT_NO_SWITCH
  node -e 'const f=process.argv[1],t=JSON.parse(require("fs").readFileSync(f,"utf8"));
const walk=(n)=>{(n.children||[]).forEach((c,i)=>{if(c.id==="main")n.children[i]={id:"kit-grid",type:"column",children:[]};else walk(c)})};walk(t);require("fs").writeFileSync(f,JSON.stringify(t))' "$HERDR_APP_HOME/layouts/scruffy.json"
  echo '{"layout":"scruffy","kit.view":"grid"}' > "$HERDR_APP_HOME/shared.json"
}
in_grid
OUT="$(PATH="$FAKEBIN:$PATH" "$REPO/install.sh" --verbose 2>&1)"
if grep -q '"kit.view":"grid"' "$HERDR_APP_HOME/shared.json" && grep -q "^herdr-signals.view-grid$" "$DOLOG" \
  && printf '%s' "$OUT" | grep -q "Herdr's strip saw the new layout: back to the grid"; then
  pass "in the grid, install goes on once herdr-signals has seen the switch, and the window ends in the grid"
else
  fail "in the grid, install goes on once herdr-signals has seen the switch, and the window ends in the grid"
fi
# and with a herdr-signals that never says so, it asks anyway after its second
in_grid
touch "$FAKEBIN/deaf"
OUT="$(PATH="$FAKEBIN:$PATH" "$REPO/install.sh" --verbose 2>&1)"
if [ "$(grep -c "^herdr-signals.view-grid$" "$DOLOG")" = 1 ] && printf '%s' "$OUT" | grep -q "said nothing of the new layout for a second: asked for the grid anyway"; then
  pass "with no word from herdr-signals, install asks for the grid after a second"
else
  fail "with no word from herdr-signals, install asks for the grid after a second"
fi

# with Herdr running on an old -grid layout, install lands on scruffy in that scene, in the grid
fake naboo-grid
echo "$LD_OLD" > "$HERDR_APP_HOME/layouts/naboo-grid.json"
echo "$LD_OLD" > "$HERDR_APP_HOME/layouts/naboo.json"
run_fake >/dev/null
if grep -q '"naboo-night"' "$HERDR_APP_HOME/layouts/scruffy.json" \
  && grep -q "^layout.switch --name scruffy$" "$DOLOG" && grep -q "^herdr-signals.view-grid$" "$DOLOG" \
  && [ ! -e "$HERDR_APP_HOME/layouts/naboo-grid.json" ] && [ ! -e "$HERDR_APP_HOME/layouts/naboo.json" ]; then
  pass "lands on the old layout's scene and view, then removes its files"
else
  fail "lands on the old layout's scene and view, then removes its files"
fi
# on a focus layout: the scene, no grid request
echo kamino > "$FAKEBIN/shown"; : > "$DOLOG"
run_fake >/dev/null
if grep -q '"kamino-night"' "$HERDR_APP_HOME/layouts/scruffy.json" && grep -q "^layout.switch --name scruffy$" "$DOLOG" \
  && ! grep -q "view-grid" "$DOLOG"; then
  pass "lands on an old focus layout's scene in focus"
else
  fail "lands on an old focus layout's scene in focus"
fi
# on Herdr's own main layout: the scene the file already has
echo main > "$FAKEBIN/shown"; : > "$DOLOG"
run_fake >/dev/null
if grep -q '"kamino-night"' "$HERDR_APP_HOME/layouts/scruffy.json" && ! grep -q "view-grid" "$DOLOG"; then
  pass "from main, keeps the layout's own scene"
else
  fail "from main, keeps the layout's own scene"
fi
# on an unrelated layout of the user's: no switch
echo win98 > "$FAKEBIN/shown"; : > "$DOLOG"
run_fake >/dev/null
if ! grep -q "layout.switch" "$DOLOG"; then pass "leaves a window on another layout there"; else fail "leaves a window on another layout there"; fi

# on a second kit layout an overlay used to build (its strip names another layout than scruffy): the window
# goes to scruffy, in the view it had, and the file stays, the overlay's to remove
fake lab
LAB="$HERDR_APP_HOME/layouts/lab.json"
echo '{"id":"root","type":"column","children":[{"id":"main","type":"block","content":{"tab":"active"}},{"id":"signals","type":"block","content":{"mod":"herdr-signals","props":{"layout":"lab","scenes":"/x/scenes.json"}}}]}' > "$LAB"
run_fake >/dev/null
if grep -q "^layout.switch --name scruffy$" "$DOLOG" && [ "$(cat "$FAKEBIN/shown")" = scruffy ] && ! grep -q "view-grid" "$DOLOG" && [ -f "$LAB" ]; then
  pass "a window on a retired kit layout lands on scruffy"
else
  fail "a window on a retired kit layout lands on scruffy"
fi
# a layout of the user's with the strip in it isn't one, nor is a broken file
for props in '{}' '{"layout":"scruffy"}' '{"layout":""}' 'broken'; do
  echo '{"id":"root","type":"column","children":[{"id":"signals","type":"block","content":{"mod":"herdr-signals","props":'"$props"'}}]}' > "$LAB"
  echo lab > "$FAKEBIN/shown"; : > "$DOLOG"
  run_fake >/dev/null
  if ! grep -q "layout.switch" "$DOLOG"; then pass "a window on a layout of the user's stays: strip props $props"; else fail "a window on a layout of the user's stays: strip props $props"; fi
done
echo win98 > "$FAKEBIN/shown"; : > "$DOLOG"

# when the window isn't left on scruffy, install says how to open it; when it is, it doesn't
OPENHINT="Open the layout: press cmd-shift-s in Herdr, or pick scruffy in Settings > Look."
if run_fake | grep -qF "$OPENHINT"; then pass "open hint: a window left on another layout is told how to open scruffy"; else fail "open hint: a window left on another layout is told how to open scruffy"; fi
echo main > "$FAKEBIN/shown"
if ! run_fake | grep -qF "Open the layout"; then pass "open hint: none once the window lands on scruffy"; else fail "open hint: none once the window lands on scruffy"; fi
echo main > "$FAKEBIN/shown"; touch "$FAKEBIN/stuck"
if run_fake | grep -qF "$OPENHINT"; then pass "open hint: a switch that didn't land is told how to open scruffy"; else fail "open hint: a switch that didn't land is told how to open scruffy"; fi
rm -f "$FAKEBIN/stuck"
fake main; touch "$FAKEBIN/down"   # Herdr closed
if run_fake | grep -qF "$OPENHINT"; then pass "open hint: Herdr closed, install says how to open scruffy"; else fail "open hint: Herdr closed, install says how to open scruffy"; fi
echo '{"layout":"scruffy"}' > "$HERDR_APP_HOME/shared.json"
if ! run_fake | grep -qF "Open the layout"; then pass "open hint: none when Herdr reopens on scruffy"; else fail "open hint: none when Herdr reopens on scruffy"; fi
rm -f "$FAKEBIN/down"

# HERDR_KIT_NO_SWITCH: the shown layout still sets the scene and sizes, and its files and key sections stay
fake small-moon-grid
export HERDR_KIT_NO_SWITCH=1
LD="$HERDR_APP_HOME/layouts"
mkdir -p "$LD/.state"
node -e 'const fs=require("fs");const [src,dst]=process.argv.slice(1);fs.writeFileSync(dst,fs.readFileSync(src,"utf8"))' "$LD/main.json" "$LD/small-moon-grid.json"
"$REPO/install.sh" >/dev/null 2>&1   # a prior build, to copy as the old focus file
node -e 'const fs=require("fs");const [src,dst]=process.argv.slice(1);const t=JSON.parse(fs.readFileSync(src,"utf8"));
const walk=(n)=>{if(n.id==="rail")n.size={px:300};(n.children||[]).forEach(walk)};walk(t);t.theme={light:"small-moon-day",dark:"small-moon-night"};fs.writeFileSync(dst,JSON.stringify(t))' "$LD/scruffy.json" "$LD/small-moon.json"
rm -f "$LD/scruffy.json"
K="$HERDR_APP_HOME/keys.json"
node -e 'const k={};for(const s of ["small-moon","naboo"]){k[`layout:${s}`]={"cmd-shift-g":{command:"layout.switch",args:{name:`${s}-grid`}}};
k[`layout:${s}-grid`]={"cmd-shift-g":{command:"layout.switch",args:{name:s}},"cmd-alt-]":"herdr-signals.spot-next","cmd-alt-[":"herdr-signals.spot-prev","cmd-shift-a":"herdr-signals.grid-all"}}
require("fs").writeFileSync(process.argv[1],JSON.stringify(k))' "$K"
echo "$LD_OLD" > "$LD/naboo.json"
OUT="$(run_fake)"
if grep -q '"small-moon-night"' "$LD/scruffy.json" && [ "$(rail "$LD/scruffy.json")" = "300" ] \
  && [ -f "$LD/small-moon.json" ] && [ -f "$LD/small-moon-grid.json" ] && [ ! -e "$LD/naboo.json" ] \
  && echo "$OUT" | grep -q "run ./install.sh again with Herdr open" && [ ! -s "$DOLOG" ]; then
  pass "NO_SWITCH: builds the shown scene with its focus sizes, keeps its files"
else
  fail "NO_SWITCH: builds the shown scene with its focus sizes, keeps its files"
fi
if [ "$(jget "$K" "layout:small-moon.cmd-shift-g.args.name")" = "small-moon-grid" ] \
  && [ "$(jget "$K" "layout:small-moon-grid.cmd-shift-g.args.name")" = "small-moon" ] \
  && [ -z "$(jget "$K" "layout:naboo")" ] && [ -z "$(jget "$K" "layout:naboo-grid")" ] \
  && [ "$(jget "$K" "layout:scruffy.cmd-shift-g")" = "herdr-signals.view-toggle" ]; then
  pass "NO_SWITCH: keeps the kept layouts' key sections, drops the rest"
else
  fail "NO_SWITCH: keeps the kept layouts' key sections, drops the rest"
fi
# a later install that lands the switch removes the files and the sections
unset HERDR_KIT_NO_SWITCH
run_fake >/dev/null
if [ ! -e "$LD/small-moon.json" ] && [ ! -e "$LD/small-moon-grid.json" ] && [ -z "$(jget "$K" "layout:small-moon")" ] \
  && [ -z "$(jget "$K" "layout:small-moon-grid")" ]; then
  pass "a later install finishes the move, keys included"
else
  fail "a later install finishes the move, keys included"
fi

# Herdr closed: shared.json names the layout it will open on
fake x
touch "$FAKEBIN/down"
LD="$HERDR_APP_HOME/layouts"
echo '{"layout":"small-moon","sidebar.width":200}' > "$HERDR_APP_HOME/shared.json"
echo "$LD_OLD" > "$LD/small-moon.json"
echo "$LD_OLD" > "$LD/naboo.json"
OUT="$(run_fake)"
if grep -q '"small-moon-night"' "$LD/scruffy.json" && [ -f "$LD/small-moon.json" ] && [ ! -e "$LD/naboo.json" ] \
  && echo "$OUT" | grep -q "run ./install.sh again with Herdr open"; then
  pass "Herdr closed: shared.json's layout sets the scene, its file stays"
else
  fail "Herdr closed: shared.json's layout sets the scene, its file stays"
fi
# shown layout unknown by both routes: every old layout stays
rm -f "$HERDR_APP_HOME/shared.json" "$LD/scruffy.json"
echo "$LD_OLD" > "$LD/naboo.json"
OUT="$(run_fake)"
if [ -f "$LD/small-moon.json" ] && [ -f "$LD/naboo.json" ] && grep -q '"tatooine-night"' "$LD/scruffy.json" \
  && echo "$OUT" | grep -q "run ./install.sh again with Herdr open"; then
  pass "shown layout unknown: keeps every old layout"
else
  fail "shown layout unknown: keeps every old layout"
fi

# a switch that didn't land keeps the shown scene's files
fake endor
touch "$FAKEBIN/stuck"
LD="$HERDR_APP_HOME/layouts"
echo "$LD_OLD" > "$LD/endor.json"
echo "$LD_OLD" > "$LD/endor-grid.json"
echo "$LD_OLD" > "$LD/naboo.json"
OUT="$(run_fake)"
if [ -f "$LD/endor.json" ] && [ -f "$LD/endor-grid.json" ] && [ ! -e "$LD/naboo.json" ] && grep -q "^layout.switch" "$DOLOG" \
  && echo "$OUT" | grep -q "left .*endor.json"; then
  pass "a failed switch keeps the shown layout's files"
else
  fail "a failed switch keeps the shown layout's files"
fi

# the first migration keeps the old layout's panel sizes from its .state, read only
fake scarif
mkdir -p "$HERDR_APP_HOME/layouts/.state"
echo '{"nodes":{"rail":{"size":{"px":300}}}}' > "$HERDR_APP_HOME/layouts/.state/scarif.json"
ST="$(cat "$HERDR_APP_HOME/layouts/.state/scarif.json")"
run_fake >/dev/null
if grep -q '"scarif-night"' "$HERDR_APP_HOME/layouts/scruffy.json" && [ "$(rail "$HERDR_APP_HOME/layouts/scruffy.json")" = "300" ] \
  && [ "$(cat "$HERDR_APP_HOME/layouts/.state/scarif.json")" = "$ST" ]; then
  pass "first migration keeps the old layout's sizes"
else
  fail "first migration keeps the old layout's sizes"
fi

# wallpaper.sh keeps the grid view: on scruffy in grid, it asks for the grid again
echo scruffy > "$FAKEBIN/shown"; : > "$DOLOG"
L="$HERDR_APP_HOME/layouts/scruffy.json"
node -e 'const f=process.argv[1],t=JSON.parse(require("fs").readFileSync(f,"utf8"));
const walk=(n)=>{(n.children||[]).forEach((c,i)=>{if(c.id==="main")n.children[i]={id:"kit-grid",type:"column",children:[]};else walk(c)})};walk(t);require("fs").writeFileSync(f,JSON.stringify(t))' "$L"
PATH="$FAKEBIN:$PATH" "$REPO/scripts/wallpaper.sh" off >/dev/null 2>&1
if grep -q "^herdr-signals.view-grid$" "$DOLOG" && grep -q '"scarif-night"' "$L"; then
  pass "wallpaper.sh keeps the grid view"
else
  fail "wallpaper.sh keeps the grid view"
fi
: > "$DOLOG"
PATH="$FAKEBIN:$PATH" "$REPO/scripts/wallpaper.sh" off >/dev/null 2>&1
if grep -q "view-grid" "$DOLOG"; then fail "wallpaper.sh in focus asks for nothing"; else pass "wallpaper.sh in focus asks for nothing"; fi

# the layout's old name: a window on scruffyherdr (grid, Kamino) lands on scruffy in the same scene, view and sizes
fake scruffyherdr
export HERDR_KIT_NO_SWITCH=1
LD="$HERDR_APP_HOME/layouts"
mkdir -p "$LD/.state"
"$REPO/install.sh" >/dev/null 2>&1   # a build to copy as the old file
unset HERDR_KIT_NO_SWITCH
node -e 'const fs=require("fs");const [src,dst]=process.argv.slice(1);const t=JSON.parse(fs.readFileSync(src,"utf8"));
const walk=(n)=>{(n.children||[]).forEach((c,i)=>{if(c.id==="main")n.children[i]={id:"kit-grid",type:"column",children:[]};else walk(c)});if(n.id==="rail")n.size={px:410}};walk(t);
t.theme={light:"kamino-day",dark:"kamino-night"};fs.writeFileSync(dst,JSON.stringify(t))' "$LD/scruffy.json" "$LD/scruffyherdr.json"
rm -f "$LD/scruffy.json"
# herdr-signals keeps a grid window's focus sizes in sizes.json
echo '{"focus":{"rail":{"size":{"px":300}}},"grid":{"rail":{"size":{"px":410}}}}' > "$HOME/.config/herdr-kit/sizes.json"
echo '{"nodes":{"sidebar":{"size":{"px":230}}}}' > "$LD/.state/scruffyherdr.json"
ln -s "$REPO/herdr/layouts/scruffyherdr.svg" "$LD/scruffyherdr.svg"
K="$HERDR_APP_HOME/keys.json"
echo '{"layout:scruffyherdr":{"cmd-shift-g":"herdr-signals.view-toggle","cmd-shift-s":"herdr-signals.scenes","cmd-alt-]":"herdr-signals.spot-next","cmd-alt-[":"herdr-signals.spot-prev","cmd-shift-a":"herdr-signals.grid-all","cmd-k":"tab.new"}}' > "$K"
OUT="$(run_fake)"
if grep -q '"kamino-night"' "$LD/scruffy.json" && [ "$(rail "$LD/scruffy.json")" = "300" ] \
  && [ "$(sed -n 1p "$DOLOG")" = "layout.switch --name scruffy" ] && [ "$(sed -n 2p "$DOLOG")" = "herdr-signals.view-grid" ]; then
  pass "from scruffyherdr: lands on scruffy in its scene, grid and sizes"
else
  fail "from scruffyherdr: lands on scruffy in its scene, grid and sizes"
fi
if [ ! -e "$LD/scruffyherdr.json" ] && [ ! -e "$LD/.state/scruffyherdr.json" ] && [ ! -L "$LD/scruffyherdr.svg" ] && [ -L "$LD/scruffy.svg" ]; then
  pass "from scruffyherdr: the old file, its .state and preview link go once the switch lands"
else
  fail "from scruffyherdr: the old file, its .state and preview link go once the switch lands"
fi
if [ -z "$(jget "$K" "layout:scruffyherdr")" ] && [ "$(jget "$K" "layout:scruffy.cmd-shift-g")" = "herdr-signals.view-toggle" ] \
  && [ "$(jget "$K" "layout:scruffy.cmd-k")" = "tab.new" ] && echo "$OUT" | grep -q "moved layout:scruffyherdr cmd-k"; then
  pass "from scruffyherdr: the old key section goes, a user's own key moves to layout:scruffy"
else
  fail "from scruffyherdr: the old key section goes, a user's own key moves to layout:scruffy"
fi
# a switch that doesn't land keeps the old file, its .state and its keys
fake scruffyherdr
touch "$FAKEBIN/stuck"
LD="$HERDR_APP_HOME/layouts"
mkdir -p "$LD/.state"
echo '{"id":"root","theme":{"light":"endor-day","dark":"endor-night"},"children":[]}' > "$LD/scruffyherdr.json"
echo '{"nodes":{}}' > "$LD/.state/scruffyherdr.json"
echo '{"layout:scruffyherdr":{"cmd-shift-g":"herdr-signals.view-toggle","cmd-alt-]":"space.next"}}' > "$HERDR_APP_HOME/keys.json"
OUT="$(run_fake)"
if [ -f "$LD/scruffyherdr.json" ] && [ -f "$LD/.state/scruffyherdr.json" ] && grep -q '"endor-night"' "$LD/scruffy.json" \
  && [ "$(jget "$HERDR_APP_HOME/keys.json" "layout:scruffyherdr.cmd-shift-g")" = "herdr-signals.view-toggle" ] \
  && echo "$OUT" | grep -q "left scruffyherdr.json"; then
  pass "from scruffyherdr: a failed switch keeps the old file, its .state and keys"
else
  fail "from scruffyherdr: a failed switch keeps the old file, its .state and keys"
fi
rm -f "$FAKEBIN/stuck"
# the later install that lands: the user's rebinding replaces the kit default the kept run added
OUT="$(run_fake)"
if [ ! -e "$LD/scruffyherdr.json" ] && [ -z "$(jget "$HERDR_APP_HOME/keys.json" "layout:scruffyherdr")" ] \
  && [ "$(jget "$HERDR_APP_HOME/keys.json" "layout:scruffy.cmd-alt-]")" = "space.next" ] \
  && [ "$(jget "$HERDR_APP_HOME/keys.json" "layout:scruffy.cmd-alt-[")" = "herdr-signals.spot-prev" ]; then
  pass "from scruffyherdr: kept, then landed, a rebound kit key moves over the kit default"
else
  fail "from scruffyherdr: kept, then landed, a rebound kit key moves over the kit default"
fi
export HERDR_KIT_NO_SWITCH=1

# backs up a real mod folder outside mods/, so Herdr can't load it twice
fresh
mkdir -p "$HERDR_APP_HOME/mods/herdr-signals"
echo '// old' > "$HERDR_APP_HOME/mods/herdr-signals/main.js"
"$REPO/install.sh" >/dev/null 2>&1
if ls -d "$HERDR_APP_HOME"/mods/*.bak.* >/dev/null 2>&1; then
  fail "mod backup kept out of mods/"
elif ls "$HOME"/.config/herdr-kit/backup/*/herdr-app/mods/herdr-signals/main.js >/dev/null 2>&1; then
  pass "mod backup kept out of mods/"
else
  fail "mod backup kept out of mods/"
fi

# warns when Herdr has never run (no main layout to build from)
fresh
rm "$HERDR_APP_HOME/layouts/main.json"
OUT="$("$REPO/install.sh" 2>&1)"
if echo "$OUT" | grep -qxF "  1. Open Herdr once, then run ./install.sh again: the layout is built from Herdr's own."; then pass "warns without main layout"; else fail "warns without main layout"; fi

# --check flags a missing kit layout
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "DRIFT .*layouts/scruffy.json"; then
  pass "check reports missing kit layout"
else
  fail "check reports missing kit layout"
fi

# saves the main layout it built from; --check flags a later change to main.json
fresh
"$REPO/install.sh" >/dev/null 2>&1
SRC_COPY="$HOME/.config/herdr-kit/layout-source.json"
if [ -f "$SRC_COPY" ] && "$REPO/install.sh" --check --verbose 2>&1 | grep -q "ok    .*layouts/scruffy.json" \
  && ! "$REPO/install.sh" --check --verbose 2>&1 | grep -q "main layout changed"; then
  pass "check passes right after install"
else
  fail "check passes right after install"
fi
# the same layout, rewritten with other spacing and key order, is not a change
echo '{"type":"column","id":"root","children":[{"type":"row","id":"work-body","children":[{"id":"main","type":"block","content":{"tab":"active"}}]},{"id":"status","type":"block","content":{"mod":"workspace-status"}}]}' > "$HERDR_APP_HOME/layouts/main.json"
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "main layout changed"; then fail "check ignores a same-content rewrite"; else pass "check ignores a same-content rewrite"; fi
echo '{"id":"root","type":"column","children":[{"id":"status","type":"block","content":{"mod":"workspace-status"}}]}' > "$HERDR_APP_HOME/layouts/main.json"
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "DRIFT .*main layout changed since install"; then
  pass "check flags a changed main layout"
else
  fail "check flags a changed main layout"
fi
REINSTALL="$("$REPO/install.sh" 2>&1)" || { fail "reinstall after a main layout change exits 0"; echo "$REINSTALL"; }
CHECK="$("$REPO/install.sh" --check --verbose 2>&1)"
if echo "$CHECK" | grep -q "main layout changed"; then
  fail "reinstall clears the layout drift"; echo "$CHECK" | grep "main layout"
  diff <(node -e 'console.log(JSON.stringify(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))))' "$HERDR_APP_HOME/layouts/main.json") "$SRC_COPY"
else
  pass "reinstall clears the layout drift"
fi
# Config look.base: an install over a classic layout builds from Herdr's newer main layout, which is the default there,
# and "classic" goes back. Either way the scene, the panel sizes, the link mods and the choices in Settings, Look stay.
fresh
cp "$REPO/tests/fixtures/herdr-0.1.21-main.json" "$HERDR_APP_HOME/layouts/main.json"
"$REPO/install.sh" >/dev/null 2>&1
SHAPE="$(tmpd)/shape.mjs"
cat > "$SHAPE" <<'JS'
import { readFileSync, writeFileSync } from "node:fs";
const [mode, file, cfg, base] = process.argv.slice(2);
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const tree = read(file);
const node = (n, id) => (n.id === id ? n : (n.children ?? []).map((c) => node(c, id)).find(Boolean));
if (mode === "set") {
  node(tree, "rail").size = { px: 311 };
  node(tree, "sidebar").size = { px: 233 };
  tree.link_handlers = ["viewer"];
  tree.theme = { light: "kamino-day", dark: "kamino-night" };
  writeFileSync(file, JSON.stringify(tree));
} else if (mode === "base") {
  const c = read(cfg);
  c.look = { ...c.look, base };
  if (base === "unset") delete c.look.base;
  writeFileSync(cfg, JSON.stringify(c));
} else {
  // What was chosen in Settings, Look, as far as the layout still offers it.
  const chosen = Object.entries(read(cfg).layouts.scruffy).filter(([k, v]) => tree.options[k]?.choices.some((c) => c.value === v)).map(([k, v]) => k + "=" + v);
  console.log([node(tree, "sidebar-top") ? "sheet" : "classic", node(tree, "rail").size.px, node(tree, "sidebar").size.px, tree.link_handlers, tree.theme.dark, chosen].join(" "));
}
JS
LAY="$HERDR_APP_HOME/layouts/scruffy.json"
KCFG="$HOME/.config/herdr-kit/config.json"
LOOKS="$HERDR_APP_HOME/settings.json"
node "$SHAPE" base "$LAY" "$KCFG" classic
"$REPO/install.sh" >/dev/null 2>&1
node "$SHAPE" set "$LAY"
printf '%s\n' '{"layouts":{"scruffy":{"pane_gaps":"4","pane_corners":"square","strip":"needs","panes":"sheet"}}}' > "$LOOKS"
WERE="$(cat "$LOOKS")"
for step in unset:sheet classic:classic sheet:sheet unset:sheet; do
  base="${step%:*}"; want="${step#*:}"
  PANES=",panes=sheet"; [ "$want" = classic ] && PANES="" # One sheet is the newer layout's own
  node "$SHAPE" base "$LAY" "$KCFG" "$base"
  RC=0; OUT="$("$REPO/install.sh" 2>&1)" || RC=$?
  GOT="$(node "$SHAPE" say "$LAY" "$LOOKS")"
  if [ $RC -eq 0 ] && [ "$GOT" = "$want 311 233 viewer kamino-night pane_gaps=4,pane_corners=square,strip=needs$PANES" ] && [ "$(cat "$LOOKS")" = "$WERE" ] && ! "$REPO/install.sh" --check --verbose 2>&1 | grep -q "DRIFT .*layouts/"; then
    pass "look.base $base: built the $want way, with the scene, the sizes, the link mods and the Look choices kept, and --check is clean"
  else
    fail "look.base $base: built the $want way, with the scene, the sizes, the link mods and the Look choices kept, and --check is clean"; echo "rc $RC, got: $GOT"; echo "$OUT" | tail -n 5
  fi
done
rm -rf "$(dirname "$SHAPE")"

# A node that dies while comparing (killed or out of memory on a loaded Mac) isn't a
# changed layout: --check warns that it couldn't compare, and calls nothing drift.
NODESHIM="$(tmpd)"
REALNODE="$(command -v node)"
printf '#!/bin/sh\nfor a in "$@"; do [ "$a" = "--changed" ] && exit 137; done\nexec "%s" "$@"\n' "$REALNODE" > "$NODESHIM/node"
chmod +x "$NODESHIM/node"
CHECK="$(PATH="$NODESHIM:$PATH" "$REPO/install.sh" --check --verbose 2>&1)"
if ! echo "$CHECK" | grep -q "main layout changed" && echo "$CHECK" | grep -q "^warn  .*couldn't compare Herdr's main layout"; then
  pass "check warns, not drift, when the main layout compare fails"
else
  fail "check warns, not drift, when the main layout compare fails"; echo "$CHECK" | grep -i "main layout"
fi
rm -rf "$NODESHIM"

# links the bundled wallpaper and puts it in the kit layout
fresh
"$REPO/install.sh" >/dev/null 2>&1
if [ -L "$HERDR_APP_HOME/backgrounds/twin-suns.jpg" ] && [ -L "$HERDR_APP_HOME/backgrounds/twin-suns-day.jpg" ] && grep -q 'backgrounds/twin-suns.jpg' "$HERDR_APP_HOME/layouts/scruffy.json"; then
  pass "wallpaper linked and in kit layout"
else
  fail "wallpaper linked and in kit layout"
fi

# links the scene picker's thumbnails (one folder below backgrounds/)
if [ -L "$HERDR_APP_HOME/backgrounds/thumbs/twin-suns.jpg" ] && [ -L "$HERDR_APP_HOME/backgrounds/thumbs/small-moon-day.jpg" ] && [ -L "$HERDR_APP_HOME/mods/kit-scenes" ]; then
  pass "scene thumbnails and kit-scenes linked"
else
  fail "scene thumbnails and kit-scenes linked"
fi

# links each glyph layer file per file into glyphs/, where look.js draws them from
ok=1
for f in "$REPO"/herdr/glyphs/*.svg; do
  rel="glyphs/$(basename "$f")"
  [ -L "$HERDR_APP_HOME/$rel" ] || { ok=""; continue; }
  # private/ may link its own over one; otherwise it's the kit's
  case "$(readlink "$HERDR_APP_HOME/$rel")" in
    "$REPO/herdr/$rel"|"$REPO/private/herdr/$rel") ;;
    *) ok="" ;;
  esac
done
if [ -n "$ok" ] && [ -L "$HERDR_APP_HOME/glyphs/small-moon-body.svg" ] && [ ! -L "$HERDR_APP_HOME/glyphs" ]; then
  pass "glyph layers linked per file into glyphs/"
else
  fail "glyph layers linked per file into glyphs/"
fi

# Herdr loads new mods, themes and glyph art outside mods/ only on a restart: the first install
# names all three once (kit and private links together), and so does each rerun until Herdr has started
fresh
OUT="$("$REPO/install.sh" 2>&1)"
if [ "$(echo "$OUT" | grep -c "Quit and reopen Herdr, so it loads the new mods, themes and glyph art\.$")" = "1" ] \
  && [ "$(echo "$OUT" | grep -c "reopen Herdr")" = "1" ]; then
  pass "first install: the restart hint names mods, themes and glyph art, once"
else
  fail "first install: the restart hint names mods, themes and glyph art, once"
fi
OUT="$("$REPO/install.sh" 2>&1)"
if [ "$(echo "$OUT" | grep -c "Quit and reopen Herdr, so it loads the new mods, themes and glyph art\.$")" = "1" ] && ! echo "$OUT" | grep -q "nothing to restart"; then
  pass "restart: a second install with no Herdr start between asks again"
else
  fail "restart: a second install with no Herdr start between asks again"; echo "$OUT" | tail -4
fi
herdr_starts
OUT="$("$REPO/install.sh" 2>&1)"
if ! echo "$OUT" | grep -q "restart Herdr\|reopen Herdr" && [ ! -e "$HOME/.config/herdr-kit/restart-asks" ]; then
  pass "restart: once Herdr has started since, a rerun doesn't ask"
else
  fail "restart: once Herdr has started since, a rerun doesn't ask"; echo "$OUT" | tail -4
fi
# a relink of a mod Herdr has (the clone moved) asks for nothing
ln -sfn "/old/clone/herdr/mods/kit-spaces" "$HERDR_APP_HOME/mods/kit-spaces"
OUT="$("$REPO/install.sh" 2>&1)"
if [ "$(readlink "$HERDR_APP_HOME/mods/kit-spaces")" = "$REPO/herdr/mods/kit-spaces" ] && ! echo "$OUT" | grep -q "reopen Herdr"; then
  pass "restart: a relink of a mod Herdr has asks for nothing"
else
  fail "restart: a relink of a mod Herdr has asks for nothing"; echo "$OUT" | tail -4
fi
# a later install that links a kit mod Herdr hasn't loaded (kit-spaces after a pull) names it
rm "$HERDR_APP_HOME/mods/kit-spaces"
OUT="$("$REPO/install.sh" 2>&1)"
if [ "$(echo "$OUT" | grep -cxF "  1. Quit and reopen Herdr, so it loads the new mods: kit-spaces.")" = "1" ] \
  && ! echo "$OUT" | grep -q "mods, themes and glyph art"; then
  pass "a new kit mod on a later install: the restart hint names it"
else
  fail "a new kit mod on a later install: the restart hint names it"
fi
# a Herdr start from before the change isn't one since, and a start time that can't be read keeps the ask
touch -t 202001010000 "$HERDR_APP_HOME/herdr-app.sock"
OUT="$("$REPO/install.sh" 2>&1)"
rm "$HERDR_APP_HOME/herdr-app.sock"
OUT2="$("$REPO/install.sh" 2>&1)"
WANT="  1. Quit and reopen Herdr, so it loads the new mods: kit-spaces."
if echo "$OUT" | grep -qxF "$WANT" && echo "$OUT2" | grep -qxF "$WANT"; then
  pass "restart: an older Herdr start, or none to read, keeps the ask"
else
  fail "restart: an older Herdr start, or none to read, keeps the ask"; echo "$OUT" | tail -3; echo "$OUT2" | tail -3
fi
# a second reason joins the first; both go with one start
rm "$HERDR_APP_HOME/mods/kit-pane"
echo changed > "$HOME/.config/herdr-kit/glyphs-seen"
"$REPO/install.sh" >/dev/null 2>&1
OUT="$("$REPO/install.sh" 2>&1)"
herdr_starts
OUT2="$("$REPO/install.sh" 2>&1)"
if echo "$OUT" | grep -qxF "  1. Quit and reopen Herdr, so it loads the new mods: kit-spaces kit-pane, and new glyph art." && ! echo "$OUT2" | grep -q "reopen Herdr"; then
  pass "restart: every reason not yet met is in one step, and one start clears them all"
else
  fail "restart: every reason not yet met is in one step, and one start clears them all"; echo "$OUT" | tail -3; echo "$OUT2" | tail -3
fi
# an overlay's script adds its own reasons (docs/addons.md, Overlays), and a new mod that left again asks for nothing
ASKER="$(tmpd)/install.sh"
cat > "$ASKER" <<EOF
#!/usr/bin/env bash
set -eu
[ "\$1" = install ] || exit 0
APP_HOME="\$HERDR_APP_HOME" KIT_HOME="\$HOME/.config/herdr-kit"
. "$REPO/scripts/restart.sh"
mkdir -p "\$APP_HOME/mods/my-mod"
restart_ask mod my-mod
restart_ask mod gone-mod
restart_ask scenes
EOF
OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE="$ASKER" "$REPO/install.sh" 2>&1)"
if echo "$OUT" | grep -qxF "  1. Quit and reopen Herdr, so it loads the new mods: my-mod, and loads the new scenes." \
  && [ "$(echo "$OUT" | grep '^restart Herdr')" = "restart Herdr to load the new mods: my-mod
restart Herdr to load the new scenes" ]; then
  pass "restart: an overlay's reasons are in the step and the update's lines"
else
  fail "restart: an overlay's reasons are in the step and the update's lines"; echo "$OUT" | tail -8
fi
herdr_starts

# links.sh reads many links at once: the right target beside each path, nothing for a path that is no link
D="$(tmpd)"
echo x > "$D/file"; ln -s /one "$D/a"; ln -s "/two words" "$D/b"; ln -s "$D/file" "$D/c"; ln -s "/new
line" "$D/d"
links_said() { /bin/bash -c 'set -eu; . "$1/scripts/links.sh"; shift; links_to "$@"; printf "[%s]" "${LINK_TO[@]}"' _ "$REPO" "$@" 2>&1; }
if [ "$(links_said "$D/a" "$D/file" "$D/none" "$D/b" "$D/c")" = "[/one][][][/two words][$D/file]" ] \
  && [ "$(links_said "$D/d" "$D/file" "$D/a")" = "[/new
line][][/one]" ] && [ "$(links_said "$D/file")" = "[]" ]; then
  pass "links: each path's own target, a line break in one and all"
else
  fail "links: each path's own target, a line break in one and all"; links_said "$D/a" "$D/file" "$D/none" "$D/b" "$D/c"; links_said "$D/d" "$D/file" "$D/a"
fi
# install.sh reads the layout names in one start: --names is --list, --legacy and --old, a line each
if [ "$(node "$REPO/scripts/make-layout.js" --names)" = "$(for o in --list --legacy --old; do node "$REPO/scripts/make-layout.js" "$o"; done)" ]; then
  pass "make-layout --names prints the three lists"
else
  fail "make-layout --names prints the three lists"
fi

# A rerun with nothing changed starts few programs: one a link (some 300 of them) was most of its time. Counted, not timed.
fresh
"$REPO/install.sh" --hooks >/dev/null 2>&1
SHIMS="$(tmpd)"
STARTED="$(tmpd)/started"
for c in readlink dirname basename grep mkdir cksum sed awk cat rm ln node; do
  printf '#!/bin/sh\necho %s >> "%s"\nexec "%s" "$@"\n' "$c" "$STARTED" "$(command -v "$c")" > "$SHIMS/$c"
  chmod +x "$SHIMS/$c"
done
: > "$STARTED"
PATH="$SHIMS:$PATH" "$REPO/install.sh" --hooks >/dev/null 2>&1; RC=$?
N="$(grep -vc '^node$' "$STARTED")"; NODES="$(grep -c '^node$' "$STARTED")"
if [ $RC -eq 0 ] && [ "$N" -gt 0 ] && [ "$N" -le 60 ] && [ "$NODES" -le 8 ]; then
  pass "a rerun starts node $NODES times (at most 8) and $N other programs (at most 60)"
else
  fail "a rerun starts node at most 8 times and at most 60 other programs (rc $RC, node $NODES, others $N)"; sort "$STARTED" | uniq -c
fi
: > "$STARTED"
PATH="$SHIMS:$PATH" "$REPO/install.sh" --check >/dev/null 2>&1; RC=$?
N="$(grep -vc '^node$' "$STARTED")"; NODES="$(grep -c '^node$' "$STARTED")"
if [ $RC -eq 0 ] && [ "$N" -gt 0 ] && [ "$N" -le 60 ] && [ "$NODES" -le 9 ]; then
  pass "--check starts node $NODES times (at most 9) and $N other programs (at most 60)"
else
  fail "--check starts node at most 9 times and at most 60 other programs (rc $RC, node $NODES, others $N)"; sort "$STARTED" | uniq -c
fi
# the glyph record is the one older installs wrote, a link whose file is gone included, or an update would ask for a restart
G="$(ls "$REPO/herdr/glyphs" | head -1)"
herdr_starts
ln -s /nowhere/x.svg "$HERDR_APP_HOME/glyphs/zz-gone.svg"
"$REPO/install.sh" >/dev/null 2>&1
WANT="$(for f in "$HERDR_APP_HOME"/glyphs/*; do printf '%s %s %s\n' "$(basename "$f")" "$(readlink "$f")" "$({ cksum < "$f"; } 2>/dev/null || echo gone)"; done)"
GONE_REC="$(cat "$HOME/.config/herdr-kit/glyphs-seen")"
rm "$HERDR_APP_HOME/glyphs/zz-gone.svg"
"$REPO/install.sh" >/dev/null 2>&1
if [ "$GONE_REC" = "$WANT" ] && [ "$(cat "$HOME/.config/herdr-kit/glyphs-seen")" = "$(echo "$WANT" | grep -v '^zz-gone')" ]; then
  pass "the glyph record reads as older installs wrote it"
else
  fail "the glyph record reads as older installs wrote it"
fi
# links changed by hand are still noticed, by --check and by the next install, however few programs look
rm "$HERDR_APP_HOME/themes/hoth-day.json"
ln -sfn /etc/hosts "$HERDR_APP_HOME/glyphs/$G"
OUT="$("$REPO/install.sh" --check 2>&1)"
OUT2="$("$REPO/install.sh" 2>&1)"
if echo "$OUT" | grep -q "^DRIFT .*themes/hoth-day.json" && echo "$OUT" | grep -q "^DRIFT .*glyphs/$G" \
  && echo "$OUT2" | grep -qxF "! Replaced your link $HERDR_APP_HOME/glyphs/$G (it pointed to /etc/hosts)" \
  && [ "$(readlink "$HERDR_APP_HOME/themes/hoth-day.json")" = "$REPO/herdr/themes/hoth-day.json" ]; then
  pass "a link changed by hand is drift, and the next install puts it right"
else
  fail "a link changed by hand is drift, and the next install puts it right"; echo "$OUT" | grep DRIFT; echo "$OUT2"
fi

# links the one layout picture and names it in the kit layout
if [ -L "$HERDR_APP_HOME/layouts/scruffy.svg" ] && [ ! -e "$HERDR_APP_HOME/layouts/tatooine.svg" ] \
  && grep -q '"preview": "layouts/scruffy.svg"' "$HERDR_APP_HOME/layouts/scruffy.json"; then
  pass "layout preview linked and named"
else
  fail "layout preview linked and named"
fi

# kit layout follows the config's look
echo '{"look":{"wallpaper":""}}' > "$HOME/.config/herdr-kit/config.json"
"$REPO/install.sh" >/dev/null 2>&1
if grep -q '"image"' "$HERDR_APP_HOME/layouts/scruffy.json"; then fail "look off in config"; else pass "look off in config"; fi

# wallpaper.sh copies a picture in, records it, and rebuilds the layout
fresh
"$REPO/install.sh" >/dev/null 2>&1
PIC="$(tmpd)/My Dunes.jpg"; echo jpg > "$PIC"
"$REPO/scripts/wallpaper.sh" "$PIC" 0.4 >/dev/null 2>&1
CFG="$HOME/.config/herdr-kit/config.json"
if [ -f "$HERDR_APP_HOME/backgrounds/My Dunes.jpg" ] \
  && grep -q '"backgrounds/My Dunes.jpg"' "$HERDR_APP_HOME/layouts/scruffy.json" \
  && grep -q '"terminal_opacity": 0.4' "$HERDR_APP_HOME/layouts/scruffy.json" \
  && grep -q 'My Dunes.jpg' "$CFG" && [ "$(stat -f %Lp "$CFG")" = "600" ]; then
  pass "wallpaper.sh sets a picture"
else
  fail "wallpaper.sh sets a picture"
fi

# wallpaper.sh --light records the light-mode picture and leaves the dark one
DAYPIC="$(tmpd)/Noon.jpg"; echo jpg > "$DAYPIC"
"$REPO/scripts/wallpaper.sh" --light "$DAYPIC" >/dev/null 2>&1
if grep -q '"wallpaper_light": "backgrounds/Noon.jpg"' "$CFG" \
  && grep -q '"backgrounds/My Dunes.jpg"' "$HERDR_APP_HOME/layouts/scruffy.json"; then
  pass "wallpaper.sh --light sets the light picture"
else
  fail "wallpaper.sh --light sets the light picture"
fi
"$REPO/scripts/wallpaper.sh" --light off >/dev/null 2>&1
if grep -q wallpaper_light "$CFG"; then fail "wallpaper.sh --light off"; else pass "wallpaper.sh --light off"; fi

# wallpaper.sh off returns to Herdr's own look; a missing file changes nothing
"$REPO/scripts/wallpaper.sh" off >/dev/null 2>&1
if grep -q '"image"' "$HERDR_APP_HOME/layouts/scruffy.json"; then fail "wallpaper.sh off"; else pass "wallpaper.sh off"; fi
if "$REPO/scripts/wallpaper.sh" /nope.jpg >/dev/null 2>&1; then fail "wallpaper.sh rejects missing file"; else pass "wallpaper.sh rejects missing file"; fi

# merges the Claude name hook into ~/.claude/settings.json
fresh
mkdir -p "$HOME/.claude"
echo '{"model":"x","hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"guard.sh"}]}]}}' > "$HOME/.claude/settings.json"
echo '{"global":{"cmd-q":"app.quit"}}' > "$HERDR_APP_HOME/keys.json"
OUT="$("$REPO/install.sh" --hooks 2>&1)"
if grep -q "claude/name-hook.mjs" "$HOME/.claude/settings.json" && grep -q guard.sh "$HOME/.claude/settings.json"; then
  pass "merges claude hooks"
else
  fail "merges claude hooks"
fi
if grep -q '"layout:scruffy"' "$HERDR_APP_HOME/keys.json" && echo "$OUT" | grep -q "automatic shortcut upgrades"; then
  pass "prints keys caveat"
else
  fail "prints keys caveat"
fi

# --uninstall removes hooks, keys, the kit layout, its focus file and herdr-signals' sizes
echo '{"focus":{},"grid":{}}' > "$HOME/.config/herdr-kit/sizes.json"
echo '{"choice":"hourly","seen":0,"at":1}' > "$HOME/.config/herdr-kit/rotate.json"
echo '{"favorites":["endor"]}' > "$HOME/.config/herdr-kit/scene-favorites.json"
echo '{"away":true}' > "$HOME/.config/herdr-kit/hooks-away.json"
[ -f "$HOME/.config/herdr-kit/glyphs-seen" ] || fail "install wrote the glyph record"
"$REPO/install.sh" --uninstall >/dev/null 2>&1
if grep -q "name-hook" "$HOME/.claude/settings.json" || grep -q "layout:" "$HERDR_APP_HOME/keys.json" || ! grep -q guard.sh "$HOME/.claude/settings.json"; then
  fail "uninstall removes hooks and keys"
else
  pass "uninstall removes hooks and keys"
fi
if [ ! -e "$HERDR_APP_HOME/layouts/scruffy.json" ] && [ ! -e "$HOME/.config/herdr-kit/layout-focus-scruffy.json" ] \
  && [ ! -e "$HOME/.config/herdr-kit/sizes.json" ] && [ ! -e "$HOME/.config/herdr-kit/rotate.json" ] && [ ! -e "$HOME/.config/herdr-kit/scene-favorites.json" ] && [ ! -e "$HOME/.config/herdr-kit/hooks-away.json" ] && [ -f "$HOME/.config/herdr-kit/config.json" ]; then
  pass "uninstall removes scruffy.json, layout-focus-scruffy.json, sizes.json, rotate.json, scene-favorites.json and hooks-away.json"
else
  fail "uninstall removes scruffy.json, layout-focus-scruffy.json, sizes.json, rotate.json, scene-favorites.json and hooks-away.json"
fi
if [ ! -e "$HOME/.config/herdr-kit/glyphs-seen" ] && [ ! -e "$HOME/.config/herdr-kit/pictures-seen" ] && [ ! -e "$HOME/.config/herdr-kit/restart-asks" ] && [ ! -e "$HOME/.config/herdr-kit/polling" ]; then
  pass "uninstall removes the glyph record"
else
  fail "uninstall removes the glyph record"
fi

# leaves malformed settings alone and still finishes
fresh
mkdir -p "$HOME/.claude"
printf '{' > "$HOME/.claude/settings.json"
OUT="$("$REPO/install.sh" --hooks 2>&1)"; RC=$?
if [ $RC -eq 0 ] && [ "$(cat "$HOME/.claude/settings.json")" = "{" ] && echo "$OUT" | grep -q "settings.json" && [ -f "$HOME/.config/herdr-kit/config.json" ]; then
  pass "leaves malformed settings alone"
else
  fail "leaves malformed settings alone"
fi

# counts hook entries that run the name hook, across all events
hookcount() {
  node -e 'const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
let n = 0; for (const es of Object.values(s.hooks ?? {})) for (const e of es) for (const h of e.hooks ?? []) if (String(h.command).includes("name-hook.mjs")) n++;
console.log(n);' "$1"
}

# install re-creates each kit mod's link so Herdr reloads the mod after a git pull: Herdr watches
# the entries of its mods folder, not the files behind a link, so a touch on main.js did nothing.
# Each link's own mtime (stat -f %m, no -L) is set to 2020 first; a re-created link gets a new one.
mods_linked() {
  n=0
  for d in "$REPO"/herdr/mods/*/; do
    [ -f "$d/mod.json" ] && [ -L "$HERDR_APP_HOME/mods/$(basename "$d")" ] && n=$((n + 1))
  done
  echo "$n"
}
old_links() {
  for d in "$REPO"/herdr/mods/*/; do
    [ -f "$d/mod.json" ] && touch -h -t 202001010000 "$HERDR_APP_HOME/mods/$(basename "$d")"
  done
}
fresh
"$REPO/install.sh" --hooks >/dev/null 2>&1
N="$(mods_linked)"
old_links
out="$("$REPO/install.sh" --hooks 2>&1)"
ok=1
for d in "$REPO"/herdr/mods/*/; do
  [ -f "$d/mod.json" ] || continue
  name="$(basename "$d")"
  L="$HERDR_APP_HOME/mods/$name"
  [ -L "$L" ] && [ "$(readlink "$L")" = "${d%/}" ] && [ "$(stat -f %m "$L")" -gt 1600000000 ] || ok=""
done
if [ -n "$ok" ] && [ "$N" -gt 0 ] && echo "$out" | grep -qxF "✓ Reloaded $N kit mods"; then
  pass "install re-creates each kit mod link and says how many"
else
  fail "install re-creates each kit mod link and says how many"; echo "$out" | tail -3
fi

# a real folder at a mod's name is left as it is: the link loop backs it up (it isn't a link to
# this checkout), and the reload counts only the links it re-creates
fresh
"$REPO/install.sh" --hooks >/dev/null 2>&1
N="$(mods_linked)"
rm "$HERDR_APP_HOME/mods/kit-rail" && mkdir "$HERDR_APP_HOME/mods/kit-rail" && echo keep > "$HERDR_APP_HOME/mods/kit-rail/notes.txt"
old_links
out="$("$REPO/install.sh" --hooks 2>&1)"
if [ -L "$HERDR_APP_HOME/mods/kit-rail" ] && [ "$(readlink "$HERDR_APP_HOME/mods/kit-rail")" = "$REPO/herdr/mods/kit-rail" ] \
  && ls "$HOME"/.config/herdr-kit/backup/*/herdr-app/mods/kit-rail/notes.txt >/dev/null 2>&1 \
  && echo "$out" | grep -qxF "✓ Reloaded $((N - 1)) kit mods"; then
  pass "reload leaves a real folder at a mod's name alone"
else
  fail "reload leaves a real folder at a mod's name alone"; echo "$out" | tail -3
fi

# --check doesn't reload the mods
fresh
"$REPO/install.sh" --hooks >/dev/null 2>&1
old_links
"$REPO/install.sh" --check --verbose >/dev/null 2>&1
if [ "$(stat -f %m "$HERDR_APP_HOME/mods/kit-rail")" -lt 1600000000 ]; then pass "check doesn't reload the mods"; else fail "check doesn't reload the mods"; fi

# the hook is added for every event, including PermissionRequest and PreToolUse
fresh
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(jget "$HOME/.claude/settings.json" hooks.PermissionRequest.0.hooks.0.command | grep -c name-hook)" = "1" ] \
  && [ "$(jget "$HOME/.claude/settings.json" hooks.PreToolUse.0.hooks.0.command | grep -c name-hook)" = "1" ] \
  && [ "$(hookcount "$HOME/.claude/settings.json")" = "11" ]; then
  pass "hooks PermissionRequest and PreToolUse"
else
  fail "hooks PermissionRequest and PreToolUse"
fi
# the name hook runs async on every event but SessionEnd, so Claude never waits on it mid-session
async_all=yes
for ev in SessionStart UserPromptSubmit Stop Notification PermissionRequest PreToolUse; do
  [ "$(jget "$HOME/.claude/settings.json" hooks.$ev.0.hooks.0.async)" = "true" ] || async_all=no
done
[ "$(jget "$HOME/.claude/settings.json" hooks.SessionEnd.0.hooks.0.async)" != "true" ] || async_all=no
if [ "$async_all" = "yes" ]; then pass "name hook is async on every event but SessionEnd"; else fail "name hook is async on every event but SessionEnd"; fi
# PreToolUse and PermissionRequest carry a short timeout that lets the call go ahead (Code Mode)
to_ok=yes
for ev in PermissionRequest PreToolUse; do
  [ "$(jget "$HOME/.claude/settings.json" hooks.$ev.0.hooks.0.timeout)" = "5" ] || to_ok=no
  [ "$(jget "$HOME/.claude/settings.json" hooks.$ev.0.hooks.0.onFailure)" = "continue" ] || to_ok=no
done
[ -z "$(jget "$HOME/.claude/settings.json" hooks.Stop.0.hooks.0.timeout)" ] || to_ok=no
if [ "$to_ok" = "yes" ]; then pass "name hook's PreToolUse and PermissionRequest have timeout 5, onFailure continue"; else fail "name hook's PreToolUse and PermissionRequest have timeout 5, onFailure continue"; fi
# an install from before the timeout: --check calls it drift, and install puts it back
S0="$HOME/.claude/settings.json"
node -e 'const f=process.argv[1],s=JSON.parse(require("fs").readFileSync(f,"utf8"));for(const e of s.hooks.PreToolUse)for(const h of e.hooks){delete h.timeout;delete h.onFailure}require("fs").writeFileSync(f,JSON.stringify(s))' "$S0"
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "DRIFT $S0 (name hook missing or out of date"; then pass "check reports a name hook without its timeout"; else fail "check reports a name hook without its timeout"; fi
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(jget "$S0" hooks.PreToolUse.0.hooks.0.timeout)" = "5" ] && "$REPO/install.sh" --check --verbose 2>&1 | grep -q "ok    $S0 (name hook)"; then pass "install puts the timeout back"; else fail "install puts the timeout back"; fi

# the new key bindings are added, and cmd-shift-g toggles the view
fresh
K="$HERDR_APP_HOME/keys.json"
echo '{"global":{"cmd-q":"app.quit"}}' > "$K"
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(jget "$K" "layout:scruffy.cmd-alt-]")" = "herdr-signals.spot-next" ] \
  && [ "$(jget "$K" "layout:scruffy.cmd-alt-[")" = "herdr-signals.spot-prev" ] \
  && [ "$(jget "$K" "layout:scruffy.cmd-shift-a")" = "herdr-signals.grid-all" ] \
  && [ "$(jget "$K" "layout:scruffy.cmd-shift-g")" = "herdr-signals.view-toggle" ] \
  && [ "$(jget "$K" "global.cmd-shift-u")" = "herdr-signals.urgent" ] \
  && { [ -z "$HAS_PRIVATE" ] || [ "$(jget "$K" "global.cmd-shift-j")" = "herdr-signals.press-day" ]; } \
  && [ "$(jget "$K" "global.cmd-q")" = "app.quit" ] \
  && [ -z "$(jget "$K" "layout:endor")" ]; then
  pass "adds the new key bindings"
else
  fail "adds the new key bindings"
fi

# the old per-scene key sections go; a user's own binding in one stays and is reported
fresh
K="$HERDR_APP_HOME/keys.json"
echo '{"layout:endor":{"cmd-shift-g":"tab.new"},"layout:endor-grid":{"cmd-shift-g":{"command":"layout.switch","args":{"name":"endor"}},"cmd-alt-]":"herdr-signals.spot-next","cmd-alt-[":"herdr-signals.spot-prev","cmd-shift-a":"herdr-signals.grid-all"}}' > "$K"
OUT="$("$REPO/install.sh" --hooks 2>&1)"
if [ -z "$(jget "$K" "layout:endor-grid")" ] && [ "$(jget "$K" "layout:endor.cmd-shift-g")" = "tab.new" ] \
  && echo "$OUT" | grep -q "layout:endor .*cmd-shift-g"; then
  pass "old scene key sections migrate"
else
  fail "old scene key sections migrate"
fi

# a key the user rebound is left alone, reported, and kept on uninstall
fresh
K="$HERDR_APP_HOME/keys.json"
echo '{"layout:scruffy":{"cmd-alt-]":"space.next"}}' > "$K"
OUT="$("$REPO/install.sh" --hooks 2>&1)"
if [ "$(jget "$K" "layout:scruffy.cmd-alt-]")" = "space.next" ] \
  && [ "$(jget "$K" "layout:scruffy.cmd-alt-[")" = "herdr-signals.spot-prev" ] \
  && echo "$OUT" | grep -q "left layout:scruffy cmd-alt-\] alone"; then
  pass "rebound key left alone and reported"
else
  fail "rebound key left alone and reported"
fi
"$REPO/install.sh" --uninstall >/dev/null 2>&1
if [ "$(jget "$K" "layout:scruffy.cmd-alt-]")" = "space.next" ] \
  && [ -z "$(jget "$K" "layout:scruffy.cmd-alt-[")" ]; then
  pass "rebound key kept on uninstall"
else
  fail "rebound key kept on uninstall"
fi

# the hook path is quoted, so a repo under a folder with a space still works
fresh
SP="$(tmpd)/my repos"
mkdir -p "$SP"
tar -C "$REPO" --exclude=.git --exclude=node_modules -cf - . | tar -C "$SP" -xf -
"$SP/install.sh" --hooks >/dev/null 2>&1
STORED="$(jget "$HOME/.claude/settings.json" hooks.PreToolUse.0.hooks.0.command)"
if [ "$STORED" = "node \"$SP/claude/name-hook.mjs\"" ] && sh -c "$STORED" </dev/null >/dev/null 2>&1; then
  pass "quoted hook path runs"
else
  fail "quoted hook path runs"
fi
# re-install keeps one copy of each hook
"$SP/install.sh" --hooks >/dev/null 2>&1
if [ "$(hookcount "$HOME/.claude/settings.json")" = "11" ]; then pass "quoted hook re-install is idempotent"; else fail "quoted hook re-install is idempotent"; fi
# an unquoted hook from an older install is adopted, not duplicated
fresh
mkdir -p "$HOME/.claude"
echo "{\"hooks\":{\"Stop\":[{\"hooks\":[{\"type\":\"command\",\"command\":\"node $SP/claude/name-hook.mjs\"}]}]}}" > "$HOME/.claude/settings.json"
"$SP/install.sh" --hooks >/dev/null 2>&1
if [ "$(hookcount "$HOME/.claude/settings.json")" = "11" ] && [ "$(jget "$HOME/.claude/settings.json" hooks.Stop.0.hooks.0.command)" = "node \"$SP/claude/name-hook.mjs\"" ]; then
  pass "older unquoted hook adopted"
else
  fail "older unquoted hook adopted"
fi
ENDS="$(grep -c "tool-end.sh" "$HOME/.claude/settings.json")"
"$SP/install.sh" --uninstall >/dev/null 2>&1
if [ "$(hookcount "$HOME/.claude/settings.json")" = "0" ]; then pass "uninstall removes quoted hook"; else fail "uninstall removes quoted hook"; fi
if [ "$ENDS" = "2" ] && ! grep -q "tool-end.sh" "$HOME/.claude/settings.json" 2>/dev/null; then pass "the tool-end guard goes in on both of a tool's ends, and out on uninstall"; else fail "the tool-end guard goes in on both of a tool's ends, and out on uninstall ($ENDS)"; fi

# the card hook is added for SessionStart, UserPromptSubmit and Stop only, beside the name hook
cardcount() {
  node -e 'const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
const evs = []; for (const [ev, es] of Object.entries(s.hooks ?? {})) for (const e of es) for (const h of e.hooks ?? []) if (String(h.command).includes("card-hook.mjs")) evs.push(ev);
console.log(evs.sort().join(","));' "$1"
}
fresh
mkdir -p "$HOME/.claude" "$HOME/.config/herdr-kit"
echo '{"run_cards":true}' > "$HOME/.config/herdr-kit/config.json"
echo '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"mine.sh"}]}]}}' > "$HOME/.claude/settings.json"
"$REPO/install.sh" --hooks >/dev/null 2>&1
S="$HOME/.claude/settings.json"
if [ "$(cardcount "$S")" = "SessionStart,Stop,UserPromptSubmit" ] && [ "$(hookcount "$S")" = "11" ] && grep -q mine.sh "$S"; then
  pass "registers the card hook on SessionStart, UserPromptSubmit and Stop"
else
  fail "registers the card hook on SessionStart, UserPromptSubmit and Stop"
fi
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(cardcount "$S")" = "SessionStart,Stop,UserPromptSubmit" ]; then pass "card hook re-install is idempotent"; else fail "card hook re-install is idempotent"; fi
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "ok    $S"; then pass "check reports the hooks ok"; else fail "check reports the hooks ok"; fi
node -e 'const f=process.argv[1],s=JSON.parse(require("fs").readFileSync(f,"utf8"));delete s.hooks.SessionStart;require("fs").writeFileSync(f,JSON.stringify(s))' "$S"
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "DRIFT $S"; then pass "check reports a missing hook"; else fail "check reports a missing hook"; fi
# an install from before the async flag: every hook present, PreToolUse not async
"$REPO/install.sh" --hooks >/dev/null 2>&1
node -e 'const f=process.argv[1],s=JSON.parse(require("fs").readFileSync(f,"utf8"));for(const e of s.hooks.PreToolUse)for(const h of e.hooks)delete h.async;require("fs").writeFileSync(f,JSON.stringify(s))' "$S"
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "DRIFT $S (name or card hook missing or out of date"; then pass "check reports a hook that lost async"; else fail "check reports a hook that lost async"; fi
before="$(cat "$S")"
"$REPO/install.sh" --check --verbose >/dev/null 2>&1
if [ "$(cat "$S")" = "$before" ]; then pass "check writes nothing"; else fail "check writes nothing"; fi
"$REPO/install.sh" --uninstall >/dev/null 2>&1
if [ "$(cardcount "$S")" = "" ] && [ "$(hookcount "$S")" = "0" ] && grep -q mine.sh "$S"; then
  pass "uninstall removes the card hook"
else
  fail "uninstall removes the card hook"
fi

# with no overlay, run_cards on is enough: Claude's card hook goes in with its 10 s timeout, check flags
# one without it, and run_cards off takes the hook out
cardtimes() {
  node -e 'const s = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
console.log(["SessionStart", "UserPromptSubmit", "Stop"].map((ev) => (s.hooks?.[ev] ?? []).flatMap((e) => e.hooks).filter((h) => h.command.includes("card-hook.mjs")).map((h) => h.timeout ?? "none").join("+")).join(","));' "$1"
}
# nocardtime <settings.json>: takes the timeout off the card hook's Stop entry, as an older install left it
nocardtime() { node -e 'const f=process.argv[1],s=JSON.parse(require("fs").readFileSync(f,"utf8"));for(const e of s.hooks.Stop)for(const h of e.hooks)if(h.command.includes("card-hook"))delete h.timeout;require("fs").writeFileSync(f,JSON.stringify(s))' "$1"; }
fresh
export HERDR_KIT_PRIVATE=/nonexistent/private-install.sh
S="$HOME/.claude/settings.json"; KCFG="$HOME/.config/herdr-kit/config.json"
mkdir -p "$HOME/.config/herdr-kit"
echo '{"run_cards":true}' > "$KCFG"
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(cardtimes "$S")" = "10,10,10" ]; then pass "no overlay, run_cards on: the card hook goes in with a 10 s timeout"; else fail "no overlay, run_cards on: the card hook goes in with a 10 s timeout ($(cardtimes "$S"))"; fi
CARDCMD="$(node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(s.hooks.SessionStart.flatMap((e)=>e.hooks).find((h)=>h.command.includes("card-hook")).command)' "$S")"
if echo '{"hook_event_name":"SessionStart","session_id":"s1"}' | HC_TERMINAL_ID=t1 sh -c "$CARDCMD" | grep -q "additionalContext" \
  && grep -q '"state":"given"' "$HOME/.config/herdr-kit/card-rules/t1.json"; then pass "the installed card hook gives a session the card rules"; else fail "the installed card hook gives a session the card rules"; fi
if "$REPO/install.sh" --check >/dev/null 2>&1; then pass "check: the card hook in is clean"; else fail "check: the card hook in is clean"; fi
nocardtime "$S"
OUT="$("$REPO/install.sh" --check 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | grep -q "DRIFT $S (name or card hook missing or out of date"; then pass "check flags a card hook without its timeout"; else fail "check flags a card hook without its timeout"; fi
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(cardtimes "$S")" = "10,10,10" ]; then pass "install puts a missing timeout back, on one hook"; else fail "install puts a missing timeout back, on one hook ($(cardtimes "$S"))"; fi
echo '{"run_cards":false}' > "$KCFG"
OUT="$("$REPO/install.sh" --check 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | grep -qF "DRIFT $S (card hook in, but run_cards is off: rerun ./install.sh)"; then pass "check flags a card hook with run_cards off"; else fail "check flags a card hook with run_cards off"; fi
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(cardcount "$S")" = "" ] && [ "$(hookcount "$S")" = "11" ]; then pass "run_cards off takes the card hook out"; else fail "run_cards off takes the card hook out"; fi

# Codex's Run card hook, in Codex's own hooks.json
CODEXCMD="node \"$REPO/codex/run-card-hook.mjs\""
# codextimes <hooks.json>: each event's timeouts for the Run card hook, whichever copy it runs
codextimes() {
  node -e 'let s={};try{s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))}catch{}
console.log(["SessionStart", "UserPromptSubmit", "Stop"].map((ev) => (s.hooks?.[ev] ?? []).flatMap((e) => e.hooks).filter((h) => h.command.includes("run-card-hook.mjs")).map((h) => h.timeout ?? "none").join("+")).join(","));' "$1"
}
# codexhand <hooks.json> <script>: the three entries as the docs had people write them, with one of the person's own
codexhand() {
  mkdir -p "$(dirname "$1")"
  node -e 'const [f,cmd]=process.argv.slice(1);const e=()=>[{hooks:[{type:"command",command:cmd}]}];
require("fs").writeFileSync(f,JSON.stringify({hooks:{SessionStart:e(),UserPromptSubmit:e(),Stop:[...e(),{hooks:[{type:"command",command:"mine.sh"}]}]}}))' "$1" "node \"$2\""
}
fresh
S="$HOME/.claude/settings.json"; KCFG="$HOME/.config/herdr-kit/config.json"; CX="$HOME/.codex/hooks.json"
mkdir -p "$HOME/.config/herdr-kit"
echo '{"run_cards":true}' > "$KCFG"
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ ! -e "$HOME/.codex" ] && "$REPO/install.sh" --check >/dev/null 2>&1; then pass "codex: a Mac without Codex gets no Codex folder, and check asks for nothing"; else fail "codex: a Mac without Codex gets no Codex folder, and check asks for nothing"; fi
mkdir -p "$HOME/.codex"
OUT="$("$REPO/install.sh" --check 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | grep -qF "DRIFT $CX (no Run card hook, so Codex gets no Run cards: ./install.sh --hooks adds it)"; then pass "codex: check says the hook is missing"; else fail "codex: check says the hook is missing"; fi
OUT="$("$REPO/install.sh" --hooks 2>&1)"
if [ "$(codextimes "$CX")" = "10,10,10" ] && [ "$(jget "$CX" hooks.Stop.0.hooks.0.command)" = "$CODEXCMD" ] \
  && echo "$OUT" | grep -q "type /hooks and trust the Run card hook"; then pass "codex: run_cards on adds the hook with a 10 s timeout, and says to trust it"; else fail "codex: run_cards on adds the hook with a 10 s timeout, and says to trust it"; fi
OUT="$("$REPO/install.sh" --hooks 2>&1)"
if [ "$(codextimes "$CX")" = "10,10,10" ] && ! echo "$OUT" | grep -q "trust the Run card hook" && "$REPO/install.sh" --check --verbose 2>&1 | grep -qF "ok    $CX (Codex's Run card hook)"; then
  pass "codex: a second install changes nothing and check is clean"; else fail "codex: a second install changes nothing and check is clean"; fi
node -e 'const f=process.argv[1],s=JSON.parse(require("fs").readFileSync(f,"utf8"));delete s.hooks.Stop[0].hooks[0].timeout;require("fs").writeFileSync(f,JSON.stringify(s))' "$CX"
OUT="$("$REPO/install.sh" --check 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | grep -qF "DRIFT $CX (Codex's Run card hook has no 10 s timeout on Stop: rerun ./install.sh)"; then pass "codex: check flags a missing timeout"; else fail "codex: check flags a missing timeout"; echo "$OUT" | grep -i codex; fi
# an older copy's entries, put in by hand: moved to this copy, one a turn, the person's own kept
codexhand "$CX" "/gone/kit/codex/run-card-hook.mjs"
OUT="$("$REPO/install.sh" --check 2>&1)"
if echo "$OUT" | grep -qF "DRIFT $CX (Codex's Run card hook runs /gone/kit/codex/run-card-hook.mjs, which is gone; has no 10 s timeout on"; then pass "codex: check names a hook whose file is gone"; else fail "codex: check names a hook whose file is gone"; fi
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(codextimes "$CX")" = "10,10,10" ] && ! grep -q "/gone/kit" "$CX" && grep -q "mine.sh" "$CX"; then pass "codex: an older copy's hook is moved, never doubled"; else fail "codex: an older copy's hook is moved, never doubled ($(codextimes "$CX"))"; fi
# an update changes only what is broken: Codex would stop running a hook that changed
codexhand "$CX" "$REPO/codex/run-card-hook.mjs"
BEFORE="$(cat "$CX")"
HERDR_KIT_UPDATE=1 "$REPO/install.sh" >/dev/null 2>&1
if [ "$(cat "$CX")" = "$BEFORE" ]; then pass "codex: an update leaves a working hook as Codex trusts it"; else fail "codex: an update leaves a working hook as Codex trusts it"; fi
rm "$CX"
OUT="$(HERDR_KIT_UPDATE=1 "$REPO/install.sh" 2>&1)"
if [ ! -e "$CX" ] && echo "$OUT" | grep -qF "! run_cards is on, but Codex has no Run card hook: ./install.sh --hooks adds it"; then pass "codex: an update adds none, and says how"; else fail "codex: an update adds none, and says how"; fi
# run_cards off: a hook that is there stays (it records each pane's model), and none is added
echo '{"run_cards":false}' > "$KCFG"
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ ! -e "$CX" ] && "$REPO/install.sh" --check >/dev/null 2>&1; then pass "codex: run_cards off adds no hook and check asks for none"; else fail "codex: run_cards off adds no hook and check asks for none"; fi
codexhand "$CX" "$REPO/codex/run-card-hook.mjs"
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(codextimes "$CX")" = "10,10,10" ]; then pass "codex: run_cards off keeps a hook that is there"; else fail "codex: run_cards off keeps a hook that is there"; fi
# --no-hooks touches nothing; bad JSON is left alone and named; uninstall takes out only the kit's
rm "$CX"; echo '{"run_cards":true}' > "$KCFG"
"$REPO/install.sh" --no-hooks >/dev/null 2>&1
if [ ! -e "$CX" ]; then pass "codex: --no-hooks adds none"; else fail "codex: --no-hooks adds none"; fi
echo '{nope' > "$CX"
OUT="$("$REPO/install.sh" --hooks 2>&1)"; RC=$?
if [ $RC -eq 0 ] && [ "$(cat "$CX")" = "{nope" ] && echo "$OUT" | grep -qF "Fix ~/.codex/hooks.json, then run ./install.sh again."; then pass "codex: a hooks.json that isn't JSON is left alone and named"; else fail "codex: a hooks.json that isn't JSON is left alone and named"; fi
codexhand "$CX" "$REPO/codex/run-card-hook.mjs"
"$REPO/install.sh" --uninstall >/dev/null 2>&1
if [ "$(codextimes "$CX")" = ",," ] && grep -q "mine.sh" "$CX"; then pass "codex: uninstall removes the kit's hook alone"; else fail "codex: uninstall removes the kit's hook alone"; fi
# the person's own copy in config.toml, and a Codex folder somewhere else
fresh
KCFG="$HOME/.config/herdr-kit/config.json"
mkdir -p "$HOME/.config/herdr-kit" "$HOME/.codex"
echo '{"run_cards":true}' > "$KCFG"
printf '[[hooks.Stop]]\n[[hooks.Stop.hooks]]\ntype = "command"\ncommand = "node %s/codex/run-card-hook.mjs"\n' "$REPO" > "$HOME/.codex/config.toml"
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ ! -e "$HOME/.codex/hooks.json" ] && "$REPO/install.sh" --check >/dev/null 2>&1; then pass "codex: one in config.toml is the person's, so install adds no second"; else fail "codex: one in config.toml is the person's, so install adds no second"; fi
rm -r "$HOME/.codex"
export CODEX_HOME="$(tmpd)/codex home"
mkdir -p "$CODEX_HOME"
"$REPO/install.sh" --hooks >/dev/null 2>&1
if [ "$(codextimes "$CODEX_HOME/hooks.json")" = "10,10,10" ] && [ ! -e "$HOME/.codex" ]; then pass "codex: CODEX_HOME is where it goes"; else fail "codex: CODEX_HOME is where it goes"; fi
unset CODEX_HOME
# an overlay that turns run_cards on gets both hooks on the same install
fresh
S="$HOME/.claude/settings.json"
mkdir -p "$HOME/.codex"
RCPRIV="$(tmpd)/install.sh"
cat > "$RCPRIV" <<'RC'
#!/usr/bin/env bash
[ "${1:-}" = install ] && echo '{"run_cards":true}' > "$HOME/.config/herdr-kit/config.json"
exit 0
RC
HERDR_KIT_PRIVATE=$RCPRIV "$REPO/install.sh" >/dev/null 2>&1
if [ "$(cardtimes "$S")" = "10,10,10" ] && [ "$(hookcount "$S")" = "11" ] && [ "$(codextimes "$HOME/.codex/hooks.json")" = "10,10,10" ]; then
  pass "an overlay that turns run_cards on gets the card hooks on the same install"; else fail "an overlay that turns run_cards on gets the card hooks on the same install"; fi
unset HERDR_KIT_PRIVATE

# hooks are opt-in: no flag and no terminal skips them
NOPRIV=/nonexistent/private-install.sh
fresh
mkdir -p "$HOME/.claude"
echo '{"model":"x"}' > "$HOME/.claude/settings.json"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" </dev/null 2>&1)"
if [ "$(cat "$HOME/.claude/settings.json")" = '{"model":"x"}' ] && echo "$OUT" | grep -q "hooks skipped: rerun ./install.sh --hooks to add them" && ! echo "$OUT" | grep -q "Add them?"; then
  pass "no flag, no terminal: hooks skipped"
else
  fail "no flag, no terminal: hooks skipped"
fi
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(hookcount "$HOME/.claude/settings.json")" = "11" ] && [ "$(cardcount "$HOME/.claude/settings.json")" = "" ] && ! echo "$OUT" | grep -q "Add them?"; then
  pass "--hooks adds the name hook, not the card hook (run_cards off)"
else
  fail "--hooks adds the name hook, not the card hook (run_cards off)"
fi
# run_cards on: the card hook comes too; off again: it goes, the name hook stays
echo '{"run_cards":true}' > "$HOME/.config/herdr-kit/config.json"
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ "$(cardcount "$HOME/.claude/settings.json")" = "SessionStart,Stop,UserPromptSubmit" ]; then pass "--hooks adds the card hook when run_cards is on"; else fail "--hooks adds the card hook when run_cards is on"; fi
echo '{"run_cards":false}' > "$HOME/.config/herdr-kit/config.json"
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ "$(cardcount "$HOME/.claude/settings.json")" = "" ] && [ "$(hookcount "$HOME/.claude/settings.json")" = "11" ]; then pass "run_cards off removes the card hook"; else fail "run_cards off removes the card hook"; fi
# --check on a declined install is not drift
fresh
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" </dev/null >/dev/null 2>&1
if HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --check --verbose </dev/null 2>&1 | grep -q "skip  .*settings.json"; then pass "check: declined hooks are not drift"; else fail "check: declined hooks are not drift"; fi
# --no-hooks leaves settings alone and never asks, private/ or not
fresh
mkdir -p "$HOME/.claude"
echo '{"model":"x"}' > "$HOME/.claude/settings.json"
OUT="$("$REPO/install.sh" --no-hooks </dev/null 2>&1)"
if [ "$(cat "$HOME/.claude/settings.json")" = '{"model":"x"}' ] && ! echo "$OUT" | grep -q "Add them?"; then pass "--no-hooks wins over private/"; else fail "--no-hooks wins over private/"; fi
# private/ present and no flag behaves as --hooks, without asking
if [ -f "$REPO/private/install.sh" ]; then
  fresh
  OUT="$("$REPO/install.sh" </dev/null 2>&1)"
  if [ "$(hookcount "$HOME/.claude/settings.json")" = "11" ] && ! echo "$OUT" | grep -q "Add them?\|hooks skipped"; then pass "private/ present: hooks added without asking"; else fail "private/ present: hooks added without asking"; fi
fi
# on a terminal it asks once: n skips, empty (Enter) means yes
# ttyrun <answer> <install args>: runs install.sh on a pty, typing <answer> at the prompt.
ttyrun() {
  python3 -c '
import os, pty, sys
ans = b"\x04" if sys.argv[1] == "^D" else sys.argv[1].encode() + b"\n"
pid, fd = pty.fork()
if pid == 0:
    os.execv(sys.argv[2], sys.argv[2:])
out = b""
sent = False
while True:
    try: d = os.read(fd, 4096)
    except OSError: break
    if not d: break
    out += d
    if not sent and b"[Y/n]" in out:
        os.write(fd, ans); sent = True
os.waitpid(pid, 0)
sys.stdout.write(out.decode(errors="replace"))
' "$@"
}
if command -v python3 >/dev/null 2>&1; then
  fresh
  OUT="$(HERDR_KIT_PRIVATE=$NOPRIV ttyrun n "$REPO/install.sh" 2>&1)"
  if echo "$OUT" | grep -q "Add them? \[Y/n\]" && echo "$OUT" | grep -q "hooks skipped" && [ ! -f "$HOME/.claude/settings.json" ]; then pass "prompt: n skips"; else fail "prompt: n skips"; fi
  if echo "$OUT" | tr -d '\r\n' | grep -qF "a hook in ~/.claude/settings.json, and wraps your status line so the rail can show context use (your line still runs; both backed up first). Add them? [Y/n]"; then
    pass "prompt: names the hook and the status line wrap"
  else
    fail "prompt: names the hook and the status line wrap"
  fi
  fresh
  HERDR_KIT_PRIVATE=$NOPRIV ttyrun "" "$REPO/install.sh" >/dev/null 2>&1
  if [ "$(hookcount "$HOME/.claude/settings.json")" = "11" ]; then pass "prompt: Enter adds the hooks"; else fail "prompt: Enter adds the hooks"; fi
fi

# Ctrl-D at the prompt counts as no
if command -v python3 >/dev/null 2>&1; then
  fresh
  OUT="$(HERDR_KIT_PRIVATE=$NOPRIV ttyrun "^D" "$REPO/install.sh" 2>&1)"
  if echo "$OUT" | grep -q "Add them? \[Y/n\]" && echo "$OUT" | grep -q "hooks skipped" && [ ! -f "$HOME/.claude/settings.json" ]; then pass "prompt: EOF skips"; else fail "prompt: EOF skips"; fi
fi
# HERDR_KIT_UPDATE (scripts/update.sh run sets it): install never asks, and the hooks stay as they are
if command -v python3 >/dev/null 2>&1; then
  fresh
  S="$HOME/.claude/settings.json"
  HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
  BEFORE="$(cat "$S")"
  OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=$NOPRIV ttyrun n "$REPO/install.sh" 2>&1)"
  if ! echo "$OUT" | grep -q "Add them?\|hooks skipped" && echo "$OUT" | grep -q "✓ The Claude Code hooks (names and questions) are in" && [ "$(hookcount "$S")" = "11" ] && [ "$(cat "$S")" = "$BEFORE" ]; then
    pass "update: hooks in, no question, hooks still in"
  else
    fail "update: hooks in, no question, hooks still in"
  fi
  # the person went back to a status line of their own: an update doesn't wrap it again
  node -e 'const f=process.argv[1],s=JSON.parse(require("fs").readFileSync(f,"utf8"));s.statusLine={type:"command",command:"my-own-line.sh"};require("fs").writeFileSync(f,JSON.stringify(s))' "$S"
  OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=$NOPRIV ttyrun "" "$REPO/install.sh" 2>&1)"
  if [ "$(jget "$S" statusLine.command)" = "my-own-line.sh" ] && [ "$(hookcount "$S")" = "11" ]; then pass "update: a status line that isn't wrapped stays so"; else fail "update: a status line that isn't wrapped stays so"; fi
  # no hooks: none added, though Enter would have said yes
  fresh
  S="$HOME/.claude/settings.json"
  mkdir -p "$HOME/.claude"
  echo '{"model":"x"}' > "$S"
  OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=$NOPRIV ttyrun "" "$REPO/install.sh" 2>&1)"
  if ! echo "$OUT" | grep -q "Add them?" && echo "$OUT" | grep -q "hooks skipped: rerun ./install.sh --hooks to add them" && [ "$(cat "$S")" = '{"model":"x"}' ]; then
    pass "update: no hooks, no question, none added"
  else
    fail "update: no hooks, no question, none added"
  fi
  # the plugin alone: nothing the person didn't have goes in, not the status line, nor a card hook for run_cards
  fresh
  S="$HOME/.claude/settings.json"
  mkdir -p "$HOME/.claude" "$HOME/.config/herdr-kit"
  echo '{"enabledPlugins":{"scruffyherdr@scruffyherdr":true},"statusLine":{"type":"command","command":"my-own-line.sh"}}' > "$S"
  echo '{"run_cards":true}' > "$HOME/.config/herdr-kit/config.json"
  BEFORE="$(cat "$S")"
  OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=$NOPRIV ttyrun "" "$REPO/install.sh" 2>&1)"
  if ! echo "$OUT" | grep -q "Add them?" && echo "$OUT" | grep -q "the scruffyherdr plugin carries the name hook" && [ "$(cat "$S")" = "$BEFORE" ] \
    && [ ! -e "$HOME/.config/herdr-kit/statusline-prev.json" ]; then
    pass "update: the plugin alone, no question and the settings untouched"
  else
    fail "update: the plugin alone, no question and the settings untouched"
  fi
  # an overlay and the flags decide as on any install
  fresh
  OKPRIV="$(tmpd)/install.sh"
  printf '#!/usr/bin/env bash\nexit 0\n' > "$OKPRIV"
  OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=$OKPRIV ttyrun n "$REPO/install.sh" 2>&1)"
  if ! echo "$OUT" | grep -q "Add them?" && [ "$(hookcount "$HOME/.claude/settings.json")" = "11" ]; then pass "update: an overlay still means the hooks"; else fail "update: an overlay still means the hooks"; fi
  fresh
  HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=$NOPRIV ttyrun n "$REPO/install.sh" --hooks >/dev/null 2>&1
  if [ "$(hookcount "$HOME/.claude/settings.json")" = "11" ] && [ "$(jget "$HOME/.claude/settings.json" statusLine.command)" != "" ]; then pass "update: --hooks still adds them"; else fail "update: --hooks still adds them"; fi
  # without the variable, a terminal still gets the question
  fresh
  OUT="$(HERDR_KIT_PRIVATE=$NOPRIV ttyrun n "$REPO/install.sh" 2>&1)"
  if echo "$OUT" | grep -q "Add them? \[Y/n\]"; then pass "a plain install on a terminal still asks"; else fail "a plain install on a terminal still asks"; fi
fi
# --no-hooks wins over --hooks in either order
for order in "--hooks --no-hooks" "--no-hooks --hooks"; do
  fresh
  mkdir -p "$HOME/.claude"
  echo '{"model":"x"}' > "$HOME/.claude/settings.json"
  # shellcheck disable=SC2086
  HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" $order </dev/null >/dev/null 2>&1
  if [ "$(cat "$HOME/.claude/settings.json")" = '{"model":"x"}' ]; then pass "--no-hooks wins: $order"; else fail "--no-hooks wins: $order"; fi
done
# a failing overlay script, run last after the core's hooks, fails the install, saying the overlay failed
fresh
BADPRIV="$(tmpd)/install.sh"
printf '#!/usr/bin/env bash\n[ "${1:-}" = install ] && exit 3\nexit 0\n' > "$BADPRIV"
OUT="$(HERDR_KIT_PRIVATE=$BADPRIV "$REPO/install.sh" </dev/null 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | grep -qxF "overlay install failed" && [ "$(echo "$OUT" | tail -n 1)" = "overlay install failed" ] \
  && grep -q name-hook.mjs "$HOME/.claude/settings.json"; then
  pass "overlay install failure: says the overlay failed, exits non-zero"
else
  fail "overlay install failure: says the overlay failed, exits non-zero"
fi

# the status line: with the hooks, install wraps the old line so ctx-tap gets fed
OLDLINE='{"type":"command","command":"bash -c '"'"'echo \"hi there\"'"'"' && ~/.claude/line.sh # x","padding":0}'
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude"
echo "{\"model\":\"x\",\"statusLine\":$OLDLINE}" > "$S"
BEFORE="$(jget "$S" statusLine)"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "node \"$REPO/claude/statusline.mjs\"" ] && [ "$(jget "$PREVF" statusLine)" = "$BEFORE" ] \
  && echo "$OUT" | grep -q "status line wrapped"; then
  pass "hooks yes: wraps the status line and saves the old one"
else
  fail "hooks yes: wraps the status line and saves the old one"
fi
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ "$(jget "$PREVF" statusLine)" = "$BEFORE" ] && [ "$(jget "$S" statusLine.command)" = "node \"$REPO/claude/statusline.mjs\"" ]; then
  pass "reinstall keeps the saved old line (never the wrapper)"
else
  fail "reinstall keeps the saved old line (never the wrapper)"
fi
if HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --check --verbose </dev/null 2>&1 | grep -q "status line wrapped"; then pass "check: status line wrapped"; else fail "check: status line wrapped"; fi
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --uninstall </dev/null >/dev/null 2>&1
if [ "$(jget "$S" statusLine)" = "$BEFORE" ] && [ ! -e "$PREVF" ] \
  && node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(s.statusLine.command===JSON.parse(process.argv[2]).command?0:1)' "$S" "$OLDLINE"; then
  pass "uninstall restores the old status line byte for byte"
else
  fail "uninstall restores the old status line byte for byte"
fi
if HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --check --verbose </dev/null 2>&1 | grep -q "status line not wrapped"; then pass "check: status line not wrapped"; else fail "check: status line not wrapped"; fi
# no status line before: install sets the wrapper, uninstall removes it
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ "$(jget "$S" statusLine.command)" = "node \"$REPO/claude/statusline.mjs\"" ] && [ "$(jget "$PREVF" statusLine)" = "null" ] \
  && ! ls -d "$HOME"/.config/herdr-kit/backup/* >/dev/null 2>&1; then
  pass "no old status line: wrapper set, null saved, no backup of a file install just made"
else
  fail "no old status line: wrapper set, null saved, no backup of a file install just made"
fi
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --uninstall </dev/null >/dev/null 2>&1
if [ -z "$(jget "$S" statusLine)" ] && [ ! -e "$PREVF" ]; then pass "uninstall removes a wrapper that replaced nothing"; else fail "uninstall removes a wrapper that replaced nothing"; fi
# a status line the user changed after install is left alone on uninstall
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude"
echo "{\"statusLine\":$OLDLINE}" > "$S"
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
node -e 'const f=process.argv[1],s=JSON.parse(require("fs").readFileSync(f,"utf8"));s.statusLine={type:"command",command:"my-new-line.sh"};require("fs").writeFileSync(f,JSON.stringify(s))' "$S"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --uninstall </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "my-new-line.sh" ] && [ "$(jget "$PREVF" statusLine.command)" = "$(node -e 'console.log(JSON.parse(process.argv[1]).command)' "$OLDLINE")" ] \
  && echo "$OUT" | grep -q "left the status line alone.*still saved in $PREVF"; then
  pass "uninstall leaves a changed status line alone, keeps the saved line and says where"
else
  fail "uninstall leaves a changed status line alone, keeps the saved line and says where"
fi
# a line that already runs ctx-tap is left alone
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude"
echo '{"statusLine":{"type":"command","command":"~/.claude/line.sh | node ~/kit/claude/ctx-tap.mjs"}}' > "$S"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "~/.claude/line.sh | node ~/kit/claude/ctx-tap.mjs" ] && [ ! -e "$PREVF" ] \
  && echo "$OUT" | grep -q "status line already feeds the rail's context meters: left alone"; then
  pass "a status line that runs ctx-tap is left alone"
else
  fail "a status line that runs ctx-tap is left alone"
fi
if HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --check --verbose </dev/null 2>&1 | grep -q "status line already feeds ctx-tap"; then pass "check: status line already wired"; else fail "check: status line already wired"; fi
# a ctx file written in the last day means something already feeds ctx-tap: left alone
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude" "$HOME/.config/herdr-kit/ctx"
echo '{"statusLine":{"type":"command","command":"~/.claude/chain.sh"}}' > "$S"
echo 40 > "$HOME/.config/herdr-kit/ctx/t9"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "~/.claude/chain.sh" ] && [ ! -e "$PREVF" ] && echo "$OUT" | grep -q "status line already feeds the rail's context meters: left alone"; then
  pass "a fresh ctx file: status line left alone"
else
  fail "a fresh ctx file: status line left alone"
fi
# a stale one (two days old) doesn't count
node -e 'const t=(Date.now()-2*864e5)/1000;require("fs").utimesSync(process.argv[1],t,t)' "$HOME/.config/herdr-kit/ctx/t9"
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ "$(jget "$S" statusLine.command)" = "node \"$REPO/claude/statusline.mjs\"" ]; then pass "a stale ctx file: status line wrapped"; else fail "a stale ctx file: status line wrapped"; fi
# one install over an existing settings.json: hooks, then the wrap; the earliest backup is still the original
fresh
S="$HOME/.claude/settings.json"
mkdir -p "$HOME/.claude"
echo '{"model":"x","statusLine":{"type":"command","command":"~/.claude/line.sh"}}' > "$S"
cp "$S" "$HOME/original.json"
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
FIRST="$(ls -d "$HOME"/.config/herdr-kit/backup/*/ 2>/dev/null | sort | head -n 1)"
if [ -n "$FIRST" ] && cmp -s "$FIRST/claude/settings.json" "$HOME/original.json" && [ "$(jget "$S" statusLine.command)" = "node \"$REPO/claude/statusline.mjs\"" ]; then
  pass "hooks then wrap in one install: the backup keeps the original bytes"
else
  fail "hooks then wrap in one install: the backup keeps the original bytes"
fi
# uninstall (unwrap, then unhooks) keeps the first backup of that run too
rm -rf "$HOME/.config/herdr-kit/backup"
cp "$S" "$HOME/installed.json"
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --uninstall </dev/null >/dev/null 2>&1
FIRST="$(ls -d "$HOME"/.config/herdr-kit/backup/*/ 2>/dev/null | sort | head -n 1)"
if [ -n "$FIRST" ] && cmp -s "$FIRST/claude/settings.json" "$HOME/installed.json"; then
  pass "uninstall: the backup keeps the installed bytes"
else
  fail "uninstall: the backup keeps the installed bytes"
fi
# backups go under their source (claude/, herdr-app/), install keeps the newest 10 of each file and
# says so, and backups.mjs list prints a command that puts one back
fresh
B="$HOME/.config/herdr-kit/backup"
mkdir -p "$HOME/.claude"
echo '{"model":"x"}' > "$HOME/.claude/settings.json"
for i in 01 02 03 04 05 06 07 08 09 10 11; do
  mkdir -p "$B/202601010000$i/claude"
  echo "old $i" > "$B/202601010000$i/claude/settings.json"
done
mkdir -p "$(dirname "$HERDR_APP_HOME/$LINKED")"
echo '{"mine":1}' > "$HERDR_APP_HOME/$LINKED"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
NCOPIES="$(ls "$B"/*/claude/settings.json 2>/dev/null | wc -l | tr -d ' ')"
# (the hooks step and the status line wrap can back settings.json up in two different seconds)
if [ "$NCOPIES" = 10 ] && [ ! -e "$B/20260101000001" ] && [ ! -e "$B/20260101000002" ] \
  && ls "$B"/*/herdr-app/"$LINKED" >/dev/null 2>&1 && ! ls "$B"/*/settings.json "$B"/*/mods "$B"/*/themes >/dev/null 2>&1 \
  && echo "$OUT" | grep -qE "^kept the last 10 backups of each file in $B, removed [23] older \(to put one back: node $REPO/scripts/backups.mjs list\)$"; then
  pass "backups: under their source, the newest 10 of each kept, and install says so"
else
  fail "backups: under their source, the newest 10 of each kept, and install says so ($NCOPIES copies)"; echo "$OUT" | grep -i backup
fi
rm -f "$HERDR_APP_HOME/$LINKED"
echo broken > "$HERDR_APP_HOME/$LINKED"
LIST="$(node "$REPO/scripts/backups.mjs" list 2>&1)"
RESTORE="$(echo "$LIST" | grep -A2 "^# herdr-app/$LINKED:" | grep -v '^#' | grep .)"
if [ -n "$RESTORE" ] && bash -ec "$RESTORE" && [ "$(cat "$HERDR_APP_HOME/$LINKED")" = '{"mine":1}' ]; then
  pass "backups: list's command puts the newest copy back"
else
  fail "backups: list's command puts the newest copy back"; echo "$LIST" | head -20
fi
# with an overlay, the overlay tidies after its own steps, so core neither prunes nor says so
fresh
B="$HOME/.config/herdr-kit/backup"
for i in 01 02 03 04 05 06 07 08 09 10 11; do
  mkdir -p "$B/202601010000$i/claude"
  echo "old $i" > "$B/202601010000$i/claude/settings.json"
done
OV="$(tmpd)/overlay.sh"
printf '#!/bin/bash\nexit 0\n' > "$OV"
OUT="$(HERDR_KIT_PRIVATE=$OV "$REPO/install.sh" --no-hooks </dev/null 2>&1)"
if [ -e "$B/20260101000001" ] && ! echo "$OUT" | grep -q "kept the last"; then
  pass "backups: an overlay's install leaves the tidy to the overlay"
else
  fail "backups: an overlay's install leaves the tidy to the overlay"
fi
# a user's own ~/.claude/statusline.mjs is not the kit's wrapper: left alone, reported, never unwrapped
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude"
echo '{"statusLine":{"type":"command","command":"node ~/.claude/statusline.mjs"}}' > "$S"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "node ~/.claude/statusline.mjs" ] && [ ! -e "$PREVF" ] \
  && echo "$OUT" | grep -q "status line already feeds the rail's context meters: left alone"; then
  pass "a user's own statusline.mjs is left alone"
else
  fail "a user's own statusline.mjs is left alone"
fi
if HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --check --verbose </dev/null 2>&1 | grep -q "ok    status line already feeds ctx-tap"; then pass "check: a user's statusline.mjs is already wired"; else fail "check: a user's statusline.mjs is already wired"; fi
# even with a saved line from an earlier wrap, uninstall doesn't touch it
echo '{"statusLine":{"type":"command","command":"old.sh"}}' > "$PREVF"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --uninstall </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "node ~/.claude/statusline.mjs" ] && [ "$(jget "$PREVF" statusLine.command)" = "old.sh" ] && echo "$OUT" | grep -q "left the status line alone"; then
  pass "uninstall leaves a user's statusline.mjs alone"
else
  fail "uninstall leaves a user's statusline.mjs alone"
fi
# a status line that isn't a command one is left alone, with a notice
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude"
echo '{"statusLine":{"type":"static","text":"hi"}}' > "$S"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(jget "$S" statusLine)" = '{"type":"static","text":"hi"}' ] && [ ! -e "$PREVF" ] \
  && echo "$OUT" | grep -q "status line isn't a command: left alone (the context meters need a command status line)"; then
  pass "a non-command status line is left alone, with a notice"
else
  fail "a non-command status line is left alone, with a notice"
fi
# uninstall with settings.json gone: nothing about a changed line, and the saved line stays
fresh
PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.config/herdr-kit"
echo '{"statusLine":null}' > "$PREVF"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --uninstall </dev/null 2>&1)"
if ! echo "$OUT" | grep -q "changed since install" && echo "$OUT" | grep -q "nothing to restore" && [ -f "$PREVF" ] && [ ! -e "$HOME/.claude/settings.json" ]; then
  pass "uninstall with no settings.json says nothing about the status line"
else
  fail "uninstall with no settings.json says nothing about the status line"
fi
# a wrapper from a moved or re-cloned checkout is still the kit's: rewrapped here, the saved line kept
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude" "$HOME/.config/herdr-kit"
echo '{"statusLine":{"type":"command","command":"node \"/gone/herdr-kit/claude/statusline.mjs\"","padding":1}}' > "$S"
echo '{"statusLine":{"type":"command","command":"orig.sh"}}' > "$PREVF"
if HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --check --verbose </dev/null 2>&1 | grep -q "DRIFT status line wrapper points at another checkout"; then pass "check: a moved wrapper is drift"; else fail "check: a moved wrapper is drift"; fi
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "node \"$REPO/claude/statusline.mjs\"" ] && [ "$(jget "$S" statusLine.padding)" = "1" ] \
  && [ "$(jget "$PREVF" statusLine.command)" = "orig.sh" ] && echo "$OUT" | grep -q "status line wrapper moved to this checkout"; then
  pass "a moved wrapper is rewrapped to this checkout, the saved line kept"
else
  fail "a moved wrapper is rewrapped to this checkout, the saved line kept"
fi
# a moved wrapper over no old line says so, not "your old line stays saved"
echo '{"statusLine":{"type":"command","command":"node \"/gone/herdr-kit/claude/statusline.mjs\""}}' > "$S"
cp "$PREVF" "$HOME/prev-keep.json"
echo '{"statusLine":null}' > "$PREVF"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "node \"$REPO/claude/statusline.mjs\"" ] && echo "$OUT" | grep -q "you had no status line before it" && ! echo "$OUT" | grep -q "stays saved"; then
  pass "a moved wrapper over no old line: the message says so"
else
  fail "a moved wrapper over no old line: the message says so"
fi
mv "$HOME/prev-keep.json" "$PREVF"
# and uninstall from this checkout restores the original from a moved one too
echo '{"statusLine":{"type":"command","command":"node \"/gone/herdr-kit/claude/statusline.mjs\""}}' > "$S"
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --uninstall </dev/null >/dev/null 2>&1
if [ "$(jget "$S" statusLine.command)" = "orig.sh" ] && [ ! -e "$PREVF" ]; then pass "uninstall restores over a moved wrapper"; else fail "uninstall restores over a moved wrapper"; fi
# a user's own $HOME/claude/statusline.mjs with a saved line present: still theirs, not rewrapped,
# and uninstall doesn't restore the saved line over it
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude" "$HOME/.config/herdr-kit" "$HOME/claude"
printf '#!/usr/bin/env node\nprocess.stdout.write("mine");\n' > "$HOME/claude/statusline.mjs"
echo "{\"statusLine\":{\"type\":\"command\",\"command\":\"node \\\"$HOME/claude/statusline.mjs\\\"\"}}" > "$S"
echo '{"statusLine":{"type":"command","command":"orig.sh"}}' > "$PREVF"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "node \"$HOME/claude/statusline.mjs\"" ] && ! echo "$OUT" | grep -q "moved to this checkout"; then
  pass "a user's own claude/statusline.mjs with a saved line present is not rewrapped"
else
  fail "a user's own claude/statusline.mjs with a saved line present is not rewrapped"
fi
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --uninstall </dev/null >/dev/null 2>&1
if [ "$(jget "$S" statusLine.command)" = "node \"$HOME/claude/statusline.mjs\"" ] && [ -f "$PREVF" ]; then
  pass "uninstall leaves a user's own claude/statusline.mjs, keeping the saved line"
else
  fail "uninstall leaves a user's own claude/statusline.mjs, keeping the saved line"
fi
# a user's own $HOME/claude/statusline.mjs (the kit wrapper's shape) with no saved line: left alone, nothing saved
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude"
echo "{\"statusLine\":{\"type\":\"command\",\"command\":\"node \\\"$HOME/claude/statusline.mjs\\\"\"}}" > "$S"
OUT="$(HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null 2>&1)"
if [ "$(jget "$S" statusLine.command)" = "node \"$HOME/claude/statusline.mjs\"" ] && [ ! -e "$PREVF" ] \
  && echo "$OUT" | grep -q "status line already feeds the rail's context meters: left alone" && ! echo "$OUT" | grep -q "moved to this checkout"; then
  pass "a user's own claude/statusline.mjs with no saved line is left alone, nothing saved"
else
  fail "a user's own claude/statusline.mjs with no saved line is left alone, nothing saved"
fi
if HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --check --verbose </dev/null 2>&1 | grep -q "ok    status line already feeds ctx-tap"; then pass "check: that line is already wired, not drift"; else fail "check: that line is already wired, not drift"; fi
# a user's own ~/bin/statusline.mjs isn't wired: it gets wrapped
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude"
echo '{"statusLine":{"type":"command","command":"node ~/bin/statusline.mjs"}}' > "$S"
HERDR_KIT_PRIVATE=$NOPRIV "$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ "$(jget "$S" statusLine.command)" = "node \"$REPO/claude/statusline.mjs\"" ] && [ "$(jget "$PREVF" statusLine.command)" = "node ~/bin/statusline.mjs" ]; then
  pass "a user's ~/bin/statusline.mjs is wrapped"
else
  fail "a user's ~/bin/statusline.mjs is wrapped"
fi
# --no-hooks never touches the status line
fresh
S="$HOME/.claude/settings.json"; PREVF="$HOME/.config/herdr-kit/statusline-prev.json"
mkdir -p "$HOME/.claude"
echo '{"statusLine":{"type":"command","command":"~/.claude/line.sh"}}' > "$S"
"$REPO/install.sh" --no-hooks </dev/null >/dev/null 2>&1
if [ "$(jget "$S" statusLine.command)" = "~/.claude/line.sh" ] && [ ! -e "$PREVF" ]; then pass "--no-hooks leaves the status line alone"; else fail "--no-hooks leaves the status line alone"; fi

# private/: its settings and mods are linked, its config keys merged where absent, and its add-on block placed
if [ -n "$HAS_PRIVATE" ]; then
fresh
mkdir -p "$HOME/.config/herdr-kit"
(umask 077 && echo '{"discord_webhook":"keep-me","deck":false}' > "$HOME/.config/herdr-kit/config.json")
OUT="$("$REPO/install.sh" 2>&1)"; RC=$?
CFG="$HOME/.config/herdr-kit/config.json"
if [ $RC -eq 0 ] && [ "$(readlink "$HERDR_APP_HOME/settings.json")" = "$REPO/private/settings.json" ] \
  && [ "$(readlink "$HERDR_APP_HOME/mods/kit-private")" = "$REPO/private/mods/kit-private" ] \
  && [ "$(readlink "$HERDR_APP_HOME/mods/kit-day")" = "$REPO/private/mods/kit-day" ]; then
  pass "private: links settings.json, kit-private and kit-day"
else
  fail "private: links settings.json, kit-private and kit-day"
fi
if [ "$(jget "$CFG" discord_webhook)" = "keep-me" ] && [ "$(jget "$CFG" deck)" = "false" ] \
  && [ "$(jget "$CFG" addons)" = '["kit-private"]' ] && [ "$(jget "$CFG" pr_status)" = "true" ] \
  && [ "$(stat -f %Lp "$CFG")" = "600" ]; then
  pass "private: config keys added where absent, set ones kept"
else
  fail "private: config keys added where absent, set ones kept"
fi
if grep -q '"addon-kit-private"' "$HERDR_APP_HOME/layouts/scruffy.json" \
  && grep -q '"addon-kit-private"' "$HOME/.config/herdr-kit/layout-focus-scruffy.json"; then
  pass "private: the kit layout gets the kit-private block"
else
  fail "private: the kit layout gets the kit-private block"
fi
if "$REPO/install.sh" --check --verbose >/dev/null 2>&1; then pass "private: check clean"; else fail "private: check clean"; fi
rm "$HERDR_APP_HOME/mods/kit-private"
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "DRIFT .*mods/kit-private"; then pass "private: check reports a missing private mod"; else fail "private: check reports a missing private mod"; fi

# private/ on a fresh machine (no user config yet): the example's empty addons list still gets kit-private
fresh
"$REPO/install.sh" >/dev/null 2>&1
CFG="$HOME/.config/herdr-kit/config.json"
if node -e 'const a=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).addons;process.exit(Array.isArray(a)&&a.includes("kit-private")?0:1)' "$CFG" \
  && grep -q '"addon-kit-private"' "$HERDR_APP_HOME/layouts/scruffy.json"; then
  pass "private: a fresh install turns kit-private on"
else
  fail "private: a fresh install turns kit-private on"
fi
echo '{"addons":["kit-mine"]}' > "$CFG"
"$REPO/install.sh" >/dev/null 2>&1
if [ "$(jget "$CFG" addons)" = '["kit-mine","kit-private"]' ]; then pass "private: kit-private joins the user's addons, theirs first"; else fail "private: kit-private joins the user's addons, theirs first"; fi
echo '{"addons":[]}' > "$CFG"
if "$REPO/install.sh" --check --verbose 2>&1 | grep -q "DRIFT .*addons lacks kit-private"; then pass "private: check reports kit-private missing from addons"; else fail "private: check reports kit-private missing from addons"; fi

# private/herdr/: a scene picture or glyph layer there is linked over the kit's, core --check calls it an override, private --check reports it
fresh
"$REPO/install.sh" >/dev/null 2>&1
OVR="backgrounds/small-moon.jpg backgrounds/small-moon-day.jpg backgrounds/thumbs/small-moon.jpg backgrounds/thumbs/small-moon-day.jpg glyphs/small-moon-body.svg glyphs/small-moon-edge.svg glyphs/small-moon-light.svg glyphs/small-moon-mover.svg"
ok=1
for rel in $OVR; do
  [ -f "$REPO/private/herdr/$rel" ] && [ "$(readlink "$HERDR_APP_HOME/$rel")" = "$REPO/private/herdr/$rel" ] || ok=""
done
if [ -n "$ok" ] && [ "$(readlink "$HERDR_APP_HOME/backgrounds/twin-suns.jpg")" = "$REPO/herdr/backgrounds/twin-suns.jpg" ]; then
  pass "private: its scene pictures and glyph layers are linked over the kit's, the rest stay the kit's"
else
  fail "private: its scene pictures and glyph layers are linked over the kit's, the rest stay the kit's"
fi
OUT="$("$REPO/install.sh" --check --verbose 2>&1)"; RC=$?
if [ $RC -eq 0 ] && echo "$OUT" | grep -qxF "ok    $HERDR_APP_HOME/backgrounds/small-moon.jpg (private override)" \
  && echo "$OUT" | grep -qxF "ok    $HERDR_APP_HOME/backgrounds/thumbs/small-moon-day.jpg (private override)" \
  && echo "$OUT" | grep -qxF "ok    $HERDR_APP_HOME/glyphs/small-moon-light.svg (private override)" \
  && ! echo "$OUT" | grep -q "DRIFT"; then
  pass "private: core check calls an overridden picture a private override, not drift"
else
  fail "private: core check calls an overridden picture a private override, not drift"
fi
OUT="$(bash "$REPO/private/install.sh" --check 2>&1)"; RC=$?
if [ $RC -eq 0 ] && echo "$OUT" | grep -qxF "ok    $HERDR_APP_HOME/backgrounds/small-moon.jpg" \
  && echo "$OUT" | grep -qxF "ok    $HERDR_APP_HOME/backgrounds/thumbs/small-moon.jpg" \
  && echo "$OUT" | grep -qxF "ok    $HERDR_APP_HOME/glyphs/small-moon-mover.svg"; then
  pass "private: private check reports its picture and glyph links"
else
  fail "private: private check reports its picture and glyph links"
fi
OUT="$("$REPO/install.sh" 2>&1)"
if ! echo "$OUT" | grep -q "linked .*small-moon" && ! ls -d "$HOME"/.config/herdr-kit/backup/* >/dev/null 2>&1; then
  pass "private: a rerun leaves the picture overrides in place, no relinks or backups"
else
  fail "private: a rerun leaves the picture overrides in place, no relinks or backups"
fi
# pointed back at the kit's picture: private check calls it drift
rm "$HERDR_APP_HOME/backgrounds/small-moon.jpg"
ln -s "$REPO/herdr/backgrounds/small-moon.jpg" "$HERDR_APP_HOME/backgrounds/small-moon.jpg"
if bash "$REPO/private/install.sh" --check 2>&1 | grep -qxF "DRIFT $HERDR_APP_HOME/backgrounds/small-moon.jpg"; then
  pass "private: private check flags a picture that lost its override"
else
  fail "private: private check flags a picture that lost its override"
fi
rm "$HERDR_APP_HOME/glyphs/small-moon-body.svg"
ln -s "$REPO/herdr/glyphs/small-moon-body.svg" "$HERDR_APP_HOME/glyphs/small-moon-body.svg"
if bash "$REPO/private/install.sh" --check 2>&1 | grep -qxF "DRIFT $HERDR_APP_HOME/glyphs/small-moon-body.svg"; then
  pass "private: private check flags a glyph layer that lost its override"
else
  fail "private: private check flags a glyph layer that lost its override"
fi
# a regular file there is backed up, as for settings.json
rm "$HERDR_APP_HOME/backgrounds/small-moon.jpg"
echo mine > "$HERDR_APP_HOME/backgrounds/small-moon.jpg"
bash "$REPO/private/install.sh" install >/dev/null 2>&1
if [ "$(readlink "$HERDR_APP_HOME/backgrounds/small-moon.jpg")" = "$REPO/private/herdr/backgrounds/small-moon.jpg" ] \
  && [ "$(cat "$HOME"/.config/herdr-kit/backup/*/backgrounds/small-moon.jpg 2>/dev/null)" = "mine" ]; then
  pass "private: backs up a regular file a picture override replaces"
else
  fail "private: backs up a regular file a picture override replaces"
fi
if [ "$(readlink "$HERDR_APP_HOME/glyphs/small-moon-body.svg")" = "$REPO/private/herdr/glyphs/small-moon-body.svg" ]; then
  pass "private: install puts a glyph layer's override back"
else
  fail "private: install puts a glyph layer's override back"
fi
# uninstall takes the overrides off, and the kit's own pictures with them
"$REPO/install.sh" --uninstall >/dev/null 2>&1
ok=1
for rel in $OVR; do
  [ ! -L "$HERDR_APP_HOME/$rel" ] || ok=""
done
if [ -n "$ok" ]; then pass "private: uninstall removes the picture and glyph overrides, and the kit's own"; else fail "private: uninstall removes the picture and glyph overrides, and the kit's own"; fi

# private/keys.json: cmd-shift-j presses day; a user's own binding is left alone and printed; uninstall removes ours
fresh
K="$HERDR_APP_HOME/keys.json"
echo '{"global":{"cmd-q":"app.quit","cmd-shift-j":"herdr-signals.day"}}' > "$K"
"$REPO/install.sh" >/dev/null 2>&1
if [ "$(jget "$K" "global.cmd-shift-j")" = "herdr-signals.press-day" ] && [ "$(jget "$K" "global.cmd-q")" = "app.quit" ]; then
  pass "private: binds cmd-shift-j to press-day (an old herdr-signals.day moves over)"
else
  fail "private: binds cmd-shift-j to press-day (an old herdr-signals.day moves over)"
fi
"$REPO/install.sh" --uninstall >/dev/null 2>&1
if [ -z "$(jget "$K" "global.cmd-shift-j")" ] && [ "$(jget "$K" "global.cmd-q")" = "app.quit" ]; then pass "private: uninstall removes cmd-shift-j"; else fail "private: uninstall removes cmd-shift-j"; fi
fresh
K="$HERDR_APP_HOME/keys.json"
echo '{"global":{"cmd-shift-j":"tab.new"}}' > "$K"
OUT="$("$REPO/install.sh" 2>&1)"
if [ "$(jget "$K" "global.cmd-shift-j")" = "tab.new" ] && echo "$OUT" | grep -q "left global cmd-shift-j alone"; then
  pass "private: a user's cmd-shift-j is left alone and reported"
else
  fail "private: a user's cmd-shift-j is left alone and reported"
fi
"$REPO/install.sh" --uninstall >/dev/null 2>&1
if [ "$(jget "$K" "global.cmd-shift-j")" = "tab.new" ]; then pass "private: uninstall keeps a user's cmd-shift-j"; else fail "private: uninstall keeps a user's cmd-shift-j"; fi
fi

# without private/: no settings.json or private mods linked, an old link into herdr/ that went is removed, and install exits 0
fresh
PUB="$(tmpd)/kit"
mkdir -p "$PUB"
tar -C "$REPO" --exclude=.git --exclude=node_modules --exclude=./private -cf - . | tar -C "$PUB" -xf -
ln -s "$PUB/herdr/settings.json" "$HERDR_APP_HOME/settings.json"   # an install from before the move
mkdir -p "$HERDR_APP_HOME/mods"
ln -s "$PUB/herdr/mods/kit-day" "$HERDR_APP_HOME/mods/kit-day"
echo '{"global":{"cmd-q":"app.quit","cmd-shift-j":"herdr-signals.day"}}' > "$HERDR_APP_HOME/keys.json"
OUT="$("$PUB/install.sh" 2>&1)"; RC=$?
if [ $RC -eq 0 ] && [ ! -e "$HERDR_APP_HOME/settings.json" ] && [ ! -L "$HERDR_APP_HOME/settings.json" ] \
  && [ ! -L "$HERDR_APP_HOME/mods/kit-day" ] && [ ! -e "$HERDR_APP_HOME/mods/kit-private" ] \
  && [ -L "$HERDR_APP_HOME/mods/herdr-signals" ] && [ -f "$HERDR_APP_HOME/layouts/scruffy.json" ] \
  && ! grep -q addon- "$HERDR_APP_HOME/layouts/scruffy.json"; then
  pass "no private/: nothing private linked, dead links removed, exit 0"
else
  fail "no private/: nothing private linked, dead links removed, exit 0"
fi
if [ -z "$(jget "$HERDR_APP_HOME/keys.json" "global.cmd-shift-j")" ] && [ "$(jget "$HERDR_APP_HOME/keys.json" "global.cmd-shift-u")" = "herdr-signals.urgent" ] \
  && ! echo "$OUT" | grep -q "cmd-shift-j"; then
  pass "no private/: no cmd-shift-j (the old day binding dropped), none in the keys line"
else
  fail "no private/: no cmd-shift-j (the old day binding dropped), none in the keys line"
fi
CHK0="$("$PUB/install.sh" --check --verbose 2>&1)"
if "$PUB/install.sh" --check --verbose >/dev/null 2>&1; then pass "no private/: check clean"; else fail "no private/: check clean"; fi
if [ "$(readlink "$HERDR_APP_HOME/backgrounds/small-moon.jpg")" = "$PUB/herdr/backgrounds/small-moon.jpg" ] \
  && [ "$(readlink "$HERDR_APP_HOME/backgrounds/thumbs/small-moon-day.jpg")" = "$PUB/herdr/backgrounds/thumbs/small-moon-day.jpg" ]; then
  pass "no private/: the kit's own scene pictures are linked"
else
  fail "no private/: the kit's own scene pictures are linked"
fi
if [ "$(readlink "$HERDR_APP_HOME/glyphs/small-moon-light.svg")" = "$PUB/herdr/glyphs/small-moon-light.svg" ] \
  && echo "$CHK0" | grep -qxF "ok    $HERDR_APP_HOME/glyphs/small-moon-light.svg"; then
  pass "no private/: the kit's own glyph layers are linked, and check calls them ok"
else
  fail "no private/: the kit's own glyph layers are linked, and check calls them ok"
fi
# a pull that changes the file behind a glyph link (the link itself unchanged) asks for a restart
"$PUB/install.sh" --no-hooks >/dev/null 2>&1
herdr_starts
cp "$PUB/herdr/glyphs/small-moon-mover.svg" "$PUB/mover.keep"
echo '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14" fill="currentColor"/>' > "$PUB/herdr/glyphs/small-moon-mover.svg"
OUT="$("$PUB/install.sh" --no-hooks 2>&1)"
if [ "$(echo "$OUT" | grep -cxF "  1. Quit and reopen Herdr, so it loads new glyph art.")" = "1" ]; then
  pass "no private/: changed glyph art behind a link asks for a restart"
else
  fail "no private/: changed glyph art behind a link asks for a restart"
fi
mv "$PUB/mover.keep" "$PUB/herdr/glyphs/small-moon-mover.svg"
"$PUB/install.sh" --no-hooks >/dev/null 2>&1
herdr_starts
# so does a redrawn scene picture, until Herdr has started; a picture under a new name was never drawn, so it asks for nothing
SHOWN="Quit and reopen Herdr, so it shows the scene pictures as they are now."
cp "$PUB/herdr/backgrounds/bespin.jpg" "$PUB/herdr/backgrounds/brand-new.jpg"
OUT="$("$PUB/install.sh" --no-hooks 2>&1)"
if ! echo "$OUT" | grep -q "reopen Herdr"; then pass "pictures: a new one asks for no restart"; else fail "pictures: a new one asks for no restart"; echo "$OUT" | tail -4; fi
rm "$PUB/herdr/backgrounds/brand-new.jpg"
cp "$PUB/herdr/backgrounds/bespin.jpg" "$PUB/bespin.keep"
echo redrawn >> "$PUB/herdr/backgrounds/bespin.jpg"
OUT="$("$PUB/install.sh" --no-hooks 2>&1)"
AGAIN="$("$PUB/install.sh" --no-hooks 2>&1)"
herdr_starts
AFTER="$("$PUB/install.sh" --no-hooks 2>&1)"
if [ "$(echo "$OUT" | grep -cxF "  1. $SHOWN")" = "1" ] && ! echo "$OUT" | grep -q "^restart Herdr" && echo "$AGAIN" | grep -qxF "  1. $SHOWN" && ! echo "$AFTER" | grep -q "reopen Herdr"; then
  pass "pictures: one redrawn behind its link asks for a restart, until Herdr has started"
else
  fail "pictures: one redrawn behind its link asks for a restart, until Herdr has started"; echo "$OUT" | tail -4
fi
mv "$PUB/bespin.keep" "$PUB/herdr/backgrounds/bespin.jpg"
OUT="$(HERDR_KIT_UPDATE=1 "$PUB/install.sh" 2>&1)"
if [ "$(echo "$OUT" | grep '^restart Herdr')" = "restart Herdr to show the scene pictures as they are now" ]; then pass "pictures: an update prints the line the updater reads"; else fail "pictures: an update prints the line the updater reads"; echo "$OUT" | tail -4; fi
# an install from before the record can't tell what changed, so it asks
herdr_starts
rm "$HOME/.config/herdr-kit/pictures-seen"
OUT="$("$PUB/install.sh" --no-hooks 2>&1)"
if echo "$OUT" | grep -qF "$SHOWN" && [ -f "$HOME/.config/herdr-kit/pictures-seen" ]; then pass "pictures: with no record yet it asks"; else fail "pictures: with no record yet it asks"; fi

# a link left by an older private override, whose file is gone with private/: check flags it, install puts the kit's picture back
ln -sf "$PUB/private/herdr/backgrounds/small-moon.jpg" "$HERDR_APP_HOME/backgrounds/small-moon.jpg"
ln -sf "$PUB/private/herdr/glyphs/small-moon-mover.svg" "$HERDR_APP_HOME/glyphs/small-moon-mover.svg"
CHK="$("$PUB/install.sh" --check --verbose 2>&1)"
"$PUB/install.sh" --no-hooks >/dev/null 2>&1
if echo "$CHK" | grep -qxF "DRIFT $HERDR_APP_HOME/backgrounds/small-moon.jpg" \
  && echo "$CHK" | grep -qxF "DRIFT $HERDR_APP_HOME/glyphs/small-moon-mover.svg" \
  && [ "$(readlink "$HERDR_APP_HOME/glyphs/small-moon-mover.svg")" = "$PUB/herdr/glyphs/small-moon-mover.svg" ] \
  && [ "$(readlink "$HERDR_APP_HOME/backgrounds/small-moon.jpg")" = "$PUB/herdr/backgrounds/small-moon.jpg" ]; then
  pass "no private/: a dead override link is drift, and install puts the kit's picture back"
else
  fail "no private/: a dead override link is drift, and install puts the kit's picture back"
fi

# leftovers in herdr/ (Herdr wrote type stubs into an old mods/kit-day and a settings.json through
# a dead link): a mods/ folder without a mod.json and a top-level settings.json are never linked,
# an old link to either goes, and --check doesn't ask for them
fresh
mkdir -p "$PUB/herdr/mods/kit-day"
echo '// stub' > "$PUB/herdr/mods/kit-day/herdr.d.ts"
echo '{"appearance":"dark"}' > "$PUB/herdr/settings.json"
mkdir -p "$HERDR_APP_HOME/mods"
ln -s "$PUB/herdr/settings.json" "$HERDR_APP_HOME/settings.json"
ln -s "$PUB/herdr/mods/kit-day" "$HERDR_APP_HOME/mods/kit-day"
OUT="$("$PUB/install.sh" --no-hooks 2>&1)"; RC=$?
if [ $RC -eq 0 ] && [ ! -L "$HERDR_APP_HOME/settings.json" ] && [ ! -e "$HERDR_APP_HOME/settings.json" ] \
  && [ ! -L "$HERDR_APP_HOME/mods/kit-day" ] && [ ! -e "$HERDR_APP_HOME/mods/kit-day" ] \
  && [ -L "$HERDR_APP_HOME/mods/kit-rail" ]; then
  pass "leftovers: no link to herdr/settings.json or a mods/ folder without mod.json, old ones removed"
else
  fail "leftovers: no link to herdr/settings.json or a mods/ folder without mod.json, old ones removed"
fi
CHK="$("$PUB/install.sh" --check --verbose 2>&1)"; RC=$?
if [ $RC -eq 0 ] && ! echo "$CHK" | grep -q "settings.json$\|mods/kit-day"; then pass "leftovers: check neither lists nor asks for them"; else fail "leftovers: check neither lists nor asks for them"; fi
rm -rf "$PUB/herdr/mods/kit-day" "$PUB/herdr/settings.json"

# Herdr version: install warns on a Herdr outside the tested range (0.1.21 or newer, below 0.2.0),
# then carries on; a later patch inside it says nothing.
for v in 0.1.15 0.1.9 0.2.0 0.10.1 1.0.0; do
  fake main
  echo "$v" > "$FAKEBIN/version"
  OUT="$(run_fake)"; RC=$?
  if [ $RC -eq 0 ] && echo "$OUT" | grep -q "warning: tested with Herdr 0.1.21 or newer, below 0.2.0; found $v"; then
    pass "Herdr $v, outside the range: install warns and carries on"
  else
    fail "Herdr $v, outside the range: install warns and carries on"; echo "$OUT" | grep -i herdr
  fi
done
for v in 0.1.21 0.1.22 0.1.100; do
  echo "$v" > "$FAKEBIN/version"
  fake main
  if run_fake | grep -q "warning: tested with Herdr"; then fail "Herdr $v, inside the range: no warning"; else pass "Herdr $v, inside the range: no warning"; fi
done
printf '0.1.21 (abc123)\nupdate available: 0.2.0\n' > "$FAKEBIN/version"
fake main
if run_fake | grep -q "warning: tested with Herdr"; then fail "the tested Herdr version with extra text: no warning"; else pass "the tested Herdr version with extra text: no warning"; fi
rm -f "$FAKEBIN/version"

# the first install names the config it made, with no Discord hint (Discord is an opt-in extra)
fresh
OUT="$("$REPO/install.sh" 2>&1)"
if echo "$OUT" | grep -qxF "✓ Created ~/.config/herdr-kit/config.json (optional settings: docs/settings.md)" && ! echo "$OUT" | grep -qi discord; then
  pass "first install names the config, no Discord hint"
else
  fail "first install names the config, no Discord hint"
fi

# An overlay outside the checkout (HERDR_KIT_PRIVATE): its picture over the kit's is an override, not drift
fresh
OV="$(tmpd)"
mkdir -p "$OV/herdr/backgrounds"
cp "$REPO/herdr/backgrounds/bespin.jpg" "$OV/herdr/backgrounds/bespin.jpg"
cat > "$OV/install.sh" <<'SH'
[ "$1" = install ] || exit 0
ln -sfn "$(cd "$(dirname "$0")" && pwd)/herdr/backgrounds/bespin.jpg" "$HERDR_APP_HOME/backgrounds/bespin.jpg"
SH
HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --no-hooks </dev/null >/dev/null 2>&1
HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --no-hooks </dev/null >/dev/null 2>&1
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --check --verbose </dev/null 2>&1)"
OVPIC="$(cd "$OV" && pwd)/herdr/backgrounds/bespin.jpg"
if [ "$(readlink "$HERDR_APP_HOME/backgrounds/bespin.jpg")" = "$OVPIC" ] \
  && echo "$OUT" | grep -q "^ok .*bespin.jpg (private override)" \
  && ! echo "$OUT" | grep -q "DRIFT .*bespin.jpg"; then
  pass "an overlay outside the checkout keeps its picture override"
else
  fail "an overlay outside the checkout keeps its picture override"
fi
# the kit's own picture linked where the overlay has one is drift, counted once
ln -sfn "$REPO/herdr/backgrounds/bespin.jpg" "$HERDR_APP_HOME/backgrounds/bespin.jpg"
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --check --verbose </dev/null 2>&1)"; RC=$?
if [ $RC -eq 1 ] && [ "$(echo "$OUT" | grep -c "bespin.jpg")" = "3" ] \
  && echo "$OUT" | grep -qxF "DRIFT $HERDR_APP_HOME/backgrounds/bespin.jpg (the kit's own, not the overlay's: rerun ./install.sh)" \
  && echo "$OUT" | tail -n 1 | grep -q '^! 1 drift: backgrounds/bespin.jpg · '; then
  pass "the kit's own picture where the overlay has one is drift"
else
  fail "the kit's own picture where the overlay has one is drift"; echo "$OUT" | grep "bespin\|drift"
fi

# An unknown argument (a typo, the old --export, a stray word, two modes) prints the usage and
# exits 2 before touching anything: HOME and HERDR_APP_HOME list the same before and after.
# The overlay script is there too, so a run that got past the arguments would show.
# Names, link targets and checksums, so an edit in place shows too.
listing() {
  for d in "$HOME" "$HERDR_APP_HOME"; do
    (cd "$d" && find . | LC_ALL=C sort | while read -r f; do
      if [ -L "$f" ]; then echo "$f -> $(readlink "$f")"
      elif [ -f "$f" ]; then echo "$f $(cksum < "$f")"
      else echo "$f"; fi
    done)
  done
}
fresh
OV="$(tmpd)"
printf 'echo ran >> "%s/ran"\n' "$OV" > "$OV/install.sh"
BEFORE="$(listing)"
for args in "--chek" "--export" "--export out.bundle" "--hooks --chek" "--check extra" "--check --uninstall" "-h" "install" ""; do
  rc=0
  if [ -z "$args" ]; then
    OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" "" </dev/null 2>&1)" || rc=$?
  else
    # $args splits into words on purpose.
    # shellcheck disable=SC2086
    OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" $args </dev/null 2>&1)" || rc=$?
  fi
  if [ "$rc" = 2 ] && echo "$OUT" | grep -q "^usage: ./install.sh" && [ "$(listing)" = "$BEFORE" ] && [ ! -e "$OV/ran" ]; then
    pass "unknown arguments '$args' print the usage, exit 2 and touch nothing"
  else
    fail "unknown arguments '$args' print the usage, exit 2 and touch nothing (rc $rc)"
  fi
done
# The usage goes to stderr, so a script reading stdout gets nothing.
if [ -z "$("$REPO/install.sh" --chek 2>/dev/null)" ]; then pass "the usage goes to stderr"; else fail "the usage goes to stderr"; fi

# The known arguments still work, and --hooks / --no-hooks sit on either side of the mode.
fresh
if "$REPO/install.sh" --no-hooks </dev/null >/dev/null 2>&1 && [ -L "$HERDR_APP_HOME/mods/herdr-signals" ]; then
  pass "--no-hooks still installs"
else
  fail "--no-hooks still installs"
fi
rc=0; "$REPO/install.sh" --check --verbose --no-hooks </dev/null >/dev/null 2>&1 || rc=$?
rc2=0; "$REPO/install.sh" --no-hooks --check </dev/null >/dev/null 2>&1 || rc2=$?
if [ "$rc" = 0 ] && [ "$rc2" = 0 ]; then pass "--check takes --no-hooks on either side"; else fail "--check takes --no-hooks on either side (rc $rc, $rc2)"; fi
OUT="$("$REPO/install.sh" --hooks --uninstall </dev/null 2>&1)"; rc=$?
if [ "$rc" = 0 ] && echo "$OUT" | grep -q "^✓ Removed [0-9]* links from "; then
  pass "--uninstall takes --hooks before it"
else
  fail "--uninstall takes --hooks before it (rc $rc)"
fi

# --check ends on one summary line; a clean run lists no ok lines unless --verbose is given.
SUMMARY_OK='^✓ [0-9][0-9]* ok · 0 drift( · [0-9][0-9]* warnings?)?$'
fresh
"$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
OUT="$("$REPO/install.sh" --check </dev/null 2>&1)"; RC=$?
VOUT="$("$REPO/install.sh" --check --verbose </dev/null 2>&1)"
if [ $RC -eq 0 ] && echo "$OUT" | tail -n 1 | grep -qE "$SUMMARY_OK" && [ "$(echo "$OUT" | wc -l)" -le 20 ] \
  && ! echo "$OUT" | grep -q "^ok    $HERDR_APP_HOME/" && echo "$VOUT" | grep -qxF "ok    $HERDR_APP_HOME/mods/kit-rail" \
  && echo "$VOUT" | tail -n 1 | grep -qE "$SUMMARY_OK"; then
  pass "check: a clean run is a few lines and a summary, --verbose lists the ok lines"
else
  fail "check: a clean run is a few lines and a summary, --verbose lists the ok lines"
fi
# How many copies of the kit poll (tests/polling.test.js): always said, "can't tell" in a Herdr that runs none.
if echo "$OUT" | grep -q "^?     can't tell how many copies of the kit poll Herdr: none " && ! echo "$OUT" | grep -q "cop.* polling Herdr"; then
  pass "check: with no copy running it can't tell how many poll"
else
  fail "check: with no copy running it can't tell how many poll"; echo "$OUT"
fi
SINCE="$HOME/.config/herdr-kit/polling/since"
since_was="$(cat "$SINCE" 2>/dev/null)"
# poll_mark <name>: a copy that has polled for ten minutes
poll_mark() {
  node -e 'const n = Date.now(); console.log(JSON.stringify({ app: process.argv[1], from: n - 600000, at: n }))' "$HERDR_APP_HOME" > "$HOME/.config/herdr-kit/polling/$1.json"
}
poll_mark a
OUT3="$("$REPO/install.sh" --check </dev/null 2>&1)"
herdr_starts
"$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
poll_mark a
OUT4="$("$REPO/install.sh" --check --verbose </dev/null 2>&1)"
poll_mark b
OUT5="$("$REPO/install.sh" --check </dev/null 2>&1)"; RC5=$?
if [ -n "$since_was" ] && [ "$(cat "$SINCE")" = "$since_was" ] && echo "$OUT3" | grep -q "^?     can't tell .*Quit and reopen Herdr once"; then
  pass "check: until Herdr has started since the marks came in, it can't tell; a later install keeps that time"
else
  fail "check: until Herdr has started since the marks came in, it can't tell; a later install keeps that time"; echo "$OUT3"
fi
if echo "$OUT4" | grep -q "^ok    1 copy of the kit is polling Herdr" && echo "$OUT4" | tail -n 1 | grep -q "^✓ $(echo "$OUT4" | grep -c '^ok ') ok "; then
  pass "check: one copy is said and counted"
else
  fail "check: one copy is said and counted"; echo "$OUT4"
fi
if [ $RC5 -eq 0 ] && echo "$OUT5" | grep -q "^warn  2 copies of the kit are polling Herdr" && echo "$OUT5" | tail -n 1 | grep -q "0 drift · [0-9]* warning"; then
  pass "check: two copies are a warning, not drift"
else
  fail "check: two copies are a warning, not drift"; echo "$OUT5"
fi
rm -f "$HOME/.config/herdr-kit/polling/"*.json
: > "$SINCE"
"$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ -s "$SINCE" ]; then pass "install: an empty note of when the marks came in is written again"; else fail "install: an empty note of when the marks came in is written again"; fi
# The feature report (tests/readiness.test.js) sits above the summary, and changes neither the count nor the exit code.
if echo "$OUT" | grep -qxF "Features that need something outside Herdr:" && echo "$OUT" | grep -q "^  ? can't tell  Names and questions: " \
  && echo "$OUT" | grep -q "^  – off .*Jira.*--verbose" && echo "$VOUT" | grep -q "^  – off         Jira: addons doesn't list kit-jira"; then
  pass "check: it reports what each feature needs"
else
  fail "check: it reports what each feature needs"; echo "$OUT"
fi
mkdir -p "$HOME/.codex"
echo '{"addons":["kit-jira"],"acli":"/nowhere/acli","run_cards":true}' > "$HOME/.config/herdr-kit/config.json"
echo '{nope' > "$HOME/.codex/hooks.json"
OUT2="$("$REPO/install.sh" --check </dev/null 2>&1)"
if echo "$OUT2" | grep -q "^  ! missing     Jira: " && echo "$OUT2" | grep -q "^  ! missing     Run cards from Codex: Codex's hooks.json isn't valid" \
  && echo "$OUT2" | grep -q "^  ! missing     Run cards from Claude Code: "; then
  pass "check: the report names a missing acli, a broken hooks.json and a missing card hook"
else
  fail "check: the report names a missing acli, a broken hooks.json and a missing card hook"; echo "$OUT2"
fi
rm -r "$HOME/.codex"; cp "$REPO/config.example.json" "$HOME/.config/herdr-kit/config.json"
# The summary's ok count is the number of ok lines --verbose prints.
n_verbose="$(echo "$VOUT" | grep -c '^ok ')"
if echo "$OUT" | tail -n 1 | grep -q "^✓ $n_verbose ok "; then pass "check: the summary counts every ok line"; else fail "check: the summary counts every ok line ($n_verbose)"; fi
rm "$HERDR_APP_HOME/themes/github-dark-colorblind.json"
rm "$HERDR_APP_HOME/mods/kit-tabs"
OUT="$("$REPO/install.sh" --check </dev/null 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | tail -n 1 | grep -qE '^! 2 drift: (themes/github-dark-colorblind.json, mods/kit-tabs|mods/kit-tabs, themes/github-dark-colorblind.json) · [0-9]+ ok' \
  && echo "$OUT" | grep -qxF "DRIFT $HERDR_APP_HOME/mods/kit-tabs"; then
  pass "check: drift prints its lines and a summary naming them, exit 1"
else
  fail "check: drift prints its lines and a summary naming them, exit 1"
fi

# The overlay's --check lines are counted too: its ok lines show only with --verbose, a path the
# core already reported as its override isn't listed twice, other lines pass through, and its
# DRIFT lines (or a bare non-zero exit) are drift in the summary.
fresh
OV="$(tmpd)"
mkdir -p "$OV/herdr/backgrounds"
cp "$REPO/herdr/backgrounds/bespin.jpg" "$OV/herdr/backgrounds/bespin.jpg"
cat > "$OV/install.sh" <<'SH'
case "$1" in
  install) ln -sfn "$(cd "$(dirname "$0")" && pwd)/herdr/backgrounds/bespin.jpg" "$HERDR_APP_HOME/backgrounds/bespin.jpg" ;;
  --check)
    echo "ok    $HERDR_APP_HOME/backgrounds/bespin.jpg"
    echo "ok    $HOME/overlay-thing (an overlay check)"
    echo "note  an overlay remark"
    printf 'feature\tstale\tTickets\tlast read 3 days ago\topen it\n'
    [ -f "$HOME/overlay-drift" ] && echo "DRIFT $HOME/.config/herdr-kit/config.json (overlay says so)"
    [ -f "$HOME/overlay-same" ] && echo "DRIFT $HERDR_APP_HOME/mods/kit-tabs"
    if [ -f "$HOME/overlay-warn" ]; then
      echo "warn  the overlay's checkout is 3 commits behind"
      echo "warn  the overlay's pin is old"
    fi
    [ -f "$HOME/overlay-fail" ] && exit 1
    [ ! -f "$HOME/overlay-drift" ]
    ;;
esac
exit $?
SH
HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --no-hooks </dev/null >/dev/null 2>&1
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --check </dev/null 2>&1)"; RC=$?
VOUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --check --verbose </dev/null 2>&1)"
n_verbose="$(echo "$VOUT" | grep -c '^ok ')"
if [ $RC -eq 0 ] && [ "$(echo "$VOUT" | grep -c 'backgrounds/bespin.jpg')" = "1" ] \
  && echo "$VOUT" | grep -qxF "ok    $HOME/overlay-thing (an overlay check)" \
  && ! echo "$OUT" | grep -q "overlay-thing" && echo "$OUT" | grep -qxF "note  an overlay remark" \
  && echo "$OUT" | grep -qxF "  ⟳ stale       Tickets: last read 3 days ago" \
  && echo "$OUT" | tail -n 1 | grep -q "^✓ $n_verbose ok · 0 drift"; then
  pass "overlay check: its ok lines counted, an override listed once, other lines pass through"
else
  fail "overlay check: its ok lines counted, an override listed once, other lines pass through"
fi
# Its warn lines print once each and count in the summary, beside any of the core's own.
warns_in() { echo "$1" | tail -n 1 | sed -n 's/.* · \([0-9][0-9]*\) warnings*$/\1/p'; }
n_warn_before="$(warns_in "$OUT")"
touch "$HOME/overlay-warn"
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --check </dev/null 2>&1)"; RC=$?
if [ $RC -eq 0 ] && [ "$(echo "$OUT" | grep -cxF "warn  the overlay's checkout is 3 commits behind")" = "1" ] \
  && [ "$(echo "$OUT" | grep -cxF "warn  the overlay's pin is old")" = "1" ] \
  && [ "$(warns_in "$OUT")" = "$(( ${n_warn_before:-0} + 2 ))" ]; then
  pass "overlay check: its warn lines are counted in the summary"
else
  fail "overlay check: its warn lines are counted in the summary"
fi
rm "$HOME/overlay-warn"
touch "$HOME/overlay-drift"
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --check </dev/null 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | grep -qxF "DRIFT $HOME/.config/herdr-kit/config.json (overlay says so)" \
  && echo "$OUT" | tail -n 1 | grep -q '^! 1 drift: ~/.config/herdr-kit/config.json · '; then
  pass "overlay check: its DRIFT line is named in the summary"
else
  fail "overlay check: its DRIFT line is named in the summary"
fi
rm "$HOME/overlay-drift"
touch "$HOME/overlay-same"
rm "$HERDR_APP_HOME/mods/kit-tabs"
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --check </dev/null 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | tail -n 1 | grep -q '^! 1 drift: mods/kit-tabs · '; then
  pass "overlay check: a DRIFT line for a path the core already flagged isn't counted twice"
else
  fail "overlay check: a DRIFT line for a path the core already flagged isn't counted twice"
fi
rm "$HOME/overlay-same"
HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --no-hooks </dev/null >/dev/null 2>&1
touch "$HOME/overlay-fail"
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --check </dev/null 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | tail -n 1 | grep -q "^! 1 drift: the overlay's check · "; then
  pass "overlay check: a non-zero exit with no DRIFT line is still drift"
else
  fail "overlay check: a non-zero exit with no DRIFT line is still drift"
fi

# kit-jira listed: --check finds acli where the mod looks, and warns (not drift) without it.
fresh
"$REPO/install.sh" --no-hooks </dev/null >/dev/null 2>&1
CFG="$HOME/.config/herdr-kit/config.json"
OUT="$("$REPO/install.sh" --check </dev/null 2>&1)"
if ! echo "$OUT" | grep -q acli; then pass "acli: nothing said while kit-jira isn't listed"; else fail "acli: nothing said while kit-jira isn't listed"; fi
echo "{\"addons\":[\"kit-jira\"],\"acli\":\"$HOME/no/acli\"}" > "$CFG"
before="$(cat "$CFG")"
OUT="$("$REPO/install.sh" --check </dev/null 2>&1)"; RC=$?
if [ $RC -eq 0 ] && echo "$OUT" | grep -qF "warn  kit-jira is in addons, but acli wasn't found (tried $HOME/no/acli): install acli, or set config \"acli\" to its path" \
  && echo "$OUT" | tail -n 1 | grep -qE '^✓ [0-9]+ ok · 0 drift · [0-9]+ warnings?$' && [ "$(cat "$CFG")" = "$before" ]; then
  pass "acli: listed with no acli at the config's path warns, naming it, exit 0"
else
  fail "acli: listed with no acli at the config's path warns, naming it, exit 0"
fi
STUB="$(tmpd)"
printf '#!/bin/sh\nexit 0\n' > "$STUB/acli-stub"
chmod +x "$STUB/acli-stub"
echo "{\"addons\":[\"kit-jira\"],\"acli\":\"$STUB/acli-stub\"}" > "$CFG"
OUT="$("$REPO/install.sh" --check --verbose </dev/null 2>&1)"
if echo "$OUT" | grep -qxF "ok    acli at $STUB/acli-stub (kit-jira)" && ! echo "$OUT" | grep -q "^warn .*acli"; then
  pass "acli: one at the config's path is ok"
else
  fail "acli: one at the config's path is ok"
fi
echo '{"addons":["kit-jira"],"acli":"acli-stub"}' > "$CFG"
OUT="$(PATH="$STUB:$PATH" "$REPO/install.sh" --check </dev/null 2>&1)"
if echo "$OUT" | grep -qF "warn  kit-jira runs acli from Herdr's PATH, which may not reach $STUB/acli-stub: set config \"acli\" to $STUB/acli-stub"; then
  pass "acli: one found only on this shell's PATH warns that Herdr may not see it"
else
  fail "acli: one found only on this shell's PATH warns that Herdr may not see it"
fi

# The checkout against its upstream as last fetched: a line before the summary, never a fetch,
# nothing without an upstream or without git.
fresh
GITK="$(tmpd)/kit"
mkdir -p "$GITK"
tar -C "$REPO" --exclude=.git --exclude=node_modules -cf - . | tar -C "$GITK" -xf -
g() { git -C "$GITK" -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false "$@"; }
g init -q -b main
g commit -q --allow-empty -m one
g commit -q --allow-empty -m two
g commit -q --allow-empty -m three
g remote add origin "$GITK/no-such-remote"
g update-ref refs/remotes/origin/main HEAD
g branch -q --set-upstream-to=origin/main main
g reset -q --soft HEAD~2
gitstate() { (cd "$GITK/.git" && find . -type f | LC_ALL=C sort | while read -r f; do echo "$f $(cksum < "$f")"; done); }
GBEFORE="$(gitstate)"
OUT="$("$GITK/install.sh" --check </dev/null 2>&1)"
if [ "$(echo "$OUT" | tail -n 2 | head -n 1)" = "warn  checkout is 2 commits behind origin/main (as last fetched): git pull, then ./install.sh" ] \
  && echo "$OUT" | tail -n 1 | grep -qE '^! [0-9]+ drift: .* · [0-9]+ warning$' && [ "$(gitstate)" = "$GBEFORE" ]; then
  pass "behind: two commits behind the last-fetched upstream, said last, git untouched"
else
  fail "behind: two commits behind the last-fetched upstream, said last, git untouched"
fi
g reset -q --soft origin/main
OUT="$("$GITK/install.sh" --check </dev/null 2>&1)"
if echo "$OUT" | grep -qxF "ok    checkout is up to date with origin/main (as last fetched)" && ! echo "$OUT" | grep -q "behind"; then
  pass "behind: up to date says so"
else
  fail "behind: up to date says so"
fi
g checkout -q --detach
OUT="$("$GITK/install.sh" --check </dev/null 2>&1)"
if ! echo "$OUT" | grep -q "checkout"; then pass "behind: a detached HEAD (a pinned submodule) says nothing"; else fail "behind: a detached HEAD (a pinned submodule) says nothing"; fi
g checkout -q main
g branch -q --unset-upstream
OUT="$("$GITK/install.sh" --check </dev/null 2>&1)"
if ! echo "$OUT" | grep -q "checkout"; then pass "behind: no upstream says nothing"; else fail "behind: no upstream says nothing"; fi
rm -rf "$GITK/.git"
OUT="$("$GITK/install.sh" --check </dev/null 2>&1)"
if ! echo "$OUT" | grep -q "checkout"; then pass "behind: not a git checkout says nothing"; else fail "behind: not a git checkout says nothing"; fi
rm -rf "$(dirname "$GITK")"

# The overlay runs after every core step that can fail: it sees the Claude hooks already in,
# and a core that fails late (here, no folder for the hooks) stops before the overlay changes anything.
fresh
OV="$(tmpd)"
cat > "$OV/install.sh" <<'SH'
[ "$1" = install ] || exit 0
echo ran > "$(dirname "$0")/ran"
grep -q name-hook.mjs "$HOME/.claude/settings.json" 2>/dev/null && echo hooks > "$(dirname "$0")/saw-hooks"
exit 0
SH
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" </dev/null 2>&1)"; RC=$?
if [ $RC -eq 0 ] && [ -f "$OV/ran" ] && [ -f "$OV/saw-hooks" ]; then
  pass "the overlay runs after the Claude hooks are in"
else
  fail "the overlay runs after the Claude hooks are in"
fi
fresh
rm -f "$OV/ran" "$OV/saw-hooks"
echo "not a folder" > "$HOME/.claude"
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" </dev/null 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | grep -qF "install failed: couldn't make $HOME/.claude for the Claude hooks" \
  && echo "$OUT" | grep -qF "the overlay's install didn't run" && [ ! -e "$OV/ran" ]; then
  pass "a core that fails late stops before the overlay runs, and says so"
else
  fail "a core that fails late stops before the overlay runs, and says so"
fi
OUT="$("$REPO/install.sh" --hooks </dev/null 2>&1)"; RC=$?
if [ $RC -eq 1 ] && echo "$OUT" | grep -qF "install failed: couldn't make $HOME/.claude" && ! echo "$OUT" | grep -q "overlay"; then
  pass "without an overlay, the late failure doesn't mention one"
else
  fail "without an overlay, the late failure doesn't mention one"
fi

# the scruffyherdr Claude Code plugin (a gallery install) carries the name hook, so
# install adds no second copy: an enabled plugin keeps install's name hook out (and takes
# out one it added before), --check says the plugin has it, and the status line is still
# wrapped, since a plugin can't feed it. A disabled plugin is as good as none.
fresh
mkdir -p "$HOME/.claude"
HOOK="node \"$REPO/claude/name-hook.mjs\""
"$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
node -e 'const f=process.argv[1];const s=JSON.parse(require("fs").readFileSync(f,"utf8"));s.enabledPlugins={"scruffyherdr@scruffyherdr":true};require("fs").writeFileSync(f,JSON.stringify(s))' "$HOME/.claude/settings.json"
TWICE="$("$REPO/install.sh" --check </dev/null 2>&1)"; TRC=$?
if [ $TRC -ne 0 ] && echo "$TWICE" | grep -qF "the name hook runs twice"; then
  pass "an enabled plugin beside install's old name hook: --check calls it drift"
else
  fail "an enabled plugin beside install's old name hook: --check calls it drift (rc $TRC)"
fi
OUT="$("$REPO/install.sh" --hooks </dev/null 2>&1)"; RC=$?
CHK="$("$REPO/install.sh" --check --verbose </dev/null 2>&1)"; CRC=$?
if [ $RC -eq 0 ] && ! grep -qF "name-hook.mjs" "$HOME/.claude/settings.json" \
  && echo "$OUT" | grep -qF "the scruffyherdr plugin carries the name hook" \
  && [ "$(jget "$HOME/.claude/settings.json" statusLine.command)" != "" ] \
  && [ $CRC -eq 0 ] && echo "$CHK" | grep -qF "name hook from the scruffyherdr plugin"; then
  pass "an enabled scruffyherdr plugin: no second name hook, an old one goes, the status line still wrapped, check clean"
else
  fail "an enabled scruffyherdr plugin: no second name hook, an old one goes, the status line still wrapped, check clean (rc $RC, check $CRC)"; echo "$OUT" | tail -5
fi
node -e 'const f=process.argv[1];const s=JSON.parse(require("fs").readFileSync(f,"utf8"));s.enabledPlugins={"scruffyherdr@scruffyherdr":false};require("fs").writeFileSync(f,JSON.stringify(s))' "$HOME/.claude/settings.json"
"$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if grep -qF "name-hook.mjs" "$HOME/.claude/settings.json"; then
  pass "a disabled scruffyherdr plugin: install adds its own name hook"
else
  fail "a disabled scruffyherdr plugin: install adds its own name hook"
fi

# The plugin brings the prompt tap too (hooks/hooks.json's modules), so while it is enabled install
# links no second copy into ~/.claude/skills and takes out its own link, --check calls a link of
# install's beside the plugin drift (the tap would load twice) and says the plugin has it, and a
# disabled plugin gets the link back.
fresh
mkdir -p "$HOME/.claude"
TAP="$HOME/.claude/skills/herdr-prompt-tap"
"$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
node -e 'const f=process.argv[1];const s=JSON.parse(require("fs").readFileSync(f,"utf8"));s.enabledPlugins={"scruffyherdr@scruffyherdr":true};require("fs").writeFileSync(f,JSON.stringify(s))' "$HOME/.claude/settings.json"
OUT="$("$REPO/install.sh" --check </dev/null 2>&1)"; TRC=$?
if [ $TRC -ne 0 ] && echo "$OUT" | grep -qF "the prompt tap loads twice"; then
  pass "an enabled plugin beside install's prompt tap link: --check calls it drift"
else
  fail "an enabled plugin beside install's prompt tap link: --check calls it drift (rc $TRC)"
fi
OUT="$("$REPO/install.sh" --hooks </dev/null 2>&1)"; RC=$?
CHK="$("$REPO/install.sh" --check --verbose </dev/null 2>&1)"; CRC=$?
if [ $RC -eq 0 ] && [ ! -e "$TAP" ] && [ ! -L "$TAP" ] \
  && echo "$OUT" | grep -qF "the scruffyherdr plugin carries the name hook and the typing record" \
  && [ $CRC -eq 0 ] && echo "$CHK" | grep -qF "prompt tap from the scruffyherdr plugin"; then
  pass "an enabled scruffyherdr plugin: install's prompt tap link goes and --check is clean"
else
  fail "an enabled scruffyherdr plugin: install's prompt tap link goes and --check is clean (rc $RC, check $CRC)"; echo "$OUT" | tail -5
fi
node -e 'const f=process.argv[1];const s=JSON.parse(require("fs").readFileSync(f,"utf8"));s.enabledPlugins={"scruffyherdr@scruffyherdr":false};require("fs").writeFileSync(f,JSON.stringify(s))' "$HOME/.claude/settings.json"
"$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ "$(readlink "$TAP")" = "$REPO/claude/prompt-tap" ]; then
  pass "a disabled scruffyherdr plugin: install links the prompt tap again"
else
  fail "a disabled scruffyherdr plugin: install links the prompt tap again"
fi

# The install record (update.sh record): a finished install writes update-source for the update button
# to read; a copy with no .git, a core that is a submodule, a failed run and --check write none, --uninstall removes it.
UPD_CP() { # UPD_CP <dest> [git]: a copy of the checkout, a git repo with one commit when asked
  mkdir -p "$1"
  tar -C "$REPO" --exclude=.git --exclude=node_modules -cf - . | tar -C "$1" -xf -
  if [ "${2-}" = git ]; then
    git -C "$1" init -q -b main
    git -C "$1" add -A
    git -C "$1" -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q -m one
  fi
}
UREC() { echo "$HOME/.config/herdr-kit/update-source"; }
fresh
UC="$(tmpd)/kit"
UPD_CP "$UC" git
HERDR_KIT_PRIVATE=/nonexistent "$UC/install.sh" </dev/null >/dev/null 2>&1; URC=$?
UHEAD="$(git -C "$UC" rev-parse HEAD)"
if [ $URC -eq 0 ] && grep -qxF "follow=release" "$(UREC)" && grep -qxF "commit=$UHEAD" "$(UREC)" && grep -qxF "root=$(cd "$UC" && pwd)" "$(UREC)"; then
  pass "update record: install writes update-source with follow=release and the checkout's HEAD"
else
  fail "update record: install writes update-source with follow=release and the checkout's HEAD (rc $URC)"
fi
# --check writes none
rm -f "$(UREC)"
HERDR_KIT_PRIVATE=/nonexistent "$UC/install.sh" --check </dev/null >/dev/null 2>&1
if [ ! -e "$(UREC)" ]; then pass "update record: --check writes none"; else fail "update record: --check writes none"; fi
# --uninstall removes it, and what update.sh leaves beside it
HERDR_KIT_PRIVATE=/nonexistent "$UC/install.sh" </dev/null >/dev/null 2>&1
mkdir -p "$HOME/.config/herdr-kit/logs"
: > "$HOME/.config/herdr-kit/update.lock"
: > "$HOME/.config/herdr-kit/update-state"
: > "$HOME/.config/herdr-kit/logs/update.log"
: > "$HOME/.config/herdr-kit/logs/reopen.log"
: > "$HOME/.config/herdr-kit/reopen-turn"
HERDR_KIT_PRIVATE=/nonexistent "$UC/install.sh" --uninstall </dev/null >/dev/null 2>&1
if [ ! -e "$(UREC)" ] && [ ! -e "$HOME/.config/herdr-kit/update.lock" ] && [ ! -e "$HOME/.config/herdr-kit/update-state" ] && [ ! -e "$HOME/.config/herdr-kit/logs/update.log" ] \
  && [ ! -e "$HOME/.config/herdr-kit/logs/reopen.log" ] && [ ! -e "$HOME/.config/herdr-kit/reopen-turn" ]; then
  pass "update record: --uninstall removes update-source, update.lock, update-state and both logs"
else
  fail "update record: --uninstall removes update-source, update.lock, update-state and both logs"
fi
# no .git: none, exit 0
fresh
UN="$(tmpd)/kit"
UPD_CP "$UN"
HERDR_KIT_PRIVATE=/nonexistent "$UN/install.sh" </dev/null >/dev/null 2>&1; URC=$?
if [ $URC -eq 0 ] && [ ! -e "$(UREC)" ]; then pass "update record: a copy with no .git writes none and exits 0"; else fail "update record: a copy with no .git writes none and exits 0 (rc $URC)"; fi
# ...and never starts git for the record: a git on PATH that marks a --show-superproject-working-tree call
fresh
UN="$(tmpd)/kit"
UPD_CP "$UN"
UGB="$(tmpd)/gitstub"
mkdir -p "$UGB"
REALGIT="$(command -v git)"
printf '#!/bin/bash\ncase " $* " in *" --show-superproject-working-tree "*) : > "%s/marker";; esac\nexec "%s" "$@"\n' "$UGB" "$REALGIT" > "$UGB/git"
chmod +x "$UGB/git"
PATH="$UGB:$PATH" HERDR_KIT_PRIVATE=/nonexistent "$UN/install.sh" </dev/null >/dev/null 2>&1
if [ ! -e "$UGB/marker" ]; then pass "update record: a copy with no .git never asks git about a superproject"; else fail "update record: a copy with no .git never asks git about a superproject"; fi
# a record that can't be written: one line, install still exits 0 (a mktemp that fails for the record's file only)
fresh
UW="$(tmpd)/kit"
UPD_CP "$UW" git
UMB="$(tmpd)/mktempstub"
mkdir -p "$UMB"
REALMKTEMP="$(command -v mktemp)"
printf '#!/bin/bash\ncase "$*" in *.update-source.*) exit 1;; esac\nexec "%s" "$@"\n' "$REALMKTEMP" > "$UMB/mktemp"
chmod +x "$UMB/mktemp"
mkdir -p "$HOME/.config/herdr-kit"
echo "root=/some/older/kit" > "$(UREC)"
OUT="$(PATH="$UMB:$PATH" HERDR_KIT_PRIVATE=/nonexistent "$UW/install.sh" </dev/null 2>&1)"; URC=$?
if [ $URC -eq 0 ] && [ ! -e "$(UREC)" ] && echo "$OUT" | grep -qF "couldn't write the update record"; then
  pass "update record: a record that can't be written prints one line, an older one goes, and install exits 0"
else
  fail "update record: a record that can't be written prints one line, an older one goes, and install exits 0 (rc $URC)"
fi
# a core that is a submodule of another repo: none
fresh
USP="$(tmpd)/over"
USRC="$(tmpd)/src"
UPD_CP "$USRC" git
git init -q -b main "$USP"
GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=protocol.file.allow GIT_CONFIG_VALUE_0=always \
  git -C "$USP" -c user.name=test -c user.email=test@example.invalid submodule add -q "$USRC" core >/dev/null 2>&1
HERDR_KIT_PRIVATE=/nonexistent "$USP/core/install.sh" </dev/null >/dev/null 2>&1; URC=$?
if [ -f "$USP/core/install.sh" ] && [ $URC -eq 0 ] && [ ! -e "$(UREC)" ]; then
  pass "update record: a core that is a submodule of another repo writes none"
else
  fail "update record: a core that is a submodule of another repo writes none (rc $URC)"
fi
# ...and an older record stays: the overlay looks after it
echo "root=/some/older/kit" > "$(UREC)"
HERDR_KIT_PRIVATE=/nonexistent "$USP/core/install.sh" </dev/null >/dev/null 2>&1; URC=$?
if [ $URC -eq 0 ] && [ "$(cat "$(UREC)")" = "root=/some/older/kit" ]; then
  pass "update record: a submodule core leaves an older record alone"
else
  fail "update record: a submodule core leaves an older record alone (rc $URC)"
fi
# a git install, then one that can record nothing (no .git, or no git to run): the first one's record
# goes, so the button never offers a checkout that is no longer the installed one
UNG="$(tmpd)/nogit"
mkdir -p "$UNG"
ln -s /usr/bin/* /bin/* "$UNG/" 2>/dev/null
rm -f "$UNG/git" "$UNG/node"
ln -s "$(command -v node)" "$UNG/node"
for how in "no .git" "no git"; do
  fresh
  UG="$(tmpd)/kit"
  UPD_CP "$UG" git
  HERDR_KIT_PRIVATE=/nonexistent "$UG/install.sh" </dev/null >/dev/null 2>&1
  UHAD=""
  grep -qxF "root=$(cd "$UG" && pwd)" "$(UREC)" && UHAD=1
  UN="$(tmpd)/kit"
  if [ "$how" = "no .git" ]; then
    UPD_CP "$UN"
    HERDR_KIT_PRIVATE=/nonexistent "$UN/install.sh" </dev/null >/dev/null 2>&1; URC=$?
  else
    UPD_CP "$UN" git
    PATH="$UNG" HERDR_KIT_PRIVATE=/nonexistent "$UN/install.sh" </dev/null >/dev/null 2>&1; URC=$?
  fi
  if [ -n "$UHAD" ] && [ $URC -eq 0 ] && [ ! -e "$(UREC)" ]; then
    pass "update record: a git install, then one with $how, leaves no record"
  else
    fail "update record: a git install, then one with $how, leaves no record (rc $URC)"
  fi
done
# a failing overlay script leaves an older record unchanged
fresh
UF="$(tmpd)/kit"
UPD_CP "$UF" git
HERDR_KIT_PRIVATE=/nonexistent "$UF/install.sh" </dev/null >/dev/null 2>&1
UOLD="$(cat "$(UREC)")"
git -C "$UF" -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q --allow-empty -m two
UBAD="$(tmpd)/bad.sh"
printf '#!/bin/bash\nexit 1\n' > "$UBAD"
HERDR_KIT_PRIVATE="$UBAD" "$UF/install.sh" </dev/null >/dev/null 2>&1; URC=$?
if [ $URC -eq 1 ] && [ "$(cat "$(UREC)")" = "$UOLD" ]; then
  pass "update record: a failing overlay script leaves an older record unchanged"
else
  fail "update record: a failing overlay script leaves an older record unchanged (rc $URC)"
fi

# The prompt tap: --hooks links it into ~/.claude/skills (Claude Code loads a plugin folder there),
# --check reports it, a link to another place is drift, a folder of the person's own is left alone,
# and --uninstall takes out only its own link.
fresh
TAP="$HOME/.claude/skills/herdr-prompt-tap"
"$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ -L "$TAP" ] && [ "$(readlink "$TAP")" = "$REPO/claude/prompt-tap" ]; then pass "prompt tap: --hooks links it"; else fail "prompt tap: --hooks links it"; fi
if "$REPO/install.sh" --check --verbose </dev/null 2>&1 | grep -q "^ok    .*herdr-prompt-tap (prompt tap)"; then pass "prompt tap: --check says ok"; else fail "prompt tap: --check says ok"; fi
ln -sfn /nonexistent/prompt-tap "$TAP"
OUT="$("$REPO/install.sh" --check </dev/null 2>&1)"
if echo "$OUT" | grep -q "^DRIFT .*herdr-prompt-tap (not this checkout's prompt tap"; then pass "prompt tap: a link elsewhere is drift"; else fail "prompt tap: a link elsewhere is drift"; fi
"$REPO/install.sh" --hooks </dev/null >/dev/null 2>&1
if [ "$(readlink "$TAP")" = "$REPO/claude/prompt-tap" ]; then pass "prompt tap: install puts a stray link right"; else fail "prompt tap: install puts a stray link right"; fi
"$REPO/install.sh" --uninstall </dev/null >/dev/null 2>&1
if [ ! -e "$TAP" ] && [ ! -L "$TAP" ]; then pass "prompt tap: --uninstall removes its link"; else fail "prompt tap: --uninstall removes its link"; fi
fresh
TAP="$HOME/.claude/skills/herdr-prompt-tap"
mkdir -p "$TAP"
echo mine > "$TAP/note"
OUT="$("$REPO/install.sh" --hooks </dev/null 2>&1)"
"$REPO/install.sh" --uninstall </dev/null >/dev/null 2>&1
if [ -f "$TAP/note" ] && [ ! -L "$TAP" ] && echo "$OUT" | grep -q "skipped the typing record"; then pass "prompt tap: a folder of the person's own stays"; else fail "prompt tap: a folder of the person's own stays"; fi
fresh
TAP="$HOME/.claude/skills/herdr-prompt-tap"
"$REPO/install.sh" --no-hooks </dev/null >/dev/null 2>&1
OUT="$("$REPO/install.sh" --check </dev/null 2>&1)"
if [ ! -e "$TAP" ] && ! echo "$OUT" | grep -q "prompt tap"; then pass "prompt tap: --no-hooks adds none and --check says nothing"; else fail "prompt tap: --no-hooks adds none and --check says nothing"; fi

# --- what install prints: a line a step, then what to do next, last ---
fresh
echo '{"global":{"cmd-q":"app.quit"}}' > "$HERDR_APP_HOME/keys.json"
OUT="$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --hooks 2>&1)"
WANT="Next:
  1. Quit and reopen Herdr, so it loads the new mods, themes and glyph art.
  2. Restart any Claude Code sessions that are open, so they load the hooks.
  3. Open the layout: press cmd-shift-s in Herdr, or pick scruffy in Settings > Look."
if [ "$(echo "$OUT" | tail -n 4)" = "$WANT" ]; then pass "output: a first install ends on the numbered next steps"; else fail "output: a first install ends on the numbered next steps"; echo "$OUT" | tail -5; fi
links_in() { find "$HERDR_APP_HOME" -type l | while IFS= read -r l; do case "$(readlink "$l")" in "$REPO"/herdr/*) echo "$l" ;; esac; done; }
N="$(links_in | wc -l | tr -d ' ')"
if [ "$N" -gt 100 ] && [ "$(echo "$OUT" | wc -l)" -le 20 ] && ! echo "$OUT" | grep -q "^linked " \
  && echo "$OUT" | grep -qxF "✓ Linked $N mods, themes and pictures into $HERDR_APP_HOME (--verbose lists them)"; then
  pass "output: the links are one counted line, and the whole of it fits a screen"
else
  fail "output: the links are one counted line, and the whole of it fits a screen"; echo "$OUT"
fi
if ! echo "$OUT" | grep -qi "ctx-tap\|prompt tap\|signals\|name-hook"; then pass "output: no name of the kit's own that a new user hasn't met"; else fail "output: no name of the kit's own that a new user hasn't met"; echo "$OUT" | grep -i "ctx-tap\|prompt tap\|signals\|name-hook"; fi
LONG="$(printf '%s\n' "$OUT" | sed "s|$HOME|~|g; s|$REPO|~/kit|g; s|$HERDR_APP_HOME|~/app|g" | awk 'length($0) > 140')"
if [ -z "$LONG" ]; then pass "output: no line runs past 140 characters"; else fail "output: no line runs past 140 characters"; echo "$LONG"; fi
# nothing changed since Herdr started: nothing to restart, and the keys caveat isn't said again
herdr_starts
OUT="$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --hooks 2>&1)"
if ! echo "$OUT" | grep -q "Claude Code sessions\|reopen Herdr\|shortcut upgrades" && echo "$OUT" | grep -qxF "✓ All $N mods, themes and pictures are linked into $HERDR_APP_HOME"; then
  pass "output: a rerun that changes nothing asks for no restart"
else
  fail "output: a rerun that changes nothing asks for no restart"; echo "$OUT"
fi
echo '{"layout":"scruffy"}' > "$HERDR_APP_HOME/shared.json"
if [ "$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --hooks 2>&1 | tail -n 1)" = "✓ Done: nothing to restart" ]; then pass "output: with nothing left to do it says so"; else fail "output: with nothing left to do it says so"; fi
# --verbose lists every link
fresh
OUT="$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --verbose 2>&1)"
if [ "$(echo "$OUT" | grep -c "^  linked $HERDR_APP_HOME/")" = "$N" ]; then pass "output: --verbose lists every link"; else fail "output: --verbose lists every link"; fi
# a file of the person's that install moves, and a link of theirs it replaces, are named without --verbose
fresh
mkdir -p "$HERDR_APP_HOME/themes" "$HERDR_APP_HOME/mods"
T="$(cd "$REPO/herdr/themes" && ls | head -n 1)"; T2="$(cd "$REPO/herdr/themes" && ls | sed -n 2p)"; T3="$(cd "$REPO/herdr/themes" && ls | sed -n 3p)"
echo mine > "$HERDR_APP_HOME/themes/$T"
ln -s "$HOME/my-theme.json" "$HERDR_APP_HOME/themes/$T2"
ln -s "$HOME/old-clone/herdr/themes/$T3" "$HERDR_APP_HOME/themes/$T3"
OUT="$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" 2>&1)"
BAK="$(ls "$HOME"/.config/herdr-kit/backup/*/herdr-app/themes/"$T" 2>/dev/null)"
if [ -n "$BAK" ] && echo "$OUT" | grep -qxF "! Moved your own $HERDR_APP_HOME/themes/$T to ~/${BAK#"$HOME"/}" \
  && echo "$OUT" | grep -qxF "! Replaced your link $HERDR_APP_HOME/themes/$T2 (it pointed to $HOME/my-theme.json)"; then
  pass "output: a moved file and a replaced link of the person's are named"
else
  fail "output: a moved file and a replaced link of the person's are named"; echo "$OUT"
fi
if echo "$OUT" | grep -qxF "! Took over 1 link from another copy of the kit"; then pass "output: links taken over from another checkout are counted"; else fail "output: links taken over from another checkout are counted"; fi
# settings that can't be read: said where it happens, and again as the first thing to do
fresh
mkdir -p "$HOME/.claude"
printf '{' > "$HOME/.claude/settings.json"
OUT="$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --hooks 2>&1)"
if echo "$OUT" | grep -q "^! skipped the Claude hooks: fix " && echo "$OUT" | grep -qxF "  1. Fix ~/.claude/settings.json (it isn't valid JSON), then run ./install.sh again."; then
  pass "output: a settings file that can't be read is named, and is the first next step"
else
  fail "output: a settings file that can't be read is named, and is the first next step"; echo "$OUT"
fi
# The update dialog and an overlay's update hook read a line that starts "restart Herdr" out of the update's
# log (scripts/update.sh), and an update runs under the older updater, so an update still prints it.
fresh
OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" 2>&1)"
if [ "$(echo "$OUT" | grep '^restart Herdr')" = "restart Herdr to load the new mods, themes and glyph art" ]; then pass "output: an update prints the restart line the updater reads"; else fail "output: an update prints the restart line the updater reads"; fi
herdr_starts
rm "$HERDR_APP_HOME/mods/kit-spaces"
OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" 2>&1)"
if [ "$(echo "$OUT" | grep '^restart Herdr')" = "restart Herdr to load the new mods: kit-spaces" ]; then pass "output: an update names a new mod to the updater"; else fail "output: an update names a new mod to the updater"; fi
OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" 2>&1)"
if [ "$(echo "$OUT" | grep '^restart Herdr')" = "restart Herdr to load the new mods: kit-spaces" ]; then pass "output: the next update still names it while Herdr hasn't restarted"; else fail "output: the next update still names it while Herdr hasn't restarted"; fi
herdr_starts
OUT="$(HERDR_KIT_UPDATE=1 HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" 2>&1)"
if ! echo "$OUT" | grep -q '^restart Herdr'; then pass "output: an update with nothing new asks the updater for no restart"; else fail "output: an update with nothing new asks the updater for no restart"; fi

# --- --uninstall takes out the links it made, and only those ---
fresh
mkdir -p "$HOME/.claude"
echo '{"model":"x"}' > "$HOME/.claude/settings.json"
echo '{"global":{"cmd-q":"app.quit"}}' > "$HERDR_APP_HOME/keys.json"
HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --hooks >/dev/null 2>&1
mkdir -p "$HERDR_APP_HOME/mods/my-mod" "$HOME/elsewhere"
echo mine > "$HERDR_APP_HOME/mods/my-mod/main.js"
echo mine > "$HERDR_APP_HOME/themes/my-theme.json"
echo x > "$HOME/elsewhere/a.json"
ln -s "$HOME/elsewhere/a.json" "$HERDR_APP_HOME/themes/a.json"
ln -s "$HOME/elsewhere/gone.json" "$HERDR_APP_HOME/themes/gone.json"
ln -s "$REPO/herdr/themes/$T" "$HERDR_APP_HOME/themes/my-name-for-it.json"   # into the checkout, but not one install makes
rm "$HERDR_APP_HOME/themes/$T2"; echo real > "$HERDR_APP_HOME/themes/$T2"    # the person's file where a link was
rm "$HERDR_APP_HOME/themes/$T3"; ln -s "$HOME/elsewhere/a.json" "$HERDR_APP_HOME/themes/$T3"
rm "$HERDR_APP_HOME/mods/kit-spaces"                                            # a link already gone
ln -s "$REPO/herdr/mods/kit-long-gone" "$HERDR_APP_HOME/mods/kit-long-gone"   # an older install's, its folder gone
echo '{"mine":1}' > "$HOME/.config/herdr-kit/config.json"
BEFORE="$(links_in | wc -l | tr -d ' ')"
OUT="$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --uninstall 2>&1)"; RC=$?
if [ $RC -eq 0 ] && [ "$BEFORE" -gt 100 ] && [ "$(links_in)" = "$HERDR_APP_HOME/themes/my-name-for-it.json" ]; then
  pass "uninstall: $((BEFORE - 1)) links before, none of install's after"
else
  fail "uninstall: $((BEFORE - 1)) links before, none of install's after (rc $RC)"; links_in | head -5
fi
if echo "$OUT" | grep -qxF "✓ Removed $((BEFORE - 1)) links from $HERDR_APP_HOME (--verbose lists them)"; then pass "uninstall: says how many links went"; else fail "uninstall: says how many links went"; echo "$OUT"; fi
if [ "$(cat "$HERDR_APP_HOME/mods/my-mod/main.js")" = mine ] && [ "$(cat "$HERDR_APP_HOME/themes/my-theme.json")" = mine ] && [ "$(cat "$HERDR_APP_HOME/themes/$T2")" = real ] \
  && [ "$(readlink "$HERDR_APP_HOME/themes/a.json")" = "$HOME/elsewhere/a.json" ] && [ -L "$HERDR_APP_HOME/themes/gone.json" ] \
  && [ "$(readlink "$HERDR_APP_HOME/themes/$T3")" = "$HOME/elsewhere/a.json" ] && [ "$(cat "$HOME/.config/herdr-kit/config.json")" = '{"mine":1}' ] \
  && [ -f "$HERDR_APP_HOME/layouts/main.json" ] && [ -d "$REPO/herdr/mods/kit-rail" ] && [ -f "$REPO/herdr/themes/$T" ]; then
  pass "uninstall: real files and folders, links elsewhere, config.json and the checkout's own files stay"
else
  fail "uninstall: real files and folders, links elsewhere, config.json and the checkout's own files stay"
fi
WANT="Next:
  1. Quit and reopen Herdr, so it lets go of the kit's mods and themes.
  2. Restart any Claude Code sessions that are open, so they drop the hooks."
if [ "$(echo "$OUT" | tail -n 3)" = "$WANT" ]; then pass "uninstall: ends on what to do next"; else fail "uninstall: ends on what to do next"; echo "$OUT"; fi
SNAP="$(find "$HOME" "$HERDR_APP_HOME" | sort | cksum)"
OUT="$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --uninstall 2>&1)"; RC=$?
if [ $RC -eq 0 ] && echo "$OUT" | grep -qxF "✓ Nothing left to remove (your settings stay in ~/.config/herdr-kit/config.json)" && ! echo "$OUT" | grep -q "Removed\|Next:" \
  && [ "$SNAP" = "$(find "$HOME" "$HERDR_APP_HOME" | sort | cksum)" ]; then pass "uninstall: a second run says there is nothing left, and changes nothing"; else fail "uninstall: a second run says there is nothing left, and changes nothing"; echo "$OUT"; fi
# --verbose names each link
HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" >/dev/null 2>&1
if [ "$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --uninstall --verbose 2>&1 | grep -c "^  removed $HERDR_APP_HOME/")" -gt 100 ]; then pass "uninstall: --verbose lists every link"; else fail "uninstall: --verbose lists every link"; fi
# a link that can't be removed is said, never counted as gone
fresh
HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" >/dev/null 2>&1
chmod 500 "$HERDR_APP_HOME/glyphs"
OUT="$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --uninstall 2>&1)"; RC=$?
chmod 700 "$HERDR_APP_HOME/glyphs"
if [ $RC -eq 0 ] && echo "$OUT" | grep -q "^! couldn't remove $HERDR_APP_HOME/glyphs/" && [ -n "$(links_in)" ]; then pass "uninstall: a link it couldn't remove is named"; else fail "uninstall: a link it couldn't remove is named"; echo "$OUT"; fi
# with no config of the kit's, and nothing installed at all
fresh
OUT="$(HERDR_KIT_PRIVATE=/nonexistent "$REPO/install.sh" --uninstall 2>&1)"; RC=$?
if [ $RC -eq 0 ] && [ "$(echo "$OUT" | grep -v "^no backups")" = "✓ Nothing left to remove" ]; then pass "uninstall: nothing installed says so"; else fail "uninstall: nothing installed says so"; echo "$OUT"; fi
# an overlay's links are its own: its --uninstall runs first, a core file it links back goes with the rest,
# and what it leaves is counted, not removed
fresh
OV="$(tmpd)"
mkdir -p "$OV/mods/ov-mod" "$OV/herdr/themes"
echo '{}' > "$OV/mods/ov-mod/mod.json"; echo '{}' > "$OV/herdr/themes/$T"
cat > "$OV/install.sh" <<EOF
#!/usr/bin/env bash
case "\$1" in
  install) ln -sfn "$OV/mods/ov-mod" "$HERDR_APP_HOME/mods/ov-mod"; ln -sf "$OV/herdr/themes/$T" "$HERDR_APP_HOME/themes/$T" ;;
  --uninstall) ln -sf "$REPO/herdr/themes/$T" "$HERDR_APP_HOME/themes/$T" ;;
esac
EOF
HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --no-hooks >/dev/null 2>&1
OUT="$(HERDR_KIT_PRIVATE="$OV/install.sh" "$REPO/install.sh" --uninstall 2>&1)"
if [ -z "$(links_in)" ] && [ "$(readlink "$HERDR_APP_HOME/mods/ov-mod")" = "$OV/mods/ov-mod" ] \
  && echo "$OUT" | grep -qxF "! 1 link into the overlay at $OV stays: it is the overlay's own to remove"; then
  pass "uninstall: an overlay's own link stays and is counted"
else
  fail "uninstall: an overlay's own link stays and is counted"; echo "$OUT"
fi

echo
if [ $FAILS -eq 0 ]; then echo "all passed"; exit 0; else echo "$FAILS failed"; exit 1; fi
