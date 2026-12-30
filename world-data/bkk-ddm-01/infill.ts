import type { Corridor } from '../../src/roads/corridor';
import type { BuildingStyle } from '../../src/world/worldFormat';
import { hash, type Plan } from './occupancy';
import { beside } from './world';

interface Input {
  streets: { osm: number; kind: string; width: number }[];
  corridors: Map<string, Corridor>;
  /** 0 to 1: how many of the empty plots are used. */
  share: number;
  free: (e: number, n: number) => boolean;
  put: (ring: Plan[], seed: number, height: number, style: BuildingStyle) => void;
}

/** Depth of the plots behind one another, measured from the street. */
const ROWS = [2.3, 18.5, 35] as const;

/**
 * Fills empty plots along the mapped streets with rows of shop houses, houses and a few blocks.
 * None of them is on any map: they are scenery (ASM-037) and carry an id of their own, FILL-n, so
 * that they are never taken for recorded buildings. Land without streets stays empty.
 */
export function addInfill({ streets, corridors, share, free, put }: Input): void {
  const plot = (c: Corridor, s: number, side: number, near: number, w: number, d: number) => {
    const q = beside(c, s, side * (near + d / 2));
    const f = [Math.sin(q.heading), Math.cos(q.heading)];
    const r = [Math.cos(q.heading), -Math.sin(q.heading)];
    const at = (a: number, b: number): Plan => [
      q.x + f[0] * a + r[0] * b,
      -q.z + f[1] * a + r[1] * b,
    ];
    return { q, at, ring: [at(-w / 2, -d / 2), at(-w / 2, d / 2), at(w / 2, d / 2), at(w / 2, -d / 2)] }; // prettier-ignore
  };
  ROWS.forEach((back, row) => {
    for (const street of streets) {
      const c = corridors.get(`OSM-WAY-${street.osm}`);
      if (!c) continue;
      const quiet = street.kind === 'service' || street.kind === 'residential';
      for (const side of [-1, 1]) {
        let s = 3;
        while (s < c.curve.length - 5) {
          const seed = hash(street.osm % 9973, side, s, row);
          const pick = hash(seed, 3);
          const block = row > 0 && pick > 0.93;
          const shops = !block && (row === 0 ? pick < (quiet ? 0.45 : 0.85) : pick < 0.2);
          const w = block ? 24 + seed * 10 : shops ? (2 + Math.floor(seed * 5)) * 4.2 : 8.5 + seed * 5; // prettier-ignore
          const d = block ? 13.5 : shops ? 11 + hash(seed, 5) * 3 : 9 + hash(seed, 5) * 3;
          if (s + w > c.curve.length - 2 || hash(seed, 7) > share) {
            s += 6;
            continue;
          }
          const { ring, at } = plot(c, s + w / 2, side, reach(c, s + w / 2, side) + back + hash(seed, 9) * 0.8, w, d); // prettier-ignore
          let open = true;
          for (let a = -w / 2 - 1; open && a <= w / 2 + 1; a += 1.7) {
            for (let b = -d / 2 - 0.8; open && b <= d / 2 + 0.8; b += 1.7) open = free(...at(a, b));
          }
          if (!open) {
            s += 3;
            continue;
          }
          const storeys = block ? 5 + Math.floor(seed * 4) : shops ? 2 + Math.floor(hash(seed, 11) * 3.4) : 1 + Math.floor(hash(seed, 11) * 2.2); // prettier-ignore
          put(ring, seed, storeys * 3.3 + 0.6, block ? 'apartment' : shops ? 'shophouse' : 'house');
          s += w + (shops ? 0.4 + (hash(seed, 13) < 0.3 ? 3 : 0) : 1.6 + hash(seed, 13) * 3);
        }
      }
    }
  });
}

/** From the line of a street to its edge. */
const reach = (c: Corridor, s: number, side: number) => {
  const [l, r] = c.paved(s);
  return side < 0 ? -l : r;
};

/** Numbers per block: x, z, width, depth, height, heading, style, seed. */
export const BACKDROP_STRIDE = 8;

const mixed = (e: number, n: number): number => {
  const at = (x: number, y: number) => hash(x * 17, y * 31, 5);
  const [x, y] = [Math.floor(e), Math.floor(n)];
  const [u, v] = [e - x, n - y].map((t) => t * t * (3 - 2 * t));
  const low = at(x, y) + (at(x + 1, y) - at(x, y)) * u;
  return low + (at(x, y + 1) + (at(x + 1, y + 1) - at(x, y + 1)) * u - low) * v;
};

/**
 * The city on the horizon (ASM-038): blocks that are drawn only where no sector is loaded. Towers
 * that the records know stand at their place; everything else is spread by rule and says nothing
 * about the real skyline.
 */
export function backdrop(towers: { e: number; n: number; width: number; height: number; seed: number }[], middle: Plan = [0, 0], reach = 6400): number[] {
  const out: number[] = [];
  const add = (e: number, n: number, w: number, d: number, h: number, turn: number, style: number, seed: number) =>
    out.push(Math.round(e), Math.round(-n), Math.round(w), Math.round(d), Math.round(h), Math.round(turn * 100) / 100, style, Math.round(seed * 1000) / 1000);
  for (const t of towers) add(t.e, t.n, t.width, t.width, t.height, 0.3, t.seed > 0.5 ? 1 : 3, t.seed);
  const most = Math.ceil(reach / 140);
  const [mi, mk] = middle.map((v) => Math.round(v / 140));
  for (let i = mi - most; i <= mi + most; i++) {
    for (let k = mk - most; k <= mk + most; k++) {
      const seed = hash(i, k, 71);
      const e = (i + hash(i, k, 72) * 0.9) * 140;
      const n = (k + hash(i, k, 73) * 0.9) * 140;
      const from = Math.hypot(e - middle[0], n - middle[1]);
      if (from > reach) continue;
      const busy = mixed(e / 1100, n / 1100) * 0.7 + mixed(e / 420, n / 420) * 0.3;
      const tower = busy > 0.55 && seed > 0.45;
      // Far away only what rises above the first rows can be seen.
      if (!tower && (from > 3600 ? seed > 0.25 : seed > 0.8)) continue;
      const h = tower ? 34 + (busy - 0.55) * 420 * hash(i, k, 74) + seed * 24 : 9 + hash(i, k, 74) * 19;
      const w = tower ? 22 + hash(i, k, 75) * 22 : 30 + hash(i, k, 75) * 70;
      add(e, n, w, tower ? 18 + hash(i, k, 76) * 16 : 18 + hash(i, k, 76) * 26, h, hash(i, k, 77) * 1.57, tower ? [1, 1, 2, 3][Math.floor(seed * 16) % 4] : [0, 1, 0, 2][Math.floor(seed * 16) % 4], seed);
    }
  }
  return out;
} // prettier-ignore
