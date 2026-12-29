import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { importOverpassRoads, type SourceRoadFeature } from '../src/geography/overpassImport';
import { WorldProjection } from '../src/geography/worldProjection';

/**
 * Lists what an Overpass road extract (`out body geom`) does not tell us.
 * Usage: npm run osm:gaps -- <extract.json> [gaps.csv]
 *
 * Reports only. It never fills a gap or decides whether two roads connect.
 */
const [input, csvPath] = process.argv.slice(2);
if (!input) throw new Error('Usage: npm run osm:gaps -- <extract.json> [gaps.csv]');

const GROUPS: [name: string, highway: RegExp][] = [
  ['expressway', /^motorway(_link)?$/],
  ['main', /^(trunk|primary|secondary|tertiary)(_link)?$/],
  ['local', /^(unclassified|residential|busway)$/],
  ['service', /^service$/],
];
const GAPS = ['elevation', 'lane-widths', 'lanes', 'oneway', 'layer'] as const;

interface Way extends SourceRoadFeature {
  group: string;
  nodes: number[];
  points: { x: number; z: number }[];
  metres: number;
}

const bytes = await readFile(input);
const json = JSON.parse(bytes.toString('utf8')) as {
  osm3s?: { timestamp_osm_base?: string };
  remark?: string;
  elements: { type: string; id: number; nodes?: number[] }[];
};
// Overpass reports timeouts in `remark` and still returns the elements it had.
if (json.remark) throw new Error(`Incomplete extract: ${json.remark}`);

const { features, skipped, attribution } = importOverpassRoads(json);
const nodesOf = new Map(json.elements.map((e) => [`way/${e.id}`, e.nodes]));
const projection = new WorldProjection();
const ways: Way[] = features.flatMap((f) => {
  const group = GROUPS.find(([, pattern]) => pattern.test(f.highway))?.[0];
  if (!group) return [];
  const nodes = nodesOf.get(f.sourceId);
  if (nodes?.length !== f.geometry.length) throw new Error(`${f.sourceId}: node ids missing`);
  const points = f.geometry.map((g) => projection.toWorld(g));
  const metres = points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.z - points[i].z), 0);
  return [{ ...f, group, nodes, points, metres }];
});

/** Places where two ways cross in plan without a shared node there. */
function findCrossings(): [Way, Way][] {
  const CELL = 60;
  const cells = new Map<string, [way: number, segment: number][]>();
  ways.forEach(({ points }, w) => {
    for (let s = 0; s + 1 < points.length; s++) {
      const [a, b] = [points[s], points[s + 1]];
      const cell = (v: number) => Math.floor(v / CELL);
      for (let x = cell(Math.min(a.x, b.x)); x <= cell(Math.max(a.x, b.x)); x++) {
        for (let z = cell(Math.min(a.z, b.z)); z <= cell(Math.max(a.z, b.z)); z++) {
          const key = `${x},${z}`;
          const list = cells.get(key) ?? [];
          list.push([w, s]);
          cells.set(key, list);
        }
      }
    }
  });
  type P = { x: number; z: number };
  const side = (a: P, b: P, c: P) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  const found = new Map<string, [Way, Way]>();
  for (const list of cells.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [[w1, s1], [w2, s2]] = [list[i], list[j]];
        const [f, g] = [ways[w1], ways[w2]];
        const ends = [f.nodes[s1], f.nodes[s1 + 1]];
        if (w1 === w2 || ends.includes(g.nodes[s2]) || ends.includes(g.nodes[s2 + 1])) continue;
        const [a, b, c, d] = [f.points[s1], f.points[s1 + 1], g.points[s2], g.points[s2 + 1]];
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) {
          found.set(`${w1}:${s1}/${w2}:${s2}`, [f, g]);
        }
      }
    }
  }
  return [...found.values()];
}

const km = (list: Way[]) => (list.reduce((sum, w) => sum + w.metres, 0) / 1000).toFixed(1);
const label = (w: Way) => `${w.sourceId} ${w.highway} ${w.nameEn ?? w.name ?? '(unnamed)'}`;
const section = (title: string, lines: string[]) =>
  console.log(`\n${title}: ${lines.length}${lines.map((l) => `\n  ${l}`).join('')}`);

console.log(`Data as of ${json.osm3s?.timestamp_osm_base ?? 'unknown'}. ${attribution}`);
console.log(`sha256 ${createHash('sha256').update(bytes).digest('hex')}`);
console.log(
  `${features.length} ways imported, ${skipped.length} skipped, ${ways.length} drivable\n`,
);
console.log('Drivable ways missing each property (ways, km):');
for (const [name] of GROUPS) {
  const group = ways.filter((w) => w.group === name);
  console.log(`  ${name}: ${group.length} ways, ${km(group)} km`);
  for (const gap of GAPS) {
    const missing = group.filter((w) => w.gaps.includes(gap));
    console.log(`    ${gap}: ${missing.length} ways, ${km(missing)} km`);
  }
}

const crossings = findCrossings();
const unresolved = crossings.filter(
  ([f, g]) => (f.layer ?? 0) === (g.layer ?? 0) && f.tunnel === g.tunnel,
);
console.log(`\nCrossings in plan without a shared node: ${crossings.length}`);
section(
  'Of these, with no recorded order (OSM treats a missing layer as 0)',
  unresolved.map(([f, g]) => `${label(f)} x ${label(g)}`),
);
const expressway = ways.filter((w) => w.group === 'expressway');
section('Expressway ways not tagged as bridge', expressway.filter((w) => !w.bridge).map(label));
section(
  'Expressway ways with a mapper note or fixme',
  expressway
    .filter((w) => w.tags.note || w.tags.fixme)
    .map((w) => `${label(w)}: ${w.tags.note ?? w.tags.fixme}`),
);
section(
  'Lane count disagrees with per-lane tags',
  ways.flatMap((w) =>
    ['turn:lanes', 'destination:lanes']
      .filter((k) => w.lanes && w.oneway === 'forward' && w.tags[k])
      .filter((k) => w.tags[k].split('|').length !== w.lanes)
      .map((k) => `${label(w)}: lanes=${w.lanes}, ${k} lists ${w.tags[k].split('|').length}`),
  ),
);
section(
  'Under construction',
  features
    .filter((f) => f.highway === 'construction')
    .map((f) => `${f.sourceId} ${f.tags.construction ?? '?'} ${f.nameEn ?? f.name ?? '(unnamed)'}`),
);

if (csvPath) {
  const quote = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const rows = ways.map((w) =>
    [
      w.sourceId,
      w.group,
      w.highway,
      w.nameEn,
      w.name,
      w.metres.toFixed(1),
      w.oneway,
      w.lanes,
      w.layer,
      w.bridge,
      w.tunnel,
      w.gaps.join(' '),
      w.tags.note ?? w.tags.fixme,
    ]
      .map(quote)
      .join(','),
  );
  const header =
    'way,group,highway,name_en,name_th,metres,oneway,lanes,layer,bridge,tunnel,gaps,note';
  // The byte order mark lets Excel read the Thai names.
  await writeFile(csvPath, `\uFEFF${[header, ...rows].join('\n')}\n`);
  console.log(`\nWrote ${rows.length} rows to ${csvPath}`);
}
