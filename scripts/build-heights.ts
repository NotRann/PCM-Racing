import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { importOverpassRoads, type SourceRoadFeature } from '../src/geography/overpassImport';
import {
  clip,
  contains,
  distance,
  lengthOf,
  toGeo,
  toLocal,
  type BoundaryFile,
  type Point,
  type RoadRecord,
} from './area';
import type { ConnectionFile } from './connections';
import {
  QUANTITIES,
  renderHeights,
  unknown,
  type DemFile,
  type FeatureType,
  type Figure,
  type Quantity,
  type QuantityName,
  type Relationship,
  type VerticalFeature,
  type VerticalFile,
} from './heights';
import { renderHeightMap, renderOrderDiagram } from './heights-map';

/**
 * Lists structures and which road is above which. Usage: npm run heights:build -- <extract.json>
 *
 * OSM holds no heights here, so every height stays null. Nothing is derived from `layer`.
 */
const REFERENCE = 'REF-BKK-DDM-0003';
const OUT = 'references/elevation/BKK-DDM-VERTICAL.json';
const root = new URL('../', import.meta.url);
const [input] = process.argv.slice(2);
if (!input) throw new Error('Usage: npm run heights:build -- <extract.json>');
const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;

const bytes = await readFile(input);
const reference = await readJson<{ file: { sha256: string } }>(`references/ref/${REFERENCE}.json`);
if (createHash('sha256').update(bytes).digest('hex') !== reference.file.sha256) {
  throw new Error(`The extract is not the file recorded in ${REFERENCE}`);
}
interface Element {
  type: string;
  id: number;
  nodes?: number[];
}
const { elements } = JSON.parse(bytes.toString('utf8')) as { elements: Element[] };
const nodesOf = new Map(
  elements.filter((e) => e.type === 'way').map((e) => [`way/${e.id}`, e.nodes!]),
);
const { features: ways } = importOverpassRoads({ elements });
const wayOf = new Map(ways.map((w) => [w.sourceId, w]));

const boundary = (await readJson<BoundaryFile>('references/areas/BKK-DDM-BOUNDARY-02.geojson'))
  .features[0];
const ring = boundary.geometry.coordinates[0].map(([lon, lat]) => toLocal({ lon, lat }));
const files = (await readdir(new URL('references/loc/', root))).sort();
const records = await Promise.all(files.map((f) => readJson<RoadRecord>(`references/loc/${f}`)));
const connections = await readJson<ConnectionFile>(
  'references/connections/BKK-DDM-CONNECTIONS.json',
);
const { figures } = await readJson<{ figures: Figure[] }>(
  'references/elevation/BKK-DDM-PUBLISHED-FIGURES.json',
);
const dem = await readJson<DemFile>('references/elevation/BKK-DDM-DEM-SAMPLES.json');
const old = await readJson<VerticalFile>(OUT).catch(() => undefined);

/** Reuses the id a key had before; ids are never given to something else. */
function numbering(prefix: string, before: { id: string; key: string }[]) {
  const known = new Map(before.map((b) => [b.key, b.id]));
  let last = Math.max(0, ...before.map((b) => Number(b.id.slice(-4))));
  return (key: string) => known.get(key) ?? `${prefix}-BKK-DDM-${String(++last).padStart(4, '0')}`;
}
const featureId = numbering('VRT', old?.features ?? []);
const relationId = numbering('REL', old?.relationships ?? []);

const roleOf = new Map(records.map((r) => [r.id, r.role]));
const isStreet = (id: string) => !['expressway', 'ramp'].includes(roleOf.get(id) ?? 'street');
const covered = (w: SourceRoadFeature) => w.tags.covered === 'yes';
const kindOf = (w: SourceRoadFeature) => [w.bridge, w.tunnel, covered(w), w.layer ?? ''].join('/');
const level = (w: SourceRoadFeature) => w.layer ?? (w.bridge ? 1 : w.tunnel ? -1 : 0);
const middle = (line: Point[]) => {
  let left = lengthOf(line) / 2;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const d = distance(a, b);
    if (d >= left && d > 0) {
      return toGeo([a[0] + (left / d) * (b[0] - a[0]), a[1] + (left / d) * (b[1] - a[1])]);
    }
    left -= d;
  }
  return toGeo(line[0]);
};
const round = ({ lon, lat }: { lon: number; lat: number }) => ({
  lon: Number(lon.toFixed(7)),
  lat: Number(lat.toFixed(7)),
});
/** A rule or a sign, never a measurement. `default` means the general legal limit. */
const limitOf = (group: SourceRoadFeature[]) => {
  const values = [...new Set(group.map((w) => w.tags.maxheight).filter(Boolean))];
  return values.length > 0 ? `maxheight=${values.join(', ')}` : null;
};

const features: VerticalFeature[] = [];
const drawn = new Map<string, Point[][]>();
function add(
  type: FeatureType,
  road: string | null,
  group: SourceRoadFeature[],
  position: { lon: number; lat: number },
  lines: Point[][],
  questions: string[] = [],
  node?: string,
) {
  const key = `${type}|${road ?? ''}|${node ?? group[0].sourceId}`;
  const id = featureId(key);
  drawn.set(id, lines);
  features.push({
    id,
    key,
    type,
    road,
    osm: [...(node ? [node] : []), ...group.map((w) => w.sourceId)],
    position: round(position),
    horizontalCrs: 'EPSG:4326',
    tags: {
      bridge: group[0].tags.bridge ?? null,
      layer: group[0].layer ?? null,
      tunnel: group[0].tags.tunnel ?? null,
    },
    heightLimit: limitOf(group),
    quantities: Object.fromEntries(QUANTITIES.map((q) => [q, unknown()])) as Record<
      QuantityName,
      Quantity
    >,
    publishedFigures:
      type.startsWith('elevated') && road
        ? figures.filter((f) => f.roads.includes(road)).map((f) => f.id)
        : [],
    references: [REFERENCE],
    existence: 'high',
    questions,
  });
}

// 1. Runs of each inventoried road with the same structure tags.
interface Segment {
  road: string;
  way: SourceRoadFeature;
  a: Point;
  b: Point;
  nodeA: number;
  nodeB: number;
}
const segments: Segment[] = [];
const takeSegments = (road: string, way: SourceRoadFeature) => {
  const n = nodesOf.get(way.sourceId)!;
  const p = way.geometry.map(toLocal);
  for (let i = 1; i < p.length; i++) {
    segments.push({ road, way, a: p[i - 1], b: p[i], nodeA: n[i - 1], nodeB: n[i] });
  }
};
const plainStreets = new Map<string, { group: SourceRoadFeature[]; lines: Point[][] }>();
for (const record of records) {
  const runs: { group: SourceRoadFeature[]; lines: Point[][] }[] = [];
  for (const id of record.sourceWays) {
    const way = wayOf.get(id);
    if (!way) throw new Error(`${record.id}: ${id} is not in ${REFERENCE}`);
    takeSegments(record.id, way);
    const lines = clip(ring, way, nodesOf.get(id)!).map((p) => p.points);
    if (lines.length === 0) continue;
    const last = runs.at(-1);
    if (last && kindOf(last.group[0]) === kindOf(way)) {
      last.group.push(way);
      last.lines.push(...lines);
    } else runs.push({ group: [way], lines });
  }
  for (const { group, lines } of runs) {
    const [way] = group;
    const longest = lines.reduce((a, b) => (lengthOf(b) > lengthOf(a) ? b : a));
    const street = isStreet(record.id);
    if (street && !way.bridge && !way.tunnel) {
      const known = plainStreets.get(record.id);
      if (known) {
        known.group.push(...group);
        known.lines.push(...lines);
      } else plainStreets.set(record.id, { group: [...group], lines: [...lines] });
      if (!limitOf(group)) continue;
    }
    const type: FeatureType = street
      ? way.tunnel
        ? 'underpass'
        : way.bridge
          ? way.layer === undefined
            ? 'bridge, level untagged'
            : 'elevated street or overpass'
          : 'street with height limit'
      : covered(way)
        ? 'toll canopy'
        : way.bridge
          ? record.role === 'ramp'
            ? 'elevated ramp'
            : 'elevated expressway'
          : record.role === 'ramp'
            ? 'ramp without bridge tag'
            : 'expressway without bridge tag';
    const questions =
      type === 'underpass'
        ? ['How deep is it, and what height limit is signed?']
        : type === 'bridge, level untagged'
          ? ['What does it cross?']
          : type.endsWith('without bridge tag')
            ? ['Is it at street level, on an embankment, or an elevated part missing its tag?']
            : [];
    const limited = type === 'street with height limit' ? group.filter((w) => limitOf([w])) : group;
    add(type, record.id, limited, middle(longest), lines, questions);
  }
}

// 2. Footbridges and height-limited streets outside the road inventory.
const inventoried = new Set(records.flatMap((r) => r.sourceWays));
for (const way of ways.filter((w) => !inventoried.has(w.sourceId))) {
  const foot = way.highway === 'footway' && way.bridge;
  if (!foot && !way.tags.maxheight) continue;
  const lines = clip(ring, way, nodesOf.get(way.sourceId)!).map((p) => p.points);
  if (lines.length === 0) continue;
  if (foot) takeSegments(way.sourceId, way);
  add(
    foot ? 'footbridge' : 'street with height limit',
    null,
    [way],
    middle(lines[0]),
    lines,
    foot
      ? []
      : [
          'What is the limit for? OSM says it is not on a sign, and the structure above is not identified.',
        ],
  );
}

// 3. Which road is above which.
const side = (a: Point, b: Point, c: Point) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const relationships = new Map<string, Relationship>();
segments.forEach((s, i) => {
  for (const t of segments.slice(i + 1)) {
    if (s.road === t.road) continue;
    if ([t.nodeA, t.nodeB].some((n) => n === s.nodeA || n === s.nodeB)) continue;
    const [p, q] = [side(s.a, s.b, t.a), side(s.a, s.b, t.b)];
    const [u, v] = [side(t.a, t.b, s.a), side(t.a, t.b, s.b)];
    if (p * q >= 0 || u * v >= 0) continue;
    const f = u / (u - v);
    const point: Point = [s.a[0] + f * (s.b[0] - s.a[0]), s.a[1] + f * (s.b[1] - s.a[1])];
    if (!contains(ring, point)) continue;
    const [upper, lower] = level(s.way) >= level(t.way) ? [s, t] : [t, s];
    const same = level(s.way) === level(t.way);
    const kind: Relationship['kind'] = same
      ? 'order unclear'
      : upper.way.highway === 'footway'
        ? 'footbridge above road'
        : lower.way.highway === 'footway'
          ? 'structure above footbridge'
          : isStreet(lower.road)
            ? isStreet(upper.road)
              ? 'street above street'
              : roleOf.get(upper.road) === 'ramp'
                ? 'ramp above street'
                : 'expressway above street'
            : 'expressway structures crossing';
    const basis = same
      ? 'Same level in OSM; order not known'
      : upper.way.layer !== undefined && lower.way.layer !== undefined
        ? 'OSM layers differ'
        : upper.way.bridge
          ? 'Upper is a bridge; lower has no layer'
          : 'Lower is a tunnel';
    const key = [kind, upper.road, lower.road, upper.way.layer, lower.way.layer].join('|');
    const known = relationships.get(key);
    const osm = [upper.way.sourceId, lower.way.sourceId];
    if (known) {
      known.points.push(round(toGeo(point)));
      known.osm = [...new Set([...known.osm, ...osm])];
      continue;
    }
    relationships.set(key, {
      id: relationId(key),
      key,
      kind,
      upper: upper.road,
      lower: lower.road,
      upperLayer: upper.way.layer ?? null,
      lowerLayer: lower.way.layer ?? null,
      points: [round(toGeo(point))],
      osm,
      basis,
      orderConfidence: same ? 'unknown' : 'estimated',
      separation: unknown(),
      connection: null,
    });
  }
});

// 4. Streets with something above them.
for (const [road, { group, lines }] of plainStreets) {
  const above = [...relationships.values()].filter(
    (r) => r.lower === road && r.kind !== 'order unclear',
  );
  if (above.length === 0) continue;
  const longest = lines.reduce((a, b) => (lengthOf(b) > lengthOf(a) ? b : a));
  add('street beneath a structure', road, group, middle(longest), lines, [
    'What clearance is signed at each crossing?',
  ]);
}

// 5. Points where a bridge or tunnel tag starts or stops: where a road should meet the ground.
const at = new Map<number, Segment[]>();
for (const s of segments.filter((s) => s.way.highway !== 'footway')) {
  for (const n of [s.nodeA, s.nodeB]) at.set(n, [...(at.get(n) ?? []), s]);
}
for (const [node, here] of at) {
  const up = here.find((s) => s.way.bridge || s.way.tunnel);
  const down = here.find((s) => !s.way.bridge && !s.way.tunnel);
  if (!up || !down) continue;
  const point = up.nodeA === node ? up.a : up.b;
  if (!contains(ring, point)) continue;
  add(
    'vertical transition',
    up.road,
    [up.way, down.way],
    toGeo(point),
    [[point, point]],
    ['Does the road really meet the ground here, or does only the tag change?'],
    `node/${node}`,
  );
}

// 6. Ramps that join another elevated road: the decks must be level there.
for (const c of connections.connections) {
  const point = toLocal(c.position);
  const here = segments.filter((s) => s.nodeA === c.node || s.nodeB === c.node);
  const raised = [...new Set(here.filter((s) => s.way.bridge).map((s) => s.road))];
  if (!contains(ring, point)) continue;
  raised.forEach((ramp, i) => {
    if (roleOf.get(ramp) !== 'ramp') return;
    raised.forEach((other, j) => {
      if (i === j || isStreet(other) || (roleOf.get(other) === 'ramp' && j < i)) return;
      const key = ['join', c.id, ramp, other].join('|');
      const layerOf = (road: string) =>
        here.find((s) => s.road === road && s.way.bridge)!.way.layer ?? null;
      relationships.set(key, {
        id: relationId(key),
        key,
        kind: 'ramp joins elevated road',
        upper: ramp,
        lower: other,
        upperLayer: layerOf(ramp),
        lowerLayer: layerOf(other),
        points: [round(c.position)],
        osm: [`node/${c.node}`],
        basis: 'Shared OSM node, both tagged as bridge; the connection itself is unconfirmed',
        orderConfidence: 'unknown',
        separation: unknown(),
        connection: c.id,
      });
    });
  });
}

const file: VerticalFile = {
  boundary: boundary.id,
  reference: REFERENCE,
  attribution: '© OpenStreetMap contributors, ODbL 1.0',
  dependsOn: [
    'work package 2 (boundary 02, approved by the owner; corner coordinates approximate)',
    'work package 3 (connections; some confirmed by the audit in package 10)',
  ],
  features,
  relationships: [...relationships.values()],
};
if (new Set(features.map((f) => f.key)).size !== features.length) {
  throw new Error('Two structures share a key');
}

const inside = dem.points.filter((p) => contains(ring, toLocal(p)));
const demStats = dem.models.map((model) => {
  const v = inside.map((p) => p[model.key]).sort((a, b) => a - b);
  return { model, count: v.length, stats: [v[0], v[Math.floor(v.length / 2)], v.at(-1)!] };
});
const names = new Map(records.map((r) => [r.id, r.name.en ?? r.name.th ?? '']));
const options = await resolveConfig(new URL('package.json', root).pathname);
const save = async (path: string, text: string, parser: 'json' | 'markdown') =>
  writeFile(new URL(path, root), await format(text, { ...options, parser }));
await save(OUT, JSON.stringify(file), 'json');
await save(
  'docs/BANGKOK_PROTOTYPE_01_STRUCTURE_HEIGHTS.md',
  renderHeights(file, figures, demStats, (id) =>
    id.startsWith('way/') ? 'footbridge' : (names.get(id) ?? ''),
  ),
  'markdown',
);
await writeFile(
  new URL('docs/maps/bangkok-prototype-01-heights.svg', root),
  renderHeightMap({
    ring,
    file,
    lines: drawn,
    context: ways
      .filter((w) => /^(primary|secondary|tertiary|unclassified|residential)/.test(w.highway))
      .map((w) => w.geometry.map(toLocal)),
    samples: inside.map(toLocal),
  }),
);

// The carriageway from Din Daeng to Makkasan, with everything that crosses it.
const spine = records.find((r) => r.id === 'LOC-BKK-DDM-0001')!;
const along: { way: SourceRoadFeature; from: number; to: number; points: Point[] }[] = [];
let run = 0;
for (const id of spine.sourceWays) {
  for (const { points, way } of clip(ring, wayOf.get(id)!, nodesOf.get(id)!)) {
    along.push({ way, from: run, to: run + lengthOf(points), points });
    run += lengthOf(points);
  }
}
const chainage = (p: Point) => {
  let best = { off: Infinity, at: 0 };
  for (const part of along) {
    let start = part.from;
    for (let i = 1; i < part.points.length; i++) {
      const [a, b] = [part.points[i - 1], part.points[i]];
      const d = distance(a, b);
      const t = Math.max(
        0,
        Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / d ** 2),
      );
      const off = distance(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      if (off < best.off) best = { off, at: start + t * d };
      start += d;
    }
  }
  return best.at;
};
await writeFile(
  new URL('docs/maps/bangkok-prototype-01-vertical-order.svg', root),
  renderOrderDiagram({
    length: run,
    spine: along.map(({ way, from, to }) => ({
      from,
      to,
      layer: way.layer ?? null,
      bridge: way.bridge,
    })),
    crossings: file.relationships
      .filter((r) => r.kind !== 'ramp joins elevated road')
      .filter((r) => r.upper === spine.id || r.lower === spine.id)
      .flatMap((r) => {
        const above = r.lower === spine.id;
        const road = above ? r.upper : r.lower;
        return r.points.map((p) => ({
          at: chainage(toLocal(p)),
          road,
          name: names.get(road) ?? '',
          above,
          layer: above ? r.upperLayer : r.lowerLayer,
          street: isStreet(road),
        }));
      }),
  }),
);
const count = (values: string[]) =>
  [...new Set(values)].map((v) => `${v} ${values.filter((x) => x === v).length}`).join(', ');
console.log(`${features.length} structures: ${count(features.map((f) => f.type))}`);
console.log(
  `${file.relationships.length} relationships: ${count(file.relationships.map((r) => r.kind))}`,
);
console.log(`${inside.length} surface-model points inside the boundary`);
