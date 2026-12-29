import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { importOverpassRoads } from '../src/geography/overpassImport';
import {
  clip,
  contains,
  distance,
  lengthOf,
  ringArea,
  toGeo,
  toLocal,
  type BoundaryFile,
  type Point,
  type RoadRecord,
} from './area';
import {
  categorise,
  lineDistance,
  massingOf,
  CATEGORIES,
  type BuildingFacts,
  type BuildingFeature,
  type BuildingFile,
  type BuildingRelation,
  type Category,
  type Label,
  type MetadataFile,
  type RelationFile,
  type RoadsideRecord,
} from './buildings';
import { renderCoverage, renderEnvironment, renderInventory } from './buildings-report';
import { renderBuildingMap, renderSkyline, type Mark, type Shape } from './buildings-map';
import type { ConnectionFile } from './connections';
import type { VerticalFile } from './heights';

/**
 * Lists buildings and roadside objects from OpenStreetMap, with published facts added.
 * Usage: npm run buildings:build -- <roads.json> <buildings.json> <skyline.json>
 */
const CONTEXT = 150;
const ROADSIDE = 50;
const DIR = 'references/buildings/';
const root = new URL('../', import.meta.url);
const inputs = process.argv.slice(2);
if (inputs.length !== 3) throw new Error('Give the roads, buildings and skyline extracts');
const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;

interface Geo {
  lat: number;
  lon: number;
}
interface Element {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  center?: Geo;
  geometry?: (Geo | null)[];
  members?: { role: string; geometry?: (Geo | null)[] }[];
  tags?: Record<string, string>;
}
const load = async (path: string, reference: string) => {
  const bytes = await readFile(path);
  const record = await readJson<{ file: { sha256: string } }>(`references/ref/${reference}.json`);
  if (createHash('sha256').update(bytes).digest('hex') !== record.file.sha256) {
    throw new Error(`${path} is not the file recorded in ${reference}`);
  }
  return (JSON.parse(bytes.toString('utf8')) as { elements: Element[] }).elements;
};
const [ROADS, OSM, TALL] = ['REF-BKK-DDM-0003', 'REF-BKK-DDM-0022', 'REF-BKK-DDM-0023'];
const roadElements = await load(inputs[0], ROADS);
const elements = await load(inputs[1], OSM);
const tall = await load(inputs[2], TALL);

const boundary = (await readJson<BoundaryFile>('references/areas/BKK-DDM-BOUNDARY-02.geojson'))
  .features[0];
const ring = boundary.geometry.coordinates[0].map(([lon, lat]) => toLocal({ lon, lat }));
const box = [0, 1].map((k) => [
  Math.min(...ring.map((p) => p[k])) - CONTEXT,
  Math.max(...ring.map((p) => p[k])) + CONTEXT,
]);
const fromRing = (points: Point[], closed: boolean) => {
  if (points.some((p) => contains(ring, p))) return 0;
  if (closed && contains(points, ring[0])) return 0;
  return points.length > 1
    ? lineDistance(points, ring)
    : lineDistance([points[0], points[0]], ring);
};
const near = (points: Point[]) =>
  points.some((p) => p[0] > box[0][0] && p[0] < box[0][1] && p[1] > box[1][0] && p[1] < box[1][1]);
/** Joins the pieces of an outline end to end. Gives nothing when they do not close into one ring. */
const stitch = (parts: Point[][]): Point[] => {
  const left = parts.filter((p) => p.length > 1).map((p) => [...p]);
  const line = left.shift() ?? [];
  const same = (a: Point, b: Point) => distance(a, b) < 0.01;
  while (left.length > 0) {
    const i = left.findIndex((p) => same(p[0], line.at(-1)!) || same(p.at(-1)!, line.at(-1)!));
    if (i < 0) return [];
    const [next] = left.splice(i, 1);
    if (!same(next[0], line.at(-1)!)) next.reverse();
    line.push(...next.slice(1));
  }
  return line;
};
const local = (g: (Geo | null)[] | undefined) =>
  (g ?? []).filter((p): p is Geo => p !== null).map(toLocal);
const centroid = (p: Point[]): Point => {
  let [x, y, a] = [0, 0, 0];
  // Relative to the first corner: the sums stay small and exact enough.
  const [ox, oy] = p[0];
  for (let i = 1; i < p.length; i++) {
    const [x0, y0, x1, y1] = [p[i - 1][0] - ox, p[i - 1][1] - oy, p[i][0] - ox, p[i][1] - oy];
    const c = x0 * y1 - x1 * y0;
    x += (x0 + x1) * c;
    y += (y0 + y1) * c;
    a += c;
  }
  return Math.abs(a) < 1e-9 ? p[0] : [ox + x / (3 * a), oy + y / (3 * a)];
};

/** Published facts, matched to a map outline by name and address. */
interface Curated {
  floors?: { value: number; confidence: Label; references: string[]; method: string };
  height?: { value: number; low: number; high: number; references: string[]; method: string };
  built?: { value: number; references: string[]; method: string };
  materials?: { value: string[]; references: string[]; method: string };
  pictures?: string[];
  conflicts?: string[];
  questions?: string[];
  category?: Category;
  name?: string;
}
const CURATED: Record<string, Curated> = {
  'way/333176422': {
    floors: {
      value: 31,
      confidence: 'ESTIMATED',
      references: ['REF-BKK-DDM-0024'],
      method: 'Stated in a trade listing; other listings agree but may copy it',
    },
    built: { value: 1990, references: ['REF-BKK-DDM-0024'], method: 'Stated in the same listing' },
    materials: {
      value: ['glass', 'white painted wall'],
      references: ['VIS-BKK-DDM-0002', 'VIS-BKK-DDM-0003'],
      method: 'Seen in two photographs from the expressway',
    },
    pictures: ['VIS-BKK-DDM-0002', 'VIS-BKK-DDM-0003'],
    questions: ['The outline may include the lower car park block; the tower is narrower.'],
  },
  'way/1319861844': {
    name: 'Bangkok City Hall 2',
    floors: {
      value: 37,
      confidence: 'ESTIMATED',
      references: ['REF-BKK-DDM-0025'],
      method: 'Stated by the governor during construction',
    },
    materials: {
      value: ['blue-green glass', 'red-brown cladding on the podium'],
      references: ['VIS-BKK-DDM-0039'],
      method: 'Seen in a photograph',
    },
    pictures: ['VIS-BKK-DDM-0039'],
    questions: ['The outline covers tower and podium; the tower alone is not drawn.'],
  },
  'way/1319861882': {
    materials: {
      value: ['white wall', 'blue glass'],
      references: ['VIS-BKK-DDM-0018'],
      method: 'Seen in a photograph with a geotag 630 m away',
    },
    pictures: ['VIS-BKK-DDM-0018'],
    questions: ['The photograph is geotagged elsewhere in the district. Is it this building?'],
  },
  'way/1322088626': {
    name: 'Din Daeng housing, Block G',
    floors: {
      value: 28,
      confidence: 'ESTIMATED',
      references: ['REF-BKK-DDM-0026', OSM],
      method: 'News quoting the National Housing Authority; preferred over the map',
    },
    conflicts: ['OSM says 25 floors; the National Housing Authority says 28.'],
  },
  'way/331967768': {
    floors: {
      value: 16,
      confidence: 'ESTIMATED',
      references: ['REF-BKK-DDM-0027', OSM],
      method: "The letting agent's figure; preferred over the map",
    },
    conflicts: ['OSM says 30 floors; the letting agent says 16. One of them is wrong.'],
  },
  'way/536840052': {
    floors: {
      value: 42,
      confidence: 'ESTIMATED',
      references: ['REF-BKK-DDM-0029', 'REF-BKK-DDM-0028'],
      method: 'CTBUH building list',
    },
    height: {
      value: 160,
      low: 150,
      high: 165,
      references: ['REF-BKK-DDM-0029'],
      method: 'Published by CTBUH; one source, not checked. The range is our own allowance',
    },
    built: {
      value: 1994,
      references: ['REF-BKK-DDM-0028', 'REF-BKK-DDM-0029'],
      method: 'Two listings agree',
    },
    conflicts: ['CTBUH says 42 floors; the letting agent says 40.'],
    category: 'Office tower',
  },
  'way/676057195': {
    floors: {
      value: 33,
      confidence: 'ESTIMATED',
      references: ['REF-BKK-DDM-0030'],
      method: 'Property listing, matched by name and street',
    },
    built: { value: 2014, references: ['REF-BKK-DDM-0030'], method: 'Property listing' },
    conflicts: ['Listings say 31, 33 or 34 floors.'],
  },
  'way/1281442672': {
    questions: [
      'OSM also has an Interchange 21 Building near Asok, about 2 km away. Is this name right?',
    ],
  },
  'relation/18728184': {
    floors: {
      value: 85,
      confidence: 'ESTIMATED',
      references: ['REF-BKK-DDM-0029'],
      method: 'CTBUH building list; a mapper noted 88',
    },
    height: {
      value: 304,
      low: 300,
      high: 330,
      references: ['REF-BKK-DDM-0029'],
      method:
        "Published by CTBUH; a mapper's note agrees. The range is our own allowance for the mast",
    },
    built: { value: 1997, references: ['REF-BKK-DDM-0029'], method: 'CTBUH building list' },
    conflicts: ['CTBUH says 85 floors; a note in OSM says 88.'],
    pictures: ['VIS-BKK-DDM-0020'],
    name: 'Baiyoke Tower II',
  },
};

const STOREYS: MetadataFile['storeyHeights'] = {
  Residential: { typical: 3.0, low: 2.8, high: 3.4 },
  Hotel: { typical: 3.4, low: 3.0, high: 3.8 },
  'Office tower': { typical: 3.9, low: 3.6, high: 4.3 },
  'Commercial building': { typical: 3.6, low: 3.2, high: 4.3 },
  'Institutional building': { typical: 3.7, low: 3.3, high: 4.2 },
  'Parking structure': { typical: 3.0, low: 2.6, high: 3.4 },
  Other: { typical: 3.4, low: 2.8, high: 4.3 },
};
const heightFrom = (floors: number, category: Category, references: string[]) => {
  const key = category.startsWith('Residential')
    ? 'Residential'
    : category in STOREYS
      ? category
      : 'Other';
  const s = STOREYS[key];
  const round = (v: number) => Math.round(v * 2) / 2;
  return {
    value: round(floors * s.typical + 1),
    low: round(floors * s.low),
    high: round(floors * s.high + 3),
    unit: 'm' as const,
    measures: 'height above own ground' as const,
    confidence: 'ESTIMATED' as const,
    references,
    method: `${floors} floors × ${s.typical} m (${key}) + 1 m for the roof edge. Range: ${s.low} to ${s.high} m a floor, up to 3 m on the roof. The floor height is assumed`,
    kind: 'from floors' as const,
  };
};

const oldFile = await readJson<BuildingFile>(`${DIR}BKK-DDM-BUILDINGS.geojson`).catch(
  () => undefined,
);
function numbering(prefix: string, before: [key: string, id: string][]) {
  const known = new Map(before);
  let last = Math.max(0, ...before.map(([, id]) => Number(id.slice(-4))));
  return (key: string) => known.get(key) ?? `${prefix}-BKK-DDM-${String(++last).padStart(4, '0')}`;
}
const buildingId = numbering(
  'BLD',
  (oldFile?.features ?? []).map((f) => [f.properties.osm, f.id]),
);

const features: BuildingFeature[] = [];
const outline = new Map<string, Point[]>();
const centre = new Map<string, Point>();
const facts: MetadataFile['buildings'] = {};
const skipped: string[] = [];
function add(
  e: Element,
  points: Point[],
  zone: BuildingFeature['properties']['zone'],
  away: number,
  reference: string,
) {
  const osm = `${e.type}/${e.id}`;
  const t = e.tags!;
  const id = buildingId(osm);
  const c = CURATED[osm];
  const name =
    c?.name ?? t['name:en'] ?? t.name ?? t['addr:housename:en'] ?? t['addr:housename'] ?? null;
  const thai = t['name:th'] ?? t.name ?? '';
  const known: Partial<BuildingFacts> = {};
  const mapped =
    /^\d+$/.test(t['building:levels'] ?? '') && Number(t['building:levels']) > 0
      ? Number(t['building:levels'])
      : null;
  const inName = /(\d+)\s*ชั้น/.exec(thai);
  const flat = /^แฟลต \d+$/.test(thai) && mapped === 5;
  if (c?.floors) known.floors = c.floors;
  else if (flat) {
    known.floors = {
      value: 5,
      confidence: 'HIGH CONFIDENCE',
      references: [reference, 'REF-BKK-DDM-0026'],
      method: 'OSM and the National Housing Authority, quoted in the news, both give 5',
    };
  } else if (mapped !== null) {
    known.floors = {
      value: mapped,
      confidence: 'ESTIMATED',
      references: [reference],
      method: "OSM mapper's count; survey date not recorded",
    };
  } else if (inName) {
    known.floors = {
      value: Number(inName[1]),
      confidence: 'ESTIMATED',
      references: [reference],
      method: `Floor count given in the building's name: ${thai}`,
    };
  }
  const floors = known.floors?.value ?? null;
  const guess = categorise(t, `${thai} ${name ?? ''}`.trim(), floors);
  const category = c?.category ?? guess.category;
  if (c?.height) {
    known.height = {
      ...c.height,
      unit: 'm',
      measures: 'height above own ground',
      confidence: 'ESTIMATED',
      kind: 'published',
    };
  } else if (/^\d+(\.\d+)?( ?m)?$/.test(t.height ?? '')) {
    const v = Number.parseFloat(t.height);
    known.height = {
      value: v,
      low: null,
      high: null,
      unit: 'm',
      measures: 'height above own ground',
      confidence: 'ESTIMATED',
      references: [reference],
      method: 'Height tag in OSM; its source is not recorded',
      kind: 'published',
    };
  } else if (floors !== null) {
    known.height = heightFrom(floors, category, known.floors!.references);
  }
  if (c?.built) known.built = { ...c.built, confidence: 'ESTIMATED' };
  if (c?.materials) known.materials = { ...c.materials, confidence: 'ESTIMATED' };
  if (t['roof:shape'])
    known.roofType = {
      value: t['roof:shape'],
      confidence: 'ESTIMATED',
      references: [reference],
      method: 'OSM tag',
    };
  if (c?.pictures) known.pictures = c.pictures;
  if (c?.conflicts) known.conflicts = c.conflicts;
  const questions = [...(c?.questions ?? [])];
  if (t.building === 'terrace')
    questions.push('A row of houses or of shophouses? The tag does not say.');
  if (questions.length > 0) known.questions = questions;
  if (Object.keys(known).length > 0) facts[id] = known;
  const middle = points.length > 1 ? centroid(points) : points[0];
  const { lat, lon } = toGeo(middle);
  const r7 = (v: number) => Number(v.toFixed(7));
  outline.set(id, points);
  centre.set(id, middle);
  features.push({
    type: 'Feature',
    id,
    properties: {
      osm,
      zone,
      name,
      category,
      categoryConfidence: category === 'Unknown / unclassified' ? 'UNKNOWN' : 'ESTIMATED',
      categoryBasis: guess.basis,
      massing: massingOf(floors),
      lat: r7(lat),
      lon: r7(lon),
      footprint: points.length > 1 ? Math.round(ringArea(points)) : null,
      distance: Math.round(away),
      references: [
        ...new Set([
          reference,
          ...(known.floors?.references ?? []),
          ...(known.height?.references ?? []),
        ]),
      ],
    },
    geometry:
      points.length > 1
        ? {
            type: 'Polygon',
            coordinates: [
              points.map((p) => {
                const g = toGeo(p);
                return [r7(g.lon), r7(g.lat)] as [number, number];
              }),
            ],
          }
        : { type: 'Point', coordinates: [r7(lon), r7(lat)] },
  });
}
const BAIYOKE = 'relation/18728184';
for (const e of [...elements].sort((a, b) => a.id - b.id)) {
  if (!e.tags?.building || e.type === 'node') continue;
  const outer = e.members?.filter((m) => m.role === 'outer' && m.geometry) ?? [];
  const points = e.type === 'way' ? local(e.geometry) : stitch(outer.map((m) => local(m.geometry)));
  const osm = `${e.type}/${e.id}`;
  if (points.length < 4 || distance(points[0], points.at(-1)!) > 0.01) {
    if (points.length === 0 || near(points)) skipped.push(osm);
    continue;
  }
  if (osm === BAIYOKE) {
    add(e, points, 'skyline', fromRing(points, true), OSM);
    continue;
  }
  if (!near(points)) continue;
  const away = fromRing(points, true);
  if (away > CONTEXT) continue;
  add(e, points, away === 0 ? 'inside' : 'context', away, OSM);
}
const listed = new Set(features.map((f) => f.properties.osm));
for (const e of [...tall].sort((a, b) => a.id - b.id)) {
  if (!e.center || listed.has(`${e.type}/${e.id}`)) continue;
  const floors = Number(e.tags!['building:levels']) || 0;
  const height = Number.parseFloat(e.tags!.height ?? '0') || 0;
  const p = toLocal(e.center);
  const away = fromRing([p], false);
  if ((floors >= 30 || height >= 100) && away > CONTEXT && away <= 2000)
    add(e, [p], 'skyline', away, TALL);
}
features.sort((a, b) => a.id.localeCompare(b.id));

// Roadside objects.
const roadNames = (await readdir(new URL('references/loc/', root))).sort();
const records = await Promise.all(
  roadNames.map((f) => readJson<RoadRecord>(`references/loc/${f}`)),
);
const wayOf = new Map(
  importOverpassRoads({ elements: roadElements }).features.map((w) => [w.sourceId, w]),
);
const nodesOf = new Map(
  roadElements.filter((e) => e.type === 'way').map((e) => [`way/${e.id}`, e.nodes!]),
);
const roadLines = records.map((r) => ({
  id: r.id,
  role: r.role,
  lines: r.sourceWays.flatMap((w) =>
    clip(ring, wayOf.get(w)!, nodesOf.get(w)!).map((p) => p.points),
  ),
}));
const KINDS: [kind: string, test: (t: Record<string, string>) => boolean][] = [
  ['Boundary wall', (t) => t.barrier === 'wall'],
  ['Fence', (t) => t.barrier === 'fence'],
  ['Hedge', (t) => t.barrier === 'hedge'],
  ['Gate', (t) => t.barrier === 'gate' || t.barrier === 'lift_gate'],
  ['Bus stop', (t) => t.highway === 'bus_stop'],
  ['Shelter', (t) => t.amenity === 'shelter'],
  ['Steps', (t) => t.highway === 'steps'],
  ['Pedestrian crossing', (t) => t.highway === 'crossing'],
  ['Street tree', (t) => t.natural === 'tree'],
  ['Row of trees', (t) => t.natural === 'tree_row'],
  ['Wood', (t) => t.natural === 'wood'],
  ['Canal or drain', (t) => ['canal', 'drain', 'ditch'].includes(t.waterway)],
  ['Railway track', (t) => t.railway === 'rail'],
  ['Level crossing', (t) => t.railway === 'level_crossing'],
  ['Parking area', (t) => t.amenity === 'parking'],
  ['Fuel station', (t) => t.amenity === 'fuel'],
  ['Billboard', (t) => t.advertising === 'billboard'],
  [
    'Pole, pylon or street light',
    (t) => ['pole', 'tower'].includes(t.power) || t.highway === 'street_lamp',
  ],
  ['Construction site', (t) => t.landuse === 'construction'],
  [
    'Shop, food or service (point)',
    (t) =>
      Boolean(t.shop) ||
      /^(restaurant|cafe|fast_food|bar|bank|atm|pharmacy|dentist|clinic|veterinary)$/.test(
        t.amenity ?? '',
      ),
  ],
];
const roadside: RoadsideRecord[] = [];
const roadsideLines = new Map<string, Point[]>();
const oldRoadside = await readJson<{ items: RoadsideRecord[] }>(
  `${DIR}BKK-DDM-ROADSIDE-STRUCTURES.json`,
).catch(() => ({ items: [] }));
const roadsideId = numbering(
  'RSD',
  oldRoadside.items.map((r) => [r.osm ?? r.note!, r.id]),
);
const nearestRoad = (points: Point[]) => {
  let best = { id: null as string | null, off: 30 };
  const line = points.length > 1 ? points : [points[0], points[0]];
  for (const r of roadLines)
    for (const l of r.lines) {
      const off = lineDistance(line, l);
      if (off < best.off) best = { id: r.id, off };
    }
  return best.id;
};
const addRoadside = (
  osm: string,
  kind: string,
  name: string | null,
  points: Point[],
  reference: string,
) => {
  const id = roadsideId(osm);
  const { lat, lon } = toGeo(points[Math.floor(points.length / 2)]);
  roadsideLines.set(id, points);
  roadside.push({
    id,
    osm,
    kind,
    name,
    position: { lat: Number(lat.toFixed(7)), lon: Number(lon.toFixed(7)) },
    length:
      points.length > 1 &&
      ![
        'Parking area',
        'Wood',
        'Construction site',
        'Fuel station',
        'Shop, food or service (point)',
      ].includes(kind)
        ? Math.round(lengthOf(points))
        : null,
    road: nearestRoad(points),
    confidence: 'ESTIMATED',
    references: [reference],
    note: null,
  });
};
for (const e of [...elements].sort((a, b) => a.id - b.id)) {
  const t = e.tags;
  if (!t || t.building || e.type === 'relation') continue;
  const kind = KINDS.find(([, test]) => test(t))?.[0];
  if (!kind) continue;
  const points = e.type === 'node' ? [toLocal({ lat: e.lat!, lon: e.lon! })] : local(e.geometry);
  if (points.length === 0 || !near(points) || fromRing(points, false) > ROADSIDE) continue;
  addRoadside(`${e.type}/${e.id}`, kind, t['name:en'] ?? t.name ?? null, points, OSM);
}
const vertical = await readJson<VerticalFile>('references/elevation/BKK-DDM-VERTICAL.json');
for (const f of vertical.features.filter((f) => f.type === 'footbridge')) {
  addRoadside(f.osm[0], 'Footbridge', null, wayOf.get(f.osm[0])!.geometry.map(toLocal), ROADS);
}
/** Seen in pictures or videos. The road is known, the exact place is not. */
const SEEN: [kind: string, road: string | null, note: string, references: string[]][] = [
  [
    'Construction hoarding',
    'LOC-BKK-DDM-0062',
    'Hoarding and red and white barriers of the Orange Line works along the right side, 2026',
    ['REF-BKK-DDM-0005', 'REF-BKK-DDM-0013'],
  ],
  [
    'Construction hoarding',
    'LOC-BKK-DDM-0046',
    'Hoarding and red and white barriers under an elevated road at the start of a wet drive, November 2026',
    ['VIS-BKK-DDM-0024'],
  ],
  [
    'Utility poles and cables',
    'LOC-BKK-DDM-0062',
    'Power lines along the left side',
    ['REF-BKK-DDM-0004'],
  ],
  [
    'Utility poles and cables',
    'LOC-BKK-DDM-0046',
    'Concrete poles with thick cable bundles over the pavement',
    ['VIS-BKK-DDM-0024', 'VIS-BKK-DDM-0025'],
  ],
  [
    'Roofed walkway',
    'LOC-BKK-DDM-0009',
    'White roofed walkway beside the toll plaza',
    ['VIS-BKK-DDM-0010'],
  ],
  [
    'Small buildings under the deck',
    'LOC-BKK-DDM-0008',
    'Blue-roofed two-storey offices and parked motorcycles under the elevated road just south of the toll plaza',
    ['REF-BKK-DDM-0011'],
  ],
  [
    'Wire median fence',
    'LOC-BKK-DDM-0046',
    'Waist-high wire fence along the median near the old housing blocks',
    ['VIS-BKK-DDM-0024'],
  ],
  [
    'Metal pipe rail',
    'LOC-BKK-DDM-0046',
    'Heavy metal rail along the median',
    ['VIS-BKK-DDM-0025'],
  ],
  [
    'Billboards on own frames',
    'LOC-BKK-DDM-0001',
    'Large billboards on lattice frames at deck height on both sides',
    ['REF-BKK-DDM-0011', 'VIS-BKK-DDM-0003'],
  ],
  [
    'Shop signs and awnings',
    null,
    'Narrow street crowded with shop signs, awnings and cables; geotag at the south of Makkasan',
    ['VIS-BKK-DDM-0020'],
  ],
];
for (const [kind, road, note, references] of SEEN) {
  roadside.push({
    id: roadsideId(note),
    osm: null,
    kind,
    name: null,
    position: null,
    length: null,
    road,
    confidence: 'ESTIMATED',
    references,
    note,
  });
}
roadside.sort((a, b) => a.id.localeCompare(b.id));

// Buildings against elevated structures and ramp ends.
const connections = await readJson<ConnectionFile>(
  'references/connections/BKK-DDM-CONNECTIONS.json',
);
const raised = vertical.features
  .filter((f) => f.type.startsWith('elevated') || f.type === 'toll canopy')
  .map((f) => ({
    id: f.id,
    road: f.road,
    lines: f.osm.flatMap((w) => clip(ring, wayOf.get(w)!, nodesOf.get(w)!).map((p) => p.points)),
  }));
const oldRelations = await readJson<RelationFile>(
  `${DIR}BKK-DDM-BUILDING-RELATIONSHIPS.json`,
).catch(() => undefined);
const relationId = numbering(
  'BRL',
  (oldRelations?.relations ?? []).map((r) => [r.key, r.id]),
);
const relations: BuildingRelation[] = [];
const relate = (
  building: string,
  kind: BuildingRelation['kind'],
  structure: string,
  road: string | null,
  metres: number,
) => {
  const key = `${building}|${structure}`;
  relations.push({
    id: relationId(key),
    key,
    building,
    kind,
    structure,
    road,
    metresToCentreLine: Math.round(metres),
    confidence: 'ESTIMATED',
  });
};
const ground = features.filter((f) => f.properties.zone !== 'skyline');
for (const f of ground) {
  const shape = outline.get(f.id)!;
  const byRoad = new Map<string, { id: string; road: string | null; off: number }>();
  for (const s of raised)
    for (const l of s.lines) {
      const off = l.some((p) => contains(shape, p)) ? 0 : lineDistance(shape, l);
      const key = s.road ?? s.id;
      if (off <= 30 && off < (byRoad.get(key)?.off ?? Infinity))
        byRoad.set(key, { id: s.id, road: s.road, off });
    }
  for (const r of byRoad.values()) {
    relate(
      f.id,
      r.off === 0 ? 'mapped beneath' : r.off <= 15 ? 'close beside' : 'beside',
      r.id,
      r.road,
      r.off,
    );
  }
  for (const c of connections.connections) {
    const p = toLocal(c.position);
    const off = contains(shape, p) ? 0 : lineDistance([p, p], shape);
    if (off <= 40) relate(f.id, 'near ramp end', c.id, null, off);
  }
}

// Railways against the inventoried roads. Work package 6 had no railway data.
const rails = elements.filter(
  (e) => e.type === 'way' && /^(rail|light_rail|subway|construction)$/.test(e.tags?.railway ?? ''),
);
const railCrossings: RelationFile['railCrossings'] = [];
for (const e of rails) {
  const track = local(e.geometry);
  if (!near(track)) continue;
  for (const r of records) {
    for (const w of r.sourceWays) {
      const way = wayOf.get(w)!;
      const pieces = clip(ring, way, nodesOf.get(w)!).map((p) => p.points);
      if (!pieces.some((l) => lineDistance(track, l) === 0)) continue;
      railCrossings.push({
        rail: `way/${e.id}`,
        name: e.tags!['name:en'] ?? e.tags!.name ?? null,
        railLayer:
          e.tags!.layer ??
          (e.tags!.bridge ? 'bridge, no layer' : e.tags!.tunnel ? 'tunnel, no layer' : null),
        railway: e.tags!.railway,
        road: r.id,
        roadWay: w,
        roadLayer: way.layer ?? null,
      });
    }
  }
}

// Stretches with buildings on both sides, and what lies ahead of the driver.
const SPINES = ['0001', '0002', '0003', '0005', '0006', '0062'].map((n) => `LOC-BKK-DDM-${n}`);
const corridors: RelationFile['corridors'] = [];
const views: RelationFile['views'] = [];
const landmarks = features.filter(
  (f) => f.properties.name && ['Very tall', 'High-rise'].includes(f.properties.massing),
);
for (const id of SPINES) {
  const samples: { at: number; p: Point; dir: Point }[] = [];
  let run = 0;
  for (const l of roadLines.find((r) => r.id === id)!.lines) {
    for (let i = 1; i < l.length; i++) {
      const d = distance(l[i - 1], l[i]);
      if (d === 0) continue;
      const dir: Point = [(l[i][0] - l[i - 1][0]) / d, (l[i][1] - l[i - 1][1]) / d];
      for (let s = Math.ceil(run / 25) * 25; s < run + d; s += 25) {
        samples.push({
          at: s,
          p: [l[i - 1][0] + (s - run) * dir[0], l[i - 1][1] + (s - run) * dir[1]],
          dir,
        });
      }
      run += d;
    }
  }
  const both = samples.map(({ p, dir }) =>
    [1, -1].every((side) => {
      const reach: Point = [p[0] - side * dir[1] * 60, p[1] + side * dir[0] * 60];
      return ground.some((f) => {
        const c = centre.get(f.id)!;
        return distance(c, p) < 150 && lineDistance([p, reach], outline.get(f.id)!) === 0;
      });
    }),
  );
  let start = -1;
  both.forEach((b, i) => {
    if (b && start < 0) start = i;
    if (start >= 0 && (!b || i === both.length - 1)) {
      const end = b ? i : i - 1;
      const metres = samples[end].at - samples[start].at;
      if (metres >= 75)
        corridors.push({ road: id, from: samples[start].at, to: samples[end].at, metres });
      start = -1;
    }
  });
  for (const s of samples.filter((s) => s.at % 750 === 0)) {
    const heading = (Math.atan2(s.dir[0], s.dir[1]) * 180) / Math.PI;
    const ahead = landmarks
      .map((f) => {
        const c = centre.get(f.id)!;
        const bearing = (Math.atan2(c[0] - s.p[0], c[1] - s.p[1]) * 180) / Math.PI;
        return {
          building: f.id,
          name: f.properties.name!,
          metres: Math.round(distance(c, s.p)),
          offAxis: Math.round(((bearing - heading + 540) % 360) - 180),
        };
      })
      .filter((v) => Math.abs(v.offAxis) <= 25 && v.metres <= 2500 && v.metres > 60)
      .sort((a, b) => a.metres - b.metres)
      .slice(0, 6);
    views.push({
      road: id,
      at: s.at,
      heading: Math.round((heading + 360) % 360),
      landmarks: ahead,
    });
  }
}

const unknown = { value: null, confidence: 'UNKNOWN', references: [], method: null } as const;
const metadata: MetadataFile = {
  note: 'Only what is known is stored per building; everything else has the default. A floor count is never a height. Heights are above the building’s own ground, never elevations.',
  storeyHeights: STOREYS,
  defaults: {
    floors: { ...unknown, references: [] },
    height: {
      ...unknown,
      references: [],
      unit: 'm',
      measures: 'height above own ground',
      low: null,
      high: null,
      kind: null,
    },
    roofType: { ...unknown, references: [] },
    materials: { ...unknown, references: [] },
    built: { ...unknown, references: [] },
    pictures: [],
    conflicts: [],
    questions: [],
  },
  buildings: Object.fromEntries(Object.entries(facts).sort(([a], [b]) => a.localeCompare(b))),
};
const relationFile: RelationFile = {
  note: 'Worked out from map outlines and road centre lines. Deck widths are unknown, so a distance is not a gap, and "mapped beneath" can also mean an outline drawn slightly wrong. Views give direction only; whether something stands in the way is not checked.',
  references: [ROADS, OSM, TALL],
  relations,
  railCrossings,
  corridors,
  views,
};
const building: BuildingFile = {
  type: 'FeatureCollection',
  crs: 'WGS84 longitude, latitude (OGC:CRS84)',
  boundary: boundary.id,
  attribution: '© OpenStreetMap contributors, ODbL 1.0',
  features,
};

const options = await resolveConfig(new URL('package.json', root).pathname);
const write = (path: string, text: string) => writeFile(new URL(path, root), text);
const save = async (path: string, text: string, parser: 'json' | 'markdown') =>
  write(path, await format(text, { ...options, parser }));
const { features: list, ...head } = building;
// One building per line keeps the file small and its changes readable.
await write(
  `${DIR}BKK-DDM-BUILDINGS.geojson`,
  `${JSON.stringify(head).slice(0, -1)},"features":[\n${list.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`,
);
await save(`${DIR}BKK-DDM-BUILDING-METADATA.json`, JSON.stringify(metadata), 'json');
await write(
  `${DIR}BKK-DDM-ROADSIDE-STRUCTURES.json`,
  `{"horizontalCrs":"EPSG:4326","items":[\n${roadside.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`,
);
const { relations: rows, ...rest } = relationFile;
await write(
  `${DIR}BKK-DDM-BUILDING-RELATIONSHIPS.json`,
  `${JSON.stringify(rest).slice(0, -1)},"relations":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`,
);
const input = {
  building,
  metadata,
  roadside,
  relations: relationFile,
  skipped,
  roadName: (id: string) => {
    const r = records.find((x) => x.id === id);
    return r?.name.en ?? r?.name.th ?? '';
  },
};
await save('docs/BANGKOK_PROTOTYPE_01_BUILDING_INVENTORY.md', renderInventory(input), 'markdown');
await save('docs/BANGKOK_PROTOTYPE_01_BUILDING_COVERAGE.md', renderCoverage(input), 'markdown');
await save('docs/BANGKOK_PROTOTYPE_01_URBAN_ENVIRONMENT.md', renderEnvironment(input), 'markdown');

// Maps.
const MASS = {
  'Low-rise': '#ffe082',
  'Mid-rise': '#fb8c00',
  'High-rise': '#d84315',
  'Very tall': '#6a1b9a',
  Unknown: 'url(#u)',
} as const;
const PALETTE = [
  '#a5d6a7',
  '#43a047',
  '#1b5e20',
  '#c5e1a5',
  '#8d6e63',
  '#ffb300',
  '#1565c0',
  '#d81b60',
  '#ff7043',
  '#5c6bc0',
  '#78909c',
  '#455a64',
  '#ab47bc',
  '#00acc1',
  '#d7ccc8',
  '#e8e8e8',
];
const roadsShapes: Shape[] = roadLines.flatMap((r) =>
  r.lines.map((points) => ({
    points,
    closed: false,
    stroke: r.role === 'expressway' || r.role === 'ramp' ? '#c62828' : '#7f9fc4',
    width: r.role === 'expressway' ? 2 : 1.3,
    dash: r.role === 'ramp' ? '6 3' : undefined,
  })),
);
const shapesBy = (fill: (f: BuildingFeature) => string, fade = true): Shape[] =>
  ground.map((f) => ({
    id: f.id,
    points: outline.get(f.id)!,
    closed: true,
    fill: fill(f),
    stroke: f.properties.zone === 'inside' || !fade ? '#444' : '#aaa',
    width: 0.6,
    title: `${f.id} ${f.properties.name ?? ''}`,
  }));
const map = (file: string, m: Omit<Parameters<typeof renderBuildingMap>[0], 'ring'>) =>
  write(`docs/maps/bangkok-prototype-01-${file}.svg`, renderBuildingMap({ ring, ...m }));
const roadsLegend = [
  { colour: '#2e7d32', label: 'Study boundary', line: true },
  { colour: '#c62828', label: 'Expressway (ramps dashed)', line: true },
  { colour: '#7f9fc4', label: 'Street in the road inventory', line: true },
];
await map('buildings', {
  title: 'Bangkok Prototype 01: building footprints',
  subtitle:
    'For review. Outlines from OpenStreetMap, not checked. Numbers are in the data file; hover over an outline to see its id.',
  shapes: [
    ...shapesBy((f) => (f.properties.zone === 'inside' ? '#8d9db6' : '#dfe3ea')),
    ...roadsShapes,
  ],
  legend: [
    { colour: '#8d9db6', label: 'Inside or touching the boundary' },
    { colour: '#dfe3ea', label: `Context, up to ${CONTEXT} m outside` },
    ...roadsLegend,
  ],
});
const measured = features.filter((f) => facts[f.id]?.height && outline.get(f.id)!.length > 1);
await map('building-massing', {
  title: 'Bangkok Prototype 01: massing and height confidence',
  subtitle:
    'Colour follows the floor count. Hatched means nobody has recorded one: not low, just unknown. No height is measured.',
  shapes: [...shapesBy((f) => MASS[f.properties.massing]), ...roadsShapes],
  marks: measured
    .filter((f) => f.properties.zone !== 'skyline' && (facts[f.id].floors?.value ?? 0) >= 13)
    .map((f) => ({
      at: centre.get(f.id)!,
      fill: facts[f.id].height!.kind === 'published' ? '#000' : '#fff',
      radius: 4,
      label: `${facts[f.id].floors!.value} fl.`,
    })),
  legend: [
    { colour: MASS['Low-rise'], label: '1 to 4 floors' },
    { colour: MASS['Mid-rise'], label: '5 to 12 floors' },
    { colour: MASS['High-rise'], label: '13 to 29 floors' },
    { colour: MASS['Very tall'], label: '30 floors or more' },
    { colour: MASS.Unknown, label: 'UNKNOWN: no floor count' },
    { colour: '#fff', label: 'Dot: height ESTIMATED from floors' },
    { colour: '#000', label: 'Dot: height published, not checked' },
    ...roadsLegend,
  ],
});
await map('building-categories', {
  title: 'Bangkok Prototype 01: building categories',
  subtitle: 'From map tags and names only. Most outlines carry no type, so they stay unclassified.',
  shapes: [...shapesBy((f) => PALETTE[CATEGORIES.indexOf(f.properties.category)]), ...roadsShapes],
  legend: [
    ...CATEGORIES.map((c, i) => ({
      colour: PALETTE[i],
      label: `${c} (${ground.filter((f) => f.properties.category === c).length})`,
    })),
    ...roadsLegend.slice(0, 2),
  ],
});
const kinds = [...new Set(roadside.filter((r) => r.position).map((r) => r.kind))].sort();
const KIND_COLOURS = [
  '#e53935',
  '#5d4037',
  '#1e88e5',
  '#0288d1',
  '#fdd835',
  '#8d6e63',
  '#8e24aa',
  '#f4511e',
  '#6d4c41',
  '#7cb342',
  '#000000',
  '#90a4ae',
  '#ffb300',
  '#37474f',
  '#ec407a',
  '#00897b',
  '#43a047',
  '#1b5e20',
  '#3949ab',
  '#c0ca33',
];
const kindColour = (k: string) => KIND_COLOURS[kinds.indexOf(k) % KIND_COLOURS.length];
await map('roadside', {
  title: 'Bangkok Prototype 01: roadside structures',
  subtitle: `Mapped objects inside or within ${ROADSIDE} m of the boundary. OSM has hardly any poles, lamps or signs, so gaps here are gaps in the map, not in the street.`,
  shapes: [
    ...shapesBy(() => '#eceff1').map((s) => ({ ...s, id: undefined })),
    ...roadsShapes,
    ...roadside
      .filter((r) => r.position && roadsideLines.get(r.id)!.length > 1)
      .map((r) => ({
        id: r.id,
        points: roadsideLines.get(r.id)!,
        closed: false,
        stroke: kindColour(r.kind),
        width: 3,
        title: `${r.id} ${r.kind}`,
      })),
  ],
  marks: roadside
    .filter((r) => r.position && roadsideLines.get(r.id)!.length === 1)
    .map((r): Mark => ({
      id: r.id,
      at: roadsideLines.get(r.id)![0],
      fill: kindColour(r.kind),
      title: `${r.id} ${r.kind}`,
    })),
  legend: kinds.map((k) => ({
    colour: kindColour(k),
    label: `${k} (${roadside.filter((r) => r.position && r.kind === k).length})`,
  })),
});
const strongest = (id: string) => {
  const own = relations.filter((r) => r.building === id).map((r) => r.kind);
  return (['mapped beneath', 'close beside', 'beside', 'near ramp end'] as const).find((k) =>
    own.includes(k),
  );
};
const REL = {
  'mapped beneath': '#b71c1c',
  'close beside': '#ef6c00',
  beside: '#ffd54f',
  'near ramp end': '#4fc3f7',
} as const;
await map('building-relationships', {
  title: 'Bangkok Prototype 01: buildings and elevated roads',
  subtitle:
    'Distance from each outline to the nearest elevated centre line. Deck widths are unknown, so this is not the gap a driver sees.',
  shapes: [
    ...shapesBy((f) => {
      const k = strongest(f.id);
      return k ? REL[k] : '#eceff1';
    }),
    ...roadsShapes,
  ],
  marks: ['LOC-BKK-DDM-0001'].flatMap(() =>
    connections.connections.map((c) => ({
      at: toLocal(c.position),
      fill: '#fff',
      radius: 3.5,
      title: c.id,
    })),
  ),
  legend: [
    { colour: REL['mapped beneath'], label: 'Centre line crosses the outline' },
    { colour: REL['close beside'], label: 'Up to 15 m from a centre line' },
    { colour: REL.beside, label: '15 to 30 m' },
    { colour: REL['near ramp end'], label: 'Within 40 m of a ramp end' },
    { colour: '#fff', label: 'Dot: ramp connection point' },
    ...roadsLegend,
  ],
});
const shown = views.filter((v) => ['0001', '0002'].includes(v.road.slice(-4)));
await write(
  'docs/maps/bangkok-prototype-01-skyline.svg',
  renderSkyline({
    ring,
    roads: roadLines.filter((r) => r.role === 'expressway').flatMap((r) => r.lines),
    towers: features
      .filter((f) => f.properties.zone === 'skyline' || f.properties.massing === 'Very tall')
      .map((f) => ({
        id: f.id,
        at: centre.get(f.id)!,
        name: f.properties.name,
        floors: facts[f.id]?.floors?.value ?? null,
      })),
    views: shown.map((v) => {
      let run = 0;
      let p: Point = [0, 0];
      for (const l of roadLines.find((r) => r.id === v.road)!.lines)
        for (let i = 1; i < l.length; i++) {
          const d = distance(l[i - 1], l[i]);
          if (v.at >= run && v.at <= run + d)
            p = [
              l[i - 1][0] + ((v.at - run) / d) * (l[i][0] - l[i - 1][0]),
              l[i - 1][1] + ((v.at - run) / d) * (l[i][1] - l[i - 1][1]),
            ];
          run += d;
        }
      return { at: p, heading: v.heading, label: `${v.road.slice(-4)} ${v.at} m` };
    }),
  }),
);
const count = (z: string) => features.filter((f) => f.properties.zone === z).length;
console.log(
  `${features.length} buildings: ${count('inside')} inside, ${count('context')} context, ${count('skyline')} skyline; skipped ${skipped.length}`,
);
console.log(
  `${roadside.length} roadside records, ${relations.length} relationships, ${corridors.length} corridors, ${views.length} views`,
);
