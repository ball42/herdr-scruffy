/** As Herdr's cx.spawn and cx.timer: `owner` may be left out or null, and a view is refused. */
export function refuseOwner(opts) {
  if (opts?.owner != null) throw new Error("opts.owner must be the view that is running, or null; a task cannot yet be owned by another view");
}
