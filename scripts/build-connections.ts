import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { importOverpassRoads } from '../src/geography/overpassImport';
import { clip, contains, toLocal, type BoundaryFile, type Point, type RoadRecord } from './area';
import { renderAreaMap } from './area-map';
import {
  renderConnections,
  type Connection,
  type ConnectionFile,
  type RampSummary,
} from './connections';

/**
 * Lists every place where a ramp or expressway carriageway meets another road, and follows each
 * ramp to the roads it reaches. Usage: npm run connections:build -- <extract.json>
 *
 * It reports what the map shows. A shared map node is a candidate, so confidence stays `unknown`.
 */
const REFERENCE = 'REF-BKK-DDM-0003';
const root = new URL('../', import.meta.url);
const [input] = process.argv.slice(2);
if (!input) throw new Error('Usage: npm run connections:build -- <extract.json>');
const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;

interface Element {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  tags?: Record<string, string>;
  members?: { type: string; ref: number; role: string }[];
}
const bytes = await readFile(input);
const reference = await readJson<{ file: { sha256: string } }>(`references/ref/${REFERENCE}.json`);
if (createHash('sha256').update(bytes).digest('hex') !== reference.file.sha256) {
  throw new Error(`The extract is not the file recorded in ${REFERENCE}`);
}
const { elements } = JSON.parse(bytes.toString('utf8')) as { elements: Element[] };
const boundary = (await readJson<BoundaryFile>('references/areas/BKK-DDM-BOUNDARY-02.geojson'))
  .features[0];
const ring = boundary.geometry.coordinates[0].map(([lon, lat]) => toLocal({ lon, lat }));
const files = (await readdir(new URL('references/loc/', root))).sort();
const records = await Promise.all(files.map((f) => readJson<RoadRecord>(`references/loc/${f}`)));

const nodesOf = new Map(
  elements.filter((e) => e.type === 'way').map((e) => [`way/${e.id}`, e.nodes!]),
);
const tagsOf = new Map(
  elements.filter((e) => e.type === 'way').map((e) => [`way/${e.id}`, e.tags!]),
);
const { features } = importOverpassRoads({ elements });
const featureOf = new Map(features.map((f) => [f.sourceId, f]));
const pointOf = new Map<number, Point>();
const geoOf = new Map<number, { lon: number; lat: number }>();
for (const f of features) {
  nodesOf.get(f.sourceId)!.forEach((n, i) => {
    pointOf.set(n, toLocal(f.geometry[i]));
    geoOf.set(n, f.geometry[i]);
  });
}

/** Map nodes of a record in driving order, inside the boundary only; null where it was cut. */
interface Line {
  record: RoadRecord;
  nodes: (number | null)[];
  points: Point[];
}
const lines = records.map((record): Line => {
  const nodes: (number | null)[] = [];
  const points: Point[] = [];
  for (const way of record.sourceWays) {
    const feature = featureOf.get(way);
    if (!feature) throw new Error(`${record.id}: ${way} is not in ${REFERENCE}`);
    for (const piece of clip(ring, feature, nodesOf.get(way)!)) {
      const skip = points.length > 0 ? 1 : 0;
      points.push(...piece.points.slice(skip));
      nodes.push(...piece.nodes.slice(skip));
    }
  }
  return { record, nodes, points };
});
const major = lines.filter((l) => l.record.role === 'ramp' || l.record.role === 'expressway');
const isCut = (l: Line, end: 'start' | 'end') =>
  l.record.candidates[end].some((c) => c.road === 'boundary');

// One connection per map node where a ramp or carriageway starts or ends.
const at = new Set<number>();
for (const l of major) {
  for (const n of [l.nodes[0], l.nodes.at(-1)!]) if (n !== null) at.add(n);
}
const heading = (l: Line, node: number, side: 'before' | 'after') => {
  const i = l.nodes.indexOf(node);
  const [p, q] =
    side === 'before' ? [l.points[i - 1], l.points[i]] : [l.points[i], l.points[i + 1]];
  if (p === undefined || q === undefined) return null;
  return Math.atan2(q[1] - p[1], q[0] - p[0]);
};
const angle = (a: number, b: number) =>
  (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180) / Math.PI;
const doubtful = (r: RoadRecord) => r.questions.some((q) => q.startsWith('Mapper note'));
const tagged = (n: number) => elements.find((e) => e.type === 'node' && e.id === n)?.tags;

const oldFile = await readJson<ConnectionFile>(
  'references/connections/BKK-DDM-CONNECTIONS.json',
).catch(() => undefined);
let serial = Math.max(0, ...(oldFile?.connections ?? []).map((c) => Number(c.id.slice(-4))));
const connections = [...at]
  .sort((a, b) => geoOf.get(b)!.lat - geoOf.get(a)!.lat)
  .map((node): Connection => {
    const here = lines.filter((l) => l.nodes.includes(node));
    const arriving = here.filter((l) => l.nodes[0] !== node);
    const leaving = here.filter((l) => l.nodes.at(-1) !== node);
    const turns = arriving.flatMap((a) =>
      leaving.flatMap((b) => {
        const [h1, h2] = [heading(a, node, 'before'), heading(b, node, 'after')];
        return h1 === null || h2 === null ? [] : [angle(h1, h2)];
      }),
    );
    const doubts: string[] = [];
    // Only the ways at this node count: a note elsewhere on a long road says nothing about it.
    for (const way of new Set(here.flatMap((l) => l.record.sourceWays))) {
      if (!nodesOf.get(way)!.includes(node)) continue;
      const note = tagsOf.get(way)!.note ?? tagsOf.get(way)!.fixme;
      if (note) doubts.push(`${way}: ${note}`);
    }
    const untagged = here
      .filter((l) => l.record.role === 'ramp' || l.record.role === 'expressway')
      .flatMap((l) => l.record.sourceWays)
      .filter((w) => nodesOf.get(w)!.includes(node) && !tagsOf.get(w)!.bridge);
    const known = oldFile?.connections.find((c) => c.node === node);
    if (known?.review.by) throw new Error(`${known.id} has been reviewed; edit it by hand`);
    const names = tagged(node);
    return {
      id: known?.id ?? `CON-BKK-DDM-${String(++serial).padStart(4, '0')}`,
      node,
      position: { lon: geoOf.get(node)!.lon, lat: geoOf.get(node)!.lat },
      interchange: names?.['name:en'] ?? names?.name ?? null,
      arriving: arriving.map((l) => l.record.id),
      leaving: leaving.map((l) => l.record.id),
      sharpestTurn: turns.length > 0 ? Math.round(Math.max(...turns)) : null,
      support: doubts.length > 0 ? 'mapped-doubtful' : 'mapped',
      confidence: 'unknown',
      references: ['REF-BKK-DDM-0001', REFERENCE],
      doubts,
      needs: {
        driveVideo: true,
        drawings: untagged.length > 0,
      },
      review: { by: null, date: null },
    };
  });

// Follow each ramp in both directions, through other ramps, until a named road.
const byId = new Map(lines.map((l) => [l.record.id, l]));
function follow(start: Line, way: 'forward' | 'back'): { roads: string[]; edge: boolean } {
  const found = new Set<string>();
  const seen = new Set<string>([start.record.id]);
  let edge = false;
  const visit = (l: Line) => {
    const node = way === 'forward' ? l.nodes.at(-1)! : l.nodes[0];
    if (node === null) {
      edge = true;
      return;
    }
    for (const next of lines) {
      if (next === l || !next.nodes.includes(node)) continue;
      const usable = way === 'forward' ? next.nodes.at(-1) !== node : next.nodes[0] !== node;
      if (!usable) continue;
      // Unnamed link roads are passed through, to reach the street itself.
      const passable = next.record.role === 'ramp' || !(next.record.name.en ?? next.record.name.th);
      if (!passable) found.add(next.record.id);
      else if (!seen.has(next.record.id)) {
        seen.add(next.record.id);
        visit(next);
      }
    }
  };
  visit(start);
  return { roads: [...found].sort(), edge };
}
const surface = (id: string) => byId.get(id)!.record.role.startsWith('surface');
const waysOf = (l: Line) => new Set(l.record.sourceWays);
const ramps = major
  .filter((l) => l.record.role === 'ramp')
  .map((l): RampSummary => {
    const from = follow(l, 'back');
    const to = follow(l, 'forward');
    const fromStreet = from.roads.length > 0 && from.roads.every(surface);
    const toStreet = to.roads.length > 0 && to.roads.every(surface);
    const type =
      from.edge && from.roads.length === 0
        ? toStreet
          ? 'exit'
          : 'unknown'
        : to.edge && to.roads.length === 0
          ? fromStreet
            ? 'entrance'
            : surface(from.roads[0])
              ? 'unknown'
              : 'exit or connector'
          : fromStreet
            ? 'entrance'
            : toStreet
              ? 'exit'
              : 'connector';
    const own = connections.filter((c) => [...c.arriving, ...c.leaving].includes(l.record.id));
    const ends = own.filter((c) => c.node === l.nodes[0] || c.node === l.nodes.at(-1));
    const tolls = elements
      .filter(
        (e) => e.type === 'node' && e.tags?.barrier === 'toll_booth' && l.nodes.includes(e.id),
      )
      .map((e) => `${e.tags!['name:en'] ?? e.tags!.name} (node/${e.id})`);
    const rules = elements
      .filter((e) => e.type === 'relation')
      .filter((e) => e.members!.some((m) => m.role === 'from' && waysOf(l).has(`way/${m.ref}`)))
      .map((e) => `${e.tags!.restriction} (relation/${e.id})`);
    const tags = l.record.sourceWays.map((w) => tagsOf.get(w)!);
    const vehicles = [
      tags.every((t) => t.motorcycle === 'no') ? 'no motorcycles' : '',
      tags.some((t) => t.hgv === 'no') ? 'no heavy trucks' : '',
      tags.some((t) => t.hgv === 'designated') ? 'signed for heavy trucks' : '',
    ].filter(Boolean);
    return {
      id: l.record.id,
      type,
      origins: from.roads,
      destinations: to.roads,
      startsAtEdge: from.edge,
      endsAtEdge: to.edge,
      connections: ends.map((c) => c.id),
      signs: l.record.signedDestination,
      tolls,
      rules,
      vehicles,
      doubtful: doubtful(l.record),
    };
  });

/** Which mapped road is above which where ramps and carriageways cross. Order only, not height. */
const stacking: ConnectionFile['stacking'] = [];
const side = (a: Point, b: Point, c: Point) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const segments = major.flatMap((l) =>
  l.record.sourceWays.flatMap((w) => {
    const n = nodesOf.get(w)!;
    return n.slice(1).map((b, i) => ({
      id: l.record.id,
      a: n[i],
      b,
      layer: featureOf.get(w)!.layer ?? null,
    }));
  }),
);
segments.forEach((s, i) => {
  for (const t of segments.slice(i + 1)) {
    if (s.id === t.id || s.a === t.a || s.a === t.b || s.b === t.a || s.b === t.b) continue;
    const [a, b, c, d] = [s.a, s.b, t.a, t.b].map((n) => pointOf.get(n)!);
    if (side(a, b, c) * side(a, b, d) >= 0 || side(c, d, a) * side(c, d, b) >= 0) continue;
    const u = side(c, d, a) / (side(c, d, a) - side(c, d, b));
    const p: Point = [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])];
    if (!contains(ring, p)) continue;
    const [upper, lower] = (s.layer ?? 0) >= (t.layer ?? 0) ? [s, t] : [t, s];
    stacking.push({
      upper: upper.id,
      upperLayer: upper.layer,
      lower: lower.id,
      lowerLayer: lower.layer,
    });
  }
});

const crossings = lines
  .filter((l) => isCut(l, 'start') || isCut(l, 'end'))
  .map((l) => ({
    road: l.record.id,
    enters: isCut(l, 'start'),
    leaves: isCut(l, 'end'),
    barrier: l.record.deliberateChanges.length > 0,
  }));
const file: ConnectionFile = {
  boundary: boundary.id,
  reference: REFERENCE,
  attribution: '© OpenStreetMap contributors, ODbL 1.0',
  connections,
  ramps,
  stacking,
  boundaryCrossings: crossings,
};
const options = await resolveConfig(new URL('package.json', root).pathname);
const save = async (path: string, text: string, parser: 'json' | 'markdown') =>
  writeFile(new URL(path, root), await format(text, { ...options, parser }));
await save('references/connections/BKK-DDM-CONNECTIONS.json', JSON.stringify(file), 'json');
await save(
  'docs/BANGKOK_PROTOTYPE_01_RAMP_CONNECTIONS.md',
  renderConnections(file, records),
  'markdown',
);
const booths = elements.filter(
  (e) => e.tags?.barrier === 'toll_booth' && major.some((l) => l.nodes.includes(e.id)),
);
await writeFile(
  new URL('docs/maps/bangkok-prototype-01-connections.svg', root),
  renderAreaMap({
    ring,
    roads: lines,
    context: features
      .filter((f) =>
        /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)/.test(f.highway),
      )
      .map((f) => f.geometry.map(toLocal)),
    connections: connections.map((c) => ({
      id: c.id,
      point: toLocal(c.position),
      status: c.support,
    })),
    tolls: booths.map((e) => toLocal({ lon: e.lon!, lat: e.lat! })),
  }),
);
const tally = (values: string[]) =>
  [...new Set(values)].map((v) => `${v} ${values.filter((x) => x === v).length}`).join(', ');
console.log(`${ramps.length} ramps: ${tally(ramps.map((r) => r.type))}`);
console.log(`${connections.length} connections: ${tally(connections.map((c) => c.support))}`);
console.log(`Needing drawings: ${connections.filter((c) => c.needs.drawings).length}`);
console.log(`Sharpest turn: ${Math.max(...connections.map((c) => c.sharpestTurn ?? 0))} degrees`);
console.log(
  `Crossings between ramps and carriageways: ${stacking.length}; same layer: ${stacking.filter((s) => (s.upperLayer ?? 0) === (s.lowerLayer ?? 0)).length}`,
);
console.log(`Boundary crossings: ${crossings.length} roads`);
