#!/bin/sh
# A stand-in for herdr-app, for tests/launch-tab.test.js. STUB_MODE picks how
# tab.new answers; STUB_DIR keeps the calls and how many times ls has run.
OLD='{"id":"tbOLD","name":"Lane","terminals":[{"terminal":"t1"}]}'
OTHER='{"id":"sp2","name":"other","tabs":[{"id":"tbX","name":"Lane","terminals":[{"terminal":"t7"}]}]}'
case "$1 $2" in
  "do tab.new")
    printf '%s' "$3" > "$STUB_DIR/do.json"
    case "$STUB_MODE" in
      ok|wakes) printf '{\n  "space": "sp1",\n  "tab": "tbNEW",\n  "terminal": "t9"\n}\n'; exit 0 ;;
      refuse) echo '{"error":"no space sp1"}'; exit 1 ;;
      busylate) echo '{"error":"the window did not answer"}'; exit 1 ;;
      slow) exec sleep 60 ;;
    esac
    echo "herdr-app: the window hung up" >&2; exit 2 ;;
  "do tab.close")
    printf '%s' "$3" > "$STUB_DIR/close.json"; echo '{}'; exit 0 ;;
  "ls ")
    n=$(( $(cat "$STUB_DIR/ls-count" 2>/dev/null || echo 0) + 1 )); echo $n > "$STUB_DIR/ls-count"
    # A stalled window: ls gets no answer for the first two asks, or ever.
    if [ "$STUB_MODE" = deaf ] || { [ "$STUB_MODE" = wakes ] && [ $n -le 2 ]; }; then echo '{"error":"the window did not answer"}'; exit 1; fi
    tabs=$OLD
    # The new tab shows on the third ls, still without a terminal, and gets one on the fourth.
    if [ "$STUB_MODE" = late ] || [ "$STUB_MODE" = slow ] || [ "$STUB_MODE" = busylate ]; then
      [ $n -eq 3 ] && tabs="$tabs"',{"id":"tbNEW","name":"Lane","terminals":[]}'
      [ $n -ge 4 ] && tabs="$tabs"',{"id":"tbNEW","name":"Lane","terminals":[{"terminal":"t9"}]}'
    fi
    echo '{"spaces":[{"id":"sp1","name":"repo","tabs":['"$tabs"']},'"$OTHER"']}'; exit 0 ;;
esac
echo "stub: unexpected $*" >&2; exit 9
