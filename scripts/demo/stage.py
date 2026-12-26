#!/usr/bin/env python3
"""Stage the README screenshot demo in a running Herdr window: four spaces of
pretend Claudes (waiting, working, done, idle) with names, a permission ask
and a decision card, all in /tmp so no personal path shows.

Run it against an isolated test window, never your own Herdr:
  HOME=<test home> HERDR_APP_HOME=<test app home> python3 scripts/demo/stage.py
It writes the names herdr-signals reads to $HOME/.config/herdr-kit/names/.
--dry-run prints the plan as JSON and calls nothing.
"""
import json, os, subprocess, sys, time

AGENT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "agent.sh")


def do(cmd, args):
    r = subprocess.run(["herdr-app", "do", cmd, json.dumps(args)], capture_output=True, text=True)
    return json.loads(r.stdout or "{}")


def put(kit, sub, name, text):
    os.makedirs(os.path.join(kit, sub), exist_ok=True)
    with open(os.path.join(kit, sub, name), "w") as f:
        f.write(text)


def write_names(kit, made):
    """The names file of every pretend Claude, stamped now."""
    now = int(time.time() * 1000)
    for t, title, extra, _ctx, _model in made:
        put(kit, "names", t + ".json", json.dumps({
            "name": title, "hint": None, "session_id": "demo-" + t, "at": now, "ask": None, "tool": None, "card": None,
            "runs": [], "asks": [], "note_turn": False, "ask_turn": False, "menu": None, "perm": None, "ask_text": None,
            "said": None, **extra}))


def write_meters(kit, made):
    """Each one's context left and model."""
    now = int(time.time() * 1000)
    for t, _title, _extra, ctx, model in made:
        put(kit, "ctx", t, str(ctx))
        put(kit, "model", t, json.dumps({"app": "claude-code", "session": "demo-" + t, "id": model["id"],
                                         "name": model["name"], "provider": "anthropic", "at": now}))


PLAN = [
    ("weather-app", [
        ("blocked", "radar overlay", ["● Running the tile tests before I touch the overlay.", "", "  Bash(npm test -- radar)", "",
                                      "  Allow this command?", "  ❯ 1. Yes", "    2. Yes, and don't ask again", "    3. No"],
         {"perm": {"tool": "Bash", "detail": "npm test -- radar"}}),
        ("working", "hourly chart", ["● Reading src/charts/hourly.ts", "● Adding a 48-hour window with a now marker", "",
                                     "  ✻ Drawing… (34s)"], {}),
    ]),
    ("garden-log", [
        ("done", "photo resize", ["● Photos over 4 MB are resized to 2048 px on upload.", "  Tests: 41 passed", "",
                                  "  Ready for review: PR #212"], {}),
    ]),
    ("notes-cli", [
        ("working", "sync conflicts", ["● Two edits to the same note now merge line by line.", "",
                                       "  ✻ Running the merge fixtures… (1m 12s)"], {}),
        ("blocked", "release notes", ["● Which version should this release be?", "", "  ❯ 1. 0.9.0 (new sync)",
                                      "    2. 0.8.3 (fixes only)"],
         {"card": "decide", "ask_text": "Which version should this release be?"}),
    ]),
    ("recipes", [
        ("idle", "import from URL", ["● Imports now read schema.org Recipe data, with a fallback to the page text.", "", "> "], {}),
    ]),
]

# Each Claude's context left (percent) and model, by its place in the plan, so
# the rail's meters and model chips read as they would for real Claudes.
CTX = [62, 38, 81, 17, 54, 90, 45, 73, 29]
MODELS = [("claude-opus-5-5", "Opus 5.5"), ("claude-sonnet-5-5", "Sonnet 5.5"), ("claude-opus-5-5", "Opus 5.5"),
          ("claude-haiku-5-5", "Haiku 5.5"), ("claude-sonnet-5-5", "Sonnet 5.5"), ("claude-opus-5-5", "Opus 5.5")]


def meta(i):
    """The context left and model of the i-th Claude."""
    mid, mname = MODELS[i % len(MODELS)]
    return CTX[i % len(CTX)], {"id": mid, "name": mname}


def numbered(plan):
    i = 0
    for space, agents in plan:
        rows = []
        for state, title, lines, extra in agents:
            ctx, model = meta(i)
            rows.append((state, title, lines, extra, ctx, model))
            i += 1
        yield space, rows


def make_tabs(do):
    """Opens every space and tab of the plan; [(terminal, title, extra, ctx, model)] for those that opened."""
    made = []
    for space, agents in numbered(PLAN):
        sp = None
        for state, title, lines, extra, ctx, model in agents:
            argv = [AGENT, state, title] + lines
            r = do("space.new", {"name": space, "folder": "/tmp", "argv": argv}) if sp is None \
                else do("tab.new", {"space": sp, "folder": "/tmp", "argv": argv})
            sp = sp or r.get("space")
            t = r.get("terminal")
            print(space, title, t or r.get("error"))
            if t:
                made.append((t, title, extra, ctx, model))
    return made


def stage(kit, do=do, sleep=time.sleep):
    """herdr-signals takes a names file only when it is newer than the tab's own
    name as first seen, so the names are written once every tab exists, and again
    a little later for a window that has only just started."""
    made = make_tabs(do)
    sleep(3)
    write_names(kit, made)
    write_meters(kit, made)
    sleep(8)
    write_names(kit, made)


def main(args):
    unknown = [a for a in args if a != "--dry-run"]
    if unknown:
        sys.exit("stage.py: unknown argument " + unknown[0] + " (use --dry-run)")
    if "--dry-run" in args:
        print(json.dumps([{"space": space, "agents": [{"state": st, "title": t, "lines": l, "extra": x, "ctx": c, "model": m}
                                                      for st, t, l, x, c, m in agents]}
                          for space, agents in numbered(PLAN)]))
        return
    if not os.environ.get("HERDR_APP_HOME"):
        sys.exit("stage.py: set HERDR_APP_HOME (and HOME) to a test window's, not your own")
    stage(os.path.join(os.environ["HOME"], ".config/herdr-kit"))


if __name__ == "__main__":
    main(sys.argv[1:])
