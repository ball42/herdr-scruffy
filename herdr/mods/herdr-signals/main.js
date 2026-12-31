// herdr-signals: herdr-kit's brain. Each poll it resolves every Claude's name,
// renames one-Claude tabs to match, publishes the view model the other kit
// mods draw (setShared("herdr-kit")), keeps one Discord card per stretch away
// from this Mac, mirrors counts to the Stream Deck, and draws the bottom strip
// with the focus/grid switch. Add-on mods (docs/addons.md) publish badges,
// rail rows and strip buttons through shared keys; this reads them each poll
// and draws nothing for them when they publish nothing. It also keeps a
// README tab first in every space whose repo has one (readme.js), so an
// emptied space shows its README.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  agents, appHome, checking, exec, focused, hc, home, keys, knownAgents, layout, layoutOptions, layouts, machines, nextCommand, closeOverlay, notify as post, openOverlay, panes, props, readTextFile, run, setAgentOrder, setBadge, settings, setShared, shared, spaces, terminals, theme, watchFolder, writeTextFile,
} from "herdr";
import { deckApprove } from "./approve.js";
import { deckAsks, deckUsage, dockCount, fitDeck, readyNext, summary } from "./policy.js";
import { normalizeLimits, paceAdd, parseLimits, usageView } from "./usage.js";
import { initialCardState, cardStep, buildCard, buildBackCard, mergeWaited, stoppedAsk } from "./card.js";
import { cardHold, renewDue, STILL_POLLS, watchClaim } from "./away-claim.js";
import { pollerOwner, pollerStep } from "./poller.js";
import { markStep } from "./polling.js";
import { parseHidIdleSeconds } from "./idle.js";
import { initialNamesMemo, resolveNames } from "./names.js";
import { attentionStep, autoSpotlight, awayStep, awayToast, buildModel, lastWords, needStatus, readRunState, railOrder, urgentHit } from "./model.js";
import { DIGEST_MS, focusDigest, focusExpired, focusHolds, focusLabel, focusOn, focusToggle } from "./focus.js";
import { pruneSnooze, snoozeActive } from "./snooze.js";
import { prunePins } from "./pins.js";
import { favoritesText, readFavorites } from "./favorites.js";
import { withLook } from "./preview-look.js";
import { pruneSettle, settleToggle, settledNow } from "./settle.js";
import { HOOKS_NOTES, hooksFolder, hooksInstalled, hooksMissing, isClaude, isLocal, trackSeen } from "./hooks-note.js";
import { blockedLabel, codexContextItem, countLabels, digestLine, focusButton, shareButton, spokenButton, stripCounts, usageItem } from "./strip.js";
import { applyReads, backgroundHomes, changedFiles, dismissedForHooks, homeBackground, inTurns, parseStamps, pruneCtxArgs, stampDiff } from "./folder.js";
import { STRAIN_SH, STRAIN_TIMEOUT_MS, parseVitals, strainDue, strainLimits, strainReasons, strainShown, strainStep } from "./strain.js";
import { REMOTE_HOLD_MS, REMOTE_LIST, REMOTE_POLLS, REMOTE_TIMEOUT_MS, parseRemoteListing, parseWhole, percent, prefixKeys, record, remoteDismissed, remoteMachines, splitAddress, wholeArgs } from "./remote.js";
import { WHY_EVERY_MS, downList, downStep, holdRows, markAway, parseMachines, readDown, withReasons } from "./machines-down.js";
import { NO_LOG_SPLIT, NO_SPLIT, launchFailed, launchProblem, launchesOf, logProblem, logToast, lostResults, lostToast, nextAsk, sayToast, shownRuns } from "./launch.js";
import { claimTab, nameStep, newPanes } from "./pane-names.js";
import { countKeys, sheetKey, viewKey, viewTip } from "./view-key.js";
import { ClickGuard } from "./click-guard.js";
import { SAVE_STOPPED, failedStamps, stopRuns, stoppedArgs } from "./stopped.js";
import { LAYOUT_NOTE, layoutChanged, recoveredAppend, windowLate } from "./layout.js";
import { APPLY_PROBLEM, LOOK_KEYS, applyOutcome, validLook } from "./dress.js";
import { liveClicks, readClicks } from "./clicks.js";
import { heldSizes, readSizes, replaySizes, seedAside, sizesRecord, sizesText } from "./sizes.js";
import { readAppearance, setAppearance, setLayoutOption } from "./appearance.js";
import { RAIL_BUTTON, layoutChoices, railShown } from "./options.js";
import { OTHER_KEYS, configChanged, configNote, readKeyList, reloadConfig, unknownKeys, unknownProblem, validArrowMode, valueProblem } from "./config.js";
import { alertProblems, alertTheme, resolveAlerts } from "./alerts.js";
import { barTheme, tintOf } from "./bars.js";
import { hereTones } from "./colour.js";
import { cycleScene, KIT_LAYOUT, SCENES, activeScenes, defaultScene, isGridTree, sceneList, sceneOfTheme, sceneOfTree, setActiveScenes, sceneFor } from "./scenes.js";
import { loadSceneFile, themeNameOk } from "./extra-scenes.js";
import { ALERT_SEP, JUMP_DIALOG, JUMP_PAST_DIALOG, KEYS_DIALOG, RESTART_DIALOG, SCENES_DIALOG, UPDATE_DIALOG, buttonTexts, identOf, leftPx, leftTexts, meterCandidates, metersPx, metersTight, sceneLook, sceneTip, signalsWidth, spareRoom, stripPlan, METRICS, METER_TEXT } from "./strip-fit.js";
import { AGY_TIMEOUT_MS, agyCandidates, agyDue, agyLimits, agyView, isAntigravity, parseAgyUsage } from "./antigravity.js";
import { NO_KIT_PROBLEM, SWITCH_PROBLEM, afterStep, findNode, readFocus, leftSceneProblem, noSceneProblem, parseWant, pickFollow, pinFor, pinOf, readTree, recordTheme, stepPlan, switchStep, toggleWant, wantStep } from "./view.js";
import { README_MOD, README_TAB, pickReadme, readmeMoves, readmeNeeds } from "./readme.js";
import { gridAddresses, gridLanding, gridLeave, landPick, landStep, gridSignature, gridSpec, isLight, spotKey, spotNext, stripHeight } from "./grid.js";
import { PR_FIELDS, findGh, ghCandidates, parsePr, parsePrBatch, prMark, prQuery, prRef, repoOf } from "./prs.js";
import { badgeStep } from "./badge.js";
import { QUIT_READ_LINES, STARTING_MS, bareShell, codexQuit, dropResume, looked, resumeCommand, resumeRows, resumeStep } from "./resume.js";
import { EXIT_COMMAND, PROMPT_READ_LINES, canOffer, dropSleep, promptDraft, readPromptTap, readSleeping, sleepRefusal, sleepStart, sleepStep, wakeCommand, wakeRows } from "./sleep.js";
import { cacheMinutes, coldIn, isCold } from "./cold.js";
import { planProgress, subagentCount } from "./rollup.js";
import { codexTelemetry, footerCodex, indexRecords, modelChip, recordFor } from "./models.js";
import { choose, readRotate, rotateDue, rotateHeld, rotateMinutes, withConfig } from "./rotate.js";
import { permFiles, permStep, promptsWait } from "./perms.js";
import { ORDER_NOTE_MS, RAIL_ORDERS, chooseRailOrder, openCard, orderPress, railList, readRailOrder, validRailOrder, withRailConfig } from "./rail-order.js";
import { ADDON_KEYS, cardName, deckBadge, markStopped, pressCommand, readAddon, readGrouped, readRunOpen, readStopped, withBadges, withGroups, withGuestButtons } from "./addons.js";
import { checkNotes, parseCheck, parseSource, updateButton, updateChip, updateDue } from "./update.js";

const DEFAULTS = {
  discord_webhook: "",
  alert_colors: {},
  alert_arrow: "scroll-switch",
  rail_order: "spaces", // the rail's order: "spaces" (Herdr's) or "active" (Active first); the rail's buttons override it (rail-order.js)
  done_min_seconds: 180,
  away_seconds: 120,
  grace_seconds: 60,
  poll_ms: 2000,
  deck_port: 47651,
  gh: "", // unset: GH_PATHS, Apple silicon's Homebrew then Intel's
  auto_spotlight: false,
  away_toast: true,
  favicons: true, // kit-spaces draws a repo's own favicon as its space's avatar (kit.favicons)
  space_icons: "", // a JSON file mapping repo folders to icon files, ahead of their own (kit.spaceIcons)
  activity_command: [], // kit-spaces' 24-hour line: argv printing a day's turns as JSON (kit.activity); empty is off
  past_sessions_command: [], // the jump picker's past sessions: argv printing recent ones as JSON (kit-jump/past.js); empty is off
  past_search_command: [], // the same for a full search, with {query}
  past_page_command: [], // opens the saved page of the session {id}, for one that can't be resumed
  // The extras are opt-in: each is a switch, off until the config turns it on.
  deck: false,
  readme_tabs: false,
  usage_meter: false,
  dock_badge: false,
  run_cards: false,
  pr_status: false,
  run_log_pipe: "",
  run_popout: true, // the rail's button that opens a Claude's Run cards in another mod, while one offers to
  focus_max_minutes: 120,
  share_mode: false, // start with share mode (names hidden) on; it is always off after a restart otherwise
  rotate_minutes: 0, // a rotation interval of your own, beside the picker's presets (rotate.js); 0 is none
  update_check: true, // ask the checkout's git remote for a newer version, at start and every 3 hours (update.js)
  cache_cold_minutes: 5, // the prompt cache's lifetime when a session's transcript doesn't say; 0 turns the cold mark off
  resume_rows: false, // offer to start an agent that crashed or was killed again, in its own terminal (resume.js)
  sleep_wake: false, // a Sleep pill on a finished Claude Code's card, and a Wake row that brings it back in its own terminal (sleep.js)
  machine_strain: false, // a line under a strained machine's name in the spaces list (strain.js, kit.strain)
  strain_load_per_core: 4, // the 5-minute load average per core that counts as strained
  strain_swap_percent: 85, // swap in use, as a % of the memory, that counts as strained
  strain_disk_percent: 95, // the home volume's % used that counts as strained
  addons: [],
};
/** Whether share mode (kit.share) is on. */
const shareOn = () => shared("kit.share") === true;
/** Every notification goes through here, so kit-toast can show the kit's own words while sharing. */
const notify = (n) => sayToast(n, { shared, setShared, notify: post });
const README_TTL_MS = 60000;
const DECK_HEARTBEAT_MS = 30000;
const AUTO_SPOTLIGHT_IDLE_S = 5;

const NAMES_RELOAD_POLLS = 15; // safety net if a folder event is missed
const MODELS_RELOAD_POLLS = 3; // a /model switch shows within a few seconds
const READS_AT_ONCE = 8; // names files read side by side: Herdr starts a thread for each
const PLAN_REREAD_POLLS = 5; // a plan file is reread this often (and once when first named)
const PR_REFRESH_POLLS = 30; // ~60 s at the default poll; PR state moves slowly

/** Agents plus their tab's `named` flag (agents() doesn't carry it). */
// The appearance itself (light or dark mode), which a pinned theme pair hides from theme().
function realLight() {
  try {
    const dark = settings()?.dark;
    if (typeof dark === "boolean") return !dark;
  } catch { /* fall back */ }
  return isLight(theme().background);
}

function rawAgents() {
  const named = {};
  for (const sp of spaces()) for (const t of sp.tabs) named[t.id] = t.named;
  const pane = {};
  for (const p of panes()) pane[p.pane] = p;
  return agents().map((a) => ({
    address: a.address,
    status: a.status,
    since: a.since ?? null,
    focused: a.focused,
    tab: a.tab,
    tab_name: a.tab_name,
    tab_named: named[a.tab] ?? false,
    space: a.space,
    space_name: a.space_name,
    branch: pane[a.pane]?.branch ?? null,
    cwd: pane[a.pane]?.cwd ?? null,
    seq: a.seq,
    app: a.app ?? null,
    program: { key: a.program?.key ?? null, icon: a.program?.icon ?? null, tint: a.program?.tint === true },
    title: typeof a.title === "string" ? a.title : "",
  }));
}

const RETIRED_PROBLEM = "herdr-signals: this layout is retired; switch to scruffy";
const LEAVE_BUTTON = { id: "leave-retired", glyph: "→", label: "open scruffy", short: "→ scruffy", tip: "This layout is no longer kept up. Click to open scruffy.", say: "Open the scruffy layout" };
const RUNSTATE_PRUNE_MS = 3_600_000;
const CONFIG_RELOAD_MS = 10_000;
const LAND_CHECK_MS = 150;
const REACH_FOR_MS = 5_000; // how long cmd-shift-r waits for a hidden rail to be on screen
const SCENE_NOTE_MS = 8_000; // how long the strip says why a scene request changed nothing
// The copy that polls (standsDown, poller.js): {owner: its copyId, at}.
const POLLER_KEY = "kit.poller";
const POLL_MARK_LIMIT_MS = 10_000; // a mark still being written after this is given up on
const LAYOUT_READ_TIMEOUT_MS = 5000;
const LAYOUT_PASS_LIMIT_MS = 2 * LAYOUT_READ_TIMEOUT_MS;
const LAYOUT_READ_PROBLEM = "herdr-signals: layout read timed out; retrying";
const LAYOUT_CHECK_MS = 3_600_000; // Herdr updates are rare; an hour late is fine
const RUNSTATE_KEEP_MIN = 7 * 24 * 60;
const SAVE_STOPPED_MS = 10_000; // between tries to write down, on one machine, the runs that were stopped
// Herdr's codex.svg sits on a white tile; this copy (mods/herdr-signals/codex.svg) is the glyph alone, in its own gradient.
const CODEX_ICON = "mods/herdr-signals/codex.svg";
// How exec words a program that isn't there (or can't be started): the next place to look is worth trying.
const NOT_STARTED = /ENOENT|no such file|not found|not installed|cannot find|can't start|failed to (spawn|start)/i;
const PROGRAMS_RETRY_MS = 3_600_000; // the program table is asked again this often while an icon is missing
const CARD_RETRY_MS = 30_000; // a Discord card that couldn't be sent is tried again this long after
const CARD_BACK_TRIES = 10; // how often shrinking a card is tried before it is left as it was
const CARD_BUSY_MS = 60_000; // a Discord request that never answers is given up on
const UPDATE_TICK_MS = 5_000; // how often checkUpdate reads the install record, which clears the button after an update, and looks whether a check is due
const UPDATE_TIMEOUT_MS = 60_000; // exec's limit on one check: it fetches
const UPDATE_LIMIT_MS = UPDATE_TIMEOUT_MS + 10_000; // past this a check that never settled is given up on
const HC_TIMEOUT_MS = 10_000;
// hc send waits while someone has half a line typed. Past this it is stopped, so it can't type later into whatever they started.
const RESUME_SEND_MS = 5_000;
const RESUME_PRESS_MS = 10_000; // a press found later than this (the kit was reloading) is nobody's any more
const RESTART_KEY = "kit.restartWant"; // the dialog that asked for a restart, {at, overlay}; null once it is called off
const REOPEN_TIMEOUT_MS = 5_000; // the reopen helper answers in well under a second: past this Herdr restarts without it
const RESTART_HOLD_MS = 30_000; // a press this soon after one is the same restart (reopen.sh gives a Herdr that long to quit)
const restartNote = (what, mod) => `↻ ${what}: restart Herdr to load ${mod}`; // on the strip, a button for ask-restart
const UPDATE_CHECK_KEY = "kit.updateCheck"; // the check key's answer for kit-update: {asked, state, offline, problem}

// Offline, a rate limit or Discord's own trouble passes; any other refusal would only be refused again.
const passes = (status) => status === null || status === 429 || status >= 500;

export default class Signals extends View {
  init(_props, cx) {
    // The scene file the block's props name (the overlay's extra scenes), or "core" for none.
    // A layout block's props come from props(): Herdr hands init() none (tests/check-init.test.js).
    const blockProps = props();
    this.scenesProp = typeof blockProps?.scenes === "string" && blockProps.scenes !== "" ? blockProps.scenes : "core";
    // A copy started by an old second kit layout (its props name a layout other than KIT_LAYOUT) is retired:
    // it publishes and writes nothing, so it can't disown or undress the one layout.
    this.retired = typeof blockProps?.layout === "string" && blockProps.layout !== "" && blockProps.layout !== KIT_LAYOUT;
    this.retiredLayout = this.retired ? blockProps.layout : null;
    this.retiredAsked = false;
    this.clicks = new ClickGuard(() => Date.now());
    this.sceneSig = null; // the scene file's text and its themes', as last checked
    this.sceneProblems = []; // the scene file's own problems; the core scenes work without it
    this.sceneNote = null; // {text, at}: a scene request this layout lacks, shown briefly
    this.lastScene = null; // the scene key last published
    this.appearanceProblem = null; // settings.json is bad (appearance.js)
    this.appearanceUnsaved = false; // a picker choice wasn't saved: stays until another choice, or the setting changes
    this.appearanceReads = 0; // reads of settings.json begun: only the newest may publish
    this.appearanceBusy = false;
    this.rotatePath = `${home()}/.config/herdr-kit/rotate.json`;
    this.rotate = null; // rotate.js's state, once rotate.json is read
    this.rotateMin = 0; // config rotate_minutes, null while it is bad
    this.rotateProblem = null;
    this.rotateScene = null; // the last scene published, to see it change
    this.rotateWriting = null;
    this.favoritesPath = `${home()}/.config/herdr-kit/scene-favorites.json`;
    this.favoritesSaved = null; // scene-favorites.json's list as text, once it is read
    this.favoritesWriting = false;
    this.railOrderPath = `${home()}/.config/herdr-kit/rail-order.json`;
    this.railOrder = null; // rail-order.js's state, once rail-order.json is read
    this.railOrderCfg = "spaces"; // config rail_order, checked
    this.railHeld = null; // rail-order.js's hold on the open card's row
    this.panes = null; // Settings, Look, Panes, as last seen
    this.railCard = null; // the open card's address, as last seen
    this.reachAt = null; // when cmd-shift-r was pressed with the rail hidden, while it waits for it
    this.keyOrder = null; // what setAgentOrder last got, as JSON
    this.permState = {}; // perms.js's memory of which permission prompt was on screen
    this.railOrderProblem = null;
    this.railOrderWriting = null;
    // Add-on data published before this start is a past session's (addons.js readAddon).
    this.started = Date.now();
    // Add-ons watch this, and send again what they sent before it (docs/addons.md, Freshness).
    if (!checking()) setShared(ADDON_KEYS.since, this.started);
    // Module state outlives a copy: the extras this copy loaded from the scene file (null until it loads), set on every entry (useScenes).
    this.sceneSet = null;
    this.scenesFrom = null; // what kit.scenes was last built from (publishConfigKeys)
    this.useScenes();
    // The scene picker (kit-scenes) can't import SCENES, so it reads them from here (again on each config change).
    // The core scenes are listed at once; the file's come on its first good read.
    if (this.owns()) setShared("kit.scenes", withLook(sceneList()));
    this.cfg = null;
    this.configProblem = this.alertProblem = this.arrowProblem = null;
    this.configGood = false; // config.json was read whole at least once, so there are last settings to keep
    this.lookProblems = [];
    this.unknown = []; // config.json's keys nothing reads (checkKeys)
    this.missed = []; // the ones the last look found in no list
    this.keysUnsure = false; // a key is still unaccounted for: look again at the next reread
    this.badge = undefined; // the Dock badge text last set (badge.js); undefined until the first poll sets or clears it
    this.problem = null;
    this.state = initialCardState();
    this.copyId = `${Date.now()}-${Math.random()}`; // this copy's name on the away card's claim, and on kit.poller
    // One copy polls. An install that reloaded the mods was seen to leave the old copy's
    // timers running beside the new copy's, so two copies renamed tabs, posted to the deck and to Discord. The
    // newest owning copy claims kit.poller; every timer and loop of a copy whose claim was taken does nothing
    // (standsDown), and a copy left alone takes the poll back when the holder closes, or stops renewing its claim
    // (poller.js: close() is best effort).
    this.stoodDown = false;
    this.pollerSeen = null; // sightings of an unrenewed claim (poller.js)
    this.pollMark = null; // {from, at}: this copy's stretch of polling, as last marked (polling.js)
    this.pollMarkDir = `${home()}/.config/herdr-kit/polling`;
    this.pollMarkBusy = null; // when the write under way began
    if (this.owns() && !checking()) {
      setShared(POLLER_KEY, { owner: this.copyId, at: Date.now() });
      console.log(`herdr-signals: copy ${this.copyId} polls`);
    }
    this.cardDue = false; // the card changed since it was last sent
    this.cardBusy = null; // {at}: a Discord request is in flight
    this.cardPoll = 0; // the newest poll that has stepped the card
    this.claimSeen = null; // how long a claim has gone unrenewed (watchClaim)
    this.cardRetryAt = 0;
    this.cardBack = null; // {messageId, body, tries, at}: a card still to be shrunk after the user's return
    this.namesMemo = initialNamesMemo();
    this.files = {};
    this.seenAt = {}; // address -> when this copy first saw that Claude (hooks-note.js)
    this.hooks = null; // "off" or "waiting" while the hooks look missing (hooks-note.js HOOKS_NOTES)
    this.hooksAwayPath = `${home()}/.config/herdr-kit/hooks-away.json`; // there once the card was put away
    this.hooksAwaySaved = false;
    // Shared state outlives a restart: what a past session found out about the hooks isn't known yet in this one.
    if (this.owns() && !checking()) setShared("kit.hooks", null);
    this.namesLoaded = false; // the names folder has been read once
    this.layoutNote = null; // LAYOUT_NOTE while kit.json is older than Herdr's main.json
    this.namesStamps = {}; // names file -> "mtime size" at its last read (folder.js)
    this.attention = {};
    this.lastModel = "";
    this.gridSig = null;
    // The one kit layout (view.js): apply() is its only writer, one pass at a time.
    this.applyPass = null;
    this.lookedAt = null; // when the poll or a request last ran (noteLook)
    this.again = false; // a request came in while a pass ran: run one more
    this.clicksAside = { focus: {}, grid: {} }; // each shape's clicks the other shape lacks, and its rail
    this.focusTree = null; // ~/.config/herdr-kit/layout-focus-scruffy.json, the undressed focus shape
    this.sizesPath = `${home()}/.config/herdr-kit/sizes.json`; // each view's sizes (sizes.js), for reloads and make-layout
    this.sizes = { focus: {}, grid: {} };
    this.sizesSaved = null; // the text last written (or read), so an unchanged record isn't rewritten
    this.sizesNext = null; // a record waiting while one write runs
    this.sizesWriting = false;
    this.sizesPending = []; // view writes made before sizes.json loaded, replayed over it (sizes.js replaySizes)
    this.sizesLoaded = false;
    this.focusSource = undefined; // layout-source.json's text when focusTree was read
    this.mainNode = null; // Herdr's main.json `main` node: the fallback focus `main`
    this.focusFallback = false; // focus was rebuilt without its focus file
    this.polls = 0;
    this.prs = {};
    this.prSig = "";
    this.prBusy = false;
    this.repos = {}; // folder -> {owner, name} from its origin, or null (prs.js repoOf)
    this.namesDir = `${home()}/.config/herdr-kit/names`;
    this.ctxDir = `${home()}/.config/herdr-kit/ctx`; // written by the Claude status line
    this.ctx = {};
    this.modelDir = `${home()}/.config/herdr-kit/model`; // written by the Claude status line
    this.models = {};
    this.plans = {}; // plan path -> planProgress() of its last read, or null
    this.limitsPath = `${home()}/.cache/herdr-chat/claude-limits.json`; // written by the Claude status line
    this.pace = null; // the 5h window's readings (usage.js paceAdd)
    this.usage = null; // usageView for the strip and the deck
    this.usageSig = "";
    // The Antigravity weekly meter: agy's latest reading, and the poll's own state (antigravity.js).
    this.agy = { reading: null, failed: false, busy: false, last: 0, was: false, present: false, path: null };
    // The machines out of reach (machines-down.js), kept over a reload by kit.machinesDown, and each one's last rows.
    this.down = readDown(shared("kit.machinesDown"));
    this.keptRows = {};
    this.whyAt = -Infinity;
    this.whyBusy = false;
    // Each machine's strain (strain.js): "" for this one, else the machine's name -> {busy, last, token, state}.
    this.strain = {};
    this.programs = {}; // Herdr's program table by key (knownAgents), for the footer's icons
    this.programsAt = 0;
    this.restartAt = null; // when a restart began
    this.restartOverlay = null; // the dialog that asks for one
    // The update button (update.js): install's record, what the latest check found and which record it answered for.
    this.updatePath = `${home()}/.config/herdr-kit/update-source`;
    this.updates = { found: null, source: null, record: null, blank: false, last: null, run: null, failed: false, forced: null };
    this.updateDrawn = undefined; // the update button's label at the last render (poll)
    this.addonDrawn = undefined; // the add-on buttons at the last render (poll)
    this.runDir = `${home()}/.config/herdr-kit/runstate`;
    // kit.runsDismissed mirrored for the card hook, which can't read the shared store.
    this.dismissedPath = `${home()}/.config/herdr-kit/runs-dismissed.json`;
    this.dismissedSaved = null;
    this.resuming = {}; // address -> when its ↻ Resume or ☾ Wake was pressed (resume.js, sleep.js)
    this.sleepPath = `${home()}/.config/herdr-kit/sleeping.json`; // kit.sleep, kept for a Herdr restart (sleep.js)
    this.sleepSaved = null; // sleeping.json's text as last read or written
    this.sleepWriting = null;
    this.bgHomes = {}; // address -> the background session's names key it shows (folder.js backgroundHomes)
    this.dismissedWriting = false;
    this.runstate = {};
    this.runstateAt = 0; // when the read behind it began
    this.runsGone = {}; // the runs whose terminal is gone (stopped.js stopRuns)
    this.stopsSaved = {}; // when each machine was last asked to write that down
    this.lostSeen = null; // the undelivered results already known (launch.js lostResults), null before the first poll
    this.lost = []; // the messages the lost-result toast's click copies
    this.lostCopied = false; // whether a click has copied them
    // Claudes on other machines: machine -> {names, files, runs, states, ctx, models, dismissed, busy} (remote.js).
    this.remote = {};
    this.pinsMissing = {}; // address -> first poll its pinned Claude was gone (pins.js)
    this.settleMissing = {}; // the same for a settled Claude (settle.js)
    this.autoHandled = {};
    this.readmeCache = {}; // folder -> {at, busy, value: README path | null}
    this.readmePending = {}; // space id -> when a README tab was asked for
    this.readmeMoved = {}; // README tab id -> when it was moved first
    this.awayTrack = null;
    this.lastDeck = { body: "", at: 0 };
    this.failing = { discord: false, deck: false };
    // First, before anything is read: Herdr (0.1.21) never delivers a command to a loop begun
    // after those reads, and every key and `herdr-app do` command went nowhere.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (this.standsDown()) continue;
        try {
          this.command(c, cx);
        } catch (e) {
          console.log(`herdr-signals: command ${c} failed (${e})`);
        }
        cx.notify();
      }
    });
    cx.spawn(async (cx) => {
      await this.loadConfig();
      await this.loadAppearance();
      this.loadPrograms(cx);
      cx.spawn((cx) => this.checkUpdate(cx));
      this.every(cx, UPDATE_TICK_MS, (cx) => cx.spawn((cx) => this.checkUpdate(cx)));
      // Shared state outlives a restart, so share mode is set afresh: off unless config share_mode says on.
      if (this.owns()) setShared("kit.share", this.cfg?.share_mode === true);
      // Shared state also outlives a restart for these two, which only mean something while it runs:
      // a stale key-sheet flag would make the first cmd-. close nothing, and a stale landing would refocus.
      if (this.owns() && !checking()) { setShared("kit.keysOpen", null); setShared("kit.land", null); setShared("kit.strain", null); setShared("kit.scenesOpen", null); setShared("kit.railOpen", null); setShared("kit.railReach", null);
        // A picker choice left waiting when Herdr quit is stale too: only a click made now may change a setting.
        setShared("kit.appearanceWant", null); setShared("kit.rotateWant", null); setShared("kit.railOrderWant", null); setShared("kit.railOrderNote", null); setShared("kit.resumeWant", null); setShared("kit.sleepWant", null); }
      await this.loadRotate();
      await this.loadFavorites();
      await this.loadHooksAway();
      await this.loadRailOrder();
      await this.loadSleep();
      cx.notify();
      await this.checkLayout();
      await this.loadSizes();
      await exec("mkdir", ["-p", this.namesDir]).catch(() => null);
      await this.reloadNames();
      await this.reloadModels();
      await this.reloadCtx(); // or the cards have no context meter until the poll reads it, 30 s on
      if (this.cfg.run_cards) {
        await exec("mkdir", ["-p", this.runDir]).catch(() => null);
        if (!this.retired) await this.pruneRunState();
        await this.reloadRunState();
      }
      this.every(cx, this.cfg.poll_ms, (cx) => this.poll(cx));
      // A rail click's keyboard landing (kit.land) shouldn't wait a whole poll: check it often, cheaply.
      // Nor should a choice in the scene picker's Appearance and Rotate rows.
      this.every(cx, LAND_CHECK_MS, (cx) => {
        // Its own try: a landing that throws must not take the picker's rows with it.
        try { if (shared("kit.land")) this.landKeyboard(Date.now()); } catch (e) { console.log(`herdr-signals: landing failed (${e})`); }
        if (this.reachAt) this.handRail(Date.now());
        // Panes picked in Settings, Look: laid now, not at the next poll.
        const { panes } = layoutChoices(this.chosen());
        if (panes !== this.panes) { if (this.panes !== null) this.kick(cx); this.panes = panes; }
        if (shared("kit.rotateWant")) { this.chooseRotate(); cx.notify(); }
        if (shared("kit.railOrderWant")) this.chooseRailOrder();
        else this.dropOrderNote();
        if (this.dropSceneNote()) cx.notify();
        if (shared("kit.hooksAway") && !this.hooksAwaySaved) { this.saveHooksAway(); cx.notify(); }
        // A card opened or closed on the rail holds its row, or lets it go.
        if (openCard(shared("kit.railOpen")) !== this.railCard) { this.railCard = openCard(shared("kit.railOpen")); this.placeRail(); }
        // A rail put away takes its open card with it, so nothing waits on that card any more.
        if (shared("kit.railOpen") && this.owns() && shared("kit.view") !== "grid" && !railShown(layout(), this.chosen())) setShared("kit.railOpen", null);
        if (shared("kit.resumeWant")) this.resumePress(cx);
        if (shared("kit.sleepWant")) this.sleepPress(cx);
        if (shared("kit.appearanceWant")) cx.spawn(async (cx) => { await this.applyAppearance(); cx.notify(); });
      });
      this.every(cx, RUNSTATE_PRUNE_MS, (cx) => cx.spawn(async () => {
        if (this.retired) return;
        await this.pruneRunState();
        await this.pruneCtx();
        await this.pruneModels();
      }));
      // Config edits (alert_colors among them) apply without a restart.
      this.every(cx, CONFIG_RELOAD_MS, (cx) => cx.spawn(async (cx) => { if (await this.loadConfig()) { this.kick(cx); cx.notify(); } }));
      // So does a change made in Herdr's own Settings.
      this.every(cx, CONFIG_RELOAD_MS, (cx) => cx.spawn(async (cx) => { if (await this.loadAppearance()) cx.notify(); }));
      this.every(cx, LAYOUT_CHECK_MS, (cx) => cx.spawn(async (cx) => { await this.checkLayout(); cx.notify(); }));
      if (this.cfg.run_cards) {
        cx.spawn(async (cx) => {
          for (;;) {
            await watchFolder(this.runDir);
            if (this.standsDown()) continue;
            await this.reloadRunState();
          }
        });
      }
      cx.spawn(async (cx) => {
        for (;;) {
          const paths = await watchFolder(this.namesDir);
          if (this.standsDown()) continue;
          await this.reloadNames(changedFiles(paths, this.namesDir));
        }
      });
    });
  }

  // runstate/<terminal>-<run id>.json, written by the ▶ Run script (kit look.js runArgv).
  async reloadRunState() {
    if (!this.cfg.run_cards) return;
    const states = {};
    const began = Date.now();
    try {
      const r = await exec("ls", ["-1", this.runDir]);
      for (const f of r.stdout.split("\n")) {
        const m = f.match(/^([A-Za-z0-9_-]+-[a-z0-9]{1,16})\.json$/);
        if (!m) continue;
        try {
          const st = readRunState(JSON.parse((await readTextFile(`${this.runDir}/${f}`)) ?? "null"));
          if (st) states[m[1]] = st;
        } catch {
          // half-written or junk: skip until the next write
        }
      }
    } catch {
      return;
    }
    this.runstate = states;
    this.runstateAt = began;
  }

  // A Claude on another machine writes names/, runstate/, ctx/ and model/ there. One
  // sh per machine lists the first two and prints the others (remote.js REMOTE_LIST); the
  // names and runstate files whose stamp moved are read there. The same sh takes the cards
  // dismissed here when they changed, for that machine's card hook, until it says they are
  // saved. A machine that can't be reached keeps its last
  // good copy; one with no Claude left is dropped. Never two listings at once per machine.
  async reloadRemote(raw) {
    const want = remoteMachines(raw);
    // A run still open there outlives its agent: keep reading until its result is in.
    const open = new Set(panes().map((p) => p.terminal));
    for (const [m, st] of Object.entries(this.remote)) {
      if (Object.values(st.states).some((s) => s.terminal && open.has(s.terminal))) st.openAt = Date.now();
      if (!want.includes(m) && Date.now() - (st.openAt ?? -Infinity) < REMOTE_HOLD_MS) want.push(m);
    }
    for (const m of Object.keys(this.remote)) if (!want.includes(m)) delete this.remote[m];
    let down = new Set();
    try { down = new Set(machines().filter((x) => x.name && x.layout === "unavailable").map((x) => x.name)); } catch { /* older Herdr */ }
    await Promise.all(want.filter((m) => !down.has(m)).map(async (m) => {
      const st = this.remote[m] ??= { names: {}, files: {}, runs: {}, states: {}, ctx: {}, models: {}, dismissed: null, busy: false };
      if (st.busy) return;
      st.busy = true;
      const began = Date.now();
      try {
        const hidden = remoteDismissed(dismissedForHooks(shared("kit.runsDismissed"), this.bgHomes), m);
        const r = await exec("sh", ["-c", REMOTE_LIST, ...(hidden === st.dismissed ? [] : ["sh", hidden])], { on: m, timeout: REMOTE_TIMEOUT_MS });
        const list = r.code === 0 ? parseRemoteListing(r.stdout) : null;
        if (!list) return; // a listing that failed would read as "every file gone"
        if (list.saved) st.dismissed = hidden;
        st.ctx = list.ctx;
        st.models = list.model;
        const read = async (dir, f) => {
          try {
            const text = await readTextFile(`${dir}/${f}`, { on: m });
            return [f, text === null ? null : JSON.parse(text)];
          } catch {
            return [f, undefined]; // half-written, junk or unreachable: keep the last good copy
          }
        };
        const nd = stampDiff(st.names, list.names.stamps);
        const nr = await Promise.all(nd.read.map((f) => read(list.names.dir, f)));
        st.files = applyReads(st.files, [...nd.gone.map((f) => [f, null]), ...nr]);
        st.names = failedStamps(list.names.stamps, nr);
        if (this.cfg.run_cards) {
          const rd = stampDiff(st.runs, list.runstate.stamps);
          const rr = await Promise.all(rd.read.map((f) => read(list.runstate.dir, f)));
          const states = { ...st.states };
          for (const f of rd.gone) delete states[f.replace(/\.json$/, "")];
          for (const [f, d] of rr) {
            const k = f.match(/^([A-Za-z0-9_-]+-[a-z0-9]{1,16})\.json$/)?.[1];
            if (!k || d === undefined) continue;
            const s = d === null ? null : readRunState(d);
            // The run's own terminal is on that machine too.
            if (s) states[k] = { ...s, terminal: s.terminal ? `${m}/${s.terminal}` : null };
            else delete states[k];
          }
          st.states = states;
          st.runs = failedStamps(list.runstate.stamps, rr);
          st.unread = new Set(rr.filter(([, d]) => d === undefined).map(([f]) => `${m}/${f.replace(/\.json$/, "")}`)); // these are older than this listing
          st.statesAt = began;
        }
      } catch (e) {
        console.log(`herdr-signals: ${m}'s names can't be read (${e})`);
      } finally {
        st.busy = false;
      }
    }));
  }

  /** Every run's state, with the ones whose terminal was closed as stopped (stopped.js). */
  runStates() {
    const all = { ...this.runstate, ...this.remoteAll("states") };
    const look = { terminals: null, panes: [], machines: [], readAt: (m, key) => (m === null ? this.runstateAt : this.remote[m]?.unread?.has(key) ? 0 : this.remote[m]?.statesAt ?? 0) };
    try { Object.assign(look, { terminals: terminals(), panes: panes(), machines: machines() }); } catch { /* no list to go by: nothing new is called stopped */ }
    const r = stopRuns(all, this.runsGone, look, Date.now()); // not the poll's start: a state read since then may be older than this list
    this.runsGone = r.seen;
    this.saveStopped(all, r.states);
    return r.states;
  }

  // The stopped runs in their own files, on the machine that has them (stopped.js SAVE_STOPPED), so the
  // agent's hook doesn't call one running. Once written, a run reads back as stopped and isn't
  // in the list again; until then each machine is asked every SAVE_STOPPED_MS at most.
  saveStopped(states, out) {
    if (!this.cfg.run_cards) return;
    for (const [m, args] of stoppedArgs(states, out)) {
      if (Date.now() - (this.stopsSaved[m] ?? 0) < SAVE_STOPPED_MS) continue;
      this.stopsSaved[m] = Date.now();
      exec("sh", ["-c", SAVE_STOPPED, "sh", ...args], { ...(m === null ? {} : { on: m }), timeout: REMOTE_TIMEOUT_MS })
        .catch((e) => console.log(`herdr-signals: stopped runs not saved: ${e}`));
    }
  }

  /**
   * The agents' rows, with those of a machine Herdr can't reach as they last were (machines-down.js holdRows).
   * Which those are is published as kit.machinesDown, for kit-spaces, and asked about while there are any.
   */
  heldRows(cx, raw) {
    const now = Date.now();
    let list;
    try { list = machines(); } catch { return raw; } // older Herdr
    this.down = downStep(this.down, list, now);
    if (Object.keys(this.down).length && !this.whyBusy && (now - this.whyAt >= WHY_EVERY_MS || Object.values(this.down).some((d) => !d.asked))) {
      this.whyBusy = true;
      this.whyAt = now;
      cx.spawn(async () => {
        let said = {};
        try {
          const r = await hc(["machine", "ls", "--json"]);
          if (r.code === 0) said = parseMachines(r.stdout);
        } catch { /* the layout's word stands */ }
        this.whyBusy = false;
        this.down = withReasons(this.down, said);
      });
    }
    const want = downList(this.down, now);
    if (JSON.stringify(want) !== JSON.stringify(shared("kit.machinesDown") ?? null)) setShared("kit.machinesDown", want);
    const held = holdRows(raw, this.keptRows, list, this.down, now);
    this.keptRows = held.kept;
    return held.rows;
  }

  // Whether a machine is strained (strain.js): this one, and each other machine with an agent on it, one
  // short sh each every 30 s, never two at once per machine. A failed, odd or stuck reading is not known.
  // What shows is published as kit.strain, [{machine (null: this one), text}], for kit-spaces to draw.
  async readStrain(raw) {
    if (!this.cfg.machine_strain) { this.strain = {}; this.publishStrain(); return; }
    const now = Date.now();
    const want = ["", ...remoteMachines(raw)];
    for (const m of Object.keys(this.strain)) if (!want.includes(m)) delete this.strain[m];
    let down = new Set();
    try { down = new Set(machines().filter((x) => x.name && x.layout === "unavailable").map((x) => x.name)); } catch { /* older Herdr */ }
    const lim = strainLimits(this.cfg);
    await Promise.all(want.map(async (m) => {
      const st = this.strain[m] ??= { busy: false, last: 0, token: 0, state: null };
      if (!strainDue(st, now)) return;
      if (st.busy) st.state = strainStep(st.state, null); // the last one never answered
      const token = ++st.token;
      st.busy = true;
      st.last = now;
      let reasons = null;
      try {
        if (!down.has(m)) {
          const r = await exec("sh", ["-c", STRAIN_SH], m ? { on: m, timeout: STRAIN_TIMEOUT_MS } : { timeout: STRAIN_TIMEOUT_MS });
          reasons = r.code === 0 ? strainReasons(parseVitals(r.stdout), lim) : null;
        }
      } catch { reasons = null; }
      if (token !== st.token) return; // given up on already
      st.busy = false;
      st.state = strainStep(st.state, reasons);
    }));
    this.publishStrain();
  }

  publishStrain() {
    const list = Object.entries(this.strain).map(([m, st]) => ({ machine: m || null, text: strainShown(st.state) })).filter((x) => x.text);
    const want = list.length ? list : null;
    if (JSON.stringify(want) !== JSON.stringify(shared("kit.strain") ?? null)) setShared("kit.strain", want);
  }

  /** Every machine's `part` (names "files", run "states", "ctx" or "models"), keyed by remote address. */
  remoteAll(part) {
    return Object.assign({}, ...Object.entries(this.remote).map(([m, st]) => prefixKeys(m, st[part])));
  }

  // A run's result shows while its card is listed, so keep it as long as the
  // names file that lists the card (a week). It was 6 h: on 2026-11-09 a merge
  // card that ran at 11:38 showed ▶ Run again by 20:00, as if it never ran.
  async pruneRunState() {
    if (!this.cfg.run_cards) return;
    await exec("find", [this.runDir, "-name", "*.json", "-mmin", `+${RUNSTATE_KEEP_MIN}`, "-delete"]).catch(() => null);
  }

  // One scene picker at a time: a second press replaces the first.
  openScenes() {
    this.useScenes();
    this.loadAppearance().catch(() => null); // the row should open on Herdr's setting as it is now
    if (this.scenesOverlay) {
      try { closeOverlay(this.scenesOverlay); } catch { /* already closed */ }
      this.scenesOverlay = null;
    }
    const msg = restartNote("scene picker", "kit-scenes");
    try {
      this.scenesOverlay = openOverlay({ mod: "kit-scenes", kind: "dialog", width: SCENES_DIALOG.width, height: SCENES_DIALOG.height });
      if (this.problem === msg) this.problem = null;
    } catch (e) {
      console.log(`herdr-signals: scene picker failed to open (${e})`);
      this.problem = msg;
    }
  }

  // The jump-to-an-agent picker (kit-jump): one at a time, like the scene picker. It gets the past-sessions commands when the config sets them.
  openJump() {
    if (this.jumpOverlay) {
      try { closeOverlay(this.jumpOverlay); } catch { /* already closed */ }
      this.jumpOverlay = null;
    }
    const msg = restartNote("jump", "kit-jump");
    // As the config has them: kit-jump checks them (past.js pastCommands). A mod can't import another's file.
    const { past_sessions_command, past_search_command, past_page_command } = this.cfg ?? {};
    const past = Array.isArray(past_sessions_command) && past_sessions_command.length > 0 ? { past_sessions_command, past_search_command, past_page_command } : null;
    const { width, height } = past ? JUMP_PAST_DIALOG : JUMP_DIALOG;
    try {
      this.jumpOverlay = openOverlay({ mod: "kit-jump", kind: "dialog", width, height, ...(past ? { props: { past } } : {}) });
      if (this.problem === msg) this.problem = null;
    } catch (e) {
      console.log(`herdr-signals: jump picker failed to open (${e})`);
      this.problem = msg;
    }
  }

  // The key sheet (kit-keys, cmd-.): a second press closes it. kit-keys keeps shared "kit.keysOpen" while it is up, so a sheet closed with esc doesn't swallow the next press.
  openKeys() {
    if (shared("kit.keysOpen")) {
      try { closeOverlay(this.keysOverlay ?? shared("kit.keysOpen")); } catch { /* already closed */ }
      this.keysOverlay = null;
      setShared("kit.keysOpen", null);
      return;
    }
    const msg = restartNote("keys", "kit-keys");
    try {
      this.keysOverlay = openOverlay({ mod: "kit-keys", kind: "dialog", width: KEYS_DIALOG.width, height: KEYS_DIALOG.height });
      if (this.problem === msg) this.problem = null;
    } catch (e) {
      console.log(`herdr-signals: key sheet failed to open (${e})`);
      this.problem = msg;
    }
  }

  /** What the latest check found, or null: no newer version, or config update_check is off. */
  updateFound() {
    return this.cfg?.update_check === false ? null : this.updates.found;
  }

  /** The update button's label, undefined for no button. */
  updateLabel() {
    return updateButton(this.updateFound())?.label;
  }

  // The check key (cmd-alt-u): a fresh check now, whatever is due and whether or not update_check is on,
  // and the dialog in every case. It says Checking… until checkUpdate publishes the answer to this ask in
  // kit.updateCheck ({asked, state, offline, problem}), then reads show.
  checkNow(cx) {
    if (!this.owns() || checking()) return;
    const asked = Date.now();
    this.updates.forced = asked;
    setShared(UPDATE_CHECK_KEY, { asked, state: "checking" });
    cx.spawn(async (cx) => {
      const source = parseSource(await readTextFile(this.updatePath).catch(() => null));
      this.openUpdate({ check: asked, source });
      await this.checkUpdate(cx);
      cx.notify();
    });
  }

  // The update dialog (kit-update), over either view: one at a time, like the scene picker. The button opens it only
  // with an update on offer; the check key always, with the record it just read (null: the dialog says why).
  openUpdate({ check = null, source = null } = {}) {
    if (check === null && !this.updateFound()) return;
    if (this.updateOverlay) {
      try { closeOverlay(this.updateOverlay); } catch { /* already closed */ }
      this.updateOverlay = null;
    }
    const msg = "update: run ./install.sh, then herdr-app do herdr-signals.restart"; // no button: the dialog it would open is the one missing
    const { root, script } = check === null ? this.updates.source : source ?? { root: null, script: null };
    try {
      this.updateOverlay = openOverlay({ mod: "kit-update", kind: "dialog", width: UPDATE_DIALOG.width, height: UPDATE_DIALOG.height, props: check === null ? { root, script } : { root, script, check } });
      if (this.problem === msg) this.problem = null;
    } catch (e) {
      console.log(`herdr-signals: update dialog failed to open (${e})`);
      this.problem = msg;
    }
  }

  /** The update dialog's jump over made-up versions, in the real dialog: it installs nothing. In the update dialog's place, so there is one. */
  rehearseUpdate() {
    if (checking()) return;
    if (this.updateOverlay) {
      try { closeOverlay(this.updateOverlay); } catch { /* already closed */ }
      this.updateOverlay = null;
    }
    try {
      this.updateOverlay = openOverlay({ mod: "kit-update", kind: "dialog", width: UPDATE_DIALOG.width, height: UPDATE_DIALOG.height, props: { rehearse: true } });
    } catch (e) {
      console.log(`herdr-signals: rehearsal failed to open (${e})`);
    }
  }

  /**
   * The kit's one way to restart Herdr. Herdr's own restart sometimes quits and isn't opened again, so scripts/reopen.sh
   * watches: it has to see which Herdr this is while it runs, so the quit waits for it. Without it Herdr restarts all
   * the same. A dialog that asked (kit.restartWant) is closed on the way out, and closing it before that calls it off.
   */
  restartHerdr(cx) {
    if (checking()) return;
    const now = Date.now();
    if (this.restartAt !== null && now - this.restartAt < RESTART_HOLD_MS) return;
    this.restartAt = now;
    const want = shared(RESTART_KEY) ?? null;
    cx.spawn(async () => {
      const source = parseSource(await readTextFile(this.updatePath).catch(() => null)) ?? this.updates.source;
      if (source?.script) await exec("env", [`HERDR_APP_HOME=${appHome()}`, "bash", source.script.replace(/[^/]*$/, "reopen.sh")], { timeout: REOPEN_TIMEOUT_MS }).catch(() => null);
      if (want && shared(RESTART_KEY)?.at !== want.at) { this.restartAt = null; return; }
      setShared(RESTART_KEY, null);
      if (want?.overlay) { try { closeOverlay(want.overlay); } catch { /* already closed */ } }
      run("app.restart");
    });
  }

  /** What a notice that wants a restart opens: the update dialog, asking first. One at a time. */
  askRestart() {
    if (checking()) return;
    if (this.restartOverlay) {
      try { closeOverlay(this.restartOverlay); } catch { /* already closed */ }
      this.restartOverlay = null;
    }
    try {
      this.restartOverlay = openOverlay({ mod: "kit-update", kind: "dialog", width: RESTART_DIALOG.width, height: RESTART_DIALOG.height, props: { ask: true } });
    } catch (e) {
      console.log(`herdr-signals: restart dialog failed to open (${e})`);
      notify({ title: "Restart Herdr from a terminal", body: "Run: herdr-app do herdr-signals.restart", level: "warning" });
    }
  }

  /** A problem on the strip: `el` with its words, a button when it asks for a restart. */
  problemNote(t, el, tip) {
    if (this.retired || !this.problem?.startsWith("↻ ")) return tip ? el.tooltip(tip) : el;
    return spokenButton(el, `${this.problem.slice(2)}. Restart Herdr, asking first`).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .tooltip([tip, "Click to restart Herdr. It asks first, and your agents keep running."].filter(Boolean).join("\n"))
      .on_click((_e, cx) => this.command("ask-restart", cx));
  }

  // Tells add-ons a button of theirs was pressed: they watch kit.addon.press.
  press(id) {
    if (!this.owns()) return;
    setShared(ADDON_KEYS.press, { id, at: Date.now() });
  }

  // What add-ons published, checked (addons.js). Only while the config lists
  // add-ons, and only what they stamped since this start: shared state
  // outlives a restart and a removed add-on, and terminal addresses are reused.
  addonData(only = null) {
    if (!Array.isArray(this.cfg?.addons) || !this.cfg.addons.length) return readAddon(null);
    const keys = only ? [only] : ["badges", "rows", "buttons"];
    return readAddon(Object.fromEntries(keys.map((k) => [k, shared(ADDON_KEYS[k])])), this.started);
  }

  // The strip's add-on buttons: a listed add-on's, then any other running mod's
  // (kit.addon.guestButtons), which needs no entry in `addons` and no block.
  stripButtons(now) {
    return withGuestButtons(this.addonData("buttons").buttons, shared(ADDON_KEYS.guestButtons), this.started, now);
  }

  // The Claudes an add-on shows as a group (kit.addon.grouped), under the same rules.
  groupedData() {
    if (!Array.isArray(this.cfg?.addons) || !this.cfg.addons.length) return {};
    return readGrouped(shared(ADDON_KEYS.grouped), this.started);
  }

  // The agents an add-on says stopped without finishing (kit.addon.stopped), under the same rules.
  stoppedData() {
    if (!Array.isArray(this.cfg?.addons) || !this.cfg.addons.length) return {};
    return readStopped(shared(ADDON_KEYS.stopped), this.started);
  }

  // Another mod's offer to open Run cards (kit.addon.runOpen). Any running mod may
  // make it: one in a window of its own has no block in the layout to list.
  runOpenData(now) {
    if (this.cfg?.run_popout === false) return null;
    return readRunOpen(shared(ADDON_KEYS.runOpen), this.started, now);
  }

  // Key commands from keys.json ("herdr-signals.<command>").
  command(c, cx = null) {
    if (!this.owns()) return;
    this.useScenes();
    // An add-on strip button or key (keys.json "herdr-signals.press-<id>"): Herdr
    // passes a mod command only as a string, so the id rides in the name.
    const press = pressCommand(c);
    if (press) { this.press(press); return; }
    if (c === "focus") { this.toggleFocus(Date.now()); return; }
    // The lost-result toast's click.
    if (c === "copy-run-result") { if (this.lost?.length) { cx?.write_to_clipboard(this.lost.join("\n")); this.lostCopied = true; } return; }
    if (c === "share") { this.toggleShare(); return; }
    // The view is a request apply() writes onto the kit layout; off it, a view request is dropped.
    if (c === "view-toggle") {
      const v = toggleWant(shared("kit.view") ?? null, shared("kit.viewWant") ?? null);
      if (v) { setShared("kit.viewWant", v); this.kick(cx); }
      return;
    }
    if (c === "view-focus" || c === "view-grid") { setShared("kit.viewWant", c.slice(5)); this.kick(cx); return; }
    if (c === "scenes") { this.openScenes(); return; }
    // Step from the request still waiting, so quick presses add up. Off the kit layout a scene request would switch to it.
    if (c === "scene-next" || c === "scene-prev") {
      if (shared("layout") !== KIT_LAYOUT) return;
      const from = parseWant(shared("kit.sceneWant") ?? null)?.scene ?? shared("kit.scene") ?? null;
      const to = from && cycleScene(shared("kit.scenes"), from, c === "scene-next" ? 1 : -1);
      if (to) { setShared("kit.sceneWant", `${to}:auto`); this.kick(cx); }
      return;
    }
    if (c === "jump") { this.openJump(); return; }
    if (c === "keys") { this.openKeys(); return; }
    if (c === "rail") { this.toggleRail(cx); return; }
    if (c === "reach") { this.reachRail(cx); return; }
    if (c === "update") { this.openUpdate(); return; }
    if (c === "check-update") { this.checkNow(cx); return; }
    if (c === "rehearse-update") { this.rehearseUpdate(); return; }
    if (c === "restart") { this.restartHerdr(cx); return; }
    if (c === "ask-restart") { this.askRestart(); return; }
    // Settle the focused Claude (settle.js); a second press puts it back.
    if (c === "settle") {
      const here = focused()?.terminal;
      const row = this.model?.agents.find((a) => a.address === here);
      if (row) setShared("kit.settle", settleToggle(shared("kit.settle"), row.address, row.status, Date.now()));
      return;
    }
    // Outside the grid the spotlight keys are the space keys they shadow, even before the first poll.
    const key = spotKey(c, shared("kit.view") ?? null);
    if (key?.run) { run(key.run); return; }
    const m = this.model;
    if (!m) return;
    const grid = shared("kit.view") === "grid";
    const all = !!shared("kit.gridAll");
    if (key) {
      const list = gridAddresses(m.agents, m.current_space, all);
      const to = spotNext(list, shared("kit.spotlight") ?? null, key.spot);
      if (to) { setShared("kit.spotlight", to); this.kick(cx); }
    } else if (c === "urgent") {
      const hit = urgentHit(m.agents);
      if (!hit) return;
      if (grid) { setShared("kit.spotlight", hit.address); this.kick(cx); } else run("agent.focus", { terminal: hit.address });
    } else if (c === "next-ask") {
      // Each press moves on: the first Claude with an open card that isn't focused.
      const to = deckAsks(m.agents, focused()?.terminal ?? null).next;
      if (!to) return;
      if (grid) { setShared("kit.spotlight", to); this.kick(cx); } else run("agent.focus", { terminal: to });
    } else if (c === "next-ready") {
      // The Claude after the focused one whose PR is approved with green checks.
      const to = readyNext(m.agents, focused()?.terminal ?? null).next;
      if (!to) return;
      if (grid) { setShared("kit.spotlight", to); this.kick(cx); } else run("agent.focus", { terminal: to });
    } else if (c === "grid-all") {
      // Bound in both views (layout:scruffy); outside the grid it does nothing.
      if (!grid) return;
      setShared("kit.gridAll", !all);
      this.gridSig = null;
      this.kick(cx);
    }
  }

  /** Goes to an agent: its spotlight in the grid, its terminal elsewhere. */
  goAgent(address, cx) {
    if (!address) return;
    if (shared("kit.view") === "grid") { setShared("kit.spotlight", address); this.kick(cx); } else run("agent.focus", { terminal: address });
  }

  /** What is chosen for Scruffy in Herdr's Settings, Look (options.js); nothing off the kit layout. */
  chosen() {
    return shared("layout") === KIT_LAYOUT ? layoutOptions() : {};
  }

  /** The rail's key and the strip's button: puts the rail away, or brings it back, however it was hidden. */
  toggleRail(cx) {
    if (shared("layout") !== KIT_LAYOUT || !cx) return;
    if (railShown(layout(), this.chosen())) { this.choose(cx, "rail", "hide"); return; }
    this.showRail(cx);
  }

  showRail(cx) {
    // While the choice holds the field Herdr refuses the command, and then that hidden click waits for the next press.
    this.unhideRail();
    this.choose(cx, "rail", "show");
  }

  /** Undoes a click of Herdr's own that hid the rail. */
  unhideRail() {
    if (!findNode(layout(), "rail")?.hidden) return;
    try { run("layout.show", { id: "rail" }); } catch (e) { console.log(`herdr-signals: rail not shown: ${e}`); }
  }

  /**
   * The rail's keyboard key. A rail on screen takes it itself. A hidden one hears no command, and one that has never
   * shown hasn't started: so it is brought back, and handRail asks it through shared state once it is on screen.
   */
  reachRail(cx) {
    if (shared("layout") !== KIT_LAYOUT || !cx) return;
    if (railShown(layout(), this.chosen())) { run("kit-rail.reach"); return; }
    this.reachAt = Date.now();
    this.showRail(cx);
  }

  /** While cmd-shift-r waits for the rail: asks it to take the keyboard once it is there, and gives up after a while. */
  handRail(now) {
    if (now - this.reachAt > REACH_FOR_MS || !this.owns()) { this.reachAt = null; return; }
    // The choice is off by now, so Herdr takes this where it refused it at the press.
    if (layoutChoices(this.chosen()).rail === "show") this.unhideRail();
    if (!railShown(layout(), this.chosen())) return;
    this.reachAt = null;
    setShared("kit.railReach", { at: now });
  }

  /** Saves one of Scruffy's choices where Herdr's Settings keeps it, so the two always agree. A failure is said on the strip. */
  choose(cx, key, value) {
    if (!this.owns() || checking()) return;
    cx.spawn(async (cx) => {
      const { failed, problem } = await this.editSettings((prev) => setLayoutOption(prev, KIT_LAYOUT, key, value));
      if (failed || problem) this.sceneNote = { text: problem ?? "herdr-signals: choice not saved", at: Date.now() };
      cx.notify();
    });
  }

  // Focus mode (focus.js): on is `kit.focus = {since}`; off shows one digest of what finished.
  toggleFocus(now) {
    if (focusOn(shared("kit.focus"))) this.endFocus(now);
    else setShared("kit.focus", focusToggle(null, now));
  }

  // Share mode: kit.share masks every kit mod's names at render (look.js maskModel); herdr-signals' own toasts follow it.
  toggleShare() {
    setShared("kit.share", !shareOn());
  }

  endFocus(now) {
    const f = shared("kit.focus");
    setShared("kit.focus", null);
    const d = focusDigest(f, this.model?.agents, now, shareOn());
    if (!d) return;
    notify({ title: "Focus ended", body: d.text, level: "info", action: { name: "agent.focus", args: { terminal: d.first } } });
    this.digest = { count: d.count, minutes: d.minutes, first: d.first, until: now + DIGEST_MS };
  }

  // The digest line's click: the first Claude that finished while you focused.
  goDigest(cx = null) {
    const to = this.digest?.first;
    this.digest = null;
    if (!to) return;
    if (shared("kit.view") === "grid") { setShared("kit.spotlight", to); this.kick(cx); } else run("agent.focus", { terminal: to });
  }

  // names/<terminal>.json, written by claude/name-hook.mjs. `only` is the
  // files a watch event named; without it, the files whose mtime or size moved
  // (folder.js), so a hook write no longer rereads every names file.
  async reloadNames(only = null) {
    let read = only;
    let stamps = null;
    if (!read) {
      try {
        const r = await exec("find", [this.namesDir, "-maxdepth", "1", "-name", "*.json", "-exec", "stat", "-f", "%Fm %z %N", "{}", "+"]);
        if (r.code !== 0) return; // a listing that failed would read as "every file gone"
        stamps = parseStamps(r.stdout);
      } catch {
        return;
      }
      const diff = stampDiff(this.namesStamps, stamps);
      read = diff.read;
      this.files = applyReads(this.files, diff.gone.map((f) => [f, null]));
    }
    const results = await inTurns(read, READS_AT_ONCE, async (f) => {
      try {
        const text = await readTextFile(`${this.namesDir}/${f}`);
        return [f, text === null ? null : JSON.parse(text)];
      } catch {
        return [f, undefined]; // half-written or junk: keep the last good copy
      }
    });
    this.files = applyReads(this.files, results);
    this.namesLoaded = true;
    if (stamps) this.namesStamps = stamps;
    else for (const f of read) delete this.namesStamps[f]; // the next safety net rereads it once
  }

  // sizes.json from the last run: seeds the clicks held aside, so a reload keeps the other view's sizes.
  async loadSizes() {
    const text = await readTextFile(this.sizesPath).catch(() => null);
    this.sizesSaved = text;
    this.clicksAside = seedAside(this.clicksAside, readSizes(text));
    // Writes that ran first are laid over what was on disk, then written once.
    const pending = this.sizesPending.splice(0);
    this.sizes = replaySizes(readSizes(text), pending);
    this.sizesLoaded = true;
    if (pending.length) await this.writeSizes();
  }

  // After a view is written: record its sizes (and the other view's held aside). One writer at a
  // time, only when the text changed; writeTextFile replaces only what it read. A failure is logged, never thrown.
  async saveSizes(tree, view) {
    if (!this.sizesLoaded) {
      // Before the load, a write would drop the other view's saved sizes: hold it for loadSizes.
      this.sizesPending.push({ view, tree: JSON.parse(JSON.stringify(tree)), aside: JSON.parse(JSON.stringify(this.clicksAside)) });
      return;
    }
    this.sizes = sizesRecord(this.sizes, view, tree, this.clicksAside);
    await this.writeSizes();
  }

  async writeSizes() {
    this.sizesNext = sizesText(this.sizes);
    if (this.sizesWriting) return;
    this.sizesWriting = true;
    try {
      while (this.sizesNext !== null) {
        const text = this.sizesNext;
        this.sizesNext = null;
        if (text === this.sizesSaved) continue;
        try {
          const prev = await readTextFile(this.sizesPath).catch(() => null);
          await writeTextFile(this.sizesPath, text, prev);
          this.sizesSaved = text;
        } catch (e) {
          console.log(`herdr-signals: sizes not saved: ${e}`);
        }
      }
    } finally {
      this.sizesWriting = false;
    }
  }

  // kit.runsDismissed as a file, for the card hook's open-runs note, with a background session's
  // cards under its own key too (folder.js dismissedForHooks): written only when it
  // changed, one write at a time. A failure is logged and retried on the next poll.
  async saveDismissed() {
    const text = JSON.stringify(dismissedForHooks(shared("kit.runsDismissed"), this.bgHomes)) + "\n";
    if (text === this.dismissedSaved || this.dismissedWriting) return;
    this.dismissedWriting = true;
    try {
      const prev = await readTextFile(this.dismissedPath).catch(() => null);
      await writeTextFile(this.dismissedPath, text, prev);
      this.dismissedSaved = text;
    } catch (e) {
      console.log(`herdr-signals: runs-dismissed.json not saved: ${e}`);
    } finally {
      this.dismissedWriting = false;
    }
  }

  /** The picker's starred scenes from the last run (favorites.js), published as kit.sceneFavorites. A file that can't be read is left as it is: stars then last until Herdr quits. */
  async loadFavorites() {
    const list = readFavorites(await readTextFile(this.favoritesPath).catch(() => undefined));
    if (!this.owns()) return;
    if (!list) { console.log("herdr-signals: scene-favorites.json can't be read: fix or delete it"); return; }
    this.favoritesSaved = favoritesText(list);
    if (favoritesText(shared("kit.sceneFavorites")) !== this.favoritesSaved) setShared("kit.sceneFavorites", list);
  }

  /** The starred scenes as a file: written only when they changed, one write at a time, tried again on the next poll. */
  async saveFavorites() {
    const text = favoritesText(shared("kit.sceneFavorites"));
    if (this.favoritesSaved === null || text === this.favoritesSaved || this.favoritesWriting || !this.owns() || checking()) return;
    this.favoritesWriting = true;
    try {
      const prev = await readTextFile(this.favoritesPath).catch(() => null);
      await writeTextFile(this.favoritesPath, text, prev);
      this.favoritesSaved = text;
    } catch (e) {
      console.log(`herdr-signals: scene-favorites.json not saved: ${e}`);
    } finally {
      this.favoritesWriting = false;
    }
  }

  /** Whether the missing-hooks card was put away, in this run or an earlier one: the file is there. Published as kit.hooksAway, which the card's Not now sets. */
  async loadHooksAway() {
    const text = await readTextFile(this.hooksAwayPath).catch(() => null);
    this.hooksAwaySaved = text !== null;
    if (this.owns() && Boolean(shared("kit.hooksAway")) !== this.hooksAwaySaved) setShared("kit.hooksAway", this.hooksAwaySaved);
  }

  /** Keeps Not now across restarts. A failure is logged once: the card is then back after a restart. */
  async saveHooksAway() {
    if (!this.owns() || checking()) return;
    this.hooksAwaySaved = true;
    await writeTextFile(this.hooksAwayPath, '{"away":true}\n', null).catch((e) => console.log(`herdr-signals: hooks-away.json not saved: ${e}`));
  }

  /** What the strip and the rail say of the hooks: `missing` is hooksMissing's, and Claude Code's settings tell hooks that were never added from ones no session has run yet. */
  async checkHooks(cx, missing) {
    const said = missing ? (hooksInstalled(await readTextFile(`${home()}/.claude/settings.json`).catch(() => null)) ? "waiting" : "off") : null;
    if (said !== this.hooks) { this.hooks = said; cx.notify(); }
    const source = said === "off" ? parseSource(await readTextFile(this.updatePath).catch(() => null)) : null; // read here: this.updates has it only with update_check on
    const card = said === "off" ? { folder: hooksFolder(source, home()) } : null;
    if (JSON.stringify(shared("kit.hooks") ?? null) !== JSON.stringify(card)) setShared("kit.hooks", card);
  }

  // The kit layout is built from Herdr's main.json by install.sh; say so when main.json moved on.
  // Also (re)reads the focus shape when layout-source.json changed (a reinstall), and
  // keeps main.json's `main` node for a focus rebuilt without it (view.js viewTree).
  async checkLayout() {
    const dir = `${home()}/.config/herdr-kit`;
    const main = `${appHome()}/layouts/main.json`;
    const [a, b] = await Promise.all([readTextFile(main).catch(() => null), readTextFile(`${dir}/layout-source.json`).catch(() => null)]);
    this.layoutNote = layoutChanged(a, b) ? LAYOUT_NOTE : null;
    this.mainNode = findNode(readTree(a), "main");
    if (b !== this.focusSource || !this.focusTree) {
      this.focusSource = b;
      this.focusTree = await readFocus(dir, readTextFile);
      if (this.focusTree) this.focusFallback = false;
    }
  }

  // The focus shape as install last wrote it: a rebuild (look.base, an add-on) changes it without Herdr's layout
  // changing. A file that is missing or caught half-written leaves the one read before.
  async rereadFocus() {
    const tree = await readFocus(`${home()}/.config/herdr-kit`, readTextFile);
    if (tree) { this.focusTree = tree; this.focusFallback = false; }
  }

  // ctx/<terminal>, or ctx/bg-<session> for a background session: context remaining, whole percent. Missing or junk: unknown.
  async reloadCtx() {
    const ctx = await this.readWhole(this.ctxDir, percent).catch(() => null);
    if (ctx) this.ctx = ctx; // null: no folder yet (no Claude has drawn a status line inside Herdr), or it couldn't be read
  }

  // Every file of ctx/ or model/ through one program (remote.js wholeArgs), never a readTextFile each: Herdr
  // starts a thread for each, and a week of closed terminals' files was some 500 at once.
  // null: no such folder. Throws when the program can't run.
  async readWhole(dir, parse) {
    const r = await exec("/usr/bin/grep", wholeArgs(dir));
    return r.code > 1 && !r.stdout ? null : parseWhole(dir, r.stdout, parse); // 2 with lines: a file went away as it was read
  }

  // ctx-tap writes a terminal's file only when its number changes, and nothing
  // else deletes it, so closed terminals' files pile up (44 on the first day).
  // A week untouched matches names/ and runstate/; a live Claude's next status
  // line redraw writes its file again.
  async pruneCtx() {
    await exec("find", pruneCtxArgs(this.ctxDir)).catch(() => null);
  }

  // model/<terminal>: {app, session, id, name, provider, at}. Junk or a missing folder: no record.
  async reloadModels() {
    try {
      this.models = (await this.readWhole(this.modelDir, record)) ?? {}; // no folder: no records, not stale ones
    } catch {
      // the program couldn't run: the last good records stand
    }
  }

  // Like ctx/: nothing else deletes a closed terminal's file.
  async pruneModels() {
    await exec("find", pruneCtxArgs(this.modelDir)).catch(() => null);
  }

  // Usage limits: a missing or malformed file means no meter, never an error.
  async reloadUsage(now) {
    if (!this.cfg.usage_meter) return;
    let limits = null;
    try { limits = parseLimits(await readTextFile(this.limitsPath)); } catch { limits = null; }
    if (limits?.five) this.pace = paceAdd(this.pace, limits.five, limits.at * 1000);
    else this.pace = null;
    this.usage = usageView(limits, this.pace, now);
  }

  /**
   * The scene file named by the block's props: read, checked (extra-scenes.js)
   * and added to the core scenes. A file that is missing, isn't JSON or has no
   * good scene leaves the core scenes working: its problems show on the strip
   * and the picker has no More scenes.
   */
  async loadScenes() {
    this.useScenes();
    if (this.retired || this.scenesProp === "core") return false;
    const text = await readTextFile(this.scenesProp).catch(() => null);
    let names = [];
    try {
      const raw = JSON.parse(text);
      names = [...new Set(Object.values(raw ?? {}).flatMap((e) => [e?.theme?.light, e?.theme?.dark]).filter(themeNameOk))];
    } catch { names = []; }
    const themes = {};
    await Promise.all(names.map(async (n) => { themes[n] = await readTextFile(`${appHome()}/themes/${n}.json`).catch(() => null); }));
    const sig = JSON.stringify([text, themes]);
    if (sig === this.sceneSig) { this.useScenes(); return false; }
    this.sceneSig = sig;
    const readTheme = (n) => { try { return JSON.parse(themes[n]); } catch { return null; } };
    const { scenes, problems } = loadSceneFile(text, readTheme);
    this.sceneProblems = problems;
    this.sceneSet = Object.keys(scenes).length === 0 ? null : scenes;
    this.useScenes();
    for (const p of problems) console.log(`herdr-signals: ${p}`);
    this.checkAlerts(); // a scene key in alert_colors may have come or gone with the set
    this.publishConfigKeys();
    return true;
  }

  /**
   * A retired copy whose layout is the one shown has nothing to offer, so it asks Herdr for scruffy once
   * (and again only if the window comes back to it), when scruffy exists. Its strip has a button for a switch Herdr
   * didn't hear (LEAVE_BUTTON).
   */
  leaveRetired() {
    this.badge = undefined;
    if (shared("layout") !== this.retiredLayout) { this.retiredAsked = false; return; }
    if (this.retiredAsked || !layouts().includes(KIT_LAYOUT)) return;
    this.retiredAsked = true;
    run("layout.switch", { name: KIT_LAYOUT });
  }

  /** cx.timer.every for init's timers: the tick does nothing while another copy polls (standsDown). */
  every(cx, ms, fn) {
    return cx.timer.every(ms, (cx) => { if (!this.standsDown()) fn(cx); });
  }

  /** Whether another copy holds kit.poller, so this one does no work. The holder renews its claim here; an unheld
   *  poller (its copy closed) is taken, and so is one left unrenewed (poller.js). A retired copy never claims it and
   *  never stands down: it only asks for scruffy. Logs each change. */
  standsDown() {
    if (this.retired || checking()) return false;
    const claim = shared(POLLER_KEY) ?? null;
    const step = pollerStep(claim, this.copyId, Date.now(), this.pollerSeen);
    this.pollerSeen = step.seen;
    if (step.claim) setShared(POLLER_KEY, step.claim);
    const down = step.down;
    const holder = pollerOwner(claim);
    if (down !== this.stoodDown) {
      this.stoodDown = down;
      this.pollMark = null; // a stretch of polling ended, or a new one begins
      this.scenesFrom = null; // the copy that polled meanwhile may have left another list
      console.log(down ? `herdr-signals: copy ${this.copyId} stands down; copy ${holder} polls` : `herdr-signals: copy ${this.copyId} polls again`);
    }
    return down;
  }

  /** Leaves this copy's mark that it polls, for ./install.sh --check to count (polling.js). A failure is logged and
   *  tried again when the next mark is due. */
  async markPolling(now) {
    // A write Herdr never answers mustn't stop the ones after it.
    if (checking() || (this.pollMarkBusy !== null && Math.abs(now - this.pollMarkBusy) < POLL_MARK_LIMIT_MS)) return;
    const mark = markStep(this.pollMark, now);
    if (!mark) return;
    this.pollMarkBusy = now;
    const begins = this.pollMark === null;
    this.pollMark = mark;
    try {
      if (begins) {
        await exec("mkdir", ["-p", this.pollMarkDir]);
        // Marks of copies long gone.
        await exec("find", [this.pollMarkDir, "-name", "*.json", "-mmin", "+60", "-delete"]).catch(() => null);
      }
      const path = `${this.pollMarkDir}/${this.copyId}.json`;
      const prev = await readTextFile(path).catch(() => null);
      await writeTextFile(path, JSON.stringify({ app: appHome(), ...mark }) + "\n", prev);
    } catch (e) {
      console.log(`herdr-signals: polling mark not saved: ${e}`);
    } finally {
      if (this.pollMarkBusy === now) this.pollMarkBusy = null;
    }
  }

  /** Herdr's last call when the block goes: a copy that held the poll lets it go, for a copy left behind to take. */
  async close() {
    if (pollerOwner(shared(POLLER_KEY)) === this.copyId) setShared(POLLER_KEY, null);
  }

  /** Whether this copy does the work now (scene and view keys, the poll, commands, toasts): every copy but a retired one. */
  owns() {
    return !this.retired;
  }

  /** The config-derived kit.* keys (scene list, run-log pipe, alert arrow, favicons, activity command), set when they differ; owner only. */
  publishConfigKeys() {
    if (!this.owns() || !this.cfg) return;
    this.useScenes();
    // Every apply pass comes here, so the scene list is built again only for another scene set, config or look
    // (each a new object when it is read), or when it is gone.
    const from = [this.sceneSet, this.cfg, this.look];
    if (!shared("kit.scenes") || !this.scenesFrom || from.some((v, i) => v !== this.scenesFrom[i])) {
      const list = withLook(sceneList(activeScenes(), this.cfg.alert_colors), this.look);
      if (JSON.stringify(shared("kit.scenes") ?? null) !== JSON.stringify(list)) setShared("kit.scenes", list);
      this.scenesFrom = from;
    }
    const pipe = typeof this.cfg.run_log_pipe === "string" ? this.cfg.run_log_pipe.trim() : "";
    if ((shared("kit.runLogPipe") ?? "") !== pipe) setShared("kit.runLogPipe", pipe);
    const mode = validArrowMode(this.cfg.alert_arrow).mode;
    if (shared("kit.alertArrow") !== mode) setShared("kit.alertArrow", mode);
    const icons = this.cfg.favicons !== false;
    if (shared("kit.favicons") !== icons) setShared("kit.favicons", icons);
    const map = typeof this.cfg.space_icons === "string" ? this.cfg.space_icons.trim() : "";
    if ((shared("kit.spaceIcons") ?? "") !== map) setShared("kit.spaceIcons", map);
    const cmd = this.cfg.activity_command;
    const activity = Array.isArray(cmd) && cmd.length > 0 && cmd.every((a) => typeof a === "string" && a !== "") ? cmd : [];
    if (JSON.stringify(shared("kit.activity") ?? []) !== JSON.stringify(activity)) setShared("kit.activity", activity);
  }

  /**
   * Make this copy's scene set the active one: the core scenes plus the extras
   * this copy loaded. Module state is shared by every copy and outlives them,
   * so each entry point (and each resume after an await) calls this before it
   * reads scenes. A retired copy never sets it, so it can't clobber the live one's.
   */
  useScenes() {
    if (!this.retired) setActiveScenes(this.sceneSet);
  }

  /** alert_colors: a bad value is skipped and named on the strip; a scene key of the scene file counts. */
  checkAlerts() {
    if (!this.cfg) return;
    this.useScenes();
    this.alertProblem = alertProblems(this.cfg.alert_colors)[0] ?? null;
  }

  /** The strip's problem for the scene file: its first problem and how many more, else none. */
  sceneProblem() {
    const [first, ...rest] = this.sceneProblems;
    const more = rest.length ? ` (+${rest.length} more)` : "";
    return first ? `herdr-signals: ${first}${more}` : null;
  }

  /** Reads config.json and applies it when its text changed; true when it did. */
  async loadConfig() {
    const scenesChanged = await this.loadScenes();
    const path = `${home()}/.config/herdr-kit/config.json`;
    const text = await readTextFile(path).catch(() => null);
    this.useScenes();
    // A key nothing knew is looked at again: an install links an add-on's list of keys after the strip has started.
    if (!configChanged(this.configText, text)) return (this.keysUnsure && await this.checkKeys()) || scenesChanged;
    this.configText = text;
    // A reread that can't parse keeps the last good config; a later good read clears its problem.
    const { cfg, problem } = reloadConfig(this.cfg, text, DEFAULTS, this.configGood);
    this.cfg = cfg;
    if (!problem && text !== null) this.configGood = true;
    this.configProblem = problem;
    // One check of config `look`: a bad value falls back to its default and says so on the strip.
    const v = validLook(this.cfg.look);
    this.look = v.look;
    this.lookProblems = v.problems;
    // alert_colors: a bad value is skipped and named on the strip; the picker previews the resolved colours.
    this.checkAlerts();
    // alert_arrow: what clicking the rail's arrow does (kit-rail/arrow.js).
    this.arrowProblem = validArrowMode(this.cfg.alert_arrow).problem;
    // rotate_minutes: an edit to it wins over the picker's earlier choice.
    const rot = rotateMinutes(this.cfg.rotate_minutes);
    this.rotateMin = rot.minutes;
    this.rotateProblem = rot.problem;
    if (this.rotate) this.setRotate(withConfig(this.rotate, rot.minutes, Date.now()));
    // rail_order: the rail's order; an edit to it wins over the rail button's earlier press.
    const ro = validRailOrder(this.cfg.rail_order);
    this.railOrderCfg = ro.order;
    this.railOrderProblem = ro.problem;
    if (this.railOrder) this.setRailOrder(withRailConfig(this.railOrder, ro.order));
    this.publishConfigKeys();
    await this.checkKeys();
    return true;
  }

  /** The keys the add-ons and an overlay read, from each mod's config-keys.json (docs/addons.md). Null when a list can't be read, so no key can be called unknown. */
  async addonKeys() {
    const r = await exec("find", ["-L", `${appHome()}/mods`, "-maxdepth", "2", "-name", "config-keys.json"]).catch(() => null);
    if (r?.code !== 0) return null;
    const lists = await Promise.all(r.stdout.split("\n").filter(Boolean).map((p) => readTextFile(p).then(readKeyList, () => null)));
    return lists.includes(null) ? null : lists.flat();
  }

  /**
   * Names config.json's keys that nothing reads (config.js unknownKeys); true when the names changed. The add-ons' lists
   * are read only for a key the core doesn't know, and such a key is named at the second look that misses it: an install
   * takes each mod's link away and puts it back while this mod reloads, so one look can find a list gone.
   */
  async checkKeys() {
    const was = JSON.stringify(this.unknown);
    const names = Object.keys(this.cfg);
    const core = [...Object.keys(DEFAULTS), ...OTHER_KEYS];
    let odd = unknownKeys(names, core);
    this.keysUnsure = odd.length > 0;
    if (odd.length) {
      const theirs = await this.addonKeys();
      odd = theirs === null ? [] : unknownKeys(names, [...core, ...theirs]);
      this.keysUnsure = theirs === null || odd.length > 0;
    }
    const before = this.missed;
    this.missed = odd.map((u) => u.key);
    odd = odd.filter((u) => before.includes(u.key));
    const look = this.cfg.look;
    const inLook = look && typeof look === "object" && !Array.isArray(look) ? unknownKeys(Object.keys(look), LOOK_KEYS) : [];
    this.unknown = [...odd, ...inLook.map((u) => ({ key: `look.${u.key}`, near: u.near && `look.${u.near}` }))];
    return JSON.stringify(this.unknown) !== was;
  }

  /** Everything wrong with config.json, the file itself first (config.js configNote). */
  configProblems() {
    if (this.configProblem) return [this.configProblem]; // a broken file: what was wrong inside it before can't be known now
    return [
      ...this.unknown.map(unknownProblem),
      ...this.lookProblems.map((p) => valueProblem(/look\.\w+/.exec(p)?.[0] ?? "look", p.replace(/^⚠ /, ""))),
      valueProblem("alert_colors", this.alertProblem), valueProblem("alert_arrow", this.arrowProblem),
      valueProblem("rail_order", this.railOrderProblem), valueProblem("rotate_minutes", this.rotateProblem),
    ];
  }

  /** Rotation's state from rotate.json, at start. Written back only when the config's interval changed it. */
  async loadRotate() {
    const text = await readTextFile(this.rotatePath).catch(() => null);
    const state = readRotate(text, this.rotateMin, Date.now());
    let was = null;
    try { was = JSON.parse(text); } catch { /* no choice made */ }
    this.setRotate(state, was ? was.choice !== state.choice || was.seen !== state.seen : state.choice !== "off");
  }

  /** Takes a new rotation state: publishes kit.rotate for the picker, and keeps it in rotate.json. */
  setRotate(state, save = state !== this.rotate) {
    if (!this.owns()) return;
    this.rotate = state;
    const pub = { choice: state.choice, minutes: state.seen };
    if (JSON.stringify(shared("kit.rotate") ?? null) !== JSON.stringify(pub)) setShared("kit.rotate", pub);
    if (save) this.saveRotate().catch(() => null);
  }

  /** One writer at a time; a state set while it writes goes next. A failure is logged: the choice still holds until a restart. */
  async saveRotate() {
    if (checking()) return;
    if (this.rotateWriting) { this.rotateWriting.again = true; return; }
    const job = { again: true };
    this.rotateWriting = job;
    try {
      while (job.again) {
        job.again = false;
        const text = JSON.stringify(this.rotate) + "\n";
        const prev = await readTextFile(this.rotatePath).catch(() => null);
        if (prev !== text) await writeTextFile(this.rotatePath, text, prev);
      }
    } catch (e) {
      console.log(`herdr-signals: rotate.json not saved: ${e}`);
    } finally {
      this.rotateWriting = null;
    }
  }

  /** The rail's order from rail-order.json, at start, against config rail_order. */
  async loadRailOrder() {
    const text = await readTextFile(this.railOrderPath).catch(() => null);
    const state = readRailOrder(text, this.railOrderCfg);
    // Written back only when the config's edit replaced a saved press.
    this.setRailOrder(state, text !== null && text !== JSON.stringify(state) + "\n");
  }

  /** Takes a new rail order: publishes kit.railOrder for the rail, and keeps it in rail-order.json. */
  setRailOrder(state, save = state !== this.railOrder && this.railOrder !== null) {
    if (!this.owns()) return;
    this.railOrder = state;
    if (shared("kit.railOrder") !== state.order) setShared("kit.railOrder", state.order);
    this.placeRail();
    if (save) this.saveRailOrder().catch(() => null);
  }

  /**
   * Publishes the rail's order (kit.railList) and gives the next-agent keys the same one, so cmd-] and cmd-[
   * step down the rail: in Active first its list, the open card's hold included; in Spaces order the model's.
   * Written when it changes; `fresh` (a new model) sets the keys again, since another layout's list may have.
   */
  placeRail(model = this.model, fresh = false) {
    if (!model || !this.railOrder || !this.owns() || checking()) return;
    const { list, held } = railList(model.agents, this.railOrder.order, openCard(shared("kit.railOpen")), this.railHeld);
    this.railHeld = held;
    if (JSON.stringify(shared("kit.railList") ?? null) !== JSON.stringify(list)) setShared("kit.railList", list);
    const gone = new Set(model.agents.filter((a) => a.away?.gone).map((a) => a.address)); // no terminal to step to
    const order = (this.railOrder.order === "active" ? list : railOrder(model)).filter((x) => !gone.has(x));
    const sig = JSON.stringify(order);
    if (!fresh && sig === this.keyOrder) return;
    this.keyOrder = sig;
    setAgentOrder(order);
  }

  /** A press of one of the rail's order buttons (kit.railOrderWant). One that moves no card leaves why in kit.railOrderNote for the rail to say. */
  chooseRailOrder() {
    if (!this.owns() || checking() || !this.railOrder) return;
    const want = shared("kit.railOrderWant");
    setShared("kit.railOrderWant", null);
    const why = this.model && RAIL_ORDERS.includes(want) ? orderPress(this.model.agents, this.railOrder.order, want, openCard(shared("kit.railOpen")), this.railHeld) : null;
    const next = chooseRailOrder(this.railOrder, want, this.railOrderCfg);
    if (next !== this.railOrder) this.setRailOrder(next, true);
    if (why || shared("kit.railOrderNote")) setShared("kit.railOrderNote", why && { ...why, at: Date.now() });
  }

  /** Ends the strip's note about a scene request once its time is up; true when it did, so the caller asks for the redraw. */
  dropSceneNote() {
    if (!this.sceneNote || Math.abs(Date.now() - this.sceneNote.at) < SCENE_NOTE_MS) return false;
    this.sceneNote = null;
    return true;
  }

  /** The line about a press that moved nothing goes by itself. */
  dropOrderNote() {
    const at = shared("kit.railOrderNote")?.at;
    if (at !== undefined && this.owns() && !checking() && Math.abs(Date.now() - at) >= ORDER_NOTE_MS) setShared("kit.railOrderNote", null);
  }

  /** One writer at a time, as saveRotate. A failure is logged: the order still holds until a restart. */
  async saveRailOrder() {
    if (checking()) return;
    if (this.railOrderWriting) { this.railOrderWriting.again = true; return; }
    const job = { again: true };
    this.railOrderWriting = job;
    try {
      while (job.again) {
        job.again = false;
        const text = JSON.stringify(this.railOrder) + "\n";
        const prev = await readTextFile(this.railOrderPath).catch(() => null);
        if (prev !== text) await writeTextFile(this.railOrderPath, text, prev);
      }
    } catch (e) {
      console.log(`herdr-signals: rail-order.json not saved: ${e}`);
    } finally {
      this.railOrderWriting = null;
    }
  }

  /** One terminal as hc shows it: `found` when it runs nothing but its shell (resume.js bareShell), else null; `answered` false when hc couldn't say. */
  async shellAt(address) {
    const r = await exec("hc", ["get", address, "--json"], { timeout: HC_TIMEOUT_MS }).catch(() => null);
    return { answered: r?.code === 0, found: r?.code === 0 ? bareShell(r.stdout) : null };
  }

  /** The rail's ↻ Resume rows this poll; looks at each terminal once, when its agent has been gone long enough. */
  resumeRows(cx, agents, names, files, now) {
    if (this.cfg.resume_rows !== true || !this.owns() || checking()) return [];
    const step = resumeStep(shared("kit.resume"), {
      // A background session's file isn't the terminal's own agent.
      agents: agents.map((a) => ({
        address: a.address, app: a.app ?? (isClaude(a) ? "claude-code" : null), session: this.bgHomes[a.address] ? null : files[a.address]?.session_id ?? null,
        name: names[a.address]?.name ?? a.address, cwd: a.cwd, space: a.space, space_name: a.space_name,
      })),
      panes: panes(), files, now,
    });
    if (step.changed) setShared("kit.resume", step.state);
    for (const address of step.check) {
      const { app, session } = step.state[address];
      // Marked before the answer, so the next poll doesn't ask again.
      setShared("kit.resume", looked(shared("kit.resume"), address, session, null, now));
      cx.spawn(async () => {
        const { found } = await this.shellAt(address);
        if (!found) return;
        if (app === "codex") {
          const r = await exec("hc", ["read", address, "--lines", QUIT_READ_LINES], { timeout: HC_TIMEOUT_MS }).catch(() => null);
          if (r?.code !== 0) return;
          if (codexQuit(r.stdout, session)) {
            if (shared("kit.resume")?.[address]?.session === session) setShared("kit.resume", dropResume(shared("kit.resume"), address));
            return;
          }
        }
        setShared("kit.resume", looked(shared("kit.resume"), address, session, found, Date.now()));
      });
    }
    for (const a of agents) delete this.resuming[a.address];
    // A Claude put to sleep has its Wake row instead.
    const asleep = shared("kit.sleep") ?? {};
    return resumeRows(shared("kit.resume"), files, this.resuming, now).filter((r) => !Object.hasOwn(asleep, r.address));
  }

  /** A press on a ↻ Resume row (kit.resumeWant {address, leave, at}): its ✕, or start the agent again. */
  resumePress(cx) {
    if (!this.owns() || checking()) return;
    const want = shared("kit.resumeWant");
    setShared("kit.resumeWant", null);
    if (!(Math.abs(Date.now() - want?.at) <= RESUME_PRESS_MS)) return;
    const sleeping = shared("kit.sleep")?.[want?.address];
    if (sleeping && sleeping.asleep !== null) { this.wakePress(cx, want, sleeping); return; }
    const e = shared("kit.resume")?.[want?.address];
    if (!e || e.ended === null) return;
    if (want.leave === true) { setShared("kit.resume", dropResume(shared("kit.resume"), want.address)); return; }
    const row = resumeRows({ [want.address]: e }, {}, this.resuming, Date.now())[0];
    if (!row || row.starting) return;
    this.resuming[want.address] = Date.now();
    cx.spawn(async () => {
      const why = await this.resumeAgent(want.address, e);
      if (!why) return;
      delete this.resuming[want.address];
      notify({ title: shareOn() ? "Not resumed" : `${e.name} wasn't resumed`, body: why, level: "warning" });
    });
  }

  /** Types the agent's own resume command into its terminal, if that still runs nothing but a shell. Resolves to what went wrong, or null. */
  async resumeAgent(address, e) {
    const { answered, found } = await this.shellAt(address);
    if (!answered) return "Herdr didn't say what its terminal is running, so nothing was typed. Press it again.";
    // Something else runs there now: the row goes, and comes back once the shell is bare again.
    if (!found || agents().some((a) => a.address === address)) {
      setShared("kit.resume", looked(shared("kit.resume"), address, e.session, null, Date.now()));
      return "Something is running in its terminal, so nothing was typed.";
    }
    const command = resumeCommand(e, found.cwd);
    if (!command) return "Its folder can't be typed safely. Resume it by hand.";
    const r = await exec("env", ["-u", "HC_TERMINAL_ID", "hc", "send", address, command], { timeout: RESUME_SEND_MS }).catch(() => null);
    return r?.code === 0 ? null : "The command couldn't be typed. Is half a line already there?";
  }

  /** sleeping.json at start: what was asleep when Herdr last quit, unless a reload kept kit.sleep. */
  async loadSleep() {
    if (!this.owns() || checking()) return;
    const text = await readTextFile(this.sleepPath).catch(() => null);
    this.sleepSaved = text;
    if (shared("kit.sleep") == null) setShared("kit.sleep", readSleeping(text));
  }

  /** Sets kit.sleep and keeps it in sleeping.json. */
  setSleep(state) {
    setShared("kit.sleep", state);
    this.saveSleep().catch((e) => console.log(`herdr-signals: sleeping.json not saved: ${e}`));
  }

  /** One writer at a time; a state set while it writes goes next. */
  async saveSleep() {
    if (checking()) return;
    if (this.sleepWriting) { this.sleepWriting.again = true; return; }
    const job = { again: true };
    this.sleepWriting = job;
    try {
      while (job.again) {
        job.again = false;
        const text = JSON.stringify(shared("kit.sleep") ?? {}) + "\n";
        if (text === this.sleepSaved) continue;
        const prev = await readTextFile(this.sleepPath).catch(() => null);
        if (prev !== text) await writeTextFile(this.sleepPath, text, prev);
        this.sleepSaved = text;
      }
    } finally {
      this.sleepWriting = null;
    }
  }

  /** The rail's ☾ Wake rows this poll, after moving each Claude going to sleep along (sleep.js sleepStep). */
  wakeRowsNow(raw, files, now) {
    if (this.cfg.sleep_wake !== true || !this.owns() || checking()) return [];
    const state = shared("kit.sleep") ?? {};
    const step = sleepStep(state, {
      agents: raw.map((a) => ({ address: a.address, session: this.bgHomes[a.address] ? null : files[a.address]?.session_id ?? null })),
      panes: panes(), now,
    });
    if (step.changed) this.setSleep(step.state);
    for (const address of step.failed) {
      notify({ title: shareOn() ? "Didn't go to sleep" : `${state[address].name} didn't go to sleep`, body: "It was still running a minute after /exit was typed.", level: "warning" });
    }
    for (const a of raw) delete this.resuming[a.address];
    return wakeRows(step.state, files, this.resuming, now, STARTING_MS);
  }

  /** A press on a card's ☾ Sleep (kit.sleepWant {address, at}): ends the Claude with /exit when nothing would be lost, else says why not. */
  sleepPress(cx) {
    if (!this.owns() || checking()) return;
    const want = shared("kit.sleepWant");
    setShared("kit.sleepWant", null);
    if (this.cfg.sleep_wake !== true || !(Math.abs(Date.now() - want?.at) <= RESUME_PRESS_MS)) return;
    const address = want?.address;
    if (typeof address !== "string" || shared("kit.sleep")?.[address]) return;
    const rowNow = () => shared("herdr-kit")?.agents?.find((a) => a.address === address);
    const refuse = (why, name) => notify({ title: shareOn() || !name ? "Not put to sleep" : `${name} wasn't put to sleep`, body: why, level: "warning" });
    const first = sleepRefusal(rowNow());
    if (first) { refuse(first, rowNow()?.name); return; }
    cx.spawn(async () => {
      // Its prompt is read last, just before typing: text typed there would be lost.
      const r = await exec("hc", ["read", address, "--lines", PROMPT_READ_LINES], { timeout: HC_TIMEOUT_MS }).catch(() => null);
      // The screen can't tell Claude Code's dim suggestion from typed text; the prompt tap's record can (claude/prompt-tap).
      const tap = readPromptTap(await readTextFile(`${home()}/.cache/herdr-chat/prompt/${address}.json`).catch(() => null));
      const row = rowNow();
      // A terminal showing a background session has that session's file, not its own agent's (folder.js).
      const why = this.bgHomes[address] ? "Its session isn't known, so it couldn't be woken again." : sleepRefusal(row, { draft: r?.code === 0 ? promptDraft(r.stdout) : null, tap });
      if (why) { refuse(why, row?.name); return; }
      if (shared("kit.sleep")?.[address]) return;
      const cwd = agents().find((a) => a.address === address)?.cwd ?? null;
      this.setSleep(sleepStart(shared("kit.sleep"), address, { session: row.session, name: row.name, cwd, space: row.space, space_name: row.space_name }, Date.now()));
      const sent = await exec("env", ["-u", "HC_TERMINAL_ID", "hc", "send", address, EXIT_COMMAND], { timeout: RESUME_SEND_MS }).catch(() => null);
      if (sent?.code === 0) return;
      this.setSleep(dropSleep(shared("kit.sleep"), address));
      refuse("/exit couldn't be typed into its terminal.", row.name);
    });
  }

  /** A press on a ☾ Wake row (through kit.resumeWant): its ✕ forgets it, else the same conversation starts again there. */
  wakePress(cx, want, e) {
    if (want.leave === true) { this.setSleep(dropSleep(shared("kit.sleep"), want.address)); return; }
    if (this.cfg.sleep_wake !== true) return;
    const row = wakeRows({ [want.address]: e }, {}, this.resuming, Date.now(), STARTING_MS)[0];
    if (!row || row.starting) return;
    this.resuming[want.address] = Date.now();
    cx.spawn(async () => {
      const why = await this.wakeAgent(want.address, e);
      if (!why) return;
      delete this.resuming[want.address];
      notify({ title: shareOn() ? "Not woken" : `${e.name} wasn't woken`, body: why, level: "warning" });
    });
  }

  /** Types `claude --resume` for the sleeping session, if its terminal still runs nothing but a shell. Resolves to what went wrong, or null. */
  async wakeAgent(address, e) {
    const { answered, found } = await this.shellAt(address);
    if (!answered) return "Herdr didn't say what its terminal is running, so nothing was typed. Press it again.";
    if (!found || agents().some((a) => a.address === address)) return "Its terminal is running something else now, so nothing was typed. Wake it once that terminal is back at its prompt.";
    const command = wakeCommand(e, found.cwd);
    if (!command) return "Its folder can't be typed safely. Resume it by hand.";
    const r = await exec("env", ["-u", "HC_TERMINAL_ID", "hc", "send", address, command], { timeout: RESUME_SEND_MS }).catch(() => null);
    return r?.code === 0 ? null : "The command couldn't be typed. Is half a line already there?";
  }

  /** The picker's Rotate choice (kit.rotateWant). */
  chooseRotate() {
    if (!this.owns() || checking() || !this.rotate) return;
    const want = shared("kit.rotateWant");
    setShared("kit.rotateWant", null);
    this.setRotate(choose(this.rotate, want, Date.now()));
  }

  /** Asks for the next core scene when one is due and nothing holds it; the apply after it draws it. The interval restarts here, so a write that fails isn't tried every poll. */
  rotateStep(agents, now) {
    if (!this.owns() || checking() || !this.rotate || !rotateDue(this.rotate, now) || shared("kit.sceneWant")) return;
    const held = rotateHeld({
      onKit: shared("layout") === KIT_LAYOUT, scenesOpen: shared("kit.scenesOpen"), railOpen: shared("kit.railOpen"), ticked: shared("kit.multi"), agents,
    });
    if (held) return;
    // Not known until the first apply after a start, or after coming back from another layout: the next poll has it.
    const from = shared("kit.scene") ?? null;
    const to = from && cycleScene(shared("kit.scenes"), from, 1, { coreOnly: true });
    if (!to) return;
    this.setRotate({ ...this.rotate, at: now });
    setShared("kit.sceneWant", `${to}:auto`);
  }

  /** Reads Herdr's light/dark setting and publishes it as kit.appearance ("system", "light" or "dark"); true when it or its problem changed. */
  async loadAppearance() {
    const read = ++this.appearanceReads;
    const text = await readTextFile(`${appHome()}/settings.json`).catch(() => null);
    // A later read has begun: this text may be from before a choice was written.
    if (!this.owns() || read !== this.appearanceReads) return false;
    const { mode, problem } = readAppearance(text);
    const changed = (shared("kit.appearance") ?? null) !== mode || this.appearanceProblem !== problem;
    if ((shared("kit.appearance") ?? null) !== mode) {
      setShared("kit.appearance", mode);
      this.appearanceUnsaved = false;
    }
    this.appearanceProblem = problem;
    return changed;
  }

  /** Writes Herdr's settings.json as `change` (text -> {text, problem}) says, over exactly the text read, with one more try when Herdr saved in between. {failed, problem}. */
  async editSettings(change) {
    const path = `${appHome()}/settings.json`;
    for (let i = 0; i < 2; i++) {
      try {
        const prev = await readTextFile(path);
        const { text, problem } = change(prev);
        if (text !== null) await writeTextFile(path, text, prev);
        return { failed: false, problem };
      } catch (e) {
        console.log(`herdr-signals: settings.json not saved: ${e}`);
      }
    }
    return { failed: true, problem: null };
  }

  /**
   * The picker's Appearance choice (kit.appearanceWant), written to Herdr's
   * settings.json: one key (editSettings). Only a request gets here: install, updates and
   * rotation never change it.
   */
  async applyAppearance() {
    if (!this.owns() || checking() || this.appearanceBusy) return;
    this.appearanceBusy = true;
    const want = shared("kit.appearanceWant");
    try {
      const { failed } = await this.editSettings((prev) => setAppearance(prev, want));
      // A choice made while this one was written is the next tick's.
      if (shared("kit.appearanceWant") === want) setShared("kit.appearanceWant", null);
      await this.loadAppearance();
      this.appearanceUnsaved = failed;
      if (failed) return;
      // A kept look would hide the choice, so ask for the scene's own pair.
      if (!this.appearanceProblem && shared("layout") === KIT_LAYOUT && pinOf(this.writtenTheme) && !shared("kit.sceneWant")) {
        const scene = sceneOfTheme(this.writtenTheme.light);
        if (scene) setShared("kit.sceneWant", `${scene}:auto`);
      }
    } finally {
      this.appearanceBusy = false;
    }
  }

  // An apply pass soon, from a handler or a render: the request shouldn't wait for the poll.
  kick(cx) {
    if (!this.cfg || !cx) return;
    cx.spawn(async (cx) => { await this.apply(cx, "kick"); cx.notify(); });
  }

  /** A sign the window is running, at each poll and request: time it stood still is added to the running pass's deadline. */
  noteLook(now) {
    const pass = this.applyPass;
    if (pass) {
      const late = windowLate(this.lookedAt, pass.started, now, this.cfg.poll_ms);
      pass.expires += late;
      pass.late += late;
    }
    this.lookedAt = now;
  }

  // Only the winning read result can reach layout.set.
  async readLayoutState(name, cx, pass) {
    const read = (path) => readTextFile(`${appHome()}/layouts/${path}`).catch(() => null);
    // layout() can merge in a theme-list pick, so also read the layout file until its theme is cached.
    const pending = new Set(this.writtenTheme ? ["state"] : ["state", "layout"]);
    const state = read(`.state/${name}.json`).finally(() => pending.delete("state"));
    const layoutFile = this.writtenTheme ? null : read(`${name}.json`).finally(() => pending.delete("layout"));
    const reads = [state, layoutFile];
    // Going back to focus writes the focus file's tree, so it is read afresh.
    if (shared("kit.viewWant") === "focus") {
      pending.add("focus");
      reads.push(this.rereadFocus().finally(() => pending.delete("focus")));
    }
    const files = Promise.all(reads);
    let timer;
    const timeout = new Promise((resolve) => {
      const arm = () => {
        const armed = Date.now();
        timer = cx.timer.after(LAYOUT_READ_TIMEOUT_MS, () => {
          // Fired late: the window stood still, and the read with it. It gets its time again while the pass lasts.
          const late = Date.now() - armed - LAYOUT_READ_TIMEOUT_MS > this.cfg.poll_ms;
          if (late && this.applyPass === pass) arm();
          else resolve(null);
        });
      };
      arm();
    });
    try {
      const result = await Promise.race([files, timeout]);
      if (!result && this.applyPass === pass && this.problem !== LAYOUT_READ_PROBLEM) {
        setShared("kit.layoutReadTimeout", { at: Date.now(), layout: name, pending: [...pending] });
      }
      return result;
    } finally {
      timer.cancel();
    }
  }

  /**
   * The kit layout's one writer. The poll, key commands and render-time
   * requests all come here; one pass runs at a time, and a request that comes
   * in during a pass gets one more pass, so no two writes ever interleave.
   */
  async apply(cx, from = "poll") {
    if (!this.cfg || this.retired) return;
    const now = Date.now();
    this.noteLook(now);
    const previous = this.applyPass;
    if (previous && now < previous.expires) { this.again = true; return; }

    // An interrupted host task can leave its promise pending indefinitely.
    // Give each step a deadline and check its identity before touching the layout.
    // The deadline counts only time the window was running (noteLook).
    const pass = { expires: now + LAYOUT_PASS_LIMIT_MS, from, started: now, late: 0 };
    this.applyPass = pass;
    try {
      if (previous) {
        // Which caller started the pass that never finished, how long it ran, and how much of that the window stood still.
        // late_ms 0 is a pass Herdr dropped while the window ran.
        setShared("kit.layoutApplyRecovered", recoveredAppend(shared("kit.layoutApplyRecovered"), { at: now, stuck: previous.from, ran_ms: now - previous.started, late_ms: previous.late }));
        console.log("herdr-signals: resuming after an interrupted layout pass");
      }
      for (let i = 0; i < 4; i++) {
        this.again = false;
        pass.expires = Date.now() + LAYOUT_PASS_LIMIT_MS;
        await this.applyStep(cx, pass);
        if (this.applyPass !== pass || !this.again) break;
      }
    } catch (e) {
      console.log(`herdr-signals: apply failed (${e})`);
    } finally {
      if (this.applyPass === pass) this.applyPass = null;
    }
  }

  /**
   * One pass: apply the latest kit.sceneWant / kit.viewWant (view.js
   * wantStep), else keep the shown tree dressed as its scene for this
   * appearance and the grid tiled; then publish kit.scene and kit.view.
   * Herdr deletes layouts/.state/<layout>.json on every layout.set, so the
   * user's clicks are read first and dressed into the tree. That file can be
   * behind the window, whose own sizes win (clicks.js liveClicks). After a failure it
   * stays quiet until the layout, appearance, scene, view or tiling changes.
   */
  async applyStep(cx, pass) {
    this.useScenes();
    const name = shared("layout");
    const onKit = name === KIT_LAYOUT;
    const files = onKit ? await this.readLayoutState(name, cx, pass) : [null, null];
    if (this.applyPass !== pass) return;
    if (!files) {
      if (this.problem !== LAYOUT_READ_PROBLEM) console.log(LAYOUT_READ_PROBLEM);
      this.problem = LAYOUT_READ_PROBLEM;
      this.again = false; // keep the requests for the next poll or key press
      return;
    }
    if (this.problem === LAYOUT_READ_PROBLEM) this.problem = null;
    const [text, fileText] = files;
    this.useScenes();
    // The layout switched while we read: these clicks belong to the old one. Try again.
    if (shared("layout") !== name) { this.again = true; return; }
    // From here to the end nothing awaits, so the tree read is the tree written over.
    const shown = layout();
    this.stripPx = signalsWidth(shown); // the strip block's own width, for strip-fit
    const has = onKit && shown !== null && typeof shown === "object";
    const sceneWant = shared("kit.sceneWant") ?? null;
    const viewWant = shared("kit.viewWant") ?? null;
    const saved = readClicks(text);
    const clicks = { ...saved, nodes: liveClicks(saved.nodes, shown) }; // the file can be behind the window
    // layout() merges a pick from .state into its tree, so the file's own theme is what we last wrote (or the file read).
    const fileTheme = has ? recordTheme({ written: this.writtenTheme, fileText, shown, stateTheme: clicks.theme }) : null;
    if (fileTheme) this.writtenTheme = fileTheme;
    const cur = { scene: has ? sceneOfTree({ theme: fileTheme }) : null, view: has ? (isGridTree(shown) ? "grid" : "focus") : null };
    // Asked for while the files were being read, without the focus file: read them again, with it.
    if (cur.view === "grid" && viewWant === "focus" && files.length < 3) { this.again = true; return; }
    this.publishConfigKeys();
    const want = wantStep({ shown: name, ...cur, sceneWant, viewWant, stateTheme: clicks.theme, fileTheme });
    // The scene file is named but gave no scene (missing, bad, or gone since a scene of it was shown): a tree
    // dressed in a theme of no scene is shown as the default scene, said so, rather than half one look and half another.
    let left = null;
    if (has && this.scenesProp !== "core" && this.sceneSet === null && sceneOfTheme(fileTheme?.light) === null && sceneOfTheme(fileTheme?.dark) === null) left = defaultScene();
    // Only the owning copy touches shared keys.
    if (!this.owns()) return;
    if (left && !parseWant(sceneWant)) {
      // Routed as a request, so the write takes the default scene's whole look: the departed theme halves aren't the user's own to keep.
      this.sceneNote = { text: leftSceneProblem(this.lastScene ?? fileTheme?.dark ?? "?", left), at: Date.now() };
      setShared("kit.sceneWant", left);
      this.again = true;
      return;
    }
    if (want.ignored) this.sceneNote = { text: noSceneProblem(want.ignored), at: Date.now() };
    this.follow = want.follow; // the theme-list follow runs only when no request is pending
    if (want.follow) {
      // A scene's theme picked in Herdr's list: ask for that scene; the write clears the pick. Any other pick is kept (stepPlan).
      const pick = pickFollow(fileTheme, clicks.theme, realLight());
      if (pick && pick !== "keep") { setShared("kit.sceneWant", pick); this.again = true; return; }
    }
    if (want.switchTo) {
      // Off the kit layout, a scene request switches to it in focus, once; the next pass writes the scene.
      const step = switchStep({ present: layouts().includes(want.switchTo), tried: this.switchTried ?? null, want: sceneWant, now: Date.now() });
      if (step === "switch") {
        this.switchTried = { want: sceneWant, at: Date.now() };
        run("layout.switch", { name: want.switchTo });
        setShared("kit.viewWant", want.view);
        return;
      }
      if (step === "wait") return;
      // No kit layout to switch to, or the switch never landed: drop the request and say so.
      this.switchTried = null;
      this.problem = step === "missing" ? NO_KIT_PROBLEM : SWITCH_PROBLEM;
      console.log(this.problem);
      setShared("kit.sceneWant", null);
      if (viewWant !== null) setShared("kit.viewWant", null);
      return;
    }
    if (!has) {
      if (sceneWant !== null) setShared("kit.sceneWant", null);
      if (viewWant !== null) setShared("kit.viewWant", null);
      this.leaveGrid();
      this.runAfter(null);
      this.publish(null, null);
      return;
    }
    this.switchTried = null;
    if (this.problem === NO_KIT_PROBLEM || this.problem === SWITCH_PROBLEM) this.problem = null;
    // A pinned look (both halves one theme) overrides the appearance for the picture and the grid.
    const pin = pinFor({ look: want.look, light: realLight(), fileTheme });
    const light = pin ? pin === "day" : realLight();
    let plan = null;
    if (want.view === "grid") {
      plan = this.gridPlan(want.scene, light);
      if (!plan) return; // no model before the first poll: keep the request
      if (plan.leave) { setShared("kit.viewWant", "focus"); this.again = true; return; }
    }
    const p = stepPlan({
      shown, cur, want, plan, clicks: clicks.nodes, focus: this.focusTree, main: this.mainNode, aside: heldSizes(this.clicksAside, this.sizes),
      gridSig: this.gridSig, look: this.look, light, name, failedKey: this.applyFailed ?? null, stateTheme: clicks.theme, sceneWant, fileTheme, pin, panes: layoutChoices(this.chosen()).panes,
    });
    let shownNow = shown;
    let retiled = false;
    if (!p.skip) {
      let error = p.error;
      if (!error) {
        try {
          if (p.write) run("layout.set", { layout: p.write });
          if (p.aside) this.clicksAside = p.aside;
          if (p.write) this.saveSizes(p.write, isGridTree(p.write) ? "grid" : "focus").catch(() => null);
          if (p.fallback) this.focusFallback = true;
          shownNow = p.next;
          if (p.write) this.writtenTheme = p.next.theme;
          retiled = p.retiled;
        } catch (e) {
          error = e;
        }
      }
      const out = applyOutcome(p.key, error);
      this.applyFailed = out.failedKey;
      if (out.problem) {
        this.problem = out.problem;
        console.log(out.problem);
      } else if (this.problem?.startsWith(APPLY_PROBLEM)) this.problem = null;
    }
    // Handled, or skipped as the key that just failed: either way the request is spent.
    if (sceneWant !== null) setShared("kit.sceneWant", null);
    if (viewWant !== null) setShared("kit.viewWant", null);
    const nowView = isGridTree(shownNow) ? "grid" : "focus";
    if (nowView === "grid") { if (plan) this.gridDone(plan, retiled); } else this.leaveGrid();
    this.runAfter(nowView);
    this.publish(sceneOfTree({ theme: this.writtenTheme ?? shownNow.theme }), nowView);
  }

  /** kit.scene and kit.view for the drawing mods, set only when they change. */
  publish(scene, view) {
    if (!this.owns()) return;
    this.useScenes();
    this.lastScene = scene;
    // A look the layout is pinned to, which the picker names beside the Appearance row.
    const kept = scene ? pinOf(this.writtenTheme) : null;
    if ((shared("kit.scenePin") ?? null) !== kept) setShared("kit.scenePin", kept);
    if (scene) {
      // Whoever changed the scene, the rotation interval starts again from it.
      if (this.rotateScene && this.rotateScene !== scene && this.rotate && this.rotate.choice !== "off") this.setRotate({ ...this.rotate, at: Date.now() });
      this.rotateScene = scene;
    }
    if ((shared("kit.view") ?? null) !== view) setShared("kit.view", view);
    // The active card's bar and fill, for this theme; checked on every apply,
    // since a light/dark switch changes the theme without changing the scene.
    // kit.tones names its scene, so a render between the two writes keeps the new scene's own tones.
    const tones = { scene: this.sceneKey(scene), ...this.alerts(scene).tones };
    // A scene outside core's set (an overlay's) carries its whole tone set, so the drawing mods never fall back to Tatooine.
    const own = activeScenes()[tones.scene]?.tones;
    if (!Object.hasOwn(SCENES, tones.scene) && own) tones.full = { glyph: "layered", dark: own.dark, light: own.light };
    if (JSON.stringify(shared("kit.tones") ?? null) !== JSON.stringify(tones)) setShared("kit.tones", tones);
    if ((shared("kit.scene") ?? null) !== scene) setShared("kit.scene", scene);
    const pair = (k) => ({ dark: tones.dark[k], light: tones.light[k] });
    const here = hereTones(theme(), pair("orange"), pair("blue"));
    if (JSON.stringify(shared("kit.here") ?? null) !== JSON.stringify(here)) setShared("kit.here", here);
  }

  /** The shown scene's alert colours: config alert_colors over the scene defaults (alerts.js). */
  alerts(scene) {
    this.useScenes();
    const key = this.sceneKey(scene);
    return resolveAlerts(this.cfg?.alert_colors, key, activeScenes()[key]);
  }

  /** A scene key as look.js reads it: the active set's default scene (Tatooine for the core set) for an unknown one or null. */
  sceneKey(scene) {
    this.useScenes();
    return Object.hasOwn(activeScenes(), scene) ? scene : defaultScene();
  }

  /** kit.afterView ({view, address, argv?, launch?, log?, name?}): once `view` is shown, focus that Claude and maybe split under it, the split named `name`. A Run card's (`launch`) that can't start says why, and a log's (`log`, where it is) that can't open says that and where. Those lined up behind it (`next`) follow one a pass, each once. */
  runAfter(view) {
    const after = shared("kit.afterView") ?? null;
    const step = afterStep(after, view, (shared("kit.viewWant") ?? null) !== null);
    if (!step || step === "wait") return;
    const p = Array.isArray(after.argv) ? panes().find((x) => x.terminal === after.address) : null;
    // The one before it is done once its terminal has its name (or none is coming): two unnamed ones in a tab can't be told apart.
    if (after.queued && step === "run" && p && claimTab(shared("kit.paneNames"), p.tab, Date.now()).busy) return;
    const next = nextAsk(after, Date.now(), step === "run" || after.queued);
    setShared("kit.afterView", next);
    if (next) {
      setShared("kit.runLaunch", launchesOf(next, shared("kit.runLaunch"), Date.now()));
      this.again = true;
    }
    // The card says why, and a toast too: the card may have gone with the agent.
    const failed = (why) => {
      setShared("kit.runLaunch", launchFailed(shared("kit.runLaunch"), after.launch, why, Date.now()));
      notify({ title: "Run didn't start", body: shareOn() ? why : `"${after.launch.label}": ${why}`, level: "warning" });
    };
    const why = after.launch ? launchProblem(after, step, p, Date.now()) : null;
    if (why) { failed(why); return; }
    const noLog = after.log ? logProblem(after, step, p) : null;
    if (noLog) { notify(logToast(noLog, after.log, shareOn())); return; }
    if (step !== "run") return;
    try {
      run("agent.focus", { terminal: after.address });
      if (p) {
        const before = panes().filter((x) => x.tab === p.tab).map((x) => x.pane);
        const claim = claimTab(shared("kit.paneNames"), p.tab, Date.now());
        run("pane.split", { direction: "down", pane: p.pane, argv: after.argv });
        this.nameSplit(p.tab, before, after.name, after.argv, claim);
      }
    } catch (e) {
      if (after.launch) failed(NO_SPLIT);
      else if (after.log) notify(logToast(NO_LOG_SPLIT, after.log, shareOn()));
      else throw e;
    }
  }

  /** Names the terminal a split added to `tab` (look.js splitNamed): now when Herdr lists it, else on a later poll (namePanes). `claim` is claimTab's answer from before the split: a tab where a name already waited names neither. */
  nameSplit(tab, before, name, argv, claim) {
    try {
      if (claim.busy) setShared("kit.paneNames", claim.rest.length ? claim.rest : null);
      if (claim.busy || !name || !tab) return;
      const fresh = newPanes(before, panes(), tab);
      if (fresh.length === 1) run("pane.rename", { pane: fresh[0], name });
      else if (fresh.length === 0) setShared("kit.paneNames", [...claim.rest, { tab, before, name, argv, at: Date.now() }]);
    } catch {
      // It keeps Herdr's own name; the run has started.
    }
  }

  /** Herdr's own message for each of `addresses` ({[address]: "approve Bash: npm test"}), from its terminal list. */
  promptWords(addresses) {
    if (!addresses.length) return {};
    try {
      return Object.fromEntries(terminals().filter((t) => addresses.includes(t?.address)).map((t) => [t.address, t.report?.msg ?? null]));
    } catch {
      return {}; // no list: the times decide
    }
  }

  /** Each poll: names the Run and log terminals Herdr hadn't listed at their split (kit.paneNames, pane-names.js nameStep). */
  namePanes() {
    const waits = shared("kit.paneNames");
    if (!Array.isArray(waits) || waits.length === 0) return;
    let list = null;
    try { list = terminals(); } catch { /* none can be told apart: they wait */ }
    const { renames, left } = nameStep(waits, panes(), list, Date.now());
    for (const r of renames) {
      try { run("pane.rename", r); } catch { /* it keeps Herdr's own name */ }
    }
    setShared("kit.paneNames", left.length ? left : null);
  }

  /** The keys of the strip's counts (their tooltips), and the view key and the key sheet's as keycaps (view-key.js), as kit.viewKey and kit.sheetKey: the tooltips that leave the grid name one, the empty rail the other. */
  publishViewKey() {
    let list = [];
    try { list = keys(); } catch { /* no key in the tooltips */ }
    this.countKeys = countKeys(list);
    for (const [name, key] of [["kit.viewKey", viewKey(list)], ["kit.sheetKey", sheetKey(list)]]) if ((shared(name) ?? null) !== key) setShared(name, key);
  }

  /** A toast for a run's result that reached no agent and has no card left to say so (launch.js lostResults). */
  checkLost(model, states, now) {
    if (!this.cfg.run_cards) return;
    const r = lostResults(states, shownRuns(model.agents, shared("kit.runsDismissed")), this.lostSeen, now);
    this.lostSeen = r.seen;
    if (!r.lost.length) return;
    // Until a click has copied them, earlier ones stay in the copy: their toast may still be up.
    this.lost = this.lostCopied ? r.lost : [...this.lost, ...r.lost];
    this.lostCopied = false;
    notify(lostToast(r.lost, shareOn()));
  }

  // Out of the grid: forget its tiling and spotlight, so coming back re-sorts.
  leaveGrid() {
    this.gridSig = null; this.gridOrder = []; this.gridSeen = null; this.spotApplied = null;
    if (shared("kit.spotlight")) setShared("kit.spotlight", null);
    if (shared("kit.grid")) setShared("kit.grid", null);
  }

  /**
   * The grid's tiling for this pass: {spec, sig, land, req}, {leave: true}
   * when the grid should hand back to focus, or null before the first poll.
   * Placed tiles keep their places; a re-tile happens when the tiles, their
   * attention, the column count, the chip strip, the card strip's height, the scene or the appearance change.
   */
  gridPlan(scene, light) {
    const model = this.model;
    if (!model) return null;
    // kit-pane and kit-rail ask for a spotlight through shared "kit.spotlight".
    let want = shared("kit.spotlight") ?? null;
    const all = !!shared("kit.gridAll");
    let spec = gridSpec(model.agents, model.current_space, this.gridOrder ?? [], want, all);
    // A focus-view rail click asks to land on one Claude (shared "kit.gridFocus").
    const req = shared("kit.gridFocus") ?? null;
    // A new request means a fresh entry into the grid. Leaving by the strip
    // button or the view key only resets this state on the next pass, and a stale
    // gridSeen would see the clicked terminal as "moved off the tiles" and leave.
    if (req && this.landingFor !== req.at) {
      this.landingFor = req.at;
      this.gridSeen = null; this.gridSig = null; this.gridOrder = [];
      if (want) { want = null; setShared("kit.spotlight", null); }
      spec = gridSpec(model.agents, model.current_space, [], want, all);
    }
    const land = req ? gridLanding(req, model.agents, model.current_space, all, spec.tiles.map((a) => a.address), Date.now()) : null;
    if (land && land !== "wait") setShared("kit.gridFocus", null);
    if (land === "spotlight") {
      want = req.address;
      setShared("kit.spotlight", want);
      spec = gridSpec(model.agents, model.current_space, this.gridOrder ?? [], want, all);
    }
    if (want && !spec.spotlight) setShared("kit.spotlight", null);
    const f = focused();
    const space = spaces().find((s) => s.id === model.current_space);
    const step = gridLeave(this.gridSeen, {
      space: model.current_space,
      tabs: (all ? spaces().flatMap((s) => s.tabs) : space?.tabs ?? []).map((t) => t.id),
      terminal: f?.terminal ?? null,
      tiles: spec.tiles.map((a) => a.address),
      all,
    });
    this.gridSeen = step.state;
    if (step.leave) {
      this.gridSig = null; this.gridOrder = []; this.gridSeen = null;
      return { leave: true };
    }
    // Tile borders take the scene's light or dark tone; a theme or scene switch re-lays the grid.
    spec.light = light;
    spec.scene = scene;
    const { tones } = this.alerts(scene);
    spec.needs = tones[light ? "light" : "dark"].orange;
    spec.done = tones[light ? "light" : "dark"].blue;
    spec.strip = stripHeight(spec.cards, shownRuns(spec.cards, shared("kit.runsDismissed")));
    return { spec, sig: gridSignature(spec), land, req };
  }

  // The rail asked for the keyboard on a Claude it opened (shared "kit.land", kit-rail/land.js): hand it
  // over once that Claude's space, view and tile are in place. A re-tile after a space switch can move
  // the cursor, so the rail's own focus call isn't enough there.
  landKeyboard(now) {
    const want = shared("kit.land") ?? null;
    if (!want) { this.landMem = null; return; }
    // A new request (its own at) starts its count afresh.
    if (this.landMem?.at !== want.at) this.landMem = { at: want.at, mem: null };
    const f = focused();
    const view = shared("kit.view");
    const pick = landPick(want, { space: f?.space ?? null, view }, now);
    if (!pick) return;
    if (pick === "drop") { setShared("kit.land", null); this.landMem = null; return; }
    // Sent again until Herdr reports the keyboard there: a call sent before the grid re-tiles the
    // space lands on the model pane behind it, and the re-tile comes with the next poll.
    const g = shared("kit.grid") ?? null;
    const step = landStep(pick, {
      f, view,
      tiled: view === "grid" && g?.space === f?.space && (g?.tiles ?? []).includes(pick),
      blocked: Boolean(shared("kit.keysOpen")),
      maxTries: Math.ceil((this.cfg.poll_ms + 1000) / LAND_CHECK_MS),
    }, this.landMem.mem);
    this.landMem.mem = step.mem;
    if (step.send) run("pane.focus", { terminal: pick });
    if (step.done) { setShared("kit.land", null); this.landMem = null; }
  }

  // After a pass in the grid: record a re-tile, and focus what it was for.
  gridDone(plan, retiled) {
    const { spec, land, req } = plan;
    if (retiled) {
      this.gridSig = plan.sig;
      // The even grid's order survives a spotlight, so leaving it restores places.
      if (!spec.spotlight) this.gridOrder = spec.tiles.map((a) => a.address);
      setShared("kit.grid", { space: this.model.current_space, spotlight: spec.spotlight, tiles: spec.tiles.map((a) => a.address) });
      // After layout.set: a rebuilt layout can move the cursor.
      if (spec.spotlight && spec.spotlight !== this.spotApplied) run("agent.focus", { terminal: spec.spotlight });
      this.spotApplied = spec.spotlight;
    }
    if (land === "focus") run("agent.focus", { terminal: req.address });
  }

  // The README a folder's repo has (git root, else the folder itself), cached.
  readmeFor(folder, now) {
    const c = this.readmeCache[folder];
    if ((!c || now - c.at >= README_TTL_MS) && !(c && c.busy)) {
      this.readmeCache[folder] = { at: c ? c.at : 0, busy: true, value: c ? c.value : null };
      (async () => {
        const g = await exec("git", ["-C", folder, "rev-parse", "--show-toplevel"]);
        const root = g.code === 0 && g.stdout.trim() ? g.stdout.trim() : folder;
        const r = await exec("ls", ["-1", root]);
        const name = r.code === 0 ? pickReadme(r.stdout.split("\n").filter(Boolean)) : null;
        return name ? `${root}/${name}` : null;
      })().then((v) => { this.readmeCache[folder] = { at: Date.now(), busy: false, value: v }; },
        () => { this.readmeCache[folder] = { at: Date.now(), busy: false, value: null }; });
    }
    return this.readmeCache[folder]?.value ?? null;
  }

  // Add a README tab to each space that needs one, and move any README tab
  // that isn't first back to the front (tab.move doesn't change what's shown).
  // tab.new shows the new tab, so put back the space's tab and the shown space.
  syncReadmeTabs(now) {
    const shown = focused()?.space ?? null;
    for (const { tab } of readmeMoves(spaces(), panes(), this.readmeMoved, now)) {
      this.readmeMoved[tab] = now;
      run("tab.move", { id: tab, index: 1 });
    }
    for (const { space, folder } of readmeNeeds(spaces(), panes(), this.readmePending, now)) {
      const file = this.readmeFor(folder, now);
      if (!file) continue;
      this.readmePending[space.id] = now;
      const wasActive = space.tabs.find((t) => t.active)?.id ?? null;
      run("tab.new", { space: space.id, name: README_TAB, mod: README_MOD, props: { file } });
      if (wasActive) run("tab.select", { id: wasActive });
      if (shown && shown !== space.id) run("space.select", { id: shown });
    }
  }

  // The plan file each Claude's names file points at: read when first named, then every few
  // polls (a plan is edited as the work goes). The kit only reads it, never writes.
  async readPlans(raw, names) {
    const want = new Set(raw.map((a) => names[a.address]?.plan).filter(Boolean));
    for (const p of Object.keys(this.plans)) if (!want.has(p)) delete this.plans[p];
    const due = this.polls % PLAN_REREAD_POLLS === 0;
    await Promise.all([...want].filter((p) => due || !(p in this.plans)).map(async (p) => {
      const text = await readTextFile(p).catch(() => null);
      this.plans[p] = text === null ? null : planProgress(text);
    }));
  }

  /** What a Claude's names file adds to its card: cold mark, sub-agent count, plan progress. */
  rollups(n, status, now) {
    const plan = n.plan ? this.plans[n.plan] ?? null : null;
    const lives = cacheMinutes(n.cache_minutes, this.cfg.cache_cold_minutes);
    return {
      cold: isCold(n.stop_at, status, now, lives) ? Math.floor((now - n.stop_at) / 60_000) : null,
      cold_in: coldIn(n.stop_at, status, now, lives),
      subagents: subagentCount(n.subagents, status, now),
      plan_progress: plan ? { ...plan, file: n.plan.split("/").pop() } : null,
    };
  }

  // config dock_badge: the blocked count on the Dock icon, set only when it changes; off clears it once.
  syncBadge(blocked) {
    if (checking()) return;
    const step = badgeStep(this.badge, this.cfg.dock_badge, blocked);
    if (!step.call) return;
    this.badge = step.text;
    setBadge(step.text);
  }

  poll(cx) {
    // Another copy may set the badge while this one isn't shown, so set it afresh on taking over.
    if (this.retired) { this.leaveRetired(); return; }
    this.noteLook(Date.now());
    cx.spawn(async () => { await this.markPolling(Date.now()); });
    this.useScenes();
    this.namePanes();
    this.publishViewKey();
    // Asked again while the old button is drawn: a redraw asked for once was seen to be missed after an install reloaded the mods (cause unknown).
    if (this.updateLabel() !== this.updateDrawn) cx.notify();
    // A guest mod that quit writes nothing more, so its button's end is seen only here.
    else if (this.addonDrawn !== undefined && JSON.stringify(this.stripButtons(Date.now())) !== this.addonDrawn) cx.notify();
    cx.spawn(async (cx) => {
      const turn = ++this.polls;
      const reads = [];
      if (this.polls % NAMES_RELOAD_POLLS === 0) reads.push(this.reloadNames(), this.reloadCtx(), this.reloadRunState());
      if (this.polls % MODELS_RELOAD_POLLS === 0) reads.push(this.reloadModels());
      if (reads.length) await Promise.all(reads);
      const raw = this.heldRows(cx, rawAgents());
      const awayAt = new Set(raw.filter((a) => a.away).map((a) => a.address));
      // Not awaited: a slow machine mustn't hold the rail; the next poll draws what it read.
      if ((this.polls - 1) % REMOTE_POLLS === 0) cx.spawn(async (cx) => { await this.reloadRemote(raw); });
      cx.spawn(async () => { await this.readStrain(raw); });
      const codexFeed = shared("kit.codexTelemetry");
      const now = Date.now();

      // A background session's file goes to the terminal showing it (folder.js).
      const read = { ...this.files, ...this.remoteAll("files") };
      this.bgHomes = backgroundHomes(raw, read);
      const homed = homeBackground(raw, read, this.bgHomes);
      // Of the permission prompts a session has waiting, the one on its screen (perms.js).
      const perms = permStep(this.permState, raw, homed, now, this.promptWords(promptsWait(raw, homed)));
      this.permState = perms.state;
      const files = permFiles(homed, perms.shown);
      this.seenAt = trackSeen(this.seenAt, raw.map((a) => a.address), now);
      const noHooks = this.namesLoaded && hooksMissing(raw.filter((a) => isClaude(a) && isLocal(a)).map((a) => a.address), this.seenAt, files, now);
      cx.spawn((cx) => this.checkHooks(cx, noHooks));
      const resolved = resolveNames(this.namesMemo, { agents: raw, files, now });
      this.namesMemo = resolved.memo;
      for (const r of resolved.renames.filter((r) => !raw.some((a) => a.away && a.tab === r.tab))) run("tab.rename", { id: r.tab, name: r.name });

      await this.readPlans(raw, resolved.names);
      const prWanted = this.prWanted(raw, resolved.names);
      this.refreshPrs(cx, prWanted);
      const addon = this.addonData();
      const models = { ...this.models, ...this.remoteAll("models") };
      const ctx = { ...this.ctx, ...this.remoteAll("ctx") };
      const modelIndex = indexRecords(models);
      const names = Object.fromEntries(Object.entries(withBadges(this.withPrs(resolved.names, prWanted), addon.badges))
        .map(([addr, n]) => {
          const ra = raw.find((a) => a.address === addr);
          // A Herdr app of null is a Claude too (hooks-note.js isClaude): records say "claude-code".
          const app = ra?.app ?? (ra && isClaude(ra) ? "claude-code" : null);
          const session = files[addr]?.session_id ?? null;
          const live = codexTelemetry(codexFeed, addr, app, session, now);
          const record = live?.record ?? recordFor(modelIndex, models, addr, app, session);
          // A background session writes ctx/ under its own names key; what is under the terminal showing it is another session's.
          const ctxLeft = app === "codex" ? live?.ctxLeft ?? null : ctx[this.bgHomes[addr] ?? addr] ?? null;
          // The rail reads that file again on the agent's machine before it answers it there (kit-rail far.js).
          const names_key = this.bgHomes[addr] && splitAddress(addr).machine ? splitAddress(this.bgHomes[addr]).terminal : null;
          return [addr, { ...n, names_key, ctx_left: ctxLeft, session, model: modelChip(record, app, ra?.program), ...this.rollups(n, ra?.status, now) }];
        })
        .map(([addr, n]) => [addr, this.cfg.run_cards ? n : { ...n, runs: [], card: n.card === "run" ? null : n.card }]));

      // Pins on Claudes gone for PIN_GRACE_MS are dropped, so kit.pins doesn't grow forever.
      const pinned = prunePins(shared("kit.pins"), raw.map((a) => a.address), this.pinsMissing, now);
      this.pinsMissing = pinned.missing;
      if (pinned.changed) setShared("kit.pins", pinned.pins);
      const pins = pinned.pins;

      // Settled Claudes (settle.js) wake on their next turn and go when their terminal does.
      const settled = pruneSettle(shared("kit.settle"), raw, this.settleMissing, now, files);
      this.settleMissing = settled.missing;
      if (settled.changed) setShared("kit.settle", settled.settle);
      const settle = settled.settle;
      // From here on an agent that stopped without finishing carries `stopped` (addons.js).
      const live = markStopped(raw, this.stoppedData(), settle);

      this.attention = attentionStep(this.attention, live, now);
      // Snooze quiets what herdr-kit draws and sends (pulse, strip, rail, deck). Herdr's own
      // toast and sound for a blocked or finished Claude can't be muted per Claude.
      // Pruned after attentionStep: a till-done snooze wakes on a fresh done or question.
      const pruned = pruneSnooze(shared("kit.snooze"), this.attention, now);
      const snooze = pruned.snooze;
      if (pruned.changed) setShared("kit.snooze", snooze);
      const states = this.runStates();
      const model = {
        ...markAway(withGroups(buildModel(live, names, this.attention, focused()?.space ?? null, snooze, now, pins, {}, states, shared("kit.focus"), settle), this.groupedData()), raw),
        // Add-on rows: work no Claude is on, under the rail's Claudes, and `top` rows above them.
        rows: addon.rows,
        // Agents that went without being closed, to start again in their own terminal (resume.js).
        // and finished Claudes put to sleep, to wake there (sleep.js).
        resume: [...this.resumeRows(cx, raw, names, files, now), ...this.wakeRowsNow(raw, files, now)],
        runOpen: this.runOpenData(now),
      };
      // Sleep is offered on a finished Claude Code here; a press checks the rest (sleep.js sleepRefusal).
      if (this.cfg.sleep_wake === true) model.agents = model.agents.map((a) => (canOffer(a) && !shared("kit.sleep")?.[a.address] ? { ...a, can_sleep: true } : a));
      const json = JSON.stringify(model);
      if (json !== this.lastModel) {
        this.lastModel = json;
        this.placeRail(model, true);
        setShared("herdr-kit", model);
      }
      this.checkLost(model, states, now);
      // Focus runs out on its own, so a forgotten toggle can't hide finished Claudes for good.
      if (focusExpired(shared("kit.focus"), now, this.cfg.focus_max_minutes)) { this.endFocus(now); cx.notify(); }
      if (this.digest && now >= this.digest.until) { this.digest = null; cx.notify(); }
      // The kit layout: requests first, then the scene's dress and the grid's tiles (apply).
      this.model = model;
      this.saveDismissed().catch(() => null);
      this.saveFavorites().catch(() => null);
      this.rotateStep(model.agents, now);
      await this.apply(cx);
      // The strip's "· 14m" ages without the model changing, so redraw when its text does.
      const counts = summary(model.agents);
      const label = blockedLabel(counts, now) + focusLabel(shared("kit.focus"), now);
      if (label !== this.stripLabel) { this.stripLabel = label; cx.notify(); }
      this.syncBadge(dockCount(model.agents));
      await this.reloadUsage(now);
      this.pollAgy(cx, raw, now);
      this.loadPrograms(cx, now);
      const usageSig = JSON.stringify([this.usage, codexFeed?.sessions, this.agy.reading, this.agy.failed, this.agy.present]);
      if (usageSig !== this.usageSig) { this.usageSig = usageSig; cx.notify(); }
      if (this.cfg.readme_tabs) this.syncReadmeTabs(now);

      const snap = live.map((a) => ({
        address: a.address, status: needStatus(a), since: a.stopped?.since ?? a.since, focused: a.focused, name: cardName(names[a.address]), snoozed: awayAt.has(a.address) || snoozeActive(snooze[a.address], now) || focusHolds(shared("kit.focus"), needStatus(a)) || settledNow(settle[a.address], a.status),
        // What a blocked Claude needs, for the Discord card (same as the rail).
        ask: a.stopped ? stoppedAsk(lastWords(resolved.names[a.address])) : a.status === "blocked" ? (resolved.names[a.address].ask ?? null) : null,
        card: a.stopped ? "stopped" : a.status === "blocked" ? (resolved.names[a.address].card ?? null) : null,
        // Where a finish happened and what the Claude said, for its block on the card.
        place: a.branch || (a.cwd ? a.cwd.split("/").filter(Boolean).pop() : null) || a.space_name || null,
        said: resolved.names[a.address].said ?? null,
        promptAt: files[a.address]?.prompt_at ?? null,
      }));
      // ioreg only when an answer could change what Discord, the toast or the spotlight does.
      // An open card counts too: the user's return has to shrink it, even with every Claude idle.
      const cardWas = cardHold(shared("kit.awayCard"), this.copyId, now);
      const openCard = cardWas === "none" ? null : shared("kit.awayCard");
      const relevant = this.state.episode || openCard || snap.some((a) => a.status !== "idle");
      const grid = shared("kit.view") === "grid";
      const wantAuto = this.cfg.auto_spotlight === true && grid;
      const wantToast = this.cfg.away_toast !== false && (relevant || this.awayTrack?.away);
      const idle = relevant || wantAuto || wantToast ? await this.idleSeconds() : null;
      const away = relevant ? idle === null || idle >= this.cfg.away_seconds : false;

      if (this.cfg.away_toast !== false) {
        const gone = idle !== null && idle >= this.cfg.away_seconds;
        const st = awayStep(this.awayTrack, snap, gone);
        this.awayTrack = st.track;
        const toast = awayToast(st.report, shareOn());
        if (toast) notify({ ...toast, level: "info" });
      }

      const auto = autoSpotlight(this.autoHandled, model.agents, {
        enabled: this.cfg.auto_spotlight === true, grid, idle, minIdle: AUTO_SPOTLIGHT_IDLE_S,
      });
      this.autoHandled = auto.handled;
      if (auto.pick && shared("kit.spotlight") !== auto.pick) {
        setShared("kit.spotlight", auto.pick);
        await this.apply(cx, "auto-spotlight");
      }
      // Polls overlap while one waits on ioreg: a late one would play an older snapshot over a newer.
      if (turn > this.cardPoll) {
        this.cardPoll = turn;
        const at = Date.now(); // the Mac may have slept since `now`
        const out = cardStep(this.state, snap, at, {
          away,
          graceSeconds: this.cfg.grace_seconds,
          doneMinSeconds: this.cfg.done_min_seconds,
          resume: cardWas === "old" ? null : openCard,
        });
        this.state = out.state;
        if (out.action) this.cardDue = true;
        const sending = this.syncCard(away, at, out.ended ?? null);
        this.shrinkCard(at); // never waited for: a hung one would hold this poll past the next stretch's start
        await sending;
      }
      const here = raw.find((a) => a.focused);
      // The focused Claude's add-on badge, for the deck's badge key.
      const bd = here ? names[here.address]?.badge : null;
      // Rail order, snoozed Claudes left out (summary does both).
      if (this.cfg.deck) await this.sendDeck({ ...summary(model.agents), asks: deckAsks(model.agents, here?.address ?? null), approve: deckApprove(model.agents), usage: deckUsage(this.usage), badge: deckBadge(bd) });
    });
  }

  /** {[address]: "cwd|ref"} for every Claude with a PR to look up. */
  prWanted(raw, names) {
    if (!this.cfg.pr_status) return {};
    const out = {};
    for (const a of raw) {
      const ref = a.cwd && prRef(names[a.address]?.name, a.branch);
      if (ref) out[a.address] = `${a.cwd}|${ref}`;
    }
    return out;
  }

  // Every PR in one `gh api graphql` call, when the set changes, else once a minute.
  // A folder whose origin isn't on GitHub, or a failed batch, falls back to
  // `gh pr view` per PR, one at a time.
  refreshPrs(cx, wanted) {
    if (!this.cfg.pr_status) return;
    const keys = [...new Set(Object.values(wanted))].sort();
    const sig = keys.join("\n");
    if (!keys.length || this.prBusy) return;
    if (sig === this.prSig && this.polls % PR_REFRESH_POLLS !== 0) return;
    this.prBusy = true;
    cx.spawn(async () => {
      try {
        const gh = await this.ghPath();
        if (!gh) return;
        const items = [];
        const rest = [];
        for (const k of keys) {
          const [cwd, ref] = k.split("|");
          const repo = await this.repoFor(cwd);
          if (repo) items.push({ key: k, ref, ...repo });
          else rest.push(k);
        }
        let next = {};
        const { query, aliases } = prQuery(items);
        if (query) {
          const r = await exec(gh, ["api", "graphql", "-f", `query=${query}`]).catch(() => null);
          next = r ? parsePrBatch(r.stdout, aliases) : {};
          // A failed call (offline, an unknown PR number) keeps what it did return
          // and asks gh pr view for the rest; a branch with no PR isn't a failure.
          if (!r || r.code !== 0) rest.push(...items.map((it) => it.key).filter((k) => !(k in next)));
        }
        for (const k of rest) {
          const [cwd, ref] = k.split("|");
          const r = await exec(gh, ["pr", "view", ref, "--json", PR_FIELDS], { cwd }).catch(() => null);
          const pr = r && parsePr(r.stdout);
          if (pr) next[k] = pr;
        }
        this.prs = next;
      } finally {
        this.prSig = sig;
        this.prBusy = false;
      }
    });
  }

  // Herdr's program table (name, icon, tint by key) for the footer's provider icons. Asked once, and again
  // an hour on while the Claude or Antigravity icon is missing (the call can fail); never while checking.
  loadPrograms(cx, now = Date.now()) {
    if (checking() || this.programsBusy) return;
    if (this.programsAt && (this.programIcon("claude") && this.programIcon("antigravity") || now - this.programsAt < PROGRAMS_RETRY_MS)) return;
    this.programsAt = now;
    this.programsBusy = true;
    knownAgents().then((list) => {
      const programs = Object.fromEntries((Array.isArray(list) ? list : []).filter((p) => p && typeof p.key === "string").map((p) => [p.key, p]));
      // The icons show on the next draw, so ask for one when the table changed.
      const changed = JSON.stringify(programs) !== JSON.stringify(this.programs);
      this.programs = programs;
      if (changed) cx.notify();
    }).catch(() => null).finally(() => { this.programsBusy = false; });
  }

  // A provider's footer icon, {path, tint}, or null when Herdr has none: Herdr's table, else a live pane's own program.
  programIcon(key) {
    if (key === "codex") return { path: CODEX_ICON, tint: false };
    const p = this.programs[key] ?? agents().find((a) => a.program?.key === key)?.program;
    return typeof p?.icon === "string" && p.icon ? { path: p.icon, tint: Boolean(p.tint) } : null;
  }

  // `agy usage --json` while an Antigravity pane exists and usage_meter is on: at once when the first pane
  // appears, then every AGY_POLL_MS, one run at a time. A failed run keeps the last reading. Each reading
  // also goes to disk, so a script or an add-on can tell how much room is left.
  pollAgy(cx, raw, now) {
    if (checking()) return;
    const st = this.agy;
    const present = Boolean(this.cfg?.usage_meter) && raw.some(isAntigravity);
    const due = agyDue(st, present, now);
    st.present = present;
    st.was = present;
    if (!due) return;
    st.busy = true;
    st.last = now;
    cx.spawn(async (cx2) => {
      try {
        const r = await this.runAgy();
        const reading = r && r.code === 0 ? parseAgyUsage(r.stdout) : null;
        if (reading) { st.reading = { ...reading, at: Date.now() }; st.failed = false; } else st.failed = true;
        if (reading) await this.saveAgy(st.reading);
      } catch { st.failed = true; } finally { st.busy = false; cx2.notify(); }
    });
  }

  // The reading as ~/.cache/herdr-chat/antigravity-limits.json (agyLimits). A failure is logged, never thrown.
  async saveAgy(reading) {
    const dir = `${home()}/.cache/herdr-chat`;
    const path = `${dir}/antigravity-limits.json`;
    try {
      const prev = await readTextFile(path).catch(() => null);
      if (prev === null) await exec("mkdir", ["-p", dir]);
      await writeTextFile(path, JSON.stringify(agyLimits(reading)), prev);
    } catch (e) {
      console.log(`herdr-signals: antigravity-limits.json not saved: ${e}`);
    }
  }

  // Runs agy: PATH first, then ~/.local/bin and Homebrew's. The first that starts is kept; none is a failed poll.
  async runAgy() {
    const tries = this.agy.path ? [this.agy.path] : ["agy", ...agyCandidates(home())];
    const began = Date.now();
    for (const c of tries) {
      try {
        const r = await exec(c, ["usage", "--json"], { timeout: AGY_TIMEOUT_MS });
        this.agy.path = c;
        return r;
      } catch (e) {
        // Only "couldn't start" moves on to the next candidate; a run that started and failed, or a spent deadline, ends the search.
        if (!NOT_STARTED.test(String(e?.message ?? e)) || Date.now() - began >= AGY_TIMEOUT_MS) return null;
      }
    }
    this.agy.path = null;
    return null;
  }

  // Asks update.sh whether a newer version can be installed: at start, then every UPDATE_EVERY_MS, one check at a
  // time. An answer holds only while the record it was about does: install reloads this mod before it writes the
  // record, so the check at that start still sees the old commit, and its answer goes once the record changes.
  // One empty read keeps the button: install removes the record for a moment, and a read can fail. Two in a row clear it.
  // A host promise may never settle, so a run has a deadline: past it the next tick takes over, and what the
  // old run says later is ignored.
  // The check key's ask (st.forced) makes the next run due at once, and that run publishes its answer.
  async checkUpdate(cx) {
    const st = this.updates;
    const began = Date.now();
    if (!this.owns() || checking() || (st.run && began < st.run.expires)) return;
    const run = { expires: began + UPDATE_LIMIT_MS };
    st.run = run;
    try {
      const text = (await readTextFile(this.updatePath).catch(() => null)) || null;
      if (st.run !== run) return;
      const first = text === null && st.record !== null && !st.blank;
      st.blank = text === null;
      if (first && !st.forced) return;
      if (text !== st.record) { st.record = text; this.setUpdateFound(null, cx); }
      const source = parseSource(text);
      const now = Date.now();
      if (!source) { this.checked({ problem: "No install record yet. Run ./install.sh in the checkout first." }); return; }
      if (!st.forced && !updateDue(now, st.last, this.cfg.update_check !== false)) return;
      st.last = now;
      run.expires = now + UPDATE_LIMIT_MS;
      const r = await exec("bash", [source.script, "check"], { timeout: UPDATE_TIMEOUT_MS });
      if (st.run !== run) return;
      if (r.code !== 0) throw new Error(`exit ${r.code}`);
      st.source = source;
      st.failed = false;
      this.setUpdateFound(parseCheck(r.stdout), cx);
      this.checked(checkNotes(r.stdout));
    } catch (e) {
      if (st.run !== run) return;
      if (!st.failed) console.log(`herdr-signals: update check failed: ${e}`);
      st.failed = true;
      this.setUpdateFound(null, cx);
      this.checked({ problem: `The check didn't finish (${e?.message ?? e}).` });
    } finally {
      if (st.run === run) st.run = null;
    }
  }

  /** Publishes a check's outcome for the check key's dialog, when one asked (st.forced), in kit.updateCheck. */
  checked({ offline = false, problem = null }) {
    const asked = this.updates.forced;
    if (!asked) return;
    this.updates.forced = null;
    setShared(UPDATE_CHECK_KEY, { asked, state: "done", offline, problem });
  }

  /** Takes a check's answer, and asks for a redraw only when the button changes. */
  setUpdateFound(found, cx) {
    const was = this.updateLabel();
    this.updates.found = found;
    if (this.updateLabel() !== was) cx.notify();
  }

  // The gh to run: config `gh`, else the first of GH_PATHS that is there. A found
  // path is kept until config `gh` changes; none found is asked again next refresh.
  async ghPath() {
    const want = this.cfg.gh ?? "";
    if (this.gh && this.gh.want === want) return this.gh.path;
    // A bare name ("gh") is exec's to find, as before: only a path is probed.
    const exists = (p) => (p.includes("/") ? exec("/bin/test", ["-x", p]).then((r) => r.code === 0) : Promise.resolve(true));
    const path = await findGh(ghCandidates(want), exists);
    this.gh = path ? { want, path } : null;
    return path;
  }

  // A folder's GitHub owner/name, from its origin; cached, since remotes rarely move.
  async repoFor(cwd) {
    if (!(cwd in this.repos)) {
      const r = await exec("git", ["-C", cwd, "remote", "get-url", "origin"]).catch(() => null);
      this.repos[cwd] = r ? repoOf(r.stdout) : null;
    }
    return this.repos[cwd];
  }

  /** Names with PR state in the hint: "#1645 ● · title". `rawHint` keeps the names file's hint. */
  withPrs(names, prWanted) {
    const out = {};
    for (const [addr, n] of Object.entries(names)) {
      const pr = this.prs[prWanted[addr]] ?? null;
      out[addr] = pr ? { ...n, hint: [prMark(pr), n.hint].filter(Boolean).join(" · "), rawHint: n.hint ?? null, pr } : n;
    }
    return out;
  }

  // Seconds since the last input; null when unknown (Discord then treats it as away).
  async idleSeconds() {
    try {
      const r = await exec("ioreg", ["-c", "IOHIDSystem", "-d", "4"]);
      return parseHidIdleSeconds(r.stdout);
    } catch {
      return null;
    }
  }

  /**
   * The Discord card, once a poll: the first item of a stretch posts it, later
   * changes edit it, and the user's return turns it to the back card. Only the
   * copy holding shared `kit.awayCard` sends (away-claim.js). Everything up to the
   * request is synchronous, so two copies can't both take the claim. `ended` is
   * the stretch the return just closed (cardStep), newer than the claim when a
   * change hadn't gone out yet.
   */
  async syncCard(away, now, ended = null) {
    if (checking()) return;
    const url = this.cfg.discord_webhook;
    const claim = shared("kit.awayCard") ?? null;
    const hold = cardHold(claim, this.copyId, now);
    // Polls from before a sleep don't count: the holder was only between renewals then.
    this.claimSeen = hold === "stale" || hold === "old" ? watchClaim(this.claimSeen, claim) : null;
    const renew = () => { if (hold === "mine" && renewDue(claim, now)) setShared("kit.awayCard", { ...claim, at: now }); };
    if (this.cardBusy) {
      if (now - this.cardBusy.at < CARD_BUSY_MS) { renew(); return; }
      this.cardBusy = null; // given up on: sent again, and a late answer is dealt with in sendCard
      this.cardDue = true;
    }
    if (hold === "other") return;
    if (!url) { if (hold !== "none") setShared("kit.awayCard", null); return; }
    // An embed has one colour, not a pair: it takes the shown scene's night tones.
    const tone = this.alerts(shared("kit.scene") ?? null).tones.dark;
    const colors = { needs: tone.orange, done: tone.blue };
    const key = this.sceneKey(shared("kit.scene") ?? null);
    const scene = { key, label: sceneFor(key).label };
    const close = (seen) => {
      // Nobody saw a return (`seen` null): no closed mark, which would bar a stretch still going on.
      setShared("kit.awayCard", seen === null ? null : { closed: seen });
      if (!claim.messageId) return;
      const ep = hold === "mine" && ended && ended.since === claim.since ? ended : null;
      const back = {
        now: seen, at: claim.at, since: claim.since, scene,
        waited: mergeWaited(claim.waited, ep?.waited),
        done: ep ? ep.items.filter((i) => i.kind === "done") : Array.isArray(claim.done) ? claim.done : [],
      };
      this.cardBack = { messageId: claim.messageId, body: buildBackCard(back, colors), tries: 0, at: 0 };
    };

    if (!away) {
      this.cardDue = false;
      this.cardRetryAt = 0;
      if (hold !== "none") close(now);
      return;
    }

    if ((hold === "stale" || hold === "old") && this.claimSeen.polls < STILL_POLLS) return;
    if (hold === "old") { close(null); return; } // the next poll starts a card of its own
    const ep = this.state.episode;
    // A stretch another copy has already closed: this one just hasn't seen the user return yet.
    if (!ep || ep.since <= (claim?.closed ?? 0)) return;
    if (!this.cardDue || now < this.cardRetryAt) { renew(); return; }
    const open = hold === "none" ? null : claim;
    const next = {
      owner: this.copyId, at: now, since: open?.since ?? ep.since, messageId: open?.messageId ?? null,
      waited: mergeWaited(open?.waited, ep.waited), done: ep.items.filter((i) => i.kind === "done"),
    };
    const body = buildCard(ep.items, { since: next.since, scene }, colors);
    this.cardDue = false;
    setShared("kit.awayCard", next);
    // Everyone was answered before a card got out: nothing to buzz about.
    if (!next.messageId && !ep.items.length) return;
    await this.sendCard(url, next, body, ep.items.length > 0);
  }

  /** Edits the claim's card, or posts it when there is none yet (`mayPost`: an empty card never buzzes). */
  async sendCard(url, claim, body, mayPost) {
    const busy = { at: claim.at };
    this.cardBusy = busy;
    let id = claim.messageId;
    let posted = null;
    const info = {};
    let sent = id ? await this.post("discord", `${url}/messages/${id}`, body, "PATCH", info) : null;
    if (!sent && id && info.status === 404) id = null; // the card was deleted in Discord
    if (!sent && !id && mayPost && this.cardBusy === busy) {
      sent = await this.post("discord", `${url}?wait=true`, body, "POST", info);
      if (sent) posted = id = await sent.text().then((t) => JSON.parse(t).id ?? null).catch(() => null);
    }
    const held = shared("kit.awayCard");
    const mine = held?.owner === this.copyId && held.since === claim.since;
    if (this.cardBusy !== busy) {
      // Given up on, then answered. Its card is the stretch's if no other is out or on its way; else it's a double.
      if (!posted) return;
      if (mine && !held.messageId && !this.cardBusy) {
        setShared("kit.awayCard", { ...held, messageId: posted });
        this.cardDue = true; // it says what was true when it was sent
      } else await this.post("discord", `${url}/messages/${posted}`, undefined, "DELETE");
      return;
    }
    this.cardBusy = null;
    const passing = !sent && passes(info.status);
    if (passing) this.cardDue = true;
    this.cardRetryAt = passing ? Date.now() + CARD_RETRY_MS : 0;
    if (mine && held.messageId !== id) setShared("kit.awayCard", { ...held, messageId: id });
  }

  /** Turns the last stretch's card to its back card; a Mac that just woke may have no network yet, so a failure that passes is tried again. */
  async shrinkCard(now) {
    const b = this.cardBack;
    if (!b || now < b.at || !this.cfg.discord_webhook) return;
    b.at = now + CARD_RETRY_MS;
    b.tries++;
    const info = {};
    const r = await this.post("discord", `${this.cfg.discord_webhook}/messages/${b.messageId}`, b.body, "PATCH", info);
    if (this.cardBack === b && (r || !passes(info.status) || b.tries >= CARD_BACK_TRIES)) this.cardBack = null;
  }

  async sendDeck(report) {
    // Fit the whole report under the deck's 4096-byte limit: one long field must not freeze every key.
    const s = fitDeck(report);
    const body = JSON.stringify(s);
    const now = Date.now();
    if (body === this.lastDeck.body && now - this.lastDeck.at < DECK_HEARTBEAT_MS) return;
    this.lastDeck = { body, at: now };
    await this.post("deck", `http://127.0.0.1:${this.cfg.deck_port}/state`, s);
  }

  // Fire one request; log once per outage, not once per poll. Returns the response or null;
  // `info.status` is the answer's HTTP status, null when there was none.
  async post(name, url, payload, method = "POST", info = {}) {
    info.status = null;
    try {
      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      info.status = r.status;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      this.failing[name] = false;
      return r;
    } catch (e) {
      if (!this.failing[name]) console.log(`herdr-signals: ${name} unreachable: ${e}`);
      this.failing[name] = true;
      return null;
    }
  }

  render(cx) {
    this.useScenes();
    // A scene or view request, a spotlight click, or a rail click that opened
    // the grid shouldn't wait for the next poll: queue one apply pass when
    // they change (only then, so a request that can't land doesn't spin).
    const grid = shared("kit.view") === "grid";
    const asks = [shared("kit.sceneWant") ?? null, shared("kit.viewWant") ?? null, shared("kit.afterView") ?? null];
    const spot = grid ? [shared("kit.spotlight") ?? null, shared("kit.gridFocus") ?? null] : [null, null];
    // A layout file rebuilt under the window (install, wallpaper.sh) turns the grid to the focus view: kit.view says so at
    // once, since install waits on it before it asks for the grid again (scripts/view-seen.mjs).
    const drawn = shared("layout") === KIT_LAYOUT && layout() ? (isGridTree(layout()) ? "grid" : "focus") : null;
    const rebuilt = drawn !== null && drawn !== (shared("kit.view") ?? null);
    const askSig = JSON.stringify([...asks, ...spot, drawn]);
    if (askSig !== this.askSig) {
      this.askSig = askSig;
      const spotPending = grid && (spot[0] !== (this.spotApplied ?? null) || spot[1] !== null);
      // A copy that stood down leaves the apply passes to the one polling.
      const standing = this.retired || (pollerOwner(shared(POLLER_KEY)) ?? this.copyId) === this.copyId;
      if ((asks.some((x) => x !== null) || spotPending || rebuilt) && !this.applyQueued && standing) {
        this.applyQueued = true;
        cx.timer.after(0, (cx) => { this.applyQueued = false; this.kick(cx); });
      }
    }
    // The strip's needs-you and done follow the scene and config alert_colors, not the theme file.
    // Its words are inked for the glass behind them (bars.js).
    const t = barTheme(alertTheme(theme(), shared("kit.tones"), this.sceneKey(shared("kit.scene") ?? null)), tintOf(layout(), "status"));
    // The model's rows carry snooze and wait times; raw agents() only until the first poll.
    const s = summary(this.model?.agents ?? agents());
    const parts = [];
    // A layout or scene-picker problem first; config.json's come after the counts and stay until it is fixed.
    this.dropSceneNote();
    const problem = this.retired ? RETIRED_PROBLEM : this.problem ?? this.sceneNote?.text ?? this.appearanceProblem ?? (this.appearanceUnsaved ? "herdr-signals: appearance not saved" : null) ?? this.sceneProblem();
    if (problem) parts.push(this.problemNote(t, div().id("strip-problem").text_color(t.muted).child(problem), null));
    // Clicking a count does what cmd-shift-u does.
    const focus = shared("kit.focus");
    // The counts go in after the strip's level is known (icons draws their short forms).
    const countsAt = parts.length;
    const countArgs = (short) => [t, s, (cx) => this.command("urgent", cx), deckAsks(this.model?.agents ?? [], null).count, Date.now(), (cx) => this.command("next-ask", cx), shared("kit.scene") ?? null, (cx) => this.command("next-ready", cx), short, this.countKeys];
    const fullCounts = stripCounts(...countArgs(false));
    const digest = digestLine(t, this.digest, Date.now(), (cx) => this.goDigest(cx));
    if (digest) parts.push(digest);
    const wrong = this.retired ? null : configNote(this.configProblems());
    const quiet = parts.length === 0 && fullCounts.length === 0 && !wrong;
    const warn = (id, text, tip) => div().id(id).flex_none().text_color(t.foreground).tooltip(tip).child(text);
    const hooks = shared("kit.hooksAway") ? null : HOOKS_NOTES[this.hooks] ?? null;
    const configAt = parts.length; // its words too wait for the strip's level
    if (hooks) parts.push(warn("hooks-note", hooks.text, hooks.tip));
    if (this.layoutNote) {
      parts.push(div().id("layout-note").text_color(t.muted).tooltip("Herdr changed its main layout, so the kit layout is out of date. Rerun ./install.sh from the main checkout.").child(this.layoutNote));
    } else if (this.focusFallback && !this.focusTree) {
      parts.push(div().id("layout-note").text_color(t.muted).tooltip(`The kit's focus layout (layout-focus-${KIT_LAYOUT}.json) is missing, so focus was rebuilt from the grid. Rerun ./install.sh from the main checkout.`).child(LAYOUT_NOTE));
    }

    if (!this.retired && layoutChoices(this.chosen()).strip === "needs") {
      const notes = [problem, wrong?.tip, hooks?.tip, this.layoutNote].filter(Boolean);
      // An add-on's button counts its own group, and no button is drawn here, so its agents are counted with the rest.
      const rows = (this.model?.agents ?? agents()).map((a) => (a.group ? { ...a, group: null } : a));
      const waiting = summary(rows);
      const asks = deckAsks(rows, focused()?.terminal ?? null);
      const counts = stripCounts(t, { ...waiting, done: 0, ready: 0, held: 0 }, (cx) => this.goAgent(waiting.top, cx), asks.count, Date.now(), (cx) => this.goAgent(asks.next, cx), shared("kit.scene") ?? null, undefined, true, this.countKeys);
      return this.cutStrip(t, notes, counts);
    }

    // The right-hand buttons keep their place: when the strip is short they lose words (strip-fit.js).
    const sceneKey = shared("kit.scene") ?? null;
    const sceneName = Object.hasOwn(activeScenes(), sceneKey) ? activeScenes()[sceneKey].label : null;
    const width = this.stripPx ?? signalsWidth(null);
    const note = this.layoutNote || (this.focusFallback && !this.focusTree) ? LAYOUT_NOTE : hooks?.text ?? null;
    const asksN = deckAsks(this.model?.agents ?? [], null).count;
    const textsAt = (lvl) => leftTexts({
      problem, note,
      config: wrong && (lvl === "icons" ? wrong.icons : wrong.text),
      counts: countLabels(s, Date.now(), asksN, lvl === "icons", shared("kit.scene") ?? null),
      digest: digest ? "✓ 00 finished while you focused (00m)" : null,
      short: lvl === "icons",
    });
    const now = Date.now();
    const codex = footerCodex(shared("kit.codexTelemetry"), this.model?.agents ?? [], focused()?.terminal, now);
    const quota = this.cfg?.usage_meter ? usageView(normalizeLimits(codex.limits), null, now) : null;
    // Antigravity's weekly meter: drawn while a pane exists (pollAgy), "Antigravity —" until the first reading.
    const agyPresent = Boolean(this.cfg?.usage_meter) && this.agy.present;
    const agy = agyPresent ? agyView(this.agy.reading, now, this.agy.failed) : null;
    const icons = { claude: this.programIcon("claude"), codex: this.programIcon("codex"), agy: this.programIcon("antigravity") };
    const meterArgs = { usage: this.usage, quota, codex, usageMeter: Boolean(this.cfg?.usage_meter), agy, agyPresent, icons: Object.fromEntries(Object.entries(icons).map(([k, v]) => [k, Boolean(v)])) };
    const left = (lvl, o) => leftPx(textsAt(lvl), metersPx(lvl, { ...meterArgs, drop: o?.drop ?? [] })) + (focusOn(focus) ? 60 : 0);
    const addonButtons = this.stripButtons(now);
    this.addonDrawn = JSON.stringify(addonButtons);
    const update = updateButton(this.updateFound());
    this.updateDrawn = update?.label;
    const railButton = railShown(layout(), this.chosen()) ? null : RAIL_BUTTON;
    const leaveButton = this.retired && layouts().includes(KIT_LAYOUT) ? LEAVE_BUTTON : null;
    const buttons = [update, railButton, leaveButton, ...addonButtons].filter(Boolean); // what strip-fit.js makes room for
    const sharing = shareOn();
    // At the icons level a strip that still doesn't fit loses the share and grid buttons, then its quietest meters (strip-fit.js stripPlan).
    const plan = stripPlan(width, left, sceneName, grid, buttons, sharing, meterCandidates(meterArgs), s.blocked > 0);
    const level = plan.level;
    const shortCounts = level === "icons";
    // Even beside glyph buttons, config.json's problem keeps its words while there is room for them.
    const wordsFit = () => (wrong.text.length - wrong.icons.length) * METRICS.CHAR_PX <= spareRoom(width, left, sceneName, grid, buttons, sharing, plan);
    const wrongText = wrong && (shortCounts && !wordsFit() ? wrong.icons : wrong.text);
    if (wrong) parts.splice(configAt, 0, warn("config-note", wrongText, wrong.tip));
    parts.splice(countsAt, 0, ...(shortCounts ? stripCounts(...countArgs(true)) : fullCounts));
    if (quiet && !shortCounts) parts.splice(countsAt, 0, div().text_color(t.dim).child("all quiet"));
    const pin = pinOf(this.writtenTheme);
    const mode = shared("kit.appearance") ?? null;
    const b = buttonTexts(level, sceneName, grid, sceneLook(pin, mode), buttons, sharing, plan.hide);
    const btn = (id, text, tip, go, say, alert = null, chip = null) => {
      const el = spokenButton(div().id(id), say).px(level === "icons" ? 5 : 8).rounded(4).cursor_pointer().text_color(t.muted)
        .hover((st) => (chip ? st.bg(chip.fill).text_color(chip.ink) : st.text_color(t.foreground)))
        .child(text)
        .when(Boolean(alert), (e) => e.flex().gap(4).child(div().text_color(t.blocked).child(`· ${alert}`)))
        .when(Boolean(chip), (e) => e.py(1).bg(chip.fill).text_color(chip.ink).font_semibold())
        .on_click((_e, bcx) => go(bcx));
      return el.tooltip(tip);
    };
    // Focus <-> grid switch (cmd-shift-g does the same where installed): a request apply() writes.
    const compact = level !== "full";
    // A dropped meter's reading goes into the tooltips of the ones left.
    const dropped = meterCandidates(meterArgs).filter((m) => plan.drop.includes(m.key) && m.line).map((m) => m.line);
    const droppedNote = dropped.length ? `Not shown for room:\n${dropped.join("\n")}` : null;
    const others = Boolean(codex.present || agyPresent);
    const meter = (key, view, provider, id) => {
      if (!view || plan.drop.includes(key)) return null;
      const ident = identOf(level, key, { others, icons: meterArgs.icons });
      return usageItem(t, view, compact, provider, Boolean(ident.label), metersTight(level), { icon: ident.icon ? icons[key] : null, note: droppedNote, id });
    };
    const waiting = (key, text, tip) => (plan.drop.includes(key) ? null : div().flex_none().text_color(t.muted).tooltip([tip, droppedNote].filter(Boolean).join("\n")).child(text));
    const meters = [
      meter("claude", this.usage, others ? METER_TEXT.claude : null, "strip-usage"),
      quota ? meter("codex", quota, METER_TEXT.codex, "strip-usage") : codex.present && this.cfg?.usage_meter
        ? waiting("codex", METER_TEXT.codexWaiting, "Waiting for Codex quota from a live session")
        : null,
      agy ? meter("agy", agy, METER_TEXT.agy, "strip-agy") : agyPresent
        ? waiting("agy", METER_TEXT.agyWaiting, this.agy.failed ? "agy didn't answer; trying again in a few minutes" : "Waiting for Antigravity usage from agy")
        : null,
      codex.focused ? codexContextItem(t, codex.ctxLeft, compact) : null,
    ].filter(Boolean);
    // The needs-you count never shrinks away: the left group keeps at least its text's width, and config.json's problem after it.
    const floorOf = (text) => Math.ceil(text.length * METRICS.CHAR_PX + 8);
    const leftFloor = (s.blocked > 0 ? floorOf(level === "icons" ? `✋ ${s.blocked}` : blockedLabel(s, Date.now())) : 0) + (wrong ? floorOf(wrongText) + (s.blocked > 0 ? METRICS.GAP : 0) : 0);
    const right = [];
    right.push(focusButton(t, focus, Date.now(), () => this.command("focus"), b.focus));
    if (b.share !== null) right.push(shareButton(t, sharing, () => this.command("share"), b.share));
    const extraTexts = [...b.addons]; // in the order of `buttons`
    if (update) right.push(btn("strip-update", extraTexts.shift(), update.tip, (bcx) => this.command("update", bcx), `${update.label[0].toUpperCase()}${update.label.slice(1)}, a newer version is ready`, null, updateChip(t)));
    if (railButton) right.push(btn(railButton.id, extraTexts.shift(), railButton.tip, (bcx) => this.toggleRail(bcx), railButton.say));
    if (leaveButton) right.push(btn(leaveButton.id, extraTexts.shift(), leaveButton.tip, () => run("layout.switch", { name: KIT_LAYOUT }), leaveButton.say));
    // Add-on buttons: a click tells the add-on (kit.addon.press), which does the rest.
    addonButtons.forEach((ab, i) => {
      const words = ab.alert ? extraTexts[i].slice(0, -(ALERT_SEP.length + ab.alert.length)) : extraTexts[i];
      // Its tooltip is the add-on's own words, which can hold a name.
      right.push(btn(`addon-${ab.id}`, words, sharing ? `${ab.label}\nThe rest is hidden while you share your screen.` : ab.tip, () => this.press(ab.id), ab.alert ? `${ab.label}, ${ab.alert.replace(/^✋ (\d+)$/, "$1 need you")}` : ab.label, ab.alert));
    });
    right.push(btn("scene-open", b.scene, sceneTip(sceneName, pin, mode), () => this.command("scenes"), sceneTip(sceneName, pin, mode)));
    if (b.view !== null) right.push(btn("view-switch", b.view, viewTip(grid, shared("kit.viewKey") ?? null), (bcx) => this.command("view-toggle", bcx), viewTip(grid, null)));

    return h_flex().id("root").relative().size_full().bg(t.chrome).px(compact ? 8 : 12).gap(compact ? 8 : 16).items_center()
      .text_size(12)
      .child(h_flex().flex_1().min_w(leftFloor).overflow_hidden().gap(16).items_center().children(parts))
      .when(meters.length > 0, (el) => el.child(h_flex().min_w(0).flex_shrink_1().overflow_hidden().gap(compact ? 6 : 12).items_center().children(meters)))
      .child(h_flex().flex_none().gap(compact ? 4 : 16).items_center().children(right))
      .when(!this.retired, (el) => el.child(this.clickGuard(shared("kit.view") ?? null)));
  }

  /** The strip cut to who needs you (options.js `strip`): its counts, one ⚠ for whatever problem it would have spelled out, and the way back. */
  cutStrip(t, notes, counts) {
    const small = (id, text, say, tip) => spokenButton(div().id(id), say).flex_none().px(5).rounded(4).cursor_pointer().text_color(t.muted)
      .hover((st) => st.text_color(t.foreground)).tooltip(tip).child(text);
    return h_flex().id("root").relative().size_full().bg(t.chrome).px(8).gap(6).items_center().justify_end().text_size(12)
      .children(counts)
      .when(notes.length > 0, (el) => el.child(this.problemNote(t, div().id("strip-problem").flex_none().px(4).text_color(t.foreground).child("⚠"), notes.join("\n"))))
      .child(small("strip-full", "⋯", "Show the whole status strip", "Show the whole strip: counts, meters and buttons.").on_click((_e, bcx) => this.choose(bcx, "strip", "full")))
      .when(!this.retired, (el) => el.child(this.clickGuard(shared("kit.view") ?? null)));
  }

  /**
   * Holds clicks for a moment after `view` shows (click-guard.js). "Outside" this pixel is the whole window, and Herdr
   * hands such a press here before anything under it, so stopping it there keeps it from Herdr's own controls too. The
   * old view's screen keeps the element drawn for it, which lets its clicks through.
   */
  clickGuard(view) {
    this.clicks.drawn(view);
    return div().id(`clicks-${view}`).absolute().top(0).left(0).w(1).h(1)
      .on_size_change(() => this.clicks.shown(view))
      .on_mouse_down_out((_e, cx) => { if (this.clicks.holds(view)) cx.stop_propagation(); });
  }
}
