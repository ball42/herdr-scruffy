// kit-jump: type an agent's name to go to it. Opened as a dialog overlay by
// herdr-signals (the jump key). It reads the model herdr-signals publishes
// ("herdr-kit") once when it opens, filters it as you type (jump.js) and, on
// Enter, focuses that agent the way the rail's card click does: a spotlight in
// the grid, else Herdr's own focus.
// With config `past_sessions_command` set (props().past), closed sessions are
// listed under the open ones (past.js): the command runs once as the picker opens,
// a full search once after a pause in the typing, and nothing on a timer.
import { View, div } from "gpui-kit";
import { ScrollHandle, v_flex, h_flex } from "gpui-base";
import { checking, closeOverlay, exec, home, nextCommand, props, run, setShared, shared, spaces, theme } from "herdr";
import { BLUE, ORANGE, cardClick, maskModel, useTheme } from "./look.js";
import { DialogKeys } from "./dialog-keys.js";
import { HEADER, PAD, PAST_ROWS, ROWS, ROW_H, STATES, jumpFilter, jumpRows, jumpStart, jumpStep } from "./jump.js";
import { PAST_SHOWN, SEARCH_PAUSE_MS, ageWords, fill, maskPast, parsePast, pastCommands, pastFilter, pastNote, spaceFor, wantsSearch } from "./past.js";

const LIST_MS = 15_000;
const SEARCH_MS = 30_000;
const PAGE_MS = 60_000;
const NOTE_H = 18; // a past row's second line

/** Goes to the Claude at `address`: a spotlight in the grid when it is in the shown space, else Herdr's focus (which switches spaces). Never opens the grid. */
function go(address) {
  const row = (shared("herdr-kit")?.agents ?? []).find((a) => a.address === address);
  const g = { ...(shared("kit.grid") ?? {}), view: shared("kit.view") };
  if (g.view !== "grid") { run("agent.focus", { terminal: address }); return; }
  const act = cardClick(address, row?.space, g);
  if (act.spotlight) setShared("kit.spotlight", act.spotlight);
  else run("agent.focus", { terminal: address });
}

export default class KitJump extends View {
  init(_props, cx) {
    this.closed = false;
    this.tabs = new DialogKeys(cx, "KitJump");
    this.handle = this.tabs.root;
    this.handle.focus();
    // Built once, here: render only reads these. While sharing the rows carry placeholders
    // (look.js maskModel), so typing matches "Agent 2" and "space B", never a real name. "Claude 2", the older placeholder, still finds it.
    const share = shared("kit.share") === true;
    this.rows = jumpRows(maskModel(shared("herdr-kit"), share)?.agents, share);
    this.state = jumpStart();
    this.scroll = ScrollHandle.new();
    this.share = share;
    this.past = checking() ? null : pastCommands(props()?.past, home()); // {list, search, page}, null when off
    this.recent = []; // the past rows, newest first
    this.found = new Map(); // query -> what the full search found for it
    this.listing = this.past ? "reading" : null; // "reading", "failed" or null
    this.searching = null; // the query a search runs for
    this.searchFailed = false;
    this.opening = null; // the past row being opened
    this.trouble = {}; // key -> why that row didn't open
    // A session that is open now is already in the list above.
    this.open = new Set((shared("herdr-kit")?.agents ?? []).map((a) => a?.session).filter((s) => typeof s === "string"));
    if (this.past) cx.spawn((acx) => this.load(acx));
    // Scripted keys ("kit-jump:down" ...), so a test or the deck can drive it.
    cx.spawn(async (acx) => {
      for (;;) {
        const c = await nextCommand();
        if (this.closed) return;
        this.press({ keystroke: c }, acx);
      }
    });
  }

  async close() {
    this.closed = true;
    this.scroll?.release();
    this.scroll = null;
  }

  /** The list as drawn, open agents then past sessions, worked out once per query and answer. */
  shown() {
    if (this.drawn?.query === this.state.query) return this.drawn;
    const { query } = this.state;
    const live = jumpFilter(this.rows, query);
    const all = this.past ? pastFilter(this.recent, this.found.get(query), query, this.open) : [];
    const past = all.slice(0, PAST_SHOWN);
    this.drawn = { query, live, past, more: all.length - past.length, rows: [...live, ...past] };
    return this.drawn;
  }

  /** Draws what just arrived, keeping the cursor on the row it was on. */
  refresh(cx) {
    const { rows } = this.shown();
    const key = rows[this.state.index]?.key ?? rows[this.state.index]?.address;
    this.drawn = null;
    const at = key === undefined ? -1 : this.shown().rows.findIndex((r) => (r.key ?? r.address) === key);
    this.state = { ...this.state, index: at < 0 ? 0 : at };
    cx.notify();
  }

  /** Runs one of the past commands: its rows, or null when it failed or printed something else. */
  async ask(argv, timeout) {
    const r = await exec(argv[0], argv.slice(1), { timeout }).catch(() => null);
    return r?.code === 0 ? parsePast(r.stdout, this.past.page !== null) : null;
  }

  async load(cx) {
    const rows = await this.ask(this.past.list, LIST_MS);
    if (this.closed) return;
    this.listing = rows ? null : "failed";
    this.recent = this.share ? maskPast(rows ?? []) : rows ?? [];
    this.refresh(cx);
  }

  /** After a change of the typed text: one full search once the typing pauses. None while sharing, when names can't be matched. */
  later(cx) {
    this.pause?.cancel();
    this.pause = null;
    this.searchFailed = false;
    if (!this.past?.search || this.share || !wantsSearch(this.state.query)) return;
    this.pause = cx.timer.after(SEARCH_PAUSE_MS, (tcx) => { this.pause = null; tcx.spawn((acx) => this.search(acx)); });
  }

  /** The full search for what is typed now. One runs at a time, and its rows are kept under its own query, so a late answer never shows for newer typing. */
  async search(cx) {
    const query = this.state.query;
    if (this.closed || this.searching !== null || !wantsSearch(query) || this.found.has(query)) return;
    this.searching = query;
    cx.notify();
    const rows = await this.ask(fill(this.past.search, "{query}", query.trim()), SEARCH_MS);
    this.searching = null;
    if (this.closed) return;
    if (rows) this.found.set(query, rows);
    if (this.state.query === query) { this.searchFailed = !rows; this.refresh(cx); return; }
    // Typed on meanwhile: the newer words get their own search, unless their pause is still running.
    cx.notify();
    if (!this.pause) await this.search(cx);
  }

  /** Enter on a past session: a tab in its folder with it resumed, or its saved page. The picker closes once that worked, and says so on the row when it didn't. */
  async reopen(row, cx) {
    if (this.opening) return;
    this.opening = row.key;
    delete this.trouble[row.key];
    cx.notify();
    const why = row.argv ? await this.resume(row) : await this.page(row);
    this.opening = null;
    if (this.closed) return;
    if (why === null) { this.finish(); return; }
    this.trouble[row.key] = why;
    cx.notify();
  }

  async resume(row) {
    const there = await exec("test", ["-d", row.path], { timeout: LIST_MS }).catch(() => null);
    if (this.closed) return null; // Esc while it looked: nothing opens
    if (there?.code !== 0) {
      if (!this.past.page) return "its folder is gone, so it can't be resumed";
      // From here on it is a row that can only be read.
      row.argv = null;
      row.why = "its folder is gone";
      return "its folder is gone · enter opens the transcript";
    }
    const space = spaceFor(spaces(), row.path, home());
    try {
      if (space === null) run("space.new", { folder: row.path, argv: row.argv });
      else run("tab.new", { space, folder: row.path, argv: row.argv });
      return null;
    } catch {
      return "no tab opened · enter tries again";
    }
  }

  async page(row) {
    const argv = fill(this.past.page, "{id}", row.id);
    const r = await exec(argv[0], argv.slice(1), { timeout: PAGE_MS }).catch(() => null);
    return r?.code === 0 ? null : "the transcript didn't open · enter tries again";
  }

  finish() {
    this.closed = true;
    closeOverlay(props()?.overlay);
  }

  press(ev, cx) {
    const r = jumpStep(this.state, ev, this.rows, this.shown().rows);
    if (!r.handled) return false;
    const moved = r.state.index !== this.state.index;
    const typed = r.state.query !== this.state.query;
    this.state = r.state;
    if (moved) this.scroll?.scroll_to_item(this.childOf(r.state.index));
    if (typed) this.later(cx);
    if (r.past) cx.spawn((acx) => this.reopen(r.past, acx));
    if (r.pick) go(r.pick);
    if (r.close) this.finish(); else cx.notify();
    return true;
  }

  /** The place of row `index` among the list's children, which hold the two headings too. */
  childOf(index) {
    if (!this.past) return index;
    const { live } = this.shown();
    if (index === 0) return 0; // the heading above it shows too
    return index + (live.length ? 1 : 0) + (index >= live.length ? 1 : 0);
  }

  key(e, cx) {
    if (this.tabs.key(e.keystroke, cx)) return;
    if (this.press(e, cx)) cx.stop_propagation();
  }

  /** One row: the state's glyph and word (never colour alone), the name, then the space. */
  row(t, a, i) {
    const here = i === this.state.index;
    const tone = a.state === "blocked" || a.state === "stopped" ? ORANGE : a.state === "done" ? BLUE : a.state === "working" ? t.working : t.dim;
    const s = STATES[a.state];
    return h_flex().id(`jump-${a.address}`).items_center().gap(10).flex_none().h(ROW_H).px(10).rounded(6).cursor_pointer()
      .bg(here ? t.hover : t.background)
      .role("list_box_option").accessibility_label([a.name, s.word, a.space].filter(Boolean).join(", ")).aria_selected(here)
      .when(here, (el) => el.aria_active_descendant())
      .on_click((_e, cx) => { this.state = { ...this.state, index: i }; this.press({ keystroke: "enter" }, cx); })
      .child(h_flex().flex_none().w(76).gap(5).items_center().text_size(12).text_color(tone)
        .child(div().flex_none().font_semibold().child(s.glyph))
        .child(div().child(s.word)))
      .child(div().flex_1().min_w(0).truncate().text_size(14).text_color(here ? t.foreground : t.muted).child(a.name))
      .child(div().flex_none().max_w(180).truncate().text_size(12).text_color(t.dim).child(a.space));
  }

  /**
   * One past session: ↻ and "resume", or ☰ and "saved" when it can only be read,
   * then its name, project and age. The row under the cursor says how long it is
   * before Enter resumes it, so a first click only puts the cursor there.
   */
  pastRow(t, r, i, now) {
    const here = i === this.state.index;
    const note = this.opening === r.key ? "opening…" : this.trouble[r.key] ?? pastNote(r, here);
    const say = [r.name, "past session", r.argv ? "resume" : "saved", r.space, ageWords(r.at, now), note?.replaceAll(" · ", ", ")].filter(Boolean).join(", ");
    return v_flex().id(r.key).justify_center().flex_none().h(note ? ROW_H + NOTE_H : ROW_H).px(here ? 8 : 10).rounded(6).cursor_pointer()
      .bg(here ? t.hover : t.background)
      .when(here, (el) => el.border_2().border_color(t.accent))
      .role("list_box_option").accessibility_label(say).aria_selected(here)
      .when(here, (el) => el.aria_active_descendant())
      .on_click((_e, cx) => {
        if (here) { this.press({ keystroke: "enter" }, cx); return; }
        this.state = { ...this.state, index: i };
        cx.notify();
      })
      .child(h_flex().items_center().gap(10)
        .child(h_flex().flex_none().w(76).gap(5).items_center().text_size(12).text_color(t.muted)
          .child(div().flex_none().font_semibold().child(r.argv ? "↻" : "☰"))
          .child(div().child(r.argv ? "resume" : "saved")))
        .child(div().flex_1().min_w(0).truncate().text_size(14).text_color(here ? t.foreground : t.muted).child(r.name))
        .child(div().flex_none().max_w(220).truncate().text_size(12).text_color(t.dim).child([r.space, ageWords(r.at, now)].filter(Boolean).join(" · "))))
      .when(Boolean(note), (el) => el.child(div().pl(86).truncate().text_size(12).text_color(t.muted).child(note)));
  }

  /** The past sessions' heading, which also says what is still being read. */
  pastHeading() {
    if (this.listing === "reading") return "Past sessions · reading…";
    if (this.searching !== null) return "Past sessions · searching…";
    if (this.listing === "failed") return "Past sessions · the command that lists them failed";
    if (this.searchFailed) return "Past sessions · the full search failed, so only titles are matched";
    return "Past sessions";
  }

  render(cx) {
    const t = theme();
    useTheme(t, shared("kit.scene"), shared("kit.tones"));
    const { live, past, more } = this.shown();
    const label = (s) => div().flex_none().h(22).px(10).text_size(12).text_color(t.dim).child(s);
    // What stands where rows would. With no row at all it is what a screen reader reads as the picker has the keyboard.
    const quiet = (s) => div().id("jump-note").role("status").accessibility_label(s.replaceAll(" · ", ", "))
      .when(!live.length && !past.length, (el) => el.aria_active_descendant()).flex_none().text_size(13).text_color(t.dim).px(10).py(8).child(s);
    const list = v_flex().id("kit-jump-scroll").role("list_box").accessibility_label(this.past ? "Agents and past sessions" : "Agents").h((this.past ? PAST_ROWS : ROWS) * ROW_H + 2 * PAD).flex_none().p(PAD)
      .overflow_y_scrollbar().when(this.scroll !== null, (el) => el.track_scroll(this.scroll));
    if (this.past && live.length) list.child(label("Open now"));
    for (let i = 0; i < live.length; i++) list.child(this.row(t, live[i], i));
    if (this.past) {
      const now = Date.now();
      list.child(label(this.pastHeading()));
      for (let i = 0; i < past.length; i++) list.child(this.pastRow(t, past[i], live.length + i, now));
      if (more > 0) list.child(quiet(`${more} more · type to narrow`));
      if (!past.length && !this.listing && this.searching === null) list.child(quiet(this.state.query ? "no past session matches" : "no past sessions"));
    } else if (!live.length) list.child(quiet(this.rows.length ? "no agent matches" : "no agents yet"));
    const { query } = this.state;
    const hint = this.past ? "start typing a name, open or past" : "start typing a name";
    const head = v_flex().flex_none().h(HEADER).px(PAD + 10).pt(12).gap(4)
      .child(h_flex().items_center().gap(6)
        .child(div().flex_1().text_size(20).font_semibold().text_color(t.foreground).child("Jump to"))
        .child(div().text_size(12).text_color(t.dim).child("type to filter · arrows move · enter goes · esc closes")))
      .child(div().id("jump-query").role("search_input").accessibility_label(query ? `Typed: ${query}` : `Nothing typed: ${hint}`)
        .text_size(14).text_color(query ? t.foreground : t.dim).child(query ? `${query}▏` : `${hint}…`));
    const root = this.tabs.open(v_flex().id("kit-jump").size_full().min_h(0).bg(t.background).role("dialog").accessibility_label("Jump to an agent"), (e, kcx) => this.key(e, kcx))
      .child(head)
      .child(list);
    return this.tabs.shut(root, cx);
  }
}
