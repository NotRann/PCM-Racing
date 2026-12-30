import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

/**
 * Turns the dated OpenStreetMap download of the expansion area into the two files the world is
 * built from: `npm run network:extract -- download.json`. The download is
 * too large for the repository; its checksum, queries and dates are kept in the result.
 */
interface Packed {
  t: 'w' | 'n' | 'r';
  id: number;
  n?: number[];
  g?: ([number, number] | null)[] | [number, number];
  tags?: Record<string, string>;
  m?: { t: string; ref: number; role: string; g?: ([number, number] | null)[] }[];
}
interface Download {
  endpoint: string;
  box: number[];
  queries: string[];
  stamps: string[];
  elements: Packed[];
}

const [file] = process.argv.slice(2);
if (!file) throw new Error('usage: npm run network:extract -- download.json');
const OUT = new URL('../world-data/bkk-ddm-01/expansion/', import.meta.url);

const bytes = await readFile(file);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const all = JSON.parse(bytes.toString('utf8')) as Record<'roads' | 'build' | 'land', Download>;
const read = (part: keyof typeof all) => {
  const d = all[part];
  return {
    elements: d.elements,
    source: {
      endpoint: d.endpoint,
      box: d.box,
      query: d.queries[0],
      databaseFrom: [...d.stamps].sort()[0],
      databaseTo: [...d.stamps].sort().at(-1),
      sha256,
    },
  };
};
const list = (items: unknown[]) => items.map((i) => JSON.stringify(i)).join(',\n');
const ATTRIBUTION = '© OpenStreetMap contributors, ODbL 1.0';

// --- Roads -------------------------------------------------------------------------------------
const ROAD = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$|^(unclassified|residential|living_street|service|construction|busway)$/; // prettier-ignore
/** Everything the network needs, and what the inventory has to repeat word for word. */
const KEEP = ['highway', 'name', 'name:en', 'ref', 'oneway', 'lanes', 'lanes:forward', 'lanes:backward', 'turn:lanes', 'turn:lanes:forward', 'turn:lanes:backward', 'width', 'layer', 'bridge', 'tunnel', 'junction', 'access', 'motor_vehicle', 'vehicle', 'maxspeed', 'surface', 'sidewalk', 'toll', 'service', 'lit', 'area', 'placement']; // prettier-ignore
const roads = read('roads');
const position = new Map<number, [number, number]>();
const ways = roads.elements
  .filter((e) => e.t === 'w' && ROAD.test(e.tags?.highway ?? '') && e.n && e.g)
  .map((e) => {
    const g = e.g as [number, number][];
    e.n!.forEach((id, i) => g[i] && position.set(id, g[i]));
    return { id: e.id, n: e.n!, t: Object.fromEntries(KEEP.filter((k) => e.tags![k]).map((k) => [k, e.tags![k]])) }; // prettier-ignore
  })
  .sort((a, b) => a.id - b.id);
// Service roads are scenery: only their lines are needed, so they are thinned out here.
const used = new Map<number, number>();
for (const w of ways) for (const n of w.n) used.set(n, (used.get(n) ?? 0) + 1);
const points = roads.elements.filter((e) => e.t === 'n');
const pointKinds = (key: string, value?: string) =>
  points.filter((e) => e.tags?.[key] && (!value || e.tags[key] === value) && used.has(e.id)).map((e) => e.id).sort((a, b) => a - b); // prettier-ignore
const restrictions = roads.elements
  .filter((e) => e.t === 'r' && e.tags?.type === 'restriction' && e.tags.restriction)
  .map((e) => {
    const of = (role: string) => e.m!.filter((m) => m.role === role);
    return {
      id: e.id,
      kind: e.tags!.restriction,
      ...(e.tags!.except && { except: e.tags!.except }),
      from: of('from').map((m) => m.ref),
      via: of('via').map((m) => `${m.t}${m.ref}`),
      to: of('to').map((m) => m.ref),
    };
  });
const nodes = [...used.keys()].sort((a, b) => a - b);
const roadText = `{
"title": "Roads of the expansion area, from OpenStreetMap",
"attribution": "${ATTRIBUTION}",
"reference": "REF-BKK-DDM-0061",
"source": ${JSON.stringify(roads.source)},
"note": "Lines, nodes and tags as mapped. No height, no measured width. Being on the map does not prove that a road is open or where exactly it lies.",
"nodeIds": ${JSON.stringify(nodes.map((n, i) => (i ? n - nodes[i - 1] : n)))},
"nodes": ${JSON.stringify(nodes.flatMap((n) => position.get(n)!.map((v) => Math.round(v * 1e6) / 1e6)))},
"signals": ${JSON.stringify(pointKinds('highway', 'traffic_signals'))},
"crossings": ${JSON.stringify(pointKinds('highway', 'crossing'))},
"barriers": ${JSON.stringify(pointKinds('barrier'))},
"restrictions": [
${list(restrictions)}
],
"ways": [
${list(ways)}
]
}
`;
await writeFile(new URL('osm-roads.json', OUT), roadText);

// --- Buildings and land --------------------------------------------------------------------------
/** Coordinates of outlines as whole numbers of 1e-6 degrees, each after the first as a step. */
const steps = (g: readonly ([number, number] | null)[]): number[] => {
  const q = g.filter((p) => p !== null).map((p) => p.map((v) => Math.round(v * 1e6)));
  return q.flatMap((p, i) => (i ? [p[0] - q[i - 1][0], p[1] - q[i - 1][1]] : p));
};
const buildings = read('build');
const KIND: [string, RegExp][] = [
  ['roof', /^(roof|carport|canopy)$/],
  ['industrial', /^(industrial|warehouse|hangar|manufacture|factory|service|garage|garages)$/],
  ['office', /^(office|government|civic|public|hospital|university|college|school|train_station|transportation)$/], // prettier-ignore
  ['shop', /^(commercial|retail|supermarket|mall|kiosk)$/],
  ['hotel', /^hotel$/],
  ['flat', /^(apartments|residential|dormitory|condominium)$/],
  ['house', /^(house|detached|terrace|semidetached_house|bungalow|hut)$/],
  ['holy', /^(temple|church|mosque|religious|chapel|shrine)$/],
];
const outlines: number[][] = [];
const kinds = KIND.map((k) => k[0]).concat('unknown');
for (const e of buildings.elements) {
  const t = e.tags ?? {};
  if (!t.building || t.building === 'no') continue;
  const outer = e.t === 'w' ? [e.g as [number, number][]] : (e.m ?? []).filter((m) => m.role === 'outer' && m.g).map((m) => m.g!); // prettier-ignore
  const kind = KIND.findIndex(([, re]) => re.test(t.building));
  const levels = parseFloat(t['building:levels'] ?? '') || 0;
  const height = parseFloat(t.height ?? '') || 0;
  outer.forEach((g, i) => {
    const ring = g.filter((p) => p !== null);
    if (ring.length < 4) return;
    const closed = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]; // prettier-ignore
    if (!closed) return;
    // A relation is told apart from a way by its sign.
    outlines.push([e.t === 'w' ? e.id : -e.id - i / 100, kind < 0 ? kinds.length - 1 : kind, Math.round(levels * 10) / 10, Math.round(height * 10) / 10, ...steps(ring.slice(0, -1))]); // prettier-ignore
  });
}
outlines.sort((a, b) => a[0] - b[0]);
const land = read('land');
const landKind = (t: Record<string, string>) =>
  t.natural === 'water' || /^(basin|reservoir)$/.test(t.landuse ?? '')
    ? 'water'
    : /^(grass|forest|recreation_ground|meadow|village_green|cemetery)$/.test(t.landuse ?? '') || /^(park|garden|pitch|golf_course)$/.test(t.leisure ?? '') || /^(wood|grassland|scrub)$/.test(t.natural ?? '') // prettier-ignore
      ? 'green'
      : /^(construction|brownfield)$/.test(t.landuse ?? '')
        ? 'bare'
        : null;
const areas: unknown[] = [];
const canals: unknown[] = [];
const rails: unknown[] = [];
const footbridges: unknown[] = [];
const trees: number[] = [];
/** Joins the open pieces of a relation's outline end to end. */
function rings(parts: [number, number][][]): [number, number][][] {
  const open = parts.map((p) => [...p]);
  const done: [number, number][][] = [];
  const same = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];
  while (open.length > 0) {
    const ring = open.shift()!;
    for (let k = 0; k < open.length && !same(ring[0], ring[ring.length - 1]); k++) {
      const p = open[k];
      const end = ring[ring.length - 1];
      if (same(p[0], end)) ring.push(...p.slice(1));
      else if (same(p[p.length - 1], end)) ring.push(...p.reverse().slice(1));
      else continue;
      open.splice(k, 1);
      k = -1;
    }
    if (ring.length > 3) done.push(ring);
  }
  return done;
}
for (const e of land.elements) {
  const t = e.tags ?? {};
  if (e.t === 'n') {
    if (t.natural === 'tree')
      trees.push(...(e.g as [number, number]).map((v) => Math.round(v * 1e6)));
    continue;
  }
  const kind = landKind(t);
  if (e.t === 'r') {
    if (!kind) continue;
    const outer = (e.m ?? []).filter((m) => m.role !== 'inner' && m.g).map((m) => m.g!.filter((p) => p !== null)); // prettier-ignore
    for (const r of rings(outer as [number, number][][])) areas.push({ osm: -e.id, kind, line: steps(r) }); // prettier-ignore
    continue;
  }
  const g = e.g as [number, number][];
  const layer = Number(t.layer ?? 0);
  if (t.waterway && !t.tunnel) canals.push({ osm: e.id, kind: t.waterway, line: steps(g) });
  else if (t.railway) {
    if (!t.tunnel) rails.push({ osm: e.id, kind: t.railway, layer, line: steps(g) });
  } else if (t.highway) footbridges.push({ osm: e.id, layer, line: steps(g) });
  else if (kind && e.n && e.n[0] === e.n.at(-1)) areas.push({ osm: e.id, kind, line: steps(g) });
}
await writeFile(
  new URL('osm-city.json', OUT),
  `{
"title": "Outlines of buildings, land, water and railways of the expansion area, from OpenStreetMap",
"attribution": "${ATTRIBUTION}",
"reference": "REF-BKK-DDM-0062",
"sources": ${JSON.stringify([buildings.source, land.source])},
"note": "Building: id (negative for a relation), kind, storeys or 0, height in metres or 0, then the outline. Coordinates are 1e-6 degrees, east then north; each after the first is a step from the one before.",
"kinds": ${JSON.stringify(kinds)},
"trees": ${JSON.stringify(trees)},
"areas": [
${list(areas)}
],
"canals": [
${list(canals)}
],
"rails": [
${list(rails)}
],
"footbridges": [
${list(footbridges)}
],
"buildings": [
${list(outlines)}
]
}
`,
);
console.log(
  `${ways.length} ways, ${nodes.length} nodes, ${restrictions.length} restrictions, ${outlines.length} buildings, ${areas.length} areas, ${canals.length} canals, ${rails.length} rails, ${trees.length / 2} trees; roads ${(roadText.length / 1e6).toFixed(1)} MB`,
);
