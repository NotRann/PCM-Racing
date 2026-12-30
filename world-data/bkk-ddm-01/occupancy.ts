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

const CHUNK = 128;
const EMPTY = 1e9;

/** Which ground is covered by a road, and how low its deck hangs there. */
export class Occupancy {
  private readonly chunks = new Map<number, Float32Array>();
  /** Undersides of every deck over a cell, for tall things that stand below. */
  private readonly decks = new Map<number, Set<number>>();
  private key(e: number, n: number): number {
    return (Math.floor(e / CELL) + 32768) * 65536 + Math.floor(n / CELL) + 32768;
  }
  private slot(e: number, n: number, make: boolean): [Float32Array, number] | null {
    const i = Math.floor(e / CELL) + 32768;
    const j = Math.floor(n / CELL) + 32768;
    const k = Math.floor(i / CHUNK) * 1024 + Math.floor(j / CHUNK);
    let chunk = this.chunks.get(k);
    if (!chunk) {
      if (!make) return null;
      this.chunks.set(k, (chunk = new Float32Array(CHUNK * CHUNK).fill(EMPTY)));
    }
    return [chunk, (i % CHUNK) * CHUNK + (j % CHUNK)];
  }
  /** Marks the ground below a road; only what lies higher than `above`, where that is given. */
  add(c: Corridor, margin: number, deck: number, above = -Infinity): void {
    for (let s = 0; s <= c.curve.length; s += CELL * 0.8) {
      const { position: q, tangent: t } = c.curve.sample(s);
      if (q.y < above) continue;
      const h = Math.hypot(t.x, t.z) || 1;
      const [l, r] = c.paved(s);
      const under = q.y < 4 ? 0 : q.y - deck;
      for (let o = l - margin; o <= r + margin; o += CELL * 0.8) {
        const [e, n] = [q.x - (t.z / h) * o, -(q.z + (t.x / h) * o)];
        const [chunk, i] = this.slot(e, n, true)!;
        chunk[i] = Math.min(chunk[i], under);
        if (under <= 0) continue;
        const k = this.key(e, n);
        const set = this.decks.get(k);
        if (set) set.add(Math.round(under * 2) / 2);
        else this.decks.set(k, new Set([Math.round(under * 2) / 2]));
      }
    }
  }
  /** Covers the ground at a point, as a building does. */
  fill(e: number, n: number): void {
    const [chunk, i] = this.slot(e, n, true)!;
    chunk[i] = 0;
  }
  /** Nothing at all above or on the ground here. */
  open(e: number, n: number): boolean {
    return this.at(e, n) === Infinity;
  }
  /** True when a post from `from` to `to` metres would run into a deck. */
  pierces(e: number, n: number, from: number, to: number): boolean {
    return [...(this.decks.get(this.key(e, n)) ?? [])].some((d) => d > from - 1 && d < to + 1);
  }
  /** Underside of the lowest road at a point; Infinity in the open. */
  at(e: number, n: number): number {
    const slot = this.slot(e, n, false);
    if (!slot) return Infinity;
    const v = slot[0][slot[1]];
    return v >= EMPTY ? Infinity : v;
  }
}
