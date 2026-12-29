import type { Vec3 } from '../core/math';
import type { RoadData, RoadNetwork } from './model';

export interface CurveSample {
  position: Vec3;
  /** Unit tangent in the direction of increasing station. */
  tangent: Vec3;
}

/** A road reference line parameterised by station: horizontal distance from its start. */
export interface ReferenceCurve {
  readonly length: number;
  sample(station: number): CurveSample;
}

const SUBDIVISIONS = 32;

/**
 * Cubic Hermite spline through control points (tangent-continuous). Lines, arcs and clothoids can
 * be added later as further ReferenceCurve implementations.
 */
export class SplineCurve implements ReferenceCurve {
  readonly length: number;
  private readonly knots: number[] = [0];
  private readonly tangents: Vec3[] = [];
  /** Station at each subdivision of the spline parameter. */
  private readonly stations: number[] = [0];

  constructor(
    private readonly points: readonly Vec3[],
    startTangent?: Vec3,
    endTangent?: Vec3,
  ) {
    if (points.length < 2) throw new RangeError('A curve needs at least two points');
    for (let i = 1; i < points.length; i++) {
      const chord = Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
      if (!(chord > 1e-6)) throw new RangeError(`Control points ${i - 1} and ${i} coincide`);
      this.knots.push(this.knots[i - 1] + chord);
    }
    const last = points.length - 1;
    for (let i = 0; i <= last; i++) {
      if (i === 0 && startTangent) this.tangents.push(perHorizontalMetre(startTangent));
      else if (i === last && endTangent) this.tangents.push(perHorizontalMetre(endTangent));
      else this.tangents.push(this.slopeAt(i));
    }
    let total = 0;
    let previous = points[0];
    for (let k = 1; k <= last * SUBDIVISIONS; k++) {
      const p = this.evaluate(k / SUBDIVISIONS).position;
      total += Math.hypot(p.x - previous.x, p.z - previous.z);
      this.stations.push(total);
      previous = p;
    }
    this.length = total;
  }

  sample(station: number): CurveSample {
    const s = Math.min(this.length, Math.max(0, station));
    let lo = 0;
    let hi = this.stations.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.stations[mid] <= s) lo = mid;
      else hi = mid;
    }
    const span = this.stations[hi] - this.stations[lo];
    return this.evaluate((lo + (span > 0 ? (s - this.stations[lo]) / span : 0)) / SUBDIVISIONS);
  }

  /** Quadratic (three-point) slope; one-sided at the ends. */
  private slopeAt(i: number): Vec3 {
    const last = this.points.length - 1;
    const chordSlope = (a: number): Vec3 => {
      const h = this.knots[a + 1] - this.knots[a];
      const p = this.points[a];
      const q = this.points[a + 1];
      return { x: (q.x - p.x) / h, y: (q.y - p.y) / h, z: (q.z - p.z) / h };
    };
    if (i === 0) return chordSlope(0);
    if (i === last) return chordSlope(last - 1);
    const before = chordSlope(i - 1);
    const after = chordSlope(i);
    const h0 = this.knots[i] - this.knots[i - 1];
    const h1 = this.knots[i + 1] - this.knots[i];
    const w = h1 / (h0 + h1);
    return {
      x: before.x * w + after.x * (1 - w),
      y: before.y * w + after.y * (1 - w),
      z: before.z * w + after.z * (1 - w),
    };
  }

  private evaluate(u: number): CurveSample {
    const i = Math.min(this.points.length - 2, Math.floor(u));
    const t = u - i;
    const h = this.knots[i + 1] - this.knots[i];
    const t2 = t * t;
    const t3 = t2 * t;
    const axis = (k: 'x' | 'y' | 'z'): [number, number] => {
      const p0 = this.points[i][k];
      const p1 = this.points[i + 1][k];
      const m0 = this.tangents[i][k] * h;
      const m1 = this.tangents[i + 1][k] * h;
      return [
        (2 * t3 - 3 * t2 + 1) * p0 +
          (t3 - 2 * t2 + t) * m0 +
          (-2 * t3 + 3 * t2) * p1 +
          (t3 - t2) * m1,
        (6 * t2 - 6 * t) * (p0 - p1) + (3 * t2 - 4 * t + 1) * m0 + (3 * t2 - 2 * t) * m1,
      ];
    };
    const [x, dx] = axis('x');
    const [y, dy] = axis('y');
    const [z, dz] = axis('z');
    const n = Math.hypot(dx, dy, dz) || 1;
    return { position: { x, y, z }, tangent: { x: dx / n, y: dy / n, z: dz / n } };
  }
}

function perHorizontalMetre(t: Vec3): Vec3 {
  const h = Math.hypot(t.x, t.z);
  if (!(h > 1e-9)) throw new RangeError('A road tangent cannot be vertical');
  return { x: t.x / h, y: t.y / h, z: t.z / h };
}

/** Builds a road's reference curve in world axes. */
export function roadCurve(network: Pick<RoadNetwork, 'origin'>, road: RoadData): SplineCurve {
  const { east, north } = network.origin;
  const direction = (t?: [number, number, number]) => t && { x: t[0], y: t[2], z: -t[1] };
  return new SplineCurve(
    road.points.map(([e, n, u]) => ({ x: east + e, y: u, z: -(north + n) })),
    direction(road.startTangent),
    direction(road.endTangent),
  );
}

/** Horizontal unit vector pointing right of the direction of travel. */
export function rightOf(tangent: Pick<Vec3, 'x' | 'z'>): { x: number; z: number } {
  const h = Math.hypot(tangent.x, tangent.z) || 1;
  return { x: -tangent.z / h, z: tangent.x / h };
}
