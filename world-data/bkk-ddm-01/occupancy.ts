import type { Corridor } from '../../src/roads/corridor';

/** Side of a cell of ground, metres. */
export const CELL = 2;
export type Plan = [number, number];

/** Repeatable numbers, so every build gives the same city. */
export function hash(...v: number[]): number {
  let h = 2166136261;
  for (const x of v) {
    h = Math.imul(h ^ (Math.round(x * 100) | 0), 16777619);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}

/** Which ground is covered by a road, and how low its deck hangs there. */
export class Occupancy {
  private readonly cells = new Map<number, number>();
  /** Undersides of every deck over a cell, for tall things that stand below. */
  private readonly decks = new Map<number, Set<number>>();
  private key(e: number, n: number): number {
    return (Math.floor(e / CELL) + 32768) * 65536 + Math.floor(n / CELL) + 32768;
  }
  add(c: Corridor, margin: number, deck: number): void {
    for (let s = 0; s <= c.curve.length; s += CELL * 0.8) {
      const { position: q, tangent: t } = c.curve.sample(s);
      const h = Math.hypot(t.x, t.z) || 1;
      const [l, r] = c.paved(s);
      const under = q.y < 4 ? 0 : q.y - deck;
      for (let o = l - margin; o <= r + margin; o += CELL * 0.8) {
        const k = this.key(q.x - (t.z / h) * o, -(q.z + (t.x / h) * o));
        this.cells.set(k, Math.min(this.cells.get(k) ?? Infinity, under));
        if (under <= 0) continue;
        const set = this.decks.get(k);
        if (set) set.add(Math.round(under * 2) / 2);
        else this.decks.set(k, new Set([Math.round(under * 2) / 2]));
      }
    }
  }
  /** Covers the ground at a point, as a building does. */
  fill(e: number, n: number): void {
    this.cells.set(this.key(e, n), 0);
  }
  /** Nothing at all above or on the ground here. */
  open(e: number, n: number): boolean {
    return !this.cells.has(this.key(e, n));
  }
  /** True when a post from `from` to `to` metres would run into a deck. */
  pierces(e: number, n: number, from: number, to: number): boolean {
    return [...(this.decks.get(this.key(e, n)) ?? [])].some((d) => d > from - 1 && d < to + 1);
  }
  /** Underside of the lowest road at a point; Infinity in the open. */
  at(e: number, n: number): number {
    return this.cells.get(this.key(e, n)) ?? Infinity;
  }
}
