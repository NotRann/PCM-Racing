import { readFileSync } from 'node:fs';
import { mean, r2 } from './position';

/**
 * Work package 10.3: height calculations. Everything here starts from
 * `references/elevation/BKK-DDM-PUBLISHED-Z.json`, which holds the published heights unchanged.
 */
/** A step counts as a discontinuity from this size and grade on, between two points of a line. */
export const MIN_STEP = 0.5;
export const MAX_GRADE = 0.12;
/** Two heights at one node count as the same within this. */
export const SAME = 0.05;
export const DATUM_UNKNOWN = 'VERTICAL_DATUM_UNKNOWN';
export const Z_UNKNOWN = 'Z_SEMANTICS_UNKNOWN';
export const DATA_ERROR = 'DATA_ERROR';
export const CAUSES = ['GRADE_CHANGE', DATA_ERROR, 'INTERPOLATION_ARTEFACT', 'UNKNOWN'];
export const TARGETS = [1, 2, 5, 6, 14, 15, 17, 18, 19, 20, 21, 22].map(
  (n) => `LOC-BKK-DDM-${String(n).padStart(4, '0')}`,
);

export interface Touch {
  line: string;
  at: number;
  z: number;
  distance: number;
  its: string;
}
export interface PublishedLine {
  line: string;
  expressway: string;
  vertices: [at: number, z: number][];
  ends: { end: string; touches: Touch[] }[];
}
export interface Place {
  road: string;
  roadAt: number | null;
  line: string | null;
  lineAt: number | null;
}
export interface PublishedZ {
  extracted: string;
  reference: string;
  sourceSha256: string;
  lines: PublishedLine[];
  roads: { road: string; lines: string[]; stations: [number, string | null, number | null][] }[];
  crossings: { relationship: string; kind: string; upper: Place; lower: Place }[];
  rails: (Place & { rail: string })[];
}
export interface Discontinuity {
  id: string;
  line: string;
  roads: string[];
  /** Index of the first of the two points. */
  vertex: number;
  from: { at: number; z: number };
  to: { at: number; z: number };
  step: number;
  gradePercent: number | null;
  end: string | null;
  feature: string;
  cause: string;
  basis: string;
  action: string;
}

export const loadPublishedZ = (root: URL) =>
  JSON.parse(
    readFileSync(new URL('references/elevation/BKK-DDM-PUBLISHED-Z.json', root), 'utf8'),
  ) as PublishedZ;

/** Indexes of the points where a step begins. */
export function steps(vertices: [number, number][], minStep = MIN_STEP, maxGrade = MAX_GRADE) {
  const out: number[] = [];
  for (let i = 0; i + 1 < vertices.length; i++) {
    const dz = Math.abs(vertices[i + 1][1] - vertices[i][1]);
    const length = vertices[i + 1][0] - vertices[i][0];
    if (dz >= minStep && dz > maxGrade * length) out.push(i);
  }
  return out;
}

export function findDiscontinuities(data: PublishedZ): Discontinuity[] {
  const jumps = new Map(data.lines.map((l) => [l.line, steps(l.vertices)]));
  const byName = new Map(data.lines.map((l) => [l.line, l]));
  const jumpsAt = (line: string, end: string) => {
    const l = byName.get(line)!;
    return jumps.get(line)!.includes(end === 'start' ? 0 : l.vertices.length - 2);
  };
  const out: Discontinuity[] = [];
  for (const l of data.lines)
    for (const i of jumps.get(l.line)!) {
      const [a, b] = [l.vertices[i], l.vertices[i + 1]];
      // A line of one piece has both ends in it; the end that disagrees with its inside is unknown.
      const ends = [i === 0 && 'start', i === l.vertices.length - 2 && 'end'].filter(Boolean);
      const end = ends.length === 1 ? (ends[0] as string) : null;
      const touches = end ? l.ends.find((e) => e.end === end)!.touches : [];
      const node = end === 'start' ? a : b;
      // Lines that reach this node smoothly and have its height there.
      const smooth = touches.filter(
        (t) => Math.abs(t.z - node[1]) <= SAME && (t.its === 'middle' || !jumpsAt(t.line, t.its)),
      );
      const through =
        smooth.some((t) => t.its === 'middle') ||
        (smooth.some((t) => t.its === 'start') && smooth.some((t) => t.its === 'end'));
      const feature = !end
        ? 'inside the line'
        : touches.length >= 3 || touches.some((t) => t.its === 'middle')
          ? 'line end at a crossing in plan'
          : touches.length
            ? 'line end at a junction'
            : 'line end, nothing touches it';
      const length = b[0] - a[0];
      const names = smooth.map((t) => t.line).join(' and ');
      out.push({
        id: `ZDC-BKK-DDM-${String(out.length + 1).padStart(3, '0')}`,
        line: l.line,
        roads: data.roads.filter((r) => r.lines.includes(l.line)).map((r) => r.road),
        vertex: i,
        from: { at: a[0], z: a[1] },
        to: { at: b[0], z: b[1] },
        step: r2(b[1] - a[1]),
        gradePercent: length > 0 ? Math.round((Math.abs(b[1] - a[1]) / length) * 100) : null,
        end,
        feature,
        cause: through ? DATA_ERROR : 'UNKNOWN',
        basis: through
          ? `Another road passes through this node without a step (${names}) and has the same height there. The node carries the height of that road, not of this one`
          : 'No other line explains the height of this point',
        action: through
          ? 'End point left out of the adjusted profile; the published value is kept'
          : 'None. The published value stays in both profiles',
      });
    }
  return out;
}

export interface Height {
  z: number | null;
  method: 'published' | 'bridged' | 'none';
}
/** Heights along a line: as published, and without the end points that belong to another road. */
export class Heights {
  private readonly lines: Map<string, PublishedLine>;
  private readonly wrong: Set<string>;
  constructor(data: PublishedZ, discontinuities: Discontinuity[]) {
    this.lines = new Map(data.lines.map((l) => [l.line, l]));
    this.wrong = new Set(
      discontinuities.filter((d) => d.cause === DATA_ERROR).map((d) => `${d.line} ${d.end}`),
    );
  }
  private edge(line: string, at: number) {
    const v = this.lines.get(line)!.vertices;
    let i = v.findIndex((p, k) => k > 0 && at <= p[0]) - 1;
    if (i < 0) i = at <= 0 ? 0 : v.length - 2;
    return { v, i };
  }
  raw(line: string, at: number): number {
    const { v, i } = this.edge(line, at);
    const [a, b] = [v[i], v[i + 1]];
    const t = b[0] > a[0] ? Math.min(1, Math.max(0, (at - a[0]) / (b[0] - a[0]))) : 0;
    return a[1] + t * (b[1] - a[1]);
  }
  /** The last point before a wrong end, and its distance from that end. */
  private inner(line: string, end: string) {
    const v = this.lines.get(line)!.vertices;
    return end === 'start'
      ? { z: v[1][1], d: v[1][0] - v[0][0] }
      : { z: v[v.length - 2][1], d: v[v.length - 1][0] - v[v.length - 2][0] };
  }
  /** `along` lists the lines of the road, so that the next piece of the same road can be found. */
  adjusted(line: string, at: number, along: string[]): Height {
    const { v, i } = this.edge(line, at);
    const end =
      i === 0 && this.wrong.has(`${line} start`)
        ? 'start'
        : i === v.length - 2 && this.wrong.has(`${line} end`)
          ? 'end'
          : null;
    if (!end) return { z: this.raw(line, at), method: 'published' };
    if (v.length === 2) return { z: null, method: 'none' };
    const other = end === 'start' ? 'end' : 'start';
    const next = this.lines
      .get(line)!
      .ends.find((e) => e.end === end)!
      .touches.find(
        (t) => t.its === other && along.includes(t.line) && this.wrong.has(`${t.line} ${other}`),
      );
    if (!next) return { z: null, method: 'none' };
    const [a, b] = [this.inner(line, end), this.inner(next.line, other)];
    const fromInner = end === 'start' ? v[1][0] - at : at - v[v.length - 2][0];
    const t = Math.min(1, Math.max(0, fromInner / (a.d + b.d)));
    return { z: a.z + t * (b.z - a.z), method: 'bridged' };
  }
}

export interface ProfileStation {
  at: number;
  line: string | null;
  lineAt: number | null;
  raw: number | null;
  adjusted: number | null;
  method: string;
  estimate: number | null;
  low: number | null;
  high: number | null;
}
export interface EstimatedRoad {
  id: string;
  stations: { at: number; height: number; low: number; high: number }[];
}
export function profile(
  road: PublishedZ['roads'][number],
  heights: Heights,
  estimate?: EstimatedRoad,
): ProfileStation[] {
  return road.stations.map(([at, line, lineAt]) => {
    const near = estimate?.stations.reduce((a, b) =>
      Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a,
    );
    const base = { at, estimate: near?.height ?? null, low: near?.low ?? null, high: near?.high ?? null }; // prettier-ignore
    if (line === null || lineAt === null)
      return { line: null, lineAt: null, raw: null, adjusted: null, method: 'none', ...base };
    const h = heights.adjusted(line, lineAt, road.lines);
    const raw = r2(heights.raw(line, lineAt));
    return {
      line,
      lineAt,
      raw,
      adjusted: h.z === null ? null : r2(h.z),
      method: h.method,
      ...base,
    };
  });
}
/** Stretches of stations for which `missing` holds, as [first, last]. */
export function runs(stations: ProfileStation[], missing: (s: ProfileStation) => boolean) {
  const out: [number, number][] = [];
  stations.forEach((s, i) => {
    if (!missing(s)) return;
    if (i > 0 && missing(stations[i - 1]) && out.length) out[out.length - 1][1] = s.at;
    else out.push([s.at, s.at]);
  });
  return out;
}
const range = (v: number[]) =>
  v.length ? { low: r2(Math.min(...v)), high: r2(Math.max(...v)) } : null;
const steepest = (s: ProfileStation[], key: 'raw' | 'adjusted') => {
  let most = 0;
  s.forEach((p, i) => {
    const q = s[i - 1];
    if (q && p[key] !== null && q[key] !== null)
      most = Math.max(most, Math.abs(p[key] - q[key]) / (p.at - q.at));
  });
  return Math.round(most * 1000) / 10;
};
export function summarise(stations: ProfileStation[]) {
  const raw = stations.flatMap((s) => (s.raw === null ? [] : [s.raw]));
  const kept = stations.filter((s) => s.adjusted !== null);
  const compared = kept.filter((s) => s.estimate !== null);
  const diff = (key: 'raw' | 'adjusted') =>
    stations.flatMap((s) => (s[key] === null || s.estimate === null ? [] : [s.estimate - s[key]]));
  const against = (d: number[]) =>
    d.length
      ? { mean: r2(mean(d)), lowest: r2(Math.min(...d)), highest: r2(Math.max(...d)) }
      : null;
  return {
    stations: stations.length,
    withHeight: raw.length,
    withAdjusted: kept.length,
    bridged: stations.filter((s) => s.method === 'bridged').length,
    gaps: runs(stations, (s) => s.adjusted === null),
    raw: range(raw),
    adjusted: range(kept.map((s) => s.adjusted!)),
    steepestRawPercent: steepest(stations, 'raw'),
    steepestAdjustedPercent: steepest(stations, 'adjusted'),
    estimateMinusRaw: against(diff('raw')),
    estimateMinusAdjusted: against(diff('adjusted')),
    insideEstimatedRange: compared.filter((s) => s.low! <= s.adjusted! && s.adjusted! <= s.high!)
      .length,
    compared: compared.length,
  };
}
