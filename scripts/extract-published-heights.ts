import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import {
  MATCHES,
  flat,
  linePieces,
  match,
  nearest,
  r2,
  stations,
  within,
  type Clip,
  type V,
} from './position';
import { EXCLUDED_MARK, historyOnly } from './exclusion';

/**
 * Takes the heights, and only what is needed to use them, out of the published expressway lines:
 * `npm run heights:extract -- path/to/exat-clip.json path/to/osm-buildings.json --repeat-history`.
 *
 * Every height is copied unchanged. No coordinate of the published layer is written, because the
 * right to pass its geometry on is not confirmed. All later height work starts from this extract.
 */
const EXAT = 'REF-BKK-DDM-0033';
const TOUCH = 1;
const CROSS = 8;
const root = new URL('../', import.meta.url);
const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;
historyOnly();
const [clipFile, railFile] = process.argv.slice(2);
if (!clipFile || !railFile)
  throw new Error('usage: npm run heights:extract -- exat-clip.json osm-buildings.json');
const bytes = await readFile(clipFile);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const reference = await readJson<{ file: { sha256: string } }>(`references/ref/${EXAT}.json`);
if (sha256 !== reference.file.sha256) throw new Error(`the file is not the one in ${EXAT}`);
const clip = JSON.parse(bytes.toString('utf8')) as Clip;
const pieces = linePieces(clip);
const r3 = (v: number) => Math.round(v * 1000) / 1000 + 0;

const lengthOf = (line: string) => {
  const last = pieces.get(line)!.at(-1)!;
  return last.from + Math.hypot(last.b[0] - last.a[0], last.b[1] - last.a[1]);
};
const lines = clip.d.flatMap((route) =>
  route.p.map((p) => {
    const line = `${route.a.route[0]}${p.i}`;
    const segs = pieces.get(line)!;
    const vertices = p.c.map((c, k) => [r3(k < segs.length ? segs[k].from : lengthOf(line)), c[2]]);
    const ends = (['start', 'end'] as const).map((end) => {
      const point: V = end === 'start' ? segs[0].a : segs.at(-1)!.b;
      const touches = [...pieces]
        .filter(([other]) => other !== line)
        .map(([other, s]) => ({ other, hit: nearest(point, s)! }))
        .filter(({ hit }) => hit.d <= TOUCH)
        .map(({ other, hit }) => ({
          line: other,
          at: r3(hit.lineAt),
          z: hit.z,
          distance: r3(hit.d),
          its:
            hit.lineAt <= TOUCH
              ? 'start'
              : hit.lineAt >= lengthOf(other) - TOUCH
                ? 'end'
                : 'middle',
        }));
      return { end, touches };
    });
    return { line, expressway: route.a.route, vertices, ends };
  }),
);

const roadLines = await readJson<{
  features: { id: string; geometry: { coordinates: [number, number][] } }[];
}>('references/audit/BKK-DDM-ROAD-LINES.geojson');
const area = await readJson<{ features: { geometry: { coordinates: [number, number][][] } }[] }>(
  'references/areas/BKK-DDM-BOUNDARY-02.geojson',
);
const inside = within(area.features[0].geometry.coordinates[0].map(([lon, lat]) => flat(lon, lat)));
const segsOf = (road: string) => MATCHES[Number(road.slice(-4))]?.flatMap((l) => pieces.get(l)!);
const roads = roadLines.features.flatMap((f) => {
  const segs = segsOf(f.id);
  if (!segs) return [];
  return [
    {
      road: f.id,
      lines: MATCHES[Number(f.id.slice(-4))],
      /** Distance along the road, published line, distance along that line. */
      stations: stations(f.geometry.coordinates)
        .filter((s) => inside(s.p))
        .map((s) => {
          const hit = match(s, segs);
          return hit ? [s.at, hit.line, r2(hit.lineAt)] : [s.at, null, null];
        }),
    },
  ];
});

const along = (road: string, p: V) => {
  const f = roadLines.features.find((x) => x.id === road);
  if (!f) return null;
  let done = 0;
  let best = { d: Infinity, at: 0 };
  const pts = f.geometry.coordinates.map(([lon, lat]) => flat(lon, lat));
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dy);
    if (!l) continue;
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l ** 2));
    const d = Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
    if (d < best.d) best = { d, at: done + t * l };
    done += l;
  }
  return Math.round(best.at * 10) / 10;
};
const place = (road: string, p: V) => {
  const segs = segsOf(road);
  const hit = segs && nearest(p, segs);
  return {
    road,
    roadAt: along(road, p),
    line: hit && hit.d <= CROSS ? hit.line : null,
    lineAt: hit && hit.d <= CROSS ? r2(hit.lineAt) : null,
  };
};
const { relationships } = await readJson<{
  relationships: {
    id: string;
    kind: string;
    upper: string;
    lower: string;
    points: { lon: number; lat: number }[];
    connection: string | null;
  }[];
}>('references/elevation/BKK-DDM-VERTICAL.json');
const crossings = relationships
  .filter((r) => !r.connection)
  .flatMap((r) =>
    r.points
      .map((q) => flat(q.lon, q.lat))
      .filter(inside)
      .map((p) => ({
        relationship: r.id,
        kind: r.kind,
        upper: place(r.upper, p),
        lower: place(r.lower, p),
      })),
  )
  .filter((c) => c.upper.line || c.lower.line);

// Railways: where the mapped track crosses the mapped road.
interface Way {
  type: string;
  id: number;
  geometry?: { lon: number; lat: number }[];
}
const { elements } = JSON.parse(await readFile(railFile, 'utf8')) as { elements: Way[] };
const { railCrossings } = await readJson<{
  railCrossings: { rail: string; name: string; railLayer: string | null; road: string }[];
}>('references/buildings/BKK-DDM-BUILDING-RELATIONSHIPS.json');
const rails = railCrossings.map((c) => {
  const way = elements.find((e) => e.type === 'way' && `way/${e.id}` === c.rail);
  if (!way?.geometry) throw new Error(`no geometry for ${c.rail}`);
  const track = way.geometry.map((g) => flat(g.lon, g.lat));
  const road = roadLines.features
    .find((f) => f.id === c.road)!
    .geometry.coordinates.map(([lon, lat]) => flat(lon, lat));
  for (let i = 1; i < track.length; i++)
    for (let j = 1; j < road.length; j++) {
      const [a, b, p, q] = [track[i - 1], track[i], road[j - 1], road[j]];
      const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], q[0] - p[0], q[1] - p[1]];
      const det = ux * vy - uy * vx;
      if (!det) continue;
      const t = ((p[0] - a[0]) * vy - (p[1] - a[1]) * vx) / det;
      const s = ((p[0] - a[0]) * uy - (p[1] - a[1]) * ux) / det;
      if (t >= 0 && t <= 1 && s >= 0 && s <= 1)
        return { rail: c.rail, ...place(c.road, [a[0] + t * ux, a[1] + t * uy]) };
    }
  return { rail: c.rail, road: c.road, roadAt: null, line: null, lineAt: null };
});

const list = (key: string, items: unknown[]) =>
  `  "${key}": [\n${items.map((i) => `    ${JSON.stringify(i)}`).join(',\n')}\n  ]`;
const head = {
  title: 'Heights of the published expressway lines, copied unchanged',
  projectUse: EXCLUDED_MARK,
  schema: 1,
  extracted: '2026-12-29',
  reference: EXAT,
  sourceSha256: sha256,
  note: 'A vertex is [distance along the line in metres, published Z]. Z is copied as it came. No coordinate of the layer is included, because the right to pass its geometry on is UNCONFIRMED.',
  touchMetres: TOUCH,
  crossingReachMetres: CROSS,
};
await writeFile(
  new URL('references/elevation/BKK-DDM-PUBLISHED-Z.json', root),
  `${JSON.stringify(head, null, 2).slice(0, -2)},\n${[
    list('lines', lines),
    list('roads', roads),
    list('crossings', crossings),
    list('rails', rails),
  ].join(',\n')}\n}\n`,
);
console.log(
  `${lines.length} lines, ${lines.reduce((n, l) => n + l.vertices.length, 0)} heights, ${roads.length} roads, ${crossings.length} crossings, ${rails.length} rail crossings`,
);
