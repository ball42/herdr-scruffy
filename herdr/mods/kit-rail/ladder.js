// Where each part of a rail card is, the open one's and a closed one's. Herdr tells a mod how big an element is, never where, and scrolls only to a
// direct child of the list; a card is one child and can be taller than the rail. So the card is drawn as
// pieces, each measured, and a piece's place is worked out from the ones over it. A Tab stop drawn in a piece
// belongs to it (stops.js inPart), so the rail knows what to bring into view for the button with the keyboard. Pure.
import { inPart } from "./stops.js";

export class Ladder {
  /** `wrap(els, key)` makes the element that holds a piece and reports its height into `tall`. */
  constructor(wrap, tall) {
    this.wrap = wrap;
    this.tall = tall; // key -> height in px, kept from draw to draw; "card" is the whole card's
    this.pieces = new Map(); // key -> {key, up, kids, pad, gap}
  }

  /** Starts a draw: `pad` px from the card's top edge to its first piece, `gap` between them. */
  begin(pad, gap) {
    this.pieces.clear();
    this.on = { key: "card", up: null, kids: [], pad, gap };
    this.pieces.set("card", this.on);
  }

  piece(name, make, { pad = 0, gap = 0 } = {}) {
    const up = this.on;
    // A name is its place's, but one already taken in this draw gets a number: two pieces never share a height.
    let key = name;
    for (let n = 2; this.pieces.has(key); n++) key = `${name}~${n}`;
    const own = { key, up, kids: [], pad, gap };
    this.pieces.set(key, own);
    up.kids.push(own);
    this.on = own;
    const was = inPart(key);
    try { return this.wrap(make(), key); } finally { this.on = up; inPart(was); }
  }

  /** {down, h} of the piece `key` from the card's top edge, or null while a height it needs isn't known. */
  place(key) {
    const own = this.pieces.get(key);
    if (!own || !Number.isFinite(this.tall[key])) return null;
    if (!own.up) return { down: 0, h: this.tall[key] };
    const over = own.up.kids.slice(0, own.up.kids.indexOf(own));
    const up = this.place(own.up.key);
    if (!up || !over.every((k) => Number.isFinite(this.tall[k.key]))) return null;
    return { down: up.down + own.up.pad + over.reduce((sum, k) => sum + this.tall[k.key] + own.up.gap, 0), h: this.tall[key] };
  }
}

// The rail card being drawn, set for the length of its draw. The strip's cards and the quiet lines have none, and draw their parts bare.
let live = null;
export const onLadder = (ladder) => { live = ladder; };

/**
 * What `make` draws, as the piece `name` of the card being drawn. When it holds pieces itself they must be all of its
 * children that take room, with `pad` px over the first and `gap` between them.
 */
export const piece = (name, make, inside) => (live ? live.piece(name, make, inside) : make());

/**
 * What of the card to bring into a view `view` px tall, out of `spans` ([{from, to}], px from the card's top, best
 * first): the first that fits, else the top of the last.
 */
export function fitSpan(spans, view) {
  const all = spans.filter(Boolean);
  const fit = all.find((s) => s.to - s.from <= view) ?? all.at(-1);
  return fit ? { down: fit.from, h: Math.min(fit.to - fit.from, view) } : null;
}
