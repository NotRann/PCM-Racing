import { clamp } from '../core/math';
import type { LifeData, SpotKind } from './lifeData';

export type Clip = 'walk' | SpotKind;

/** One person as the picture needs it, in world coordinates. */
export interface Person {
  x: number;
  y: number;
  z: number;
  heading: number;
  clip: Clip;
  /** Place in the clip, 0 to 1. */
  phase: number;
  /** 0 to 1; decides build, clothes and size. */
  look: number;
  distance: number;
}

/** Metres of path for each walker at full numbers. */
const SPACING = 24;
/** Metres the body moves in one double step; must match tools/people/make.py. */
export const STRIDE = 1.36;
/** Length of the resting clips, seconds. */
const REST_SECONDS: Record<SpotKind, number> = { stand: 7, phone: 6, wait: 8, cook: 2.6, sit: 6 };

const hash = (a: number, b: number): number => {
  let h = Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};

/** A line on the ground with its length at every point. */
export class Path {
  readonly at: number[] = [0];
  readonly length: number;
  readonly box: { x0: number; x1: number; z0: number; z1: number };

  constructor(
    readonly points: readonly number[],
    readonly closed = false,
  ) {
    const n = points.length / 3;
    const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (let i = 0; i < (closed ? n + 1 : n); i++) {
      const [a, b] = [((i + n - 1) % n) * 3, (i % n) * 3];
      if (i > 0) {
        this.at.push(this.at[i - 1] + Math.hypot(points[b] - points[a], points[b + 2] - points[a + 2])); // prettier-ignore
      }
      box.x0 = Math.min(box.x0, points[b]);
      box.x1 = Math.max(box.x1, points[b]);
      box.z0 = Math.min(box.z0, points[b + 2]);
      box.z1 = Math.max(box.z1, points[b + 2]);
    }
    this.box = box;
    this.length = this.at[this.at.length - 1];
  }

  /** Distance from the surrounding rectangle; 0 inside. */
  away(x: number, z: number): number {
    const { x0, x1, z0, z1 } = this.box;
    return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  }

  place(s: number): { x: number; y: number; z: number; heading: number } {
    const t = this.closed ? ((s % this.length) + this.length) % this.length : clamp(s, 0, this.length); // prettier-ignore
    let lo = 0;
    let hi = this.at.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.at[mid] <= t) lo = mid;
      else hi = mid - 1;
    }
    const n = this.points.length / 3;
    const [a, b] = [lo * 3, ((lo + 1) % n) * 3];
    const k = (t - this.at[lo]) / (this.at[lo + 1] - this.at[lo] || 1);
    const p = this.points;
    const dx = p[b] - p[a];
    const dz = p[b + 2] - p[a + 2];
    return {
      x: p[a] + dx * k,
      y: p[a + 1] + (p[b + 1] - p[a + 1]) * k,
      z: p[a + 2] + dz * k,
      heading: Math.atan2(dx, -dz),
    };
  }
}

export interface LifeView {
  x: number;
  y: number;
  z: number;
}

/**
 * People on footways. Where everybody is follows from the time alone: nothing is stored for a
 * person, so nobody has to be created or cleared away, and nobody can be left behind.
 */
export class StreetLife {
  private readonly parts = new Map<string, { walks: Path[]; spots: LifeData['spots']; seed: number }>(); // prettier-ignore

  constructor(
    data: LifeData,
    /** Share of the people that are shown, 0 to 1. */
    private readonly share: number,
    private readonly range: number,
  ) {
    this.add('', data);
  }

  /** People of a sector. They need no tidying up: who is where follows from the time. */
  add(sector: string, data: Pick<LifeData, 'walks' | 'spots'>): void {
    let seed = 0;
    for (const c of sector) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) | 0;
    const walks = data.walks.map((w) => new Path(w.path));
    this.parts.set(sector, { walks, spots: data.spots, seed: (seed & 0xfffff) * 1000 });
  }

  remove(sector: string): void {
    this.parts.delete(sector);
  }

  /** `busy`: 0 to 1, fewer people late at night and in rain. Nearest first, at most `most`. */
  around(view: LifeView, time: number, busy: number, most: number): Person[] {
    const found: Person[] = [];
    const share = this.share * busy;
    const add = (p: Omit<Person, 'distance'>) => {
      const distance = Math.hypot(p.x - view.x, p.y + 1 - view.y, p.z - view.z);
      if (distance < this.range) found.push({ ...p, distance });
    };
    for (const { walks, spots, seed } of this.parts.values()) {
      walks.forEach((path, n) => {
        const i = seed + n;
        if (path.away(view.x, view.z) > this.range) return;
        const count = Math.max(1, Math.round(path.length / SPACING));
        for (let k = 0; k < count; k++) {
          if (hash(i * 131 + 7, k) < share) add(walker(path, i * 131 + k, time));
        }
      });
      spots.forEach(({ kind, at }, n) => {
        const i = seed + n;
        const [x, y, z, heading] = at;
        if (Math.abs(x - view.x) > this.range || Math.abs(z - view.z) > this.range) return;
        // Whoever stands at a cart stays there; others come and go every few minutes.
        const stays = kind === 'cook' || kind === 'sit';
        const visit = stays ? 0 : Math.floor(time / 240 + hash(i, 3));
        if (hash(i, 11 + visit) > (stays ? 0.45 + share * 0.55 : share * 0.85)) return;
        const phase = (time / REST_SECONDS[kind] + hash(i, 5)) % 1;
        add({ x, y, z, heading, clip: kind, phase, look: hash(i, 17 + visit) });
      });
    }
    found.sort((a, b) => a.distance - b.distance);
    return found.length > most ? found.slice(0, most) : found;
  }
}

/** Up and down one path, with a rest at both ends. */
export function walker(path: Path, seed: number, time: number): Omit<Person, 'distance'> {
  const look = hash(seed, 1);
  const speed = 0.95 + hash(seed, 2) * 0.5;
  const rest = 5 + hash(seed, 3) * 22;
  const way = path.length / speed;
  const round = 2 * (way + rest);
  const t = (time + hash(seed, 4) * round) % round;
  const back = t >= way + rest;
  const u = back ? t - way - rest : t;
  const done = Math.min(u, way) * speed;
  const s = back ? path.length - done : done;
  const here = path.place(s);
  // Looks a little ahead, so that corners are walked and not snapped.
  const ahead = path.place(s + (back ? -0.8 : 0.8));
  const behind = path.place(s - (back ? -0.8 : 0.8));
  let heading = Math.atan2(ahead.x - behind.x, -(ahead.z - behind.z));
  const walking = u < way;
  if (!walking) {
    // Turns round during the last second of the rest.
    const k = clamp((u - way - rest + 1.2) / 1.2, 0, 1);
    heading += Math.PI * k * k * (3 - 2 * k);
  }
  // Keeps left, so that people pass each other.
  const aside = 0.17 + hash(seed, 6) * 0.08;
  const side = Math.atan2(ahead.x - behind.x, -(ahead.z - behind.z));
  const turn = walking ? 1 : 1 - 2 * clamp((u - way - rest + 1.2) / 1.2, 0, 1);
  return {
    x: here.x - Math.cos(side) * aside * turn,
    y: here.y,
    z: here.z - Math.sin(side) * aside * turn,
    heading,
    clip: walking ? 'walk' : 'stand',
    phase: walking ? (done / STRIDE) % 1 : ((u - way) / 7) % 1,
    look,
  };
}

/** How many people are about: 1 by day, few after midnight, fewer in rain. */
export function busyness(hours: number, rain: number): number {
  const h = ((hours % 24) + 24) % 24;
  const night = h < 5 ? 0.12 : h < 7 ? 0.12 + ((h - 5) / 2) * 0.88 : h > 21 ? 1 - ((h - 21) / 3) * 0.75 : 1;
  return night * (1 - 0.65 * clamp(rain, 0, 1));
} // prettier-ignore
