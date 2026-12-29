import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { importOverpassRoads } from '../src/geography/overpassImport';
import { renderAreaMap } from './area-map';
import { renderInventory } from './area-inventory';
import {
  clip,
  closureAt,
  distanceToRing,
  lengthOf,
  ringArea,
  ringProblems,
  toGeo,
  toLocal,
  type BoundaryFile,
  type Meeting,
  type Piece,
  type Point,
  type Property,
  type RoadRecord,
} from './area';

/**
 * Cuts the OpenStreetMap extract to the prototype boundary and writes the road inventory and map.
 * Usage: npm run area:build -- <extract.json>
 *
 * It copies what the map says. It never adds geometry, and every connection stays `unknown`.
 */
const REFERENCE = 'REF-BKK-DDM-0001';
const PREFIX = 'LOC-BKK-DDM-';
const root = new URL('../', import.meta.url);
const [input] = process.argv.slice(2);
if (!input) throw new Error('Usage: npm run area:build -- <extract.json>');

const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;
const bytes = await readFile(input);
const reference = await readJson<{ file: { sha256: string } }>(`references/ref/${REFERENCE}.json`);
if (createHash('sha256').update(bytes).digest('hex') !== reference.file.sha256) {
  throw new Error(`The extract is not the file recorded in ${REFERENCE}`);
}
const boundary = await readJson<BoundaryFile>('references/areas/BKK-DDM-BOUNDARY-02.geojson');
const closures = boundary.features[0].properties.closures ?? [];
const ring = boundary.features[0].geometry.coordinates[0].map(([lon, lat]) =>
  toLocal({ lon, lat }),
);
const problems = ringProblems(ring);
if (problems.length > 0) throw new Error(`Boundary: ${problems.join('; ')}`);

const json = JSON.parse(bytes.toString('utf8')) as { elements: { id: number; nodes: number[] }[] };
const nodesOf = new Map(json.elements.map((e) => [`way/${e.id}`, e.nodes]));
const { features } = importOverpassRoads(json);
const INVENTORIED = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/;
const DRIVABLE =
  /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|busway|service)(_link)?$/;
const drivable = features.filter((f) => DRIVABLE.test(f.highway));
const pieces: Piece[] = drivable.flatMap((f) => clip(ring, f, nodesOf.get(f.sourceId)!));

/** Drivable ways at each map node, whether or not they are in the inventory. */
const waysAt = new Map<number, Set<string>>();
for (const f of drivable) {
  for (const n of nodesOf.get(f.sourceId)!) {
    waysAt.set(n, (waysAt.get(n) ?? new Set()).add(f.sourceId));
  }
}

// Join source ways into roads. Named roads continue straight on; unnamed ones only where nothing
// else meets them, so every fork or merge starts a new record.
const group = (p: Piece) =>
  p.way.highway === 'motorway_link'
    ? 'ramp'
    : p.way.highway === 'motorway'
      ? 'expressway'
      : 'surface';
const nameOf = (p: Piece) => p.way.nameEn ?? p.way.name ?? '';
const heading = (a: Point, b: Point) => Math.atan2(b[1] - a[1], b[0] - a[0]);
function turn(a: Piece, b: Piece): number {
  const out = heading(b.points[0], b.points[1]) - heading(a.points.at(-2)!, a.points.at(-1)!);
  return Math.abs(Math.atan2(Math.sin(out), Math.cos(out)));
}
const listed = pieces.filter((p) => INVENTORIED.test(p.way.highway));
const joins: { from: Piece; to: Piece; angle: number }[] = [];
for (const from of listed) {
  const node = from.nodes.at(-1);
  if (node == null) continue;
  for (const to of listed) {
    if (to === from || to.nodes[0] !== node) continue;
    if (group(from) !== group(to) || nameOf(from) !== nameOf(to)) continue;
    const angle = turn(from, to);
    const plain = waysAt.get(node)!.size === 2;
    if (angle < Math.PI / 4 && (nameOf(from) !== '' || plain)) joins.push({ from, to, angle });
  }
}
const next = new Map<Piece, Piece>();
const previous = new Map<Piece, Piece>();
for (const { from, to } of joins.sort((a, b) => a.angle - b.angle)) {
  if (next.has(from) || previous.has(to)) continue;
  let last = to;
  while (next.has(last)) last = next.get(last)!;
  if (last === from) continue; // would close a loop
  next.set(from, to);
  previous.set(to, from);
}
interface Road {
  id: string;
  group: string;
  pieces: Piece[];
  points: Point[];
}
const roads: Road[] = listed
  .filter((p) => !previous.has(p))
  .map((first) => {
    const chain = [first];
    while (next.has(chain.at(-1)!)) chain.push(next.get(chain.at(-1)!)!);
    const points = chain.flatMap((p, i) => (i === 0 ? p.points : p.points.slice(1)));
    return { id: '', group: group(first), pieces: chain, points };
  });

// Ids never change: a road keeps the id of the earlier record it shares most source ways with.
const directory = new URL('references/loc/', root);
await mkdir(directory, { recursive: true });
const old: RoadRecord[] = [];
for (const file of await readdir(directory)) old.push(await readJson(`references/loc/${file}`));
const waysOf = (r: Road) => r.pieces.map((p) => p.way.sourceId);
let serial = Math.max(0, ...old.map((r) => Number(r.id.slice(PREFIX.length))));
const ORDER = ['expressway', 'ramp', 'surface'];
roads.sort(
  (a, b) =>
    ORDER.indexOf(a.group) - ORDER.indexOf(b.group) ||
    (a.group === 'ramp' ? 0 : nameOf(a.pieces[0]).localeCompare(nameOf(b.pieces[0]))) ||
    b.points[0][1] - a.points[0][1],
);
const shared = (road: Road, record: RoadRecord) =>
  waysOf(road).filter((w) => record.sourceWays.includes(w)).length;
const matches = roads
  .flatMap((road) => old.map((record) => ({ road, record, score: shared(road, record) })))
  .filter((m) => m.score > 0)
  .sort((a, b) => b.score - a.score || a.record.id.localeCompare(b.record.id));
const taken = new Set<string>();
for (const { road, record } of matches) {
  if (road.id || taken.has(record.id)) continue;
  if (record.review.by) throw new Error(`${record.id} has been reviewed; edit it by hand`);
  road.id = record.id;
  taken.add(record.id);
}
for (const road of roads) road.id ||= `${PREFIX}${String(++serial).padStart(4, '0')}`;
const retired = old.filter((r) => !taken.has(r.id)).map((r) => r.id);
if (retired.length > 0) throw new Error(`These ids would disappear: ${retired.join(', ')}`);
roads.sort((a, b) => a.id.localeCompare(b.id));

const roadsAt = new Map<number, Set<Road>>();
for (const road of roads) {
  for (const n of road.pieces.flatMap((p) => p.nodes)) {
    if (n !== null) roadsAt.set(n, (roadsAt.get(n) ?? new Set()).add(road));
  }
}
const label = (r: Road) =>
  nameOf(r.pieces[0]) || (r.group === 'ramp' ? 'unnamed ramp' : 'unnamed road');
function meetings(road: Road, node: number | null): Meeting[] {
  if (node === null) return [{ road: 'boundary', name: 'continues outside the boundary' }];
  const known = [...(roadsAt.get(node) ?? [])].filter((r) => r !== road);
  const own = new Set(roads.flatMap(waysOf));
  const other = [...waysAt.get(node)!].filter((w) => !own.has(w));
  return [
    ...known.map((r) => ({ road: r.id, name: label(r) })),
    ...other.map((w) => {
      const f = drivable.find((d) => d.sourceId === w)!;
      return { road: w, name: `${f.nameEn ?? f.name ?? 'unnamed'} (${f.highway})` };
    }),
  ];
}
const fromOsm = (
  value: unknown,
  confidence: Property['confidence'],
  method: string | null = null,
) => ({ value, confidence, references: [REFERENCE], method }) satisfies Property;
const unknown: Property = { value: null, confidence: 'unknown', references: [], method: null };
const unique = (values: (string | undefined)[]) => [
  ...new Set(values.filter((v): v is string => v !== undefined)),
];
const round = ({ lon, lat }: { lon: number; lat: number }) => ({
  lon: Number(lon.toFixed(7)),
  lat: Number(lat.toFixed(7)),
});

const records = roads.map((road): RoadRecord => {
  const ways = road.pieces.map((p) => p.way);
  const start = meetings(road, road.pieces[0].nodes[0]);
  const end = meetings(road, road.pieces.at(-1)!.nodes.at(-1)!);
  const touches = road.pieces
    .flatMap((p) => p.nodes)
    .some((n) => n !== null && [...roadsAt.get(n)!].some((r) => r.group !== 'surface'));
  const oneway = unique(ways.map((w) => w.oneway));
  const lanes = unique(ways.map((w) => w.lanes?.toString() ?? 'untagged'));
  const structure = unique(
    ways.map(
      (w) => `${w.bridge ? 'bridge' : w.tunnel ? 'tunnel' : 'untagged'}, layer ${w.layer ?? '-'}`,
    ),
  );
  const conflicts = ways.flatMap((w) =>
    ['turn:lanes', 'destination:lanes']
      .filter((k) => w.lanes && w.oneway === 'forward' && w.tags[k])
      .filter((k) => w.tags[k].split('|').length !== w.lanes)
      .map((k) => `${w.sourceId}: lanes=${w.lanes}, ${k} lists ${w.tags[k].split('|').length}`),
  );
  const questions = unique(ways.map((w) => w.tags.note ?? w.tags.fixme)).map(
    (n) => `Mapper note: ${n}`,
  );
  if (road.group === 'ramp') {
    if (start.length === 0 || end.length === 0)
      questions.push('An end meets no road in the map data');
    for (const m of [...start, ...end]) {
      if (m.road.startsWith('way/')) questions.push(`Ends at a minor road: ${m.road}, ${m.name}`);
    }
  }
  const tagged = oneway.length === 1 && oneway[0] !== 'unknown';
  const allLanes = !lanes.includes('untagged');
  const method = 'Copied from OpenStreetMap tags; survey date not recorded';
  const properties: RoadRecord['properties'] = {
    existence: fromOsm(true, 'high'),
    direction: tagged
      ? fromOsm(oneway[0] === 'no' ? 'two-way' : 'one-way, start to end', 'high')
      : unknown,
    alignment: fromOsm(
      'source way geometry',
      'estimated',
      'OpenStreetMap geometry as mapped; position error not measured',
    ),
    laneCount: allLanes ? fromOsm(lanes.join(', '), 'estimated', method) : unknown,
    structure: fromOsm(structure.join('; '), 'estimated', `${method}. Layer is order, not height`),
    connections: unknown,
    laneWidths: unknown,
    elevation: unknown,
  };
  return {
    id: road.id,
    name: { en: ways[0].nameEn ?? null, th: ways[0].name ?? null },
    kind: road.group === 'ramp' ? 'ramp' : 'road',
    role:
      road.group === 'surface'
        ? touches
          ? 'surface-reached'
          : 'surface-other'
        : (road.group as 'ramp' | 'expressway'),
    classification: unique(ways.map((w) => w.highway)),
    position: { ...round(toGeo(road.points[0])), height: null, verticalDatum: null },
    end: round(toGeo(road.points.at(-1)!)),
    metresInside: Math.round(lengthOf(road.points)),
    properties,
    candidates: { start, end },
    signedDestination:
      unique(
        ways.map((w) => w.tags['destination:lang:en'] ?? w.tags['destination:street:lang:en']),
      ).join(' / ') || null,
    sourceWays: waysOf(road),
    missing: Object.keys(properties).filter((k) => properties[k].confidence === 'unknown'),
    conflicts,
    questions: unique(questions),
    deliberateChanges: [
      { meets: start, point: road.points[0] },
      { meets: end, point: road.points.at(-1)! },
    ].flatMap(({ meets, point }) => {
      const closure = meets[0]?.road === 'boundary' && closureAt(closures, toGeo(point));
      return closure ? [`${closure.name}: ${closure.treatment}`] : [];
    }),
    roads: [],
    assets: [],
    review: { by: null, date: null },
  };
});

const ramps = roads.filter((r) => r.group === 'ramp');
// A ramp may be cut only where the owner has asked for a closure.
const cutRamps = ramps.filter((r) =>
  r.pieces.some((p) =>
    p.nodes.some((n, i) => n === null && !closureAt(closures, toGeo(p.points[i]))),
  ),
);
if (cutRamps.length > 0) throw new Error(`Boundary cuts ramps: ${cutRamps.flatMap(waysOf).join()}`);
const whole = ramps.filter((r) => r.pieces.every((p) => !p.nodes.includes(null)));
const clearance = Math.min(...whole.flatMap((r) => r.points.map((p) => distanceToRing(ring, p))));

const options = await resolveConfig(new URL('package.json', root).pathname);
const save = async (path: string, text: string, parser: 'json' | 'markdown') =>
  writeFile(new URL(path, root), await format(text, { ...options, parser }));
for (const file of await readdir(directory)) await rm(new URL(file, directory));
for (const r of records) await save(`references/loc/${r.id}.json`, JSON.stringify(r), 'json');
await save('docs/BANGKOK_PROTOTYPE_01_ROAD_INVENTORY.md', renderInventory(records), 'markdown');
await mkdir(new URL('docs/maps/', root), { recursive: true });
await writeFile(
  new URL('docs/maps/bangkok-prototype-01-boundary.svg', root),
  renderAreaMap({
    ring,
    roads: records.map((r, i) => ({ record: r, points: roads[i].points })),
    context: drivable
      .filter((f) => /^(unclassified|residential)$/.test(f.highway) || INVENTORIED.test(f.highway))
      .map((f) => f.geometry.map(toLocal)),
  }),
);

const minor = pieces.filter((p) => !INVENTORIED.test(p.way.highway));
const count = (role: string) => records.filter((r) => r.role === role).length;
console.log(`Boundary ${(ringArea(ring) / 1e6).toFixed(2)} km2, ${ring.length - 1} corners`);
console.log(
  `${records.length} records: ${count('expressway')} expressway, ${count('ramp')} ramps, ` +
    `${count('surface-reached')} surface roads touching them, ${count('surface-other')} other`,
);
console.log(
  `${ramps.length - whole.length} ramps cut, all at agreed closures. Nearest whole ramp to the boundary: ${clearance.toFixed(0)} m`,
);
console.log(
  `Not inventoried: ${new Set(minor.map((p) => p.way.sourceId)).size} local and service ways`,
);
