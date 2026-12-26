// What a notification says while sharing. Herdr's own carry an agent's, a space's or a machine's real name, and any
// mod's may carry a path, so only the kit's own words (masked by whoever posted them, look.js sayToast) are shown as
// they are. Pure: main.js draws it.
import { maskModel, maskName } from "./look.js";

export const HELD = "Its words are hidden while you share your screen.";
const LEVELS = { error: "Something went wrong", warning: "A warning came in", success: "Something finished" };

/** The machine and the command of Herdr's own "needs login" note, else null. */
export function loginOf(p) {
  const m = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body ?? "");
  return m ? { machine: m[1], command: `hc machine login ${m[1]}` } : null;
}

/** What happened to the agent, from the end of Herdr's words (a name comes before it), else from the agent's state. */
function happened(title, status) {
  if (/ needs (you|your \w+)[.!]?$/i.test(title)) return "needs you";
  if (/ finished[.!]?$/i.test(title)) return "finished";
  return { blocked: "needs you", done: "finished" }[status] ?? "has a message";
}

/**
 * {title, body, icon} to show for `p` (the notification's props) while sharing. `model` is the kit's (unmasked), `panes`
 * Herdr's, `said` what the kit itself posted.
 */
export function maskToast(p, { model = null, panes = [], said = [] } = {}) {
  const [title, body] = [p.title ?? "", p.body ?? ""];
  if ((Array.isArray(said) ? said : []).some((n) => n?.title === title && n?.body === body)) return { title, body, icon: p.icon };
  const args = p.action?.args ?? {};
  const terminal = args.terminal ?? (args.pane ? panes.find((x) => x.pane === args.pane)?.terminal : null);
  const at = terminal ? (model?.agents ?? []).findIndex((a) => a.address === terminal) : -1;
  if (at >= 0) {
    const a = maskModel(model, true).agents[at];
    return { title: `${maskName(at)} ${happened(title, a.status)}`, body: a.space_name, icon: p.icon };
  }
  return { title: LEVELS[p.level] ?? "A notification came in", body: HELD, icon: null };
}
