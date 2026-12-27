# What many links point at, read in one go, for install.sh and an overlay's script (docs/addons.md, Overlays), which source
# this. Install looks at every link in Herdr's home a few times over, and a readlink for each was most of its time.
# Bash 3.2 compatible (macOS default).

# links_to <path>...: LINK_TO[0], LINK_TO[1] and on are what each path links to, empty for one that isn't a link.
LINK_TO=()
links_to() {
  LINK_TO=()
  _paths=()
  _at=()
  _n=0
  _links=0
  for _p in "$@"; do
    LINK_TO[_n]=""
    if [ -L "$_p" ]; then
      _paths[_links]="$_p"
      _at[_links]=$_n
      _links=$((_links + 1))
    fi
    _n=$((_n + 1))
  done
  [ "$_links" -gt 0 ] || return 0
  _i=0
  while IFS= read -r _to; do
    [ "$_i" -ge "$_links" ] || LINK_TO[${_at[_i]}]="$_to"
    _i=$((_i + 1))
  done <<EOF
$(/usr/bin/stat -f %Y "${_paths[@]}" 2>/dev/null || true)
EOF
  [ "$_i" -ne "$_links" ] || return 0
  # Not a line a link (one went meanwhile, or a target has a line break in it): each on its own.
  _i=0
  while [ "$_i" -lt "$_links" ]; do
    LINK_TO[${_at[_i]}]="$(readlink "${_paths[_i]}" || true)"
    _i=$((_i + 1))
  done
}

# app_links_to <relative path>...: links_to for paths under Herdr's home (APP_HOME).
app_links_to() {
  _n=$#
  for _p in "$@"; do set -- "$@" "$APP_HOME/$_p"; done
  shift "$_n"
  links_to "$@"
}

# has_line <text> <line>: whether one of the text's lines is exactly that line (grep -qxF, without starting one).
has_line() {
  case "
$1
" in *"
$2
"*) return 0 ;; esac
  return 1
}
