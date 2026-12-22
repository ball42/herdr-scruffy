// Tab as Herdr delivers it, seen in a real window: the window steps to the next Tab stop itself, or a text box types
// it, and on_key_down never hears it. Only a binding in the focused element's own key context comes first.
export const keymap = []; // the app's, so it outlives a test's resetHost

/** cx.bind_keys. */
export function bindKeys(list) {
  keymap.push(...list);
  return list.length;
}

/** Runs what `root` bound to `ks`, from inside a text box when `inBox`. False when nothing did: the window or the box has it. */
export function boundKey(root, ks, cx, inBox = false) {
  const own = root.calls.find(([k]) => k === "key_context")?.[1];
  const context = inBox ? `${own} > Input` : own;
  const action = own && keymap.findLast((b) => b.keystroke === ks && b.context === context)?.action;
  const handler = action && root.calls.find(([k, a]) => k === "on_action" && a === action)?.[2];
  handler?.({ action }, cx);
  return Boolean(handler);
}
