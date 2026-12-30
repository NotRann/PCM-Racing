import type { Corridor } from '../../../src/roads/corridor';
import type { Plan } from '../occupancy';

interface Spot {
  e: number;
  n: number;
  /** Unit vector to the right of the road, in plan. */
  re: number;
  rn: number;
  left: number;
  right: number;
  y: number;
}

/** Where the open roads are on the ground, for everything that has to keep its distance. */
export class RoadField {
  private readonly cells = new Map<number, Spot[]>();
  private static readonly CELL = 24;
  private static readonly PITCH = 3;

  private key(i: number, j: number): number {
    return (i + 4096) * 8192 + j + 4096;
  }

  /** Stretches higher than `below` do not count. */
  add(c: Corridor, below = Infinity): void {
    const steps = Math.max(1, Math.ceil(c.curve.length / RoadField.PITCH));
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * c.curve.length;
      const { position: q, tangent: t } = c.curve.sample(s);
      if (q.y > below) continue;
      const h = Math.hypot(t.x, t.z) || 1;
      const [left, right] = c.paved(s);
      const spot = { e: q.x, n: -q.z, re: -t.z / h, rn: -t.x / h, left, right, y: q.y };
      const k = this.key(Math.floor(spot.e / RoadField.CELL), Math.floor(spot.n / RoadField.CELL));
      const here = this.cells.get(k);
      if (here) here.push(spot);
      else this.cells.set(k, [spot]);
    }
  }

  /** A path of traffic, x, y, z triples, with room for a lorry. */
  addPath(points: readonly number[], half: number, below: number): void {
    for (let i = 0; i + 3 < points.length; i += 3) {
      const [dx, dz] = [points[i + 3] - points[i], points[i + 5] - points[i + 2]];
      const l = Math.hypot(dx, dz) || 1;
      for (let d = 0; d <= l; d += RoadField.PITCH) {
        const y = points[i + 1] + ((points[i + 4] - points[i + 1]) * d) / l;
        if (y > below) continue;
        const spot = { e: points[i] + (dx * d) / l, n: -(points[i + 2] + (dz * d) / l), re: -dz / l, rn: -dx / l, left: -half, right: half, y }; // prettier-ignore
        const k = this.key(Math.floor(spot.e / RoadField.CELL), Math.floor(spot.n / RoadField.CELL)); // prettier-ignore
        const here = this.cells.get(k);
        if (here) here.push(spot);
        else this.cells.set(k, [spot]);
      }
    }
  }

  private *near(e: number, n: number, reach: number): Generator<Spot> {
    const C = RoadField.CELL;
    for (let i = Math.floor((e - reach) / C); i <= Math.floor((e + reach) / C); i++) {
      for (let j = Math.floor((n - reach) / C); j <= Math.floor((n + reach) / C); j++) {
        yield* this.cells.get(this.key(i, j)) ?? [];
      }
    }
  }

  /** Metres to the nearest road edge, 0 on a road, `most` when there is none that close. */
  distance(e: number, n: number, most: number): number {
    let best = most;
    for (const q of this.near(e, n, most + 14)) {
      const side = (e - q.e) * q.re + (n - q.n) * q.rn;
      const along = Math.abs((e - q.e) * q.rn - (n - q.n) * q.re);
      const across = Math.max(q.left - side, side - q.right, 0);
      best = Math.min(best, Math.hypot(across, Math.max(0, along - RoadField.PITCH / 2)));
    }
    return best;
  }

  /** True when a road at about this height covers a place. */
  covers(e: number, n: number, y: number): boolean {
    for (const q of this.near(e, n, 16)) {
      if (Math.abs(q.y - y) > 2) continue;
      const side = (e - q.e) * q.re + (n - q.n) * q.rn;
      const along = Math.abs((e - q.e) * q.rn - (n - q.n) * q.re);
      if (along < RoadField.PITCH && side > q.left - 0.1 && side < q.right + 0.1) return true;
    }
    return false;
  }

  /** Height of the highest road at a place, or null in the open. */
  highest(e: number, n: number, margin: number): number | null {
    let top: number | null = null;
    for (const q of this.near(e, n, 16 + margin)) {
      const side = (e - q.e) * q.re + (n - q.n) * q.rn;
      const along = Math.abs((e - q.e) * q.rn - (n - q.n) * q.re);
      if (along > RoadField.PITCH + margin || side < q.left - margin || side > q.right + margin) continue; // prettier-ignore
      top = Math.max(top ?? 0, q.y);
    }
    return top;
  }

  /** The nearest place at least `gap` beside every road; null when two roads leave no room. */
  clear(p: Plan, gap: number): Plan | null {
    let [e, n] = p;
    for (let round = 0; round < 4; round++) {
      let worst: { by: number; q: Spot; to: number } | null = null;
      for (const q of this.near(e, n, 26)) {
        const along = Math.abs((e - q.e) * q.rn - (n - q.n) * q.re);
        if (along > RoadField.PITCH * 0.6) continue;
        const side = (e - q.e) * q.re + (n - q.n) * q.rn;
        const inside = Math.min(side - q.left + gap, q.right + gap - side);
        if (inside <= 0.02) continue;
        const to = side - q.left < q.right - side ? q.left - gap : q.right + gap;
        if (!worst || inside > worst.by) worst = { by: inside, q, to: to - side };
      }
      if (!worst) return [e, n];
      e += worst.q.re * worst.to;
      n += worst.q.rn * worst.to;
    }
    return null;
  }
}
