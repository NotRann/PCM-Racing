import { clamp, lerp, type Vec3 } from '../core/math';
import type { CurveSample, ReferenceCurve } from './referenceCurve';

/**
 * Roads whose width changes along the way: lanes appear, end, leave and join. A corridor is built
 * from a map line, a height profile and a list of lanes. Each input can be replaced on its own.
 *
 * Plan coordinates are [east, north] in metres. Lanes are counted from the right edge, because exits
 * and joints in this network are on the left, so lane 1 keeps its number along the whole road.
 */
export type PlanPoint = readonly [east: number, north: number];

export interface LaneSpan {
  /** 1 is the rightmost lane. */
  index: number;
  from: number;
  to: number;
  /** Length of the taper at each end; 0 means the lane starts or ends at full width. */
  taperIn: number;
  taperOut: number;
}

export type CorridorEnd =
  | { kind: 'free' }
  /** The next corridor carries on from the same line and the same right edge. */
  | { kind: 'continues'; road: string }
  /** Leaves or joins on the left of another corridor. `step` lanes are handed over at full width. */
  | {
      kind: 'beside';
      road: string;
      closed: boolean;
      /** Station of the joint on the other road's line, where it passes the place more than once. */ at?: number;
    };

export interface CorridorSpec {
  id: string;
  line: PlanPoint[];
  /** [station on `line`, height]. */
  heights: [number, number][];
  laneWidth: number;
  lanes: LaneSpan[];
  /** Lane widths to the right of the map line. */
  rightLanes: number;
  /** Paved width beside the lanes, as at a toll plaza: [station, metres] on each side. */
  apron?: { left: [number, number][]; right: [number, number][] };
  /** A road beside this one that shares its median barrier. */
  median?: string;
  /** Roads at the same height that this one has to stay to the left of. */
  leftOf?: string[];
  start: CorridorEnd;
  end: CorridorEnd;
  /** Right edge of the first lane along the road, [station on `line`, metres]; replaces `rightLanes`. */
  right?: [number, number][];
  /** Lanes on the right that run against the line; 0 for a one-way road. */
  against?: number;
  /** Share of the full width that there is room for, [station on `line`, 0 to 1]. */
  squeeze?: [number, number][];
  /** Paved width beside the outer lanes, [left, right], where it differs from the settings. */
  shoulders?: [number, number];
  /** Where it differs from the settings. */
  smoothing?: number;
  /** Free ends carry on straight, so that smoothing does not draw them in. */
  straightEnds?: boolean;
  /** Exact places of the ends, where the road carries on in one that is already built. */
  pin?: { start?: Vec3; end?: Vec3 };
}

export interface CorridorSettings {
  shoulderLeft: number;
  shoulderRight: number;
  edgeGap: number;
  lineSmoothing: number;
  profileSmoothing: number;
  settle: number;
}

/** Where a corridor runs beside another one without a barrier between them. */
export interface Opening {
  road: string;
  /** Stations on this corridor. */
  from: number;
  to: number;
  closed: boolean;
}

const STEP = 2.5;
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a || 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
};

export class PolylineCurve implements ReferenceCurve {
  readonly length: number;
  private readonly s: number[] = [0];
  constructor(readonly points: readonly Vec3[]) {
    for (let i = 1; i < points.length; i++) {
      this.s.push(
        this.s[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z),
      );
    }
    this.length = this.s[this.s.length - 1];
  }

  station(index: number): number {
    return this.s[index];
  }

  private locate(s: number): [number, number] {
    let lo = 0;
    let hi = this.s.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.s[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return [lo, (s - this.s[lo]) / (this.s[lo + 1] - this.s[lo] || 1)];
  }

  private tangentAt(i: number): Vec3 {
    const a = this.points[Math.max(0, i - 1)];
    const b = this.points[Math.min(this.points.length - 1, i + 1)];
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const l = Math.hypot(d.x, d.y, d.z) || 1;
    return { x: d.x / l, y: d.y / l, z: d.z / l };
  }

  /** Stations beyond the ends continue in a straight line. */
  sample(s: number): CurveSample {
    const [i, t] = this.locate(s);
    const a = this.points[i];
    const b = this.points[i + 1];
    const u = clamp(t, 0, 1);
    const ta = this.tangentAt(i);
    const tb = this.tangentAt(i + 1);
    const m = { x: lerp(ta.x, tb.x, u), y: lerp(ta.y, tb.y, u), z: lerp(ta.z, tb.z, u) };
    const l = Math.hypot(m.x, m.y, m.z) || 1;
    return {
      position: { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, t) },
      tangent: { x: m.x / l, y: m.y / l, z: m.z / l },
    };
  }

  /** Nearest station and the distance to the left of the line. `near` limits the search. */
  project(x: number, z: number, near?: number, window = 60): { s: number; left: number } {
    let best = Infinity;
    let at = { s: 0, left: 0 };
    const last = this.points.length - 2;
    for (let i = 0; i <= last; i++) {
      if (near !== undefined && Math.abs(this.s[i] - near) > window) continue;
      const a = this.points[i];
      const b = this.points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const q = dx * dx + dz * dz || 1e-9;
      let t = ((x - a.x) * dx + (z - a.z) * dz) / q;
      if (i > 0) t = Math.max(0, t);
      if (i < last) t = Math.min(1, t);
      const px = x - a.x - dx * t;
      const pz = z - a.z - dz * t;
      const d = Math.hypot(px, pz);
      if (d < best) {
        best = d;
        const l = Math.sqrt(q);
        at = { s: this.s[i] + t * l, left: (dz * px - dx * pz) / l };
      }
    }
    return at;
  }
}

export class Corridor {
  curve!: PolylineCurve;
  /** Station on the source line for every curve point. */
  source: number[] = [];
  readonly openings: Opening[] = [];
  /** Where another corridor is attached, on this corridor's right side. */
  besideStart: Opening | null = null;
  besideEnd: Opening | null = null;
  /** Distance of the first lane's right edge from the line, as [station, metres]. */
  rightEdge: [number, number][] = [];
  /** Paved strip added on the right up to the neighbour, as [station, metres]. */
  gore: [number, number][] = [];
  /** Largest sideways move away from the smoothed map line. */
  moved = 0;

  constructor(
    readonly spec: CorridorSpec,
    private readonly settings: CorridorSettings,
  ) {}

  get id(): string {
    return this.spec.id;
  }

  get shoulders(): readonly [left: number, right: number] {
    return this.spec.shoulders ?? [this.settings.shoulderLeft, this.settings.shoulderRight];
  }

  toSource(s: number): number {
    return this.interpolateSource(
      (i) => this.curve.station(i),
      (i) => this.source[i],
      s,
    );
  }

  fromSource(s: number): number {
    return this.interpolateSource(
      (i) => this.source[i],
      (i) => this.curve.station(i),
      s,
    );
  }

  private interpolateSource(x: (i: number) => number, y: (i: number) => number, v: number): number {
    const n = this.source.length;
    let lo = 0;
    let hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (x(mid) <= v) lo = mid;
      else hi = mid - 1;
    }
    return y(lo) + ((v - x(lo)) / (x(lo + 1) - x(lo) || 1)) * (y(lo + 1) - y(lo));
  }

  /** Width of lane `index` at source station `u`, metres. */
  laneWidthAt(index: number, u: number): number {
    let w = 0;
    for (const l of this.spec.lanes) {
      if (l.index !== index || u < l.from - 1e-6 || u > l.to + 1e-6) continue;
      const a = l.taperIn > 0 ? smoothstep(l.from, l.from + l.taperIn, u) : 1;
      const b = l.taperOut > 0 ? 1 - smoothstep(l.to - l.taperOut, l.to, u) : 1;
      w = Math.max(w, Math.min(a, b));
    }
    const { squeeze } = this.spec;
    return w * this.spec.laneWidth * (squeeze ? table(squeeze, u) : 1);
  }

  get laneCount(): number {
    return Math.max(...this.spec.lanes.map((l) => l.index));
  }

  rightAt(s: number): number {
    return table(this.rightEdge, s);
  }

  /** Lateral offsets of lane boundaries from right to left; positive is right of the line. */
  boundaries(s: number): number[] {
    const u = this.toSource(s);
    const out = [this.rightAt(s)];
    for (let i = 1; i <= this.laneCount; i++) out.push(out[i - 1] - this.laneWidthAt(i, u));
    return out;
  }

  /** Paved edges at a station, as lateral offsets [left, right]. */
  paved(s: number): [number, number] {
    const b = this.boundaries(s);
    const [left, right] = this.apron(s);
    return [
      b[b.length - 1] - this.shoulders[0] - left,
      b[0] + (this.gore.length > 0 ? table(this.gore, s) : this.shoulders[1]) + right,
    ];
  }

  apron(s: number): [left: number, right: number] {
    const { apron } = this.spec;
    if (!apron) return [0, 0];
    const u = this.toSource(s);
    return [table(apron.left, u), table(apron.right, u)];
  }
}

/** Piecewise linear lookup, constant beyond the ends. */
export function table(rows: readonly (readonly [number, number])[], x: number): number {
  if (rows.length === 0) return 0;
  if (x <= rows[0][0]) return rows[0][1];
  let lo = 0;
  let hi = rows.length - 1;
  if (x >= rows[hi][0]) return rows[hi][1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (rows[mid][0] <= x) lo = mid;
    else hi = mid;
  }
  return lerp(rows[lo][1], rows[hi][1], (x - rows[lo][0]) / (rows[hi][0] - rows[lo][0] || 1));
}

interface Raw {
  line: PlanPoint[];
  station: number[];
  length: number;
}

const rawOf = (line: PlanPoint[]): Raw => {
  const station = [0];
  for (let i = 1; i < line.length; i++) {
    station.push(
      station[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]),
    );
  }
  return { line, station, length: station[station.length - 1] };
};

const pointAt = (r: Raw, s: number): PlanPoint => {
  let i = 1;
  while (i < r.station.length - 1 && r.station[i] < s) i++;
  const t = (s - r.station[i - 1]) / (r.station[i] - r.station[i - 1] || 1);
  const a = r.line[i - 1];
  const b = r.line[i];
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
};

/** A smooth maximum of `value` and `least`. */
const atLeast = (value: number, least: number, softness: number): number => {
  const x = (value - least) / softness;
  return least + softness * (x > 30 ? x : Math.log1p(Math.exp(x)));
};

function blur(points: Vec3[], passes: number): void {
  for (let pass = 0; pass < passes; pass++) {
    const before = points.map((p) => ({ x: p.x, z: p.z }));
    for (let i = 4; i < points.length - 4; i++) {
      points[i].x = (before[i - 1].x + 2 * before[i].x + before[i + 1].x) / 4;
      points[i].z = (before[i - 1].z + 2 * before[i].z + before[i + 1].z) / 4;
    }
  }
}

/** Softens the bend where a ramp turns away, without moving its first few metres. */
function ease(points: Vec3[], atStart: boolean, reach: number): void {
  const at = (i: number) => (atStart ? i : points.length - 1 - i);
  for (let pass = 0; pass < 24; pass++) {
    const before = points.map((p) => ({ x: p.x, z: p.z }));
    for (let i = 3; i < reach; i++) {
      const [a, b, c] = [before[at(i - 1)], before[at(i)], before[at(i + 1)]];
      const k = 0.5 * Math.min(1, (i - 2) / 6, (reach - i) / 6);
      const p = points[at(i)];
      p.x = b.x + k * ((a.x + c.x) / 2 - b.x);
      p.z = b.z + k * ((a.z + c.z) / 2 - b.z);
    }
  }
}

/** Builds all corridors; the order of `specs` does not matter. */
export function buildCorridors(
  specs: CorridorSpec[],
  settings: CorridorSettings,
  /** Finished corridors that new ones may leave or join. */
  existing: ReadonlyMap<string, Corridor> = new Map(),
): Map<string, Corridor> {
  const byId = new Map(specs.map((s) => [s.id, s]));
  const raw = new Map(specs.map((s) => [s.id, rawOf(s.line)]));
  const out = new Map<string, Corridor>();
  const busy = new Set<string>();
  const get = (id: string): Corridor => {
    const done = out.get(id) ?? existing.get(id);
    if (done) return done;
    const spec = byId.get(id);
    if (!spec) throw new Error(`Unknown corridor ${id}`);
    // Two roads that hang on each other at different ends: the place far from the joint is enough.
    if (busy.has(id)) return build({ ...spec, start: { kind: 'free' }, end: { kind: 'free' } });
    busy.add(id);
    const corridor = build(spec);
    out.set(id, corridor);
    return corridor;
  };

  /** The map line and heights of a road, prolonged by the roads it carries on into. */
  const prolonged = (spec: CorridorSpec) => {
    const own = raw.get(spec.id)!;
    const REACH = 90;
    const before = spec.start.kind === 'continues' ? spec.start.road : null;
    const after = spec.end.kind === 'continues' ? spec.end.road : null;
    const plan = (u: number): PlanPoint => {
      if (u < 0 && before) {
        const r = raw.get(before)!;
        return pointAt(r, Math.max(0, r.length + u));
      }
      if (u > own.length && after) {
        const r = raw.get(after)!;
        return pointAt(r, Math.min(r.length, u - own.length));
      }
      if (spec.straightEnds && (u < 0 || u > own.length)) {
        // The direction over the last ten metres, not that of a tiny last piece.
        const reach = Math.min(10, own.length);
        const [a, b] = u < 0 ? [pointAt(own, 0), pointAt(own, reach)] : [pointAt(own, own.length), pointAt(own, own.length - reach)]; // prettier-ignore
        const d = (u < 0 ? -u : u - own.length) / reach;
        return [a[0] + (a[0] - b[0]) * d, a[1] + (a[1] - b[1]) * d];
      }
      return pointAt(own, u);
    };
    const height = (u: number): number => {
      if (u < 0 && before) {
        return table(byId.get(before)!.heights, raw.get(before)!.length + u);
      }
      if (u > own.length && after) return table(byId.get(after)!.heights, u - own.length);
      return table(spec.heights, u);
    };
    return { own, plan, height, REACH };
  };

  const build = (spec: CorridorSpec): Corridor => {
    const corridor = new Corridor(spec, settings);
    const { own, plan, height } = prolonged(spec);
    const count = Math.max(2, Math.round(own.length / STEP));
    corridor.source = Array.from({ length: count + 1 }, (_, i) => (i / count) * own.length);
    const gauss = (f: (u: number) => number, u: number, sigma: number) => {
      let sum = 0;
      let weight = 0;
      for (let k = -8; k <= 8; k++) {
        const d = (k / 8) * 2.6;
        const w = Math.exp(-(d * d) / 2);
        sum += f(u + d * sigma) * w;
        weight += w;
      }
      return sum / weight;
    };
    const smoothing = spec.smoothing ?? settings.lineSmoothing;
    const points: Vec3[] = corridor.source.map((u) => ({
      x: gauss((v) => plan(v)[0], u, smoothing),
      y: gauss(height, u, settings.profileSmoothing),
      z: -gauss((v) => plan(v)[1], u, smoothing),
    }));
    for (const [end, at] of [
      [spec.pin?.start, 0],
      [spec.pin?.end, count],
    ] as const) {
      if (!end) continue;
      const d = { x: end.x - points[at].x, y: end.y - points[at].y, z: end.z - points[at].z };
      points.forEach((p, i) => {
        const k = 1 - smoothstep(0, 90, Math.abs(corridor.source[i] - corridor.source[at]));
        p.x += d.x * k;
        p.y += d.y * k;
        p.z += d.z * k;
      });
    }

    const base = spec.rightLanes * spec.laneWidth;
    const right = corridor.source.map((u) => (spec.right ? table(spec.right, u) : base));
    const blendRight = (road: string, atStart: boolean) => {
      const other = byId.get(road)!;
      const wanted = other.rightLanes * other.laneWidth;
      // The wider road keeps its edge; the narrower one approaches it.
      if (other.rightLanes < spec.rightLanes) return;
      corridor.source.forEach((u, i) => {
        const d = atStart ? u : own.length - u;
        right[i] = lerp(wanted, right[i], smoothstep(0, 90, d));
      });
    };
    if (spec.start.kind === 'continues') blendRight(spec.start.road, true);
    if (spec.end.kind === 'continues') blendRight(spec.end.road, false);

    if (spec.median) {
      const other = rawOf(byId.get(spec.median)!.line);
      const curve = new PolylineCurve(other.line.map(([e, n]) => ({ x: e, y: 0, z: -n })));
      const limit = points.map((p) => {
        const { left } = curve.project(p.x, p.z);
        // The other road runs the other way, so this road is on its right.
        const gap = -left;
        if (gap < 4 || gap > 30) return Infinity;
        return gap / 2 - settings.edgeGap / 2 - settings.shoulderRight;
      });
      limit.forEach((_, i) => {
        // Nearby limits count too, or the edge would jump.
        const near = Math.min(...limit.slice(Math.max(0, i - 8), i + 9));
        right[i] = Math.min(right[i], near);
      });
      const smooth = right.map((_, i) => {
        const part = right.slice(Math.max(0, i - 8), i + 9);
        return part.reduce((a, b) => a + b, 0) / part.length;
      });
      smooth.forEach((v, i) => (right[i] = v));
    }

    const gore: (number | null)[] = corridor.source.map(() => null);
    const place = (atStart: boolean, end: CorridorEnd) => {
      if (end.kind !== 'beside') return;
      const main = get(end.road);
      const order = corridor.source.map((_, i) => (atStart ? i : count - i));
      const first = points[order[0]];
      const hint = end.at === undefined ? undefined : main.fromSource(end.at);
      let near = main.curve.project(first.x, first.z, hint, 90).s;
      const joint = near;
      let nose: number | null = null;
      let settled = 0;
      let reach = 0;
      const last = { mainStation: joint };
      const before = points.map((q) => ({ ...q }));
      let at = order[0];
      for (const i of order) {
        const u = corridor.source[i];
        const away = atStart ? u : own.length - u;
        const p = points[i];
        const hit = main.curve.project(p.x, p.z, near, 25);
        // The other road stops before this one has turned away from it.
        if (away > 1 && (atStart ? hit.s > main.curve.length + 1 : hit.s < -1)) break;
        near = hit.s;
        // Just beyond the joint, where the lanes that were handed over no longer belong to the main.
        const probe = atStart ? Math.max(hit.s, joint + 0.4) : Math.min(hit.s, joint - 0.4);
        const edge = -main.boundaries(probe)[main.laneCount];
        const gap = 1.7 * smoothstep(12, 80, away);
        const least = edge + gap + right[i];
        const k = 1.2;
        const left = away === 0 ? least : atLeast(hit.left, least, k);
        const keep = smoothstep(0, 12, away);
        const placed = lerp(least, left, keep);
        const m = main.curve.sample(hit.s);
        const h = Math.hypot(m.tangent.x, m.tangent.z) || 1;
        const moved = placed - hit.left;
        at = i;
        points[i] = {
          x: m.position.x + (m.tangent.z / h) * placed,
          y: p.y,
          z: m.position.z - (m.tangent.x / h) * placed,
        };
        corridor.moved = Math.max(corridor.moved, moved);
        const between = placed - right[i] - edge;
        if (nose === null && between > 1.55 && away > 15) {
          nose = away;
          last.mainStation = hit.s;
        }
        if (nose === null) gore[i] = Math.max(-0.4, between - main.shoulders[0] + 0.02);
        const start = nose ?? away;
        const weight = 1 - smoothstep(0, settings.settle, away - start);
        points[i].y = lerp(p.y, m.position.y, weight);
        reach = away;
        settled = hit.left > least + 4 && weight === 0 ? settled + STEP : 0;
        if (settled > 25) break;
      }
      // What is left of the sideways move fades out along the rest of the road.
      const rest = { x: points[at].x - before[at].x, y: points[at].y - before[at].y, z: points[at].z - before[at].z }; // prettier-ignore
      for (const i of order) {
        const beyond = (i - at) * (atStart ? 1 : -1);
        if (beyond <= 0) continue;
        const k = 1 - smoothstep(0, 60, Math.abs(corridor.source[i] - corridor.source[at]));
        points[i].x += rest.x * k;
        points[i].y += rest.y * k;
        points[i].z += rest.z * k;
      }
      ease(points, atStart, Math.min(count - 2, Math.round(110 / STEP)));
      const length = nose ?? reach;
      const opening: Opening = {
        road: main.id,
        from: atStart ? 0 : own.length - length,
        to: atStart ? length : own.length,
        closed: end.closed,
      };
      if (atStart) corridor.besideStart = opening;
      else corridor.besideEnd = opening;
      main.openings.push({
        road: spec.id,
        from: Math.min(joint, last.mainStation),
        to: Math.max(joint, last.mainStation),
        closed: end.closed,
      });
    };
    place(true, spec.start);
    place(false, spec.end);

    for (const road of spec.leftOf ?? []) {
      const main = get(road);
      points.forEach((p, i) => {
        if (gore[i] !== null) return;
        const hit = main.curve.project(p.x, p.z);
        const m = main.curve.sample(hit.s);
        if (hit.left < -3 || hit.left > 40 || Math.abs(m.position.y - p.y) > 4.5) return;
        const least = -main.paved(hit.s)[0] + 1.3 + right[i];
        const h = Math.hypot(m.tangent.x, m.tangent.z) || 1;
        const add = atLeast(hit.left, least, 0.8) - hit.left;
        p.x += (m.tangent.z / h) * add;
        p.z -= (m.tangent.x / h) * add;
        corridor.moved = Math.max(corridor.moved, add);
      });
      if ((spec.leftOf ?? []).length > 0) blur(points, 5);
    }

    corridor.curve = new PolylineCurve(points);
    corridor.rightEdge = right.map((v, i) => [corridor.curve.station(i), v]);
    if (gore.some((g) => g !== null)) {
      corridor.gore = gore.map((g, i) => [corridor.curve.station(i), g ?? corridor.shoulders[1]]);
    }
    for (const o of [corridor.besideStart, corridor.besideEnd]) {
      if (!o) continue;
      o.from = corridor.fromSource(o.from);
      o.to = corridor.fromSource(o.to);
    }
    return corridor;
  };

  specs.forEach((s) => get(s.id));
  return out;
}
