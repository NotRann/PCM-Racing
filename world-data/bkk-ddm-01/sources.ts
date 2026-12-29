import { readFileSync } from 'node:fs';
import { WorldProjection } from '../../src/geography/worldProjection';
import { longId, stationOn, type SourceRoad } from './roads';

/** Reads the research records that the world stands on. Build time only. */
const root = new URL('../../', import.meta.url);
export const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(new URL(path, root), 'utf8')) as T;

const projection = new WorldProjection();
export const toPlan = ([lon, lat]: readonly number[]): [number, number] => {
  const p = projection.toWorld({ lon, lat });
  return [p.x, -p.z];
};

export interface LocRecord {
  id: string;
  name: { en?: string; th?: string } | null;
  role: string;
  metresInside: number;
  properties: Record<
    string,
    { value: string | null; confidence: string; references: string[]; method: string | null }
  >;
}
interface Control {
  lon: number;
  lat: number;
  height: number;
  low: number;
  high: number;
}
export interface SourceData {
  roads: Map<string, SourceRoad>;
  records: Map<string, LocRecord>;
  boundary: [number, number][];
  /** Low and high heights of the estimate, by road. */
  heightRange: Map<string, { low: number; high: number }>;
}

const REACH = 620;

export function distanceOutside(ring: readonly (readonly number[])[], p: readonly number[]) {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j];
    const [bx, by] = ring[i];
    if (by > p[1] !== ay > p[1] && p[0] < ((ax - bx) * (p[1] - by)) / (ay - by) + bx) {
      inside = !inside;
    }
    const dx = bx - ax;
    const dy = by - ay;
    const q = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / q));
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return inside ? 0 : best;
}

export function loadSources(): SourceData {
  const geo = readJson<{
    features: { id?: string; properties: { id?: string }; geometry: { coordinates: number[][] } }[];
  }>('references/audit/BKK-DDM-ROAD-LINES.geojson');
  const area = readJson<{ features: { geometry: { coordinates: number[][][] } }[] }>(
    'references/areas/BKK-DDM-BOUNDARY-02.geojson',
  );
  const boundary = area.features[0].geometry.coordinates[0].map(toPlan);
  const profiles = readJson<{ roads: Record<string, Control[]> }>(
    'world-data/bkk-ddm-01/vertical-profiles.json',
  ).roads;
  const lines = new Map(
    geo.features.map((f) => [(f.id ?? f.properties.id)!, f.geometry.coordinates.map(toPlan)]),
  );
  const roads = new Map<string, SourceRoad>();
  const records = new Map<string, LocRecord>();
  const heightRange = new Map<string, { low: number; high: number }>();
  for (let i = 1; i <= 70; i++) {
    const id = longId(String(i).padStart(4, '0'));
    const record = readJson<LocRecord>(`references/loc/${id}.json`);
    records.set(id, record);
    const line = clip(lines.get(id)!, boundary);
    if (!line) continue;
    const control = profiles[id] ?? [];
    const heights = control
      .map((c): [number, number] => [stationOn(line, toPlan([c.lon, c.lat])).station, c.height])
      .sort((a, b) => a[0] - b[0]);
    if (control.length > 0) {
      heightRange.set(id, {
        low: Math.min(...control.map((c) => c.low)),
        high: Math.max(...control.map((c) => c.high)),
      });
    }
    const tagged = /\d+/.exec(record.properties.laneCount.value ?? '');
    roads.set(id, {
      id,
      role: record.role,
      line,
      heights: heights.length > 0 ? heights : [[0, 0]],
      taggedLanes: tagged ? Number(tagged[0]) : null,
    });
  }
  return { roads, records, boundary, heightRange };
}

/** Keeps the part of a line within reach of the study area. */
function clip(line: [number, number][], ring: [number, number][]): [number, number][] | null {
  const keep: [number, number][] = [];
  for (let i = 0; i < line.length; i++) {
    const steps =
      i === 0 ? 1 : Math.ceil(Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) / 40); // prettier-ignore
    for (let k = 1; k <= steps; k++) {
      const a = line[Math.max(0, i - 1)];
      const t = k / steps;
      const p: [number, number] = [a[0] + (line[i][0] - a[0]) * t, a[1] + (line[i][1] - a[1]) * t];
      // Points between the source points only matter where the line leaves the area.
      if (distanceOutside(ring, p) <= REACH) {
        if (k === steps || keep.length === 0) keep.push(p);
      } else if (keep.length > 1) return keep;
    }
  }
  return keep.length > 1 ? keep : null;
}
