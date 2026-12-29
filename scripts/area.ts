import type { GeoPoint } from '../src/geography/transverseMercator';
import type { SourceRoadFeature } from '../src/geography/overpassImport';
import { WorldProjection } from '../src/geography/worldProjection';

/** Geometry and record types for a study area. Research tooling; the game never loads this. */
export type Point = [east: number, north: number];
export type Confidence = 'verified' | 'high' | 'estimated' | 'unknown';

export interface Property {
  value: unknown;
  confidence: Confidence;
  references: string[];
  method: string | null;
}

export interface Meeting {
  /** Inventory id, `way/…` for a road outside the inventory, or `boundary`. */
  road: string;
  name: string;
}

/** A location record (docs/BANGKOK_REFERENCE_PIPELINE.md, section 7) for a road or ramp. */
export interface RoadRecord {
  id: string;
  name: { en: string | null; th: string | null };
  kind: 'road' | 'ramp';
  role: 'expressway' | 'ramp' | 'surface-reached' | 'surface-other';
  classification: string[];
  position: { lon: number; lat: number; height: null; verticalDatum: null };
  end: { lon: number; lat: number };
  metresInside: number;
  properties: Record<string, Property>;
  /** Roads sharing a map node with each end. Candidates only, never proof of a connection. */
  candidates: { start: Meeting[]; end: Meeting[] };
  signedDestination: string | null;
  sourceWays: string[];
  missing: string[];
  conflicts: string[];
  questions: string[];
  deliberateChanges: string[];
  roads: string[];
  assets: string[];
  review: { by: string | null; date: string | null };
}

export interface BoundaryFile {
  features: {
    id: string;
    properties: { closures?: Closure[] };
    geometry: { coordinates: [lon: number, lat: number][][] };
  }[];
}

/** A place where the game will block roads that are open in reality. */
export interface Closure {
  name: string;
  treatment: string;
  box: [west: number, south: number, east: number, north: number];
}

export const closureAt = (closures: Closure[], { lon, lat }: GeoPoint) =>
  closures.find(({ box: [w, s, e, n] }) => lon > w && lon < e && lat > s && lat < n);

const projection = new WorldProjection();
export const toLocal = (g: GeoPoint): Point => {
  const { x, z } = projection.toWorld(g);
  return [x, -z];
};
export const toGeo = ([east, north]: Point): GeoPoint => projection.toGeo({ x: east, z: -north });

const side = (a: Point, b: Point, c: Point) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lengthOf = (line: Point[]) =>
  line.slice(1).reduce((sum, p, i) => sum + distance(p, line[i]), 0);

export function contains(ring: Point[], p: Point): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i], ring[j]];
    if (a[1] > p[1] !== b[1] > p[1]) {
      if (p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
  }
  return inside;
}

export function distanceToRing(ring: Point[], p: Point): number {
  let best = Infinity;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [a, b] = [ring[i], ring[i + 1]];
    const d: Point = [b[0] - a[0], b[1] - a[1]];
    const t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2);
    const u = Math.max(0, Math.min(1, t));
    best = Math.min(best, distance(p, [a[0] + u * d[0], a[1] + u * d[1]]));
  }
  return best;
}

/** Problems with a boundary ring; empty means closed and simple. */
export function ringProblems(ring: Point[]): string[] {
  const problems: string[] = [];
  const n = ring.length - 1;
  if (n < 3) return ['fewer than three corners'];
  if (distance(ring[0], ring[n]) !== 0) problems.push('not closed');
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
      if (side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0) {
        problems.push(`edges ${i} and ${j} touch`);
      }
    }
  }
  return problems;
}

export function ringArea(ring: Point[]): number {
  let twice = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    twice += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(twice) / 2;
}

/** A part of a source way inside the ring. A node is null where the ring cut the way. */
export interface Piece {
  way: SourceRoadFeature;
  points: Point[];
  nodes: (number | null)[];
}

export function clip(ring: Point[], way: SourceRoadFeature, nodeIds: number[]): Piece[] {
  const points = way.geometry.map(toLocal);
  const pieces: Piece[] = [];
  let open: Piece | undefined;
  const start = () => pieces.push((open = { way, points: [], nodes: [] }));
  points.forEach((p, i) => {
    if (i > 0) {
      const from = points[i - 1];
      const cuts: number[] = [];
      for (let e = 0; e + 1 < ring.length; e++) {
        const [a, b] = [ring[e], ring[e + 1]];
        if (side(a, b, from) > 0 === side(a, b, p) > 0) continue;
        if (side(from, p, a) > 0 === side(from, p, b) > 0) continue;
        cuts.push(side(a, b, from) / (side(a, b, from) - side(a, b, p)));
      }
      for (const t of cuts.sort((x, y) => x - y)) {
        if (!open) start();
        open!.points.push([from[0] + t * (p[0] - from[0]), from[1] + t * (p[1] - from[1])]);
        open!.nodes.push(null);
        if (open!.points.length > 1) open = undefined;
      }
    } else if (contains(ring, p)) start();
    if (open) {
      open.points.push(p);
      open.nodes.push(nodeIds[i]);
    }
  });
  return pieces.filter((piece) => piece.points.length > 1);
}
