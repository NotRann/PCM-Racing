import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { WorldProjection } from '../src/geography/worldProjection';

/**
 * Measures how far the OpenStreetMap road lines lie from the lines that the expressway authority
 * publishes: `npm run position:compare -- path/to/exat-clip.json`. The result says how well two
 * makers agree. It does not say which of them is right.
 */
const EXAT = 'REF-BKK-DDM-0033';
const OSM = 'REF-BKK-DDM-0003';
const STEP = 10;
const REACH = 25;
const MAX_ANGLE = 20;
/** Expressway (F = Chaloem Mahanakhon, S = Si Rat) and path numbers that stand for each road. */
const MATCHES: Record<number, string[]> = {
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
const NOT_MATCHED: Record<number, string> = {
  3: 'The tollway is not in the layer: another company runs it',
  4: 'The tollway is not in the layer: another company runs it',
  7: 'A tollway ramp, not in the layer',
  9: 'A tollway ramp, not in the layer',
  10: 'No line in the layer near this ramp',
  13: 'No separate line in the layer for this 89 m link',
  64: 'Several ramp lines lie within a lane of each other; no safe match',
  65: 'Several ramp lines lie within a lane of each other; no safe match',
  66: 'Several ramp lines lie within a lane of each other; no safe match',
  68: 'Several ramp lines lie within a lane of each other; no safe match',
};

type V = [x: number, y: number];
interface Seg {
  a: V;
  b: V;
  za: number;
  zb: number;
}
const root = new URL('../', import.meta.url);
const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;
const file = process.argv[2];
if (!file) throw new Error('usage: npm run position:compare -- path/to/exat-clip.json');
const bytes = await readFile(file);
const reference = await readJson<{ file: { sha256: string } }>(`references/ref/${EXAT}.json`);
if (createHash('sha256').update(bytes).digest('hex') !== reference.file.sha256)
  throw new Error(`the file is not the one recorded as ${EXAT}`);

const projection = new WorldProjection();
const flat = (lon: number, lat: number): V => {
  const w = projection.toWorld({ lon, lat });
  return [w.x, -w.z];
};
const clip = JSON.parse(bytes.toString('utf8')) as {
  d: { a: { route: string }; p: { i: number; c: [number, number, number][] }[] }[];
};
const paths = new Map<string, Seg[]>();
for (const route of clip.d)
  for (const p of route.p) {
    const key = `${route.a.route[0]}${p.i}`;
    const segs = paths.get(key) ?? [];
    p.c.slice(1).forEach((q, k) => {
      const o = p.c[k];
      segs.push({ a: flat(o[0], o[1]), b: flat(q[0], q[1]), za: o[2], zb: q[2] });
    });
    paths.set(key, segs);
  }

interface Station {
  at: number;
  p: V;
  dir: V;
}
function stations(line: [number, number][]): Station[] {
  const out: Station[] = [];
  let done = 0;
  let next = STEP / 2;
  const pts = line.map(([lon, lat]) => flat(lon, lat));
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; length > 0 && next <= done + length; next += STEP) {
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
/** Nearest point of the matched lines that runs the same way and lies square to the road. */
function match(s: Station, segs: Seg[]) {
  let best: { d: number; side: number; e: number; n: number; z: number } | null = null;
  for (const { a, b, za, zb } of segs) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const length = Math.hypot(dx, dy);
    if (length < 0.01) continue;
    const cos = (dx * s.dir[0] + dy * s.dir[1]) / length;
    if (cos < Math.cos((MAX_ANGLE * Math.PI) / 180)) continue;
    const raw = ((s.p[0] - a[0]) * dx + (s.p[1] - a[1]) * dy) / length ** 2;
    const t = Math.min(1, Math.max(0, raw));
    const e = a[0] + t * dx - s.p[0];
    const n = a[1] + t * dy - s.p[1];
    const d = Math.hypot(e, n);
    if (d > REACH || (best && d >= best.d)) continue;
    // Positive: the published line lies to the right of the map line.
    best = { d, side: e * s.dir[1] - n * s.dir[0], e, n, z: za + t * (zb - za) };
  }
  if (!best) return null;
  const along = Math.abs(best.e * s.dir[0] + best.n * s.dir[1]);
  return along <= Math.max(1.5, 0.35 * best.d) ? best : null;
}
const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
function stats(d: number[]) {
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

const { features } = await readJson<{
  features: { id: string; geometry: { coordinates: [number, number][] } }[];
}>('references/audit/BKK-DDM-ROAD-LINES.geojson');
const area = await readJson<{ features: { geometry: { coordinates: [number, number][][] } }[] }>(
  'references/areas/BKK-DDM-BOUNDARY-02.geojson',
);
const ring = area.features[0].geometry.coordinates[0].map(([lon, lat]) => flat(lon, lat));
const inside = ([x, y]: V) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i], ring[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
const { roads: profile } = await readJson<{
  roads: { id: string; stations: { at: number; height: number; low: number; high: number }[] }[];
}>('references/elevation/BKK-DDM-ESTIMATED-PROFILE.json');

const pooled: { d: number; e: number; n: number }[] = [];
const comparisons = [];
const heights = [];
for (const road of features) {
  const n = Number(road.id.slice(-4));
  const ids = MATCHES[n];
  if (!ids) continue;
  const segs = ids.flatMap((id) => {
    const found = paths.get(id);
    if (!found) throw new Error(`no line ${id}`);
    return found;
  });
  const all = stations(road.geometry.coordinates).filter((s) => inside(s.p));
  const rows = all.map((s) => ({ s, m: match(s, segs) }));
  const hits = rows.filter((x) => x.m !== null) as {
    s: Station;
    m: NonNullable<ReturnType<typeof match>>;
  }[];
  for (const { m } of hits) pooled.push(m);
  // Stretches where the lines lie more than 5 m apart.
  const far: { from: number; to: number; max: number }[] = [];
  for (const { s, m } of hits) {
    if (m.d <= 5) continue;
    const last = far[far.length - 1];
    if (last && s.at - last.to <= 2 * STEP) {
      last.to = s.at;
      last.max = Math.max(last.max, r2(m.d));
    } else far.push({ from: s.at, to: s.at, max: r2(m.d) });
  }
  comparisons.push({
    id: `CMP-BKK-DDM-${String(n).padStart(4, '0')}`,
    road: road.id,
    reference: EXAT,
    referenceLines: ids,
    stations: all.length,
    matched: hits.length,
    offset: stats(hits.map((h) => h.m.d)),
    /** Mean of the signed offsets; right of the direction of travel is positive. */
    meanSide: r2(mean(hits.map((h) => h.m.side))),
    meanEast: r2(mean(hits.map((h) => h.m.e))),
    meanNorth: r2(mean(hits.map((h) => h.m.n))),
    over5m: far,
    samples: rows.map(({ s, m }) => [s.at, m ? r2(m.side) : null]),
  });
  const line = profile.find((p) => p.id === road.id);
  if (line) {
    const diff = hits.map(({ s, m }) => {
      const near = line.stations.reduce((a, b) =>
        Math.abs(b.at - s.at) < Math.abs(a.at - s.at) ? b : a,
      );
      return { d: near.height - m.z, ok: near.low <= m.z && m.z <= near.high, z: m.z };
    });
    heights.push({
      road: road.id,
      stations: diff.length,
      publishedLow: r2(Math.min(...diff.map((x) => x.z))),
      publishedHigh: r2(Math.max(...diff.map((x) => x.z))),
      meanDifference: r2(mean(diff.map((x) => x.d))),
      lowest: r2(Math.min(...diff.map((x) => x.d))),
      highest: r2(Math.max(...diff.map((x) => x.d))),
      insideRange: diff.filter((x) => x.ok).length,
    });
  }
}

// South edge: where both lines cross it.
const south = Math.min(...area.features[0].geometry.coordinates[0].map(([, lat]) => lat));
const [, southY] = flat(100.55, south);
const cross = (segs: { a: V; b: V }[]) => {
  for (const { a, b } of segs)
    if (a[1] > southY !== b[1] > southY)
      return a[0] + ((southY - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
  return null;
};
const crossings = [1, 2].map((n) => {
  const road = features.find((f) => Number(f.id.slice(-4)) === n)!;
  const pts = road.geometry.coordinates.map(([lon, lat]) => flat(lon, lat));
  const osm = cross(pts.slice(1).map((b, i) => ({ a: pts[i], b })))!;
  const exat = cross(MATCHES[n].flatMap((id) => paths.get(id)!))!;
  return { road: road.id, eastwardDifference: r2(exat - osm) };
});
// Street-level ramp ends in the published layer lie on Phetchaburi Road.
const ends = ['F176', 'F178', 'F181', 'F186'].map((id) => {
  const s = paths.get(id)!;
  return [
    { p: s[0].a, z: s[0].za },
    { p: s[s.length - 1].b, z: s[s.length - 1].zb },
  ].reduce((a, b) => (b.z < a.z ? b : a));
});
const out = {
  title: 'Distance between OpenStreetMap road lines and the published expressway lines',
  schema: 1,
  compared: '2026-12-29',
  mapReference: OSM,
  independentReference: EXAT,
  crs: 'EPSG:4326',
  datum: 'WGS 84',
  computedIn:
    'Transverse Mercator, central meridian 100.55 E, latitude of origin 13.75 N, scale 1, WGS 84 (the projection of the game)',
  transformation: 'None between datums: both sources are WGS 84',
  method: `A point every ${STEP} m along each map line inside the boundary. Each is measured to the nearest point of the listed published lines, if that lies within ${REACH} m, runs the same way within ${MAX_ANGLE} degrees and lies square to the road. Lines were matched by hand from their course, direction and ends, never by nearness alone.`,
  uncertainty: {
    publishedAccuracyMetres: null,
    indicativeMetres: 3.4,
    basis:
      'The source publishes no accuracy. Its stated scale of 1:4,000 suggests about 3.4 m for 9 of 10 points, by the old United States map rule of 1/30 inch at map scale. That rule is borrowed here as a guide; the source does not claim to meet it.',
  },
  pooled: {
    stations: pooled.length,
    ...stats(pooled.map((p) => p.d)),
    meanEast: r2(mean(pooled.map((p) => p.e))),
    meanNorth: r2(mean(pooled.map((p) => p.n))),
    within1m: pooled.filter((p) => p.d <= 1).length,
    within5m: pooled.filter((p) => p.d <= 5).length,
  },
  boundary: {
    southLatitude: south,
    crossings,
    phetchaburiRoadToEdge: {
      low: Math.round(Math.min(...ends.map((e) => e.p[1] - southY))),
      high: Math.round(Math.max(...ends.map((e) => e.p[1] - southY))),
      basis:
        'Four published ramp ends at street level on Phetchaburi Road, measured south to the edge',
    },
  },
};
const list = (key: string, items: unknown[]) =>
  `  "${key}": [\n${items.map((i) => `    ${JSON.stringify(i)}`).join(',\n')}\n  ]`;
const unmatched = Object.entries(NOT_MATCHED).map(([n, reason]) => ({
  road: `LOC-BKK-DDM-${n.padStart(4, '0')}`,
  reason,
}));
await writeFile(
  new URL('references/verification/BKK-DDM-POSITION-COMPARISON.json', root),
  `${JSON.stringify(out, null, 2).slice(0, -2)},\n${[
    list('comparisons', comparisons),
    list('notCompared', unmatched),
    list('heightLead', heights),
  ].join(',\n')}\n}\n`,
);
console.log(
  `${comparisons.length} roads compared, ${pooled.length} points, median ${out.pooled.median} m, 95 % within ${out.pooled.p95} m`,
);
