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
NOW = int(time.time() * 1000)


def do(cmd, args):
    r = subprocess.run(["herdr-app", "do", cmd, json.dumps(args)], capture_output=True, text=True)
    return json.loads(r.stdout or "{}")


def name(terminal, title, **extra):
    rec = {"name": title, "hint": None, "session_id": "demo-" + terminal, "at": NOW, "ask": None,
           "tool": None, "card": None, "runs": [], "asks": [], "note_turn": False, "ask_turn": False,
           "menu": None, "perm": None, "ask_text": None, "said": None}
    rec.update(extra)
    with open(os.path.join(NAMES, terminal + ".json"), "w") as f:
        json.dump(rec, f)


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


args = sys.argv[1:]
unknown = [a for a in args if a != "--dry-run"]
if unknown:
    sys.exit("stage.py: unknown argument " + unknown[0] + " (use --dry-run)")
if "--dry-run" in args:
    print(json.dumps([{"space": space, "agents": [{"state": st, "title": t, "lines": l, "extra": x, "ctx": c, "model": m}
                                                  for st, t, l, x, c, m in agents]}
                      for space, agents in numbered(PLAN)]))
    sys.exit(0)
if not os.environ.get("HERDR_APP_HOME"):
    sys.exit("stage.py: set HERDR_APP_HOME (and HOME) to a test window's, not your own")
NAMES = os.path.join(os.environ["HOME"], ".config/herdr-kit/names")
os.makedirs(NAMES, exist_ok=True)

KIT = os.path.join(os.environ["HOME"], ".config/herdr-kit")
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

# herdr-signals takes a names file only when it is newer than the tab's own
# name as first seen, so write the names once every tab exists, and again a
# little later for a window that has only just started.
time.sleep(3)
NOW = int(time.time() * 1000)
for sub in ("ctx", "model"):
    os.makedirs(os.path.join(KIT, sub), exist_ok=True)
for t, title, extra, ctx, model in made:
    name(t, title, **extra)
    with open(os.path.join(KIT, "ctx", t), "w") as f:
        f.write(str(ctx))
    with open(os.path.join(KIT, "model", t), "w") as f:
        json.dump({"app": "claude-code", "session": "demo-" + t, "id": model["id"], "name": model["name"],
                   "provider": "anthropic", "at": NOW}, f)

time.sleep(8)
NOW = int(time.time() * 1000)
for t, title, extra, ctx, model in made:
    name(t, title, **extra)
