// A space's README, rendered as markdown. herdr-signals opens it as a space's
// first tab (readme.js), so a space with no terminal or Claude left shows it.
// Props: { file } (absolute path). Re-reads every few seconds, so edits show.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { home, props, readTextFile, run, shared, spaces, theme } from "herdr";
import { readmeRunArgs, shellBlocks } from "./shell-blocks.js";

const RELOAD_MS = 3000;

function tilde(path) {
  const h = home();
  return path.startsWith(h + "/") ? "~" + path.slice(h.length) : path;
}

export default class KitReadme extends View {
  init(_props, cx) {
    this.text = null;
    this.document = null;
    this.file = null;
    this.missing = false;
    this.error = null;
    const load = () => cx.spawn(async (cx) => {
      const file = props()?.file;
      const text = file ? await readTextFile(file).catch(() => null) : null;
      const missing = text == null;
      if (file !== props()?.file) return;
      if (text !== this.text || file !== this.file) {
        this.file = file;
        this.error = null;
        const prefix = `https://kit-readme.invalid/${Math.random().toString(36).slice(2)}/`;
        this.document = shellBlocks(text ?? "", prefix);
        this.text = text;
        this.missing = missing;
        cx.notify();
      }
    });
    load();
    cx.timer.every(RELOAD_MS, load);
  }

  openLink(url, cx, file, document) {
    const block = document?.commands.get(url);
    if (!block) {
      cx.open_url(url);
      return;
    }
    if (document !== this.document || file !== this.file || file !== props()?.file) return;
    const space = spaces().find((s) => s.active);
    if (!space || space.machine || !file.startsWith("/")) return;
    try {
      this.error = null;
      run("tab.new", readmeRunArgs(file, space.id, block));
      cx.notify();
    } catch (error) {
      this.error = String(error);
      cx.notify();
    }
  }

  render() {
    const t = theme();
    const file = props()?.file ?? "";
    const document = this.document;
    const where = shared("kit.share") === true ? "folder hidden" : tilde(file); // look.js MASK_FOLDER
    const body = this.missing
      ? div().text_color(t.dim).child(file ? `No README at ${where}` : "No README file given.")
      : TextView.markdown("kit-readme-body", document?.markdown ?? "").selectable(true)
        .when(Boolean(document?.commands.size), (el) => el
          .on_link_click((url, cx) => this.openLink(url, cx, file, document)));
    return v_flex().id("kit-readme").size_full().min_h(0).bg(t.background)
      .child(h_flex().flex_none().h(28).px(16).items_center().border_b(1).border_color(t.border)
        .text_size(11.5).text_color(t.dim).child(where))
      .when(Boolean(this.error), (el) => el.child(div().px(16).text_color(t.foreground).child(shared("kit.share") === true ? "That command didn't start." : this.error)))
      .child(div().id("kit-readme-scroll").flex_1().min_h(0).overflow_y_scrollbar()
        .child(div().max_w(860).px(28).py(20).text_size(13.5).text_color(t.foreground).child(body)));
  }
}
