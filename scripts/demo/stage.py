#!/usr/bin/env python3
"""Stage the README screenshot demo in a running Herdr window: four spaces of
pretend Claudes (waiting, working, done, idle) with names, a permission ask
and a decision card, all in /tmp so no personal path shows.

Run it against an isolated test window, never your own Herdr:
  HOME=<test home> HERDR_APP_HOME=<test app home> python3 scripts/demo/stage.py
It writes the names herdr-signals reads to $HOME/.config/herdr-kit/names/.
--preview stages the gallery picture instead (scripts/demo/preview.py): six
Claudes in weather-app, one in each state and two needing you, so the grid
shows six full tiles. --dry-run prints the chosen plan as JSON and calls nothing.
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

PREVIEW_PLAN = [
    ("weather-app", [
        ("blocked", "radar overlay", ["● Radar frames now fade", "  between tiles.", "",
                                      "  Bash(npm test -- radar)", "",
                                      "  Allow this command?", "  ❯ 1. Yes", "    2. Yes, always", "    3. No"],
         {"perm": {"tool": "Bash", "detail": "npm test -- radar"}}),
        ("working", "hourly chart", ["● Adding a 48-hour window", "  with a now marker.", "",
                                     "  src/charts/hourly.ts", "  - const HOURS = 24;", "  + const HOURS = 48;",
                                     "  + markNow(scale);", "",
                                     "  ✻ Drawing… (34s)"], {}),
        ("blocked", "severe alerts", ["● Two alert feeds cover", "  this region.", "",
                                      "  Which feed should", "  alerts read?", "",
                                      "  ❯ 1. Official", "    2. Regional", "    3. Both, newest wins"],
         {"card": "decide", "ask_text": "Which feed should alerts read?"}),
        ("done", "tile cache", ["● Map tiles are cached", "  for 10 minutes.", "",
                                "  Tests: 58 passed", "  Lint: clean", "",
                                "  Ready for review:", "  PR #87"], {}),
        ("working", "unit toggle", ["● One units() helper for", "  every reading.", "",
                                    "  Bash(npm test -- units)", "  ✓ °F to °C",
                                    "  ✓ wind keeps its unit", "  ✓ rain to 0.1", "  … 14 more", "",
                                    "  ✻ Testing… (12s)"], {}),
        ("idle", "settings sync", ["● Settings sync through", "  the account now, with a", "  local fallback.", "",
                                   "  Tests: 23 passed", "", "> "], {}),
    ]),
    ("garden-log", [
        ("done", "photo resize", ["● Photos over 4 MB are resized to 2048 px on upload.", "  Tests: 41 passed", "",
                                  "  Ready for review: PR #212"], {}),
    ]),
    ("notes-cli", [
        ("working", "sync conflicts", ["● Two edits to the same note now merge line by line.", "",
                                       "  ✻ Running the merge fixtures… (1m 12s)"], {}),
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


# Other agents than Claude, by title, for the gallery picture's mix of
# providers: the app each reports to Herdr and the model its chip shows.
OTHER_APPS = {
    "hourly chart": ("codex", "gpt-5.5", "GPT-5.5"),
    "unit toggle": ("antigravity", "gemini-3-pro", "Gemini 3 Pro"),
    "sync conflicts": ("codex", "gpt-5.5", "GPT-5.5"),
}


def meta(i, title, plan):
    """The app, context left and model of the i-th agent; others than Claude only in the preview plan."""
    other = OTHER_APPS.get(title) if plan is PREVIEW_PLAN else None
    if other:
        app, mid, mname = other
        return app, CTX[i % len(CTX)], {"id": mid, "name": mname}
    mid, mname = MODELS[i % len(MODELS)]
    return "claude-code", CTX[i % len(CTX)], {"id": mid, "name": mname}


def numbered(plan):
    i = 0
    for space, agents in plan:
        rows = []
        for state, title, lines, extra in agents:
            app, ctx, model = meta(i, title, plan)
            rows.append((state, title, lines, extra, app, ctx, model))
            i += 1
        yield space, rows


args = sys.argv[1:]
unknown = [a for a in args if a not in ("--preview", "--dry-run")]
if unknown:
    sys.exit("stage.py: unknown argument " + unknown[0] + " (use --preview, --dry-run)")
CHOSEN = PREVIEW_PLAN if "--preview" in args else PLAN
if "--dry-run" in args:
    print(json.dumps([{"space": space, "agents": [{"state": st, "title": t, "lines": l, "extra": x, "app": ap, "ctx": c, "model": m}
                                                  for st, t, l, x, ap, c, m in agents]}
                      for space, agents in numbered(CHOSEN)]))
    sys.exit(0)
if not os.environ.get("HERDR_APP_HOME"):
    sys.exit("stage.py: set HERDR_APP_HOME (and HOME) to a test window's, not your own")
NAMES = os.path.join(os.environ["HOME"], ".config/herdr-kit/names")
os.makedirs(NAMES, exist_ok=True)

KIT = os.path.join(os.environ["HOME"], ".config/herdr-kit")
made = []
for space, agents in numbered(CHOSEN):
    sp = None
    for state, title, lines, extra, app, ctx, model in agents:
        argv = ["/usr/bin/env", "DEMO_APP=" + app, AGENT, state, title] + lines
        r = do("space.new", {"name": space, "folder": "/tmp", "argv": argv}) if sp is None \
            else do("tab.new", {"space": sp, "folder": "/tmp", "argv": argv})
        sp = sp or r.get("space")
        t = r.get("terminal")
        print(space, title, t or r.get("error"))
        if t:
            made.append((t, title, extra, app, ctx, model))

# herdr-signals takes a names file only when it is newer than the tab's own
# name as first seen, so write the names once every tab exists, and again a
# little later for a window that has only just started.
time.sleep(3)
NOW = int(time.time() * 1000)
for sub in ("ctx", "model"):
    os.makedirs(os.path.join(KIT, sub), exist_ok=True)
for t, title, extra, app, ctx, model in made:
    name(t, title, **extra)
    with open(os.path.join(KIT, "ctx", t), "w") as f:
        f.write(str(ctx))
    with open(os.path.join(KIT, "model", t), "w") as f:
        json.dump({"app": app, "session": "demo-" + t, "id": model["id"], "name": model["name"],
                   "provider": {"codex": "openai", "antigravity": "google"}.get(app, "anthropic"), "at": NOW}, f)

time.sleep(8)
NOW = int(time.time() * 1000)
for t, title, extra, app, ctx, model in made:
    name(t, title, **extra)
