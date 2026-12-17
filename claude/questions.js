// The questions (AskUserQuestion) a session has up, oldest first: {id, menu, ask}. Code Mode can put
// up a second one, from another script, behind the first; Claude Code shows them in order. One stays
// until it is answered (PostToolUse names its tool_use_id) or the turn is interrupted or over, whatever
// other scripts' tools run meanwhile. Pure: no I/O.

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * `list` with the question `q` in it. Claude Code sends two events as one goes
 * up, and only PreToolUse has its id: whichever comes second joins the first.
 */
export function questionUp(list, q) {
  const i = list.findIndex((x) => (x.id !== null && x.id === q.id) || ((x.id === null || q.id === null) && same(x.menu, q.menu)));
  if (i < 0) return [...list, q];
  return list.map((x, k) => (k === i ? { ...x, id: x.id ?? q.id } : x));
}

/** `list` without the question answered: the one with `id`, else one whose id never came that asks the same. */
export function questionDone(list, id, menu) {
  let i = id === null ? -1 : list.findIndex((x) => x.id === id);
  if (i < 0) i = list.findIndex((x) => (x.id === null || id === null) && same(x.menu, menu));
  return list.filter((_, k) => k !== i);
}
