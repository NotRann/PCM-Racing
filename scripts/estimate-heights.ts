import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { importOverpassRoads } from '../src/geography/overpassImport';
import {
  contains,
  distance,
  toGeo,
  toLocal,
  type BoundaryFile,
  type Point,
  type RoadRecord,
} from './area';
import type { VerticalFile } from './heights';

/**
 * Works out a drivable height profile from assumptions. Usage: npm run heights:estimate -- <extract>
 *
 * The result is a designer's estimate, not a survey. It is kept apart from the evidence file on
 * purpose, so an assumption can never be mistaken for a finding.
 */
export interface EstimateFile {
  warning: string;
  status: 'estimated';
  quantity: string;
  unit: 'm';
  horizontalCrs: 'EPSG:4326';
  assumptions: { name: string; value: number; unit: string; why: string }[];
  cases: string[];
  worstGrade: { road: string; percent: number };
  smallestSpare: { relationship: string; metres: number };
  roads: {
    id: string;
    stations: {
      at: number;
      lat: number;
      lon: number;
      height: number;
      low: number;
      high: number;
    }[];
  }[];
}

const input = process.argv[2];
if (!input) throw new Error('Usage: npm run heights:estimate -- <extract.json>');
const root = new URL('../', import.meta.url);
const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;
const bytes = await readFile(input);
const reference = await readJson<{ file: { sha256: string } }>(
  'references/ref/REF-BKK-DDM-0003.json',
);
if (createHash('sha256').update(bytes).digest('hex') !== reference.file.sha256) {
  throw new Error('The extract is not the file recorded in REF-BKK-DDM-0003');
}
const { elements } = JSON.parse(bytes.toString('utf8')) as {
  elements: { type: string; id: number; nodes?: number[] }[];
};
const nodesOf = new Map(
  elements.filter((e) => e.type === 'way').map((e) => [`way/${e.id}`, e.nodes!]),
);
const wayOf = new Map(importOverpassRoads({ elements }).features.map((w) => [w.sourceId, w]));
const ring = (
  await readJson<BoundaryFile>('references/areas/BKK-DDM-BOUNDARY-02.geojson')
).features[0].geometry.coordinates[0].map(([lon, lat]) => toLocal({ lon, lat }));
const files = (await readdir(new URL('references/loc/', root))).sort();
const records = await Promise.all(files.map((f) => readJson<RoadRecord>(`references/loc/${f}`)));
const vertical = await readJson<VerticalFile>('references/elevation/BKK-DDM-VERTICAL.json');

const CLEARANCE = 5.25;
const DECK = 2;
const FOOTBRIDGE = 5;
const GRADE = { expressway: 0.04, ramp: 0.06, street: 0.06, underpass: 0.08 };
const STEP = 20;
/** Din Daeng Road through the underpass. */
const UNDERPASS = 'LOC-BKK-DDM-0047';
interface Case {
  name: string;
  separation: number;
  scale: number;
  lowViaduct: number;
}
const LEVEL = CLEARANCE + DECK;
const CASES: Case[] = [
  { name: 'Base', separation: LEVEL, scale: 1, lowViaduct: 4 },
  { name: 'Thin decks, low targets', separation: 6.25, scale: 0.8, lowViaduct: 4 },
  { name: 'Deep decks, high targets', separation: 8.75, scale: 1.25, lowViaduct: 4 },
  { name: 'Chaturathit Road near the ground', separation: LEVEL, scale: 1, lowViaduct: 0 },
  { name: 'Chaturathit Road one full level up', separation: LEVEL, scale: 1, lowViaduct: LEVEL },
];

// Shared OSM nodes share one height, so joining roads are level by construction.
const points: Point[] = [];
const fixed: boolean[] = [];
const target: ((c: Case) => number)[] = [];
const byNode = new Map<string, number>();
interface Edge {
  a: number;
  b: number;
  length: number;
  grade: number;
  road: string;
  way: string;
}
const edges: Edge[] = [];
const chains: { road: string; ids: number[] }[] = [];
const vertex = (key: string, p: Point) => {
  let id = byNode.get(key);
  if (id === undefined) {
    id = points.push(p) - 1;
    byNode.set(key, id);
    fixed.push(false);
    target.push(() => LEVEL);
  }
  return id;
};
for (const record of records) {
  const chain: number[] = [];
  const street = record.role.startsWith('surface');
  for (const id of record.sourceWays) {
    const way = wayOf.get(id)!;
    const nodes = nodesOf.get(id)!;
    const line = way.geometry.map(toLocal);
    const ids = [vertex(`n${nodes[0]}`, line[0])];
    for (let i = 1; i < line.length; i++) {
      const d = distance(line[i - 1], line[i]);
      const parts = Math.max(1, Math.ceil(d / STEP));
      for (let k = 1; k <= parts; k++) {
        const t = k / parts;
        const p: Point = [
          line[i - 1][0] + t * (line[i][0] - line[i - 1][0]),
          line[i - 1][1] + t * (line[i][1] - line[i - 1][1]),
        ];
        const next = vertex(k === parts ? `n${nodes[i]}` : `${id}:${i}:${k}`, p);
        const grade =
          way.tunnel || record.id === UNDERPASS
            ? GRADE.underpass
            : street
              ? GRADE.street
              : record.role === 'ramp'
                ? GRADE.ramp
                : GRADE.expressway;
        edges.push({ a: ids.at(-1)!, b: next, length: d / parts, grade, road: record.id, way: id });
        ids.push(next);
      }
    }
    for (const v of ids) {
      // The underpass slopes down before the mapped tunnel starts, so its approaches may drop.
      if (way.tunnel || record.id === UNDERPASS) target[v] = () => 0;
      else if (!way.bridge) fixed[v] = true;
      else if (street) target[v] = (c) => c.lowViaduct;
      else if (/000[12]$/.test(record.id)) target[v] = (c) => 8.1 * c.scale;
      else if (/000[34]$/.test(record.id)) target[v] = (c) => 15 * c.scale;
    }
    chain.push(...(chain.length > 0 && chain.at(-1) === ids[0] ? ids.slice(1) : ids));
  }
  chains.push({ road: record.id, ids: chain });
}

interface Spot {
  a: number;
  b: number;
  t: number;
}
const locate = (road: string, ways: string[], p: Point): Spot | undefined => {
  let best: (Spot & { off: number }) | undefined;
  for (const e of edges) {
    if (e.road !== road || !ways.includes(e.way)) continue;
    const [a, b] = [points[e.a], points[e.b]];
    const d2 = e.length ** 2 || 1;
    const t = Math.max(
      0,
      Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / d2),
    );
    const off = distance(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    if (!best || off < best.off) best = { a: e.a, b: e.b, t, off };
  }
  return best;
};
const crossings = vertical.relationships
  .filter((r) => r.kind !== 'ramp joins elevated road' && r.kind !== 'footbridge above road')
  .flatMap((r) =>
    r.points.map((p) => {
      const q = toLocal(p);
      const upper = locate(r.upper, r.osm, q);
      if (!upper) throw new Error(`${r.id}: upper road not found`);
      const foot = r.kind === 'structure above footbridge';
      return {
        id: r.id,
        upper,
        lower: foot ? undefined : locate(r.lower, r.osm, q),
        // Above a footbridge: the bridge itself, headroom for people, then our deck.
        gap: (c: Case) =>
          foot ? FOOTBRIDGE + 0.5 + 2.5 + (c.separation - CLEARANCE) : c.separation,
      };
    }),
  );

function solve(c: Case): Float64Array {
  const h = Float64Array.from(points, (_, i) => (fixed[i] ? 0 : target[i](c)));
  const value = (s: Spot) => h[s.a] * (1 - s.t) + h[s.b] * s.t;
  const push = (s: Spot, by: number) => {
    const w = [fixed[s.a] ? 0 : 1 - s.t, fixed[s.b] ? 0 : s.t];
    const sum = w[0] ** 2 + w[1] ** 2;
    if (sum < 1e-6) return;
    h[s.a] += (w[0] * by) / sum;
    h[s.b] += (w[1] * by) / sum;
  };
  const free = (s: Spot) => !(fixed[s.a] || s.t === 1) || !(fixed[s.b] || s.t === 0);
  const rounds = 12000;
  for (let n = 0; n < rounds; n++) {
    const soft = Math.max(0, 1 - n / (rounds * 0.75));
    if (soft > 0) {
      for (let i = 0; i < h.length; i++) {
        if (!fixed[i]) h[i] += 0.004 * soft * (target[i](c) - h[i]);
      }
      for (const { ids } of chains) {
        for (let i = 1; i + 1 < ids.length; i++) {
          if (fixed[ids[i]]) continue;
          h[ids[i]] += 0.3 * soft * ((h[ids[i - 1]] + h[ids[i + 1]]) / 2 - h[ids[i]]);
        }
      }
    }
    for (const x of crossings) {
      const short = x.gap(c) - (value(x.upper) - (x.lower ? value(x.lower) : 0));
      if (short <= 0) continue;
      const both = x.lower && free(x.lower) && free(x.upper);
      // Raising the upper road is preferred; the lower one gives way a little.
      if (free(x.upper)) push(x.upper, short * (both ? 0.8 : 1));
      if (x.lower && free(x.lower)) push(x.lower, -short * (both ? 0.2 : 1));
    }
    for (const e of edges) {
      const limit = e.grade * e.length;
      const d = h[e.b] - h[e.a];
      const over = Math.abs(d) - limit;
      if (over <= 0) continue;
      const s = Math.sign(d) * over;
      const [wa, wb] = [fixed[e.a] ? 0 : 1, fixed[e.b] ? 0 : 1];
      if (wa + wb === 0) continue;
      h[e.a] += (s * wa) / (wa + wb);
      h[e.b] -= (s * wb) / (wa + wb);
    }
  }
  return h;
}

const results = CASES.map(solve);
const [base] = results;
const inside = points.map((p) => contains(ring, p));
let worstGrade = { road: '', percent: 0 };
const steep = new Map<string, number>();
for (const e of edges) {
  if (!inside[e.a] || !inside[e.b] || e.length < 0.5) continue;
  const percent = (100 * Math.abs(base[e.b] - base[e.a])) / e.length;
  if (percent > worstGrade.percent) worstGrade = { road: e.road, percent };
  if (percent > 100 * e.grade + 0.3) steep.set(e.road, Math.max(steep.get(e.road) ?? 0, percent));
}
let smallestSpare = { relationship: '', metres: Infinity };
const tight: string[] = [];
for (const x of crossings) {
  const v = (s: Spot) => base[s.a] * (1 - s.t) + base[s.b] * s.t;
  const metres = v(x.upper) - (x.lower ? v(x.lower) : 0) - x.gap(CASES[0]);
  if (metres < -0.1) tight.push(`${x.id} ${metres.toFixed(2)}`);
  if (metres < smallestSpare.metres) smallestSpare = { relationship: x.id, metres };
}
const r1 = (v: number) => Number(v.toFixed(1)) + 0;
const out: EstimateFile = {
  warning:
    'DESIGN ESTIMATE, not survey data. Heights are above the nearby street, which is assumed flat. Not an elevation, and not a clearance.',
  status: 'estimated',
  quantity: 'aboveGround',
  unit: 'm',
  horizontalCrs: 'EPSG:4326',
  assumptions: [
    {
      name: 'Clearance',
      value: CLEARANCE,
      unit: 'm',
      why: "Department of Highways' preferred value for toll motorways (REF-BKK-DDM-0021)",
    },
    {
      name: 'Deck and beam depth',
      value: DECK,
      unit: 'm',
      why: 'Assumed; usual for concrete spans of about 30 m. Varied from 1 to 3.5 m in the other cases',
    },
    {
      name: 'Chaloem Mahanakhon',
      value: 8.1,
      unit: 'm',
      why: 'General figure, FIG-BKK-DDM-0002; raised wherever a crossing needs it',
    },
    { name: 'Tollway', value: 15, unit: 'm', why: 'General figure, FIG-BKK-DDM-0001' },
    {
      name: 'Si Rat and ramps',
      value: LEVEL,
      unit: 'm',
      why: 'One level up unless a crossing or join needs more. Assumed',
    },
    {
      name: 'Low viaducts (OSM layer 1 streets)',
      value: 4,
      unit: 'm',
      why: 'Assumed. Varied from 0 to 7.25 m, because the whole junction above rises with it',
    },
    {
      name: 'Footbridge underside',
      value: FOOTBRIDGE,
      unit: 'm',
      why: 'Rounded from the one picture measurement of 4.6 m (4.0 to 5.4) and the 5.0 m minimum clearance',
    },
    { name: 'Steepest expressway', value: 4, unit: '%', why: 'Assumed design limit' },
    { name: 'Steepest ramp or street', value: 6, unit: '%', why: 'Assumed design limit' },
    { name: 'Steepest underpass', value: 8, unit: '%', why: 'Assumed design limit' },
    {
      name: 'Roads without a bridge tag',
      value: 0,
      unit: 'm',
      why: 'Taken as street level, except the approaches of the Din Daeng underpass. A missing tag does not prove it',
    },
  ],
  cases: CASES.map((c) => c.name),
  worstGrade: { road: worstGrade.road, percent: r1(worstGrade.percent) },
  smallestSpare: { ...smallestSpare, metres: Number(smallestSpare.metres.toFixed(2)) + 0 },
  roads: chains
    .map(({ road, ids }) => {
      let at = 0;
      const stations = ids.map((v, i) => {
        if (i > 0) at += distance(points[ids[i - 1]], points[v]);
        const all = results.map((h) => h[v]);
        const { lat, lon } = toGeo(points[v]);
        return {
          v,
          at: Math.round(at),
          lat: Number(lat.toFixed(6)),
          lon: Number(lon.toFixed(6)),
          height: r1(base[v]),
          low: r1(Math.min(...all)),
          high: r1(Math.max(...all)),
        };
      });
      return {
        id: road,
        stations: stations
          .filter((s) => inside[s.v])
          .map((s) => ({
            at: s.at,
            lat: s.lat,
            lon: s.lon,
            height: s.height,
            low: s.low,
            high: s.high,
          })),
      };
    })
    .filter((r) => r.stations.some((s) => s.height !== 0 || s.high !== 0)),
};
const options = await resolveConfig(new URL('package.json', root).pathname);
const save = async (path: string, text: string, parser: 'json' | 'markdown') =>
  writeFile(new URL(path, root), await format(text, { ...options, parser }));
await save('references/elevation/BKK-DDM-ESTIMATED-PROFILE.json', JSON.stringify(out), 'json');

const names = new Map(records.map((r) => [r.id, r.name.en ?? r.name.th ?? '-']));
const pictures = await readJson<{
  measurements: {
    id: string;
    structure: string;
    value: number;
    low: number;
    high: number;
    knownObject: string;
    caution: string;
    url: string;
  }[];
}>('references/elevation/BKK-DDM-PICTURE-MEASUREMENTS.json');
const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
await save(
  'docs/BANGKOK_PROTOTYPE_01_ESTIMATED_HEIGHTS.md',
  `# Bangkok Prototype 01: estimated heights

Generated by \`npm run heights:estimate\`; do not edit by hand. Data: \`references/elevation/BKK-DDM-ESTIMATED-PROFILE.json\`. Drawing: [estimated profile](maps/bangkok-prototype-01-estimated-profile.svg).

**These are design estimates, not survey data.** The owner chose on 2026-12-29 to skip the request to the expressway authority and work from estimates. All values are ESTIMATED. A real measurement replaces them without changing any road.

## What the numbers mean

- Height of the road surface above the nearby street, in metres. Streets are assumed flat, and that is also an assumption.
- Not an elevation: there is no datum. Not a clearance: the deck lies in between.
- The range is what comes out when the assumptions change. **It is not a measured error**, and the truth may lie outside it.

## Method

1. Roads that share a map node share one height, so ramps meet decks level. This relies on connections that are still unconfirmed.
2. At every mapped crossing, the upper road stays at least one clearance plus one deck depth above the lower one.
3. No road is steeper than its limit.
4. Within those rules, each road stays as close as it can to its general figure, and is smoothed.

${table(
  ['Assumption', 'Value', 'Why'],
  out.assumptions.map((a) => [a.name, `${a.value} ${a.unit}`, a.why]),
)}

The range comes from ${CASES.length} cases: ${CASES.map((c) => c.name.toLowerCase()).join('; ')}.

## Pictures

Only two clearances could be scaled from pictures. No deck could: their feet are hidden or too far away.

${table(
  ['Id', 'Structure', 'Estimate', 'Range', 'Scaled from', 'Caution'],
  pictures.measurements.map((m) => [
    `[${m.id}](${m.url})`,
    m.structure,
    `${m.value} m`,
    `${m.low} to ${m.high} m`,
    m.knownObject,
    m.caution,
  ]),
)}

## Result by road

${table(
  ['Road', 'Name', 'Lowest', 'Highest', 'Range at the highest point'],
  out.roads.map((r) => {
    const top = r.stations.reduce((a, b) => (Math.abs(b.height) > Math.abs(a.height) ? b : a));
    const all = r.stations.map((s) => s.height);
    return [
      r.id.slice(-4),
      names.get(r.id)!,
      `${Math.min(...all)} m`,
      `${Math.max(...all)} m`,
      `${top.low} to ${top.high} m`,
    ];
  }),
)}

Steepest point inside the boundary: ${out.worstGrade.percent}% on ${out.worstGrade.road.slice(-4)}. ${
    steep.size + tight.length === 0
      ? 'Every crossing and slope rule is met.'
      : `**Rules that could not be met:** ${[...[...steep].map(([r, p]) => `${r.slice(-4)} is ${p.toFixed(1)}% steep`), ...tight.map((t) => `${t} m at a crossing`)].join('; ')}. The map and the assumptions disagree there, so check those places first.`
  }

## Largest doubts

- **The whole Makkasan stack rests on Chaturathit Road.** It is mapped as a viaduct under the expressway. If it is higher or lower than assumed, everything above moves with it.
- The expressway comes down to street level near Din Daeng because OSM has no bridge tag there. Videos agree in general, but not on where the slope starts.
- The Din Daeng underpass starts to drop outside the boundary in this estimate, so its western approach is cut off.
- Railways are not in this estimate. Two ground-level lines pass under the expressway, and the Airport Rail Link crosses above it ([table](BANGKOK_PROTOTYPE_01_URBAN_ENVIRONMENT.md#railways)). Trains may need more room than the 5.25 m used here.
`,
  'markdown',
);

// One profile to look at: the main carriageway, its range, and what crosses it.
const SPINE = 'LOC-BKK-DDM-0001';
const spine = out.roads.find((r) => r.id === SPINE)!.stations;
const [w, floor] = [1400, 440];
const length = spine.at(-1)!.at;
const x = (at: number) => 80 + (at / length) * (w - 120);
const y = (m: number) => floor - m * 16;
const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 660" font-family="Arial, Helvetica, sans-serif" fill="#222">`,
  `<rect width="${w}" height="660" fill="#f7f7f5"/>`,
  '<text x="40" y="38" font-size="21" font-weight="700">Estimated height of Chaloem Mahanakhon southbound (0001), Din Daeng to Phetchaburi</text>',
  '<text x="40" y="62" font-size="14" fill="#b71c1c" font-weight="700">DESIGN ESTIMATE. Nothing here was measured. Heights are above a street assumed flat; the vertical scale is stretched.</text>',
];
for (let m = -10; m <= 20; m += 5) {
  svg.push(
    `<path d="M80 ${y(m)}H${w - 40}" stroke="#ccc"/><text x="70" y="${y(m) + 4}" font-size="12" text-anchor="end">${m} m</text>`,
  );
}
for (let at = 0; at <= length; at += 250) {
  svg.push(
    `<text x="${x(at).toFixed(1)}" y="90" font-size="12" text-anchor="middle">${at} m</text>`,
  );
}
const trace = (key: 'height' | 'low' | 'high', list = spine) =>
  list.map((s) => `${x(s.at).toFixed(1)} ${y(s[key]).toFixed(1)}`).join('L');
svg.push(
  `<path d="M${trace('high')}L${trace('low', [...spine].reverse())}Z" fill="#d32f2f" fill-opacity=".18"/>`,
  `<path d="M${trace('height')}" fill="none" stroke="#d32f2f" stroke-width="3"/>`,
);
const nearest = (list: { lat: number; lon: number }[], q: Point) =>
  list.reduce(
    (best, s, i) => (distance(toLocal(s), q) < distance(toLocal(list[best]), q) ? i : best),
    0,
  );
for (const r of vertical.relationships) {
  if (r.kind === 'ramp joins elevated road') continue;
  if (r.upper !== SPINE && r.lower !== SPINE) continue;
  const other = r.upper === SPINE ? r.lower : r.upper;
  const road = out.roads.find((o) => o.id === other)?.stations;
  for (const p of r.points) {
    const q = toLocal(p);
    const height = road ? road[nearest(road, q)].height : other.startsWith('way') ? FOOTBRIDGE : 0;
    const cx = x(spine[nearest(spine, q)].at);
    svg.push(
      `<circle cx="${cx.toFixed(1)}" cy="${y(height).toFixed(1)}" r="5" fill="${other === r.upper ? '#7b1fa2' : '#4a86c5'}" stroke="#111"/>`,
    );
  }
}
svg.push(
  '<text x="80" y="625" font-size="13">Red line: estimate. Red band: results of the other cases. Purple: roads crossing above. Blue: roads crossing below.</text>',
  '<text x="80" y="647" font-size="12">Map data © OpenStreetMap contributors, ODbL 1.0, as of 2026-12-29. Drawn from REF-BKK-DDM-0003.</text>',
  '</svg>',
);
await writeFile(
  new URL('docs/maps/bangkok-prototype-01-estimated-profile.svg', root),
  `${svg.join('\n')}\n`,
);
console.log(
  `${out.roads.length} roads, ${out.roads.reduce((n, r) => n + r.stations.length, 0)} stations`,
);
console.log('steepest', out.worstGrade, 'tightest', out.smallestSpare);
console.log('unmet', Object.fromEntries(steep), tight);
