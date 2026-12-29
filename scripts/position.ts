import { WorldProjection } from '../src/geography/worldProjection';

/** Matching a map line with published lines. Used by packages 10.2 and 10.3. */
export type V = [x: number, y: number];
export interface Seg {
  a: V;
  b: V;
  za: number;
  zb: number;
  /** Published line this piece belongs to, and the distance along it at `a`. */
  line: string;
  from: number;
}
export interface Rules {
  step: number;
  reach: number;
  maxAngle: number;
  square: boolean;
}
export const RULES: Rules = { step: 10, reach: 25, maxAngle: 20, square: true };

/** Expressway (F = Chaloem Mahanakhon, S = Si Rat) and path numbers that stand for each road. */
export const MATCHES: Record<number, string[]> = {
  1: ['F193', 'F191', 'F185', 'F177'],
  2: ['F170', 'F182', 'F184', 'F188', 'F190'],
  5: ['S259', 'S253', 'S246', 'S229', 'S217', 'S208'],
  6: ['S193', 'S204', 'S207', 'S213', 'S228', 'S244', 'S251'],
  8: ['S263'],
  11: ['F192'],
  12: ['S263', 'S252', 'S250', 'S243'],
  14: ['S253', 'S247', 'S224', 'S216', 'S212', 'S210'],
  15: ['S243'],
  16: ['S222', 'S227', 'S230', 'S225', 'S208'],
  17: ['S223', 'S244'],
  18: ['S221', 'S249'],
  19: ['S220'],
  20: ['S210'],
  21: ['S209', 'S248'],
  22: ['S206'],
  63: ['F176'],
  67: ['F159'],
};

const projection = new WorldProjection();
/** Longitude and latitude to metres east and north, in the projection of the game. */
export const flat = (lon: number, lat: number): V => {
  const w = projection.toWorld({ lon, lat });
  return [w.x, -w.z];
};

export interface Clip {
  d: { a: { route: string }; p: { i: number; c: [number, number, number][] }[] }[];
}
/** Every published line as straight pieces, keyed by expressway letter and path number. */
export function linePieces(clip: Clip): Map<string, Seg[]> {
  const paths = new Map<string, Seg[]>();
  for (const route of clip.d)
    for (const p of route.p) {
      const line = `${route.a.route[0]}${p.i}`;
      const segs = paths.get(line) ?? [];
      let from = 0;
      p.c.slice(1).forEach((q, k) => {
        const o = p.c[k];
        const [a, b] = [flat(o[0], o[1]), flat(q[0], q[1])];
        segs.push({ a, b, za: o[2], zb: q[2], line, from });
        from += Math.hypot(b[0] - a[0], b[1] - a[1]);
      });
      paths.set(line, segs);
    }
  return paths;
}

export interface Station {
  at: number;
  p: V;
  dir: V;
}
/** A point every `step` metres along a line, the first at half a step. */
export function stations(line: [number, number][], step = RULES.step): Station[] {
  const out: Station[] = [];
  let done = 0;
  let next = step / 2;
  const pts = line.map(([lon, lat]) => flat(lon, lat));
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; length > 0 && next <= done + length; next += step) {
      const t = (next - done) / length;
      out.push({
        at: next,
        p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])],
        dir: [(b[0] - a[0]) / length, (b[1] - a[1]) / length],
      });
    }
    done += length;
  }
  return out;
}

export interface Hit {
  d: number;
  /** Positive: the published line lies to the right of the map line. */
  side: number;
  e: number;
  n: number;
  z: number;
  line: string;
  lineAt: number;
}
/** Nearest point of the lines that runs the same way and lies square to the road. */
export function match(s: Station, segs: Seg[], rules: Rules = RULES): Hit | null {
  let best: Hit | null = null;
  for (const { a, b, za, zb, line, from } of segs) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const length = Math.hypot(dx, dy);
    if (length < 0.01) continue;
    const cos = (dx * s.dir[0] + dy * s.dir[1]) / length;
    if (cos < Math.cos((rules.maxAngle * Math.PI) / 180)) continue;
    const raw = ((s.p[0] - a[0]) * dx + (s.p[1] - a[1]) * dy) / length ** 2;
    const t = Math.min(1, Math.max(0, raw));
    const e = a[0] + t * dx - s.p[0];
    const n = a[1] + t * dy - s.p[1];
    const d = Math.hypot(e, n);
    if (d > rules.reach || (best && d >= best.d)) continue;
    const side = e * s.dir[1] - n * s.dir[0];
    best = { d, side, e, n, z: za + t * (zb - za), line, lineAt: from + t * length };
  }
  if (!best || !rules.square) return best;
  const along = Math.abs(best.e * s.dir[0] + best.n * s.dir[1]);
  return along <= Math.max(1.5, 0.35 * best.d) ? best : null;
}
/** Nearest point of the lines, whatever their direction. For crossings. */
export function nearest(p: V, segs: Seg[]): Hit | null {
  let best: Hit | null = null;
  for (const { a, b, za, zb, line, from } of segs) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
    const e = a[0] + t * dx - p[0];
    const n = a[1] + t * dy - p[1];
    const d = Math.hypot(e, n);
    if (!best || d < best.d)
      best = { d, side: 0, e, n, z: za + t * (zb - za), line, lineAt: from + t * Math.sqrt(l2) };
  }
  return best;
}

export const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
export const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
export function stats(d: number[]) {
  const s = [...d].sort((a, b) => a - b);
  const q = (f: number) => {
    const i = f * (s.length - 1);
    const k = Math.floor(i);
    return s[k] + (i - k) * ((s[k + 1] ?? s[k]) - s[k]);
  };
  return {
    mean: r2(mean(s)),
    median: r2(q(0.5)),
    p95: r2(q(0.95)),
    max: r2(s[s.length - 1]),
    rmse: r2(Math.sqrt(mean(s.map((x) => x * x)))),
  };
}
/** Tells whether a point lies inside a ring of points. */
export const within = (ring: V[]) => (point: V) => {
  const [x, y] = point;
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i], ring[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
