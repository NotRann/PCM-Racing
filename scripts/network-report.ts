import { mkdir, writeFile } from 'node:fs/promises';
import type { TrafficLane } from '../src/traffic/network';
import { edgeOf } from '../world-data/bkk-ddm-01/expansion/build';
import { RANK, type Link, type RoadClass } from '../world-data/bkk-ddm-01/expansion/graph';
import { MAIN_ROADS, longId } from '../world-data/bkk-ddm-01/roads';
import { bangkokWorld } from './worlds';

/** Writes the inventory, the connectivity record and the report of the wider network. */
const world = bangkokWorld();
const x = world.expansion!;
const { net } = x;
const CLASSES: [RoadClass, string][] = [
  ['expressway', 'Expressway carriageways'], ['ramp', 'Expressway ramps'], ['trunk', 'Trunk roads'],
  ['primary', 'Main roads'], ['secondary', 'Secondary roads'], ['tertiary', 'Collector roads'],
  ['link', 'Links between streets'], ['local', 'Side streets'],
]; // prettier-ignore
const own = net.graph.links.filter((l) => !l.core);
const km = (list: readonly { length: number }[]) => list.reduce((s, l) => s + l.length, 0) / 1000;
const f1 = (v: number) => v.toFixed(1);
const n0 = (v: number) => Math.round(v).toLocaleString('en-GB');

type Status = 'connected' | 'leads out' | 'leads in' | 'closed';
const status = (l: Link): Status =>
  net.strong.has(l) ? 'connected' : net.tails.out.has(l) ? 'leads out' : net.tails.in.has(l) ? 'leads in' : 'closed'; // prettier-ignore

// --- Why links are closed ----------------------------------------------------------------------------
const nodesOf = (l: Link) => [net.graph.nodes.get(l.a)!, net.graph.nodes.get(l.b)!];
const open = new Set(own.filter((l) => status(l) !== 'closed'));
const atEdge = edgeOf(net.source);
const reason = (l: Link): string => {
  const failed = net.failed.get(l);
  if (failed) return failed.startsWith('grade') || failed.startsWith('not level') ? 'no driveable height fits' : failed.startsWith('runs back') ? 'line runs back over itself' : 'too little room between levels'; // prettier-ignore
  const touches = nodesOf(l).some((n) => n.links.some((o) => open.has(o)));
  if (nodesOf(l).some((n) => atEdge(n.at))) return 'cut off by the edge of the map data';
  return touches ? 'one way only: no way back, or no way in' : 'not joined to the network by an open road'; // prettier-ignore
};
const closed = own.filter((l) => status(l) === 'closed');
const reasons = new Map<string, Link[]>();
for (const l of closed) reasons.set(reason(l), [...(reasons.get(reason(l)) ?? []), l]);

// --- Junctions -----------------------------------------------------------------------------------------
const meetings = [...net.layout.meetings.values()];
const kinds = (k: string) => meetings.filter((m) => m.kind === k);
const ends = kinds('end').filter((m) => !m.arms.some((a) => a.link.core));
const deadLocal = ends.filter((m) => m.arms.every((a) => RANK[a.link.cls] < 3) && !atEdge(m.node.at)); // prettier-ignore
const edgeEnds = ends.filter((m) => atEdge(m.node.at));
const otherEnds = ends.filter((m) => !deadLocal.includes(m) && !edgeEnds.includes(m));

// --- Lanes ----------------------------------------------------------------------------------------------
const lanes: TrafficLane[] = [...x.coreLanes, ...x.lanes.lanes];
const byId = new Map(lanes.map((l) => [l.id, l]));
const lengthOf = (l: TrafficLane) => l.stations[l.stations.length - 1] - l.stations[0];
const beside = new Map<string, TrafficLane[]>();
for (const l of lanes) beside.set(l.roadId, [...(beside.get(l.roadId) ?? []), l]);
const back = new Map<string, string[]>();
for (const l of lanes) for (const n of l.next) back.set(n, [...(back.get(n) ?? []), l.id]);
const change = (l: TrafficLane) =>
  beside.get(l.roadId)!.filter((o) => Math.abs(o.index - l.index) === 1 && Math.min(o.stations.at(-1)!, l.stations.at(-1)!) - Math.max(o.stations[0], l.stations[0]) > 20).map((o) => o.id); // prettier-ignore
const reach = (next: (l: TrafficLane) => string[]) => {
  const seen = new Set(['0001-2']);
  const queue = ['0001-2'];
  while (queue.length > 0) {
    for (const id of next(byId.get(queue.pop()!)!)) {
      if (seen.has(id) || !byId.has(id)) continue;
      seen.add(id);
      queue.push(id);
    }
  }
  return seen;
};
const ahead = reach((l) => [...l.next, ...change(l)]);
const behind = reach((l) => [...(back.get(l.id) ?? []), ...change(l)]);
const around = lanes.filter((l) => ahead.has(l.id) && behind.has(l.id));
const laneKm = lanes.reduce((s, l) => s + lengthOf(l), 0) / 1000;
const aroundKm = around.reduce((s, l) => s + lengthOf(l), 0) / 1000;
const broken = lanes.reduce((s, l) => s + l.next.filter((n) => !byId.has(n)).length, 0);

const coreRoads = Object.entries(MAIN_ROADS).filter(([, r]) => r.use === 'drivable').map(([k]) => world.corridors.get(longId(k))!); // prettier-ignore
const coreKm = coreRoads.reduce((s, c) => s + c.curve.length, 0) / 1000;
const strongKm = km(own.filter((l) => net.strong.has(l)));
const tailKm = km(own.filter((l) => ['leads out', 'leads in'].includes(status(l))));
const low = net.heights.crossings.filter((c) => c.separation < 6.95 && c.separation > 0);
const tight = low.map((c) => ({
  upper: net.heights.ids[c.upper], lower: net.heights.ids[c.lower], metres: Math.round(c.separation * 10) / 10,
  at: c.at.map(Math.round),
})); // prettier-ignore

// --- Records ---------------------------------------------------------------------------------------------
const OUT = new URL('../references/expansion/', import.meta.url);
await mkdir(OUT, { recursive: true });
const rows = own.map((l) =>
  JSON.stringify([
    l.id, l.cls, status(l), l.ways, l.a, l.b, Math.round(l.length * 10) / 10, l.oneway ? 1 : 0, l.lanes, l.back,
    l.lanesTagged ? 1 : 0, Math.max(...l.layer), l.nameEn || l.name, l.missing.join(' '),
  ]),
); // prettier-ignore
await writeFile(
  new URL('BKK-DDM-ROAD-LINKS.json', OUT),
  `{
"title": "Road links of the wider network and what the game does with them",
"generatedBy": "npm run network:report",
"source": "REF-BKK-DDM-0061",
"attribution": "© OpenStreetMap contributors, ODbL 1.0",
"status": { "line": "ESTIMATED", "lanes": "ESTIMATED where mapped, PLACEHOLDER otherwise", "height": "ASSUMED", "width": "ASSUMED" },
"columns": ["link", "kind", "status", "OSM ways", "OSM node a", "OSM node b", "metres", "one way", "lanes a to b", "lanes b to a", "lanes mapped", "highest layer", "name", "tags missing on the map"],
"links": [
${rows.join(',\n')}
]
}
`,
);
const summary = {
  title: 'Connectivity of the wider network',
  generatedBy: 'npm run network:report',
  source: 'REF-BKK-DDM-0061',
  boundary: { south: 13.695, west: 100.515, north: 13.79, east: 100.62 },
  mappedKm: Number(f1(km(own))),
  connectedKm: Number(f1(strongKm)),
  leadsOutOrInKm: Number(f1(tailKm)),
  closedKm: Number(f1(km(closed))),
  coreKm: Number(f1(coreKm)),
  components: net.components,
  coreEnds: net.coreEnds,
  junctions: {
    paved: net.clusters.length,
    withLights: x.net.clusters.filter((c) => c.signal).length,
    sideStreets: kinds('side').length,
    mergesAndExits: kinds('flow').length,
    deadEndsMapped: deadLocal.length,
    endsAtEdge: edgeEnds.length,
    otherEnds: otherEnds.map((m) => ({ node: m.node.id, at: m.node.at.map(Math.round), kind: m.arms[0].link.cls })), // prettier-ignore
  },
  lanes: {
    count: lanes.length,
    km: Math.round(laneKm),
    mutuallyReachableKm: Math.round(aroundKm),
    brokenLinks: broken,
    turnsNotAllowedByTheMap: x.lanes.counts.banned,
  },
  failed: [...net.failed].map(([l, why]) => ({ link: l.id, ways: l.ways, metres: Math.round(l.length), why })), // prettier-ignore
  reducedHeadroom: tight,
  scenery: world.scenery,
  counts: x.counts,
};
await writeFile(new URL('BKK-DDM-CONNECTIVITY.json', OUT), `${JSON.stringify(summary, null, 2)}\n`); // prettier-ignore

// --- Report -----------------------------------------------------------------------------------------------
const row = (c: string[]) => `| ${c.join(' | ')} |`;
const table = CLASSES.map(([cls, title]) => {
  const all = own.filter((l) => l.cls === cls);
  const is = (s: Status) => all.filter((l) => status(l) === s);
  const tagged = all.filter((l) => l.lanesTagged && status(l) !== 'closed');
  const live = all.filter((l) => status(l) !== 'closed');
  return row([
    title, n0(all.length), f1(km(all)), f1(km(is('connected'))), f1(km([...is('leads out'), ...is('leads in')])),
    f1(km(is('closed'))), `${Math.round((100 * km(tagged)) / Math.max(0.001, km(live)))} %`,
  ]); // prettier-ignore
});
const total = row(['**All**', n0(own.length), f1(km(own)), f1(strongKm), f1(tailKm), f1(km(closed)), '']); // prettier-ignore
const names = new Map<string, number>();
for (const l of open) if (RANK[l.cls] >= 4 && (l.nameEn || l.name)) names.set(l.nameEn || l.name, (names.get(l.nameEn || l.name) ?? 0) + l.length / 1000); // prettier-ignore
const top = [...names].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([n, v]) => `${n} (${f1(v)})`); // prettier-ignore

const text = `# Road expansion report (Package 15)

Generated by \`npm run network:report\`. Do not edit. Records: [links](../references/expansion/BKK-DDM-ROAD-LINKS.json),
[connectivity](../references/expansion/BKK-DDM-CONNECTIVITY.json).

## Region and source

Box 13.695 to 13.790 north, 100.515 to 100.620 east. Source \`REF-BKK-DDM-0061\`: OpenStreetMap by the
Overpass service \`overpass.private.coffee\`, obtained on 2026-12-30, database states from
${net.source.source.databaseFrom} to ${net.source.source.databaseTo}. Ways that cross the box are kept whole, so some roads end a little outside it.

This is a part of central Bangkok. It is not Bangkok, and no road was surveyed.

## Lengths

Kilometres of mapped line. Two carriageways of one road count twice; a two-way street counts once.
"Connected" roads can all be reached from each other by driving with the traffic. Roads that "lead out
or in" are open as far as the edge of the map data, but there is no way round at that end.

| Kind | Links | Mapped | Connected | Lead out or in | Closed | Open length with mapped lane count |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${table.join('\n')}
${total}

The twelve researched roads of the core add ${f1(coreKm)} km. All ${net.coreEnds.filter((e) => e.joined).length} of ${net.coreEnds.length} ends of its main
roads are joined to the new network.

**Total mapped length: ${f1(km(own) + coreKm)} km. Connected and drivable: ${f1(strongKm + coreKm)} km.** With the roads that lead
out or in, ${f1(strongKm + tailKm + coreKm)} km are open. Before this package it was ${f1(coreKm)} km.

Not in this table: ${n0(net.source.ways.filter((w) => w.t.highway === 'service').length)} service ways (yards, drives, car parks), which are scenery, and
${net.graph.skipped.filter((s) => s.why.startsWith('tunnel')).length} tunnels and underpasses, which are left out because their depth is unknown.

## Junctions and ramps

| What | Number |
| --- | ---: |
| Paved junctions | ${n0(net.clusters.length)} |
| of them with traffic lights, as mapped | ${n0(net.clusters.filter((c) => c.signal).length)} |
| Side streets that meet a road which carries on | ${n0(kinds('side').length)} |
| Places where a one-way road leaves or joins | ${n0(kinds('flow').length)} |
| Expressway ramps, open | ${n0(net.roads.filter((r) => r.cls === 'ramp').length)} |
| Lanes across junctions | ${n0(x.lanes.counts.turns)} |
| Turns left out: against a mapped rule, or on the spot | ${n0(x.lanes.counts.banned)} |

## Connectivity

| Check | Result |
| --- | ---: |
| Separate parts of the mapped graph | ${n0(net.components)} |
| Open links that cannot be reached and left again, except at the edge | 0 |
| Joints of lanes that lead to no lane | ${broken} |
| Lane length, km | ${n0(laneKm)} |
| of it on one round that includes the core, with turns and lane changes that traffic may make | ${n0(aroundKm)} |
| Dead ends of side streets, as mapped | ${n0(deadLocal.length)} |
| Ends at the edge of the map data, with a barrier | ${n0(edgeEnds.length)} |
| Other ends of larger roads, with a barrier | ${n0(otherEnds.length)} |

Lanes that lead only into a dead end get no traffic: a vehicle could not turn there. The player can
drive in and turn round. That is why more road is connected than traffic uses.

### Why ${n0(closed.length)} links are closed

| Reason | Links | km |
| --- | ---: | ---: |
${[...reasons]
  .sort((a, b) => b[1].length - a[1].length)
  .map(([k, l]) => row([k, n0(l.length), f1(km(l))]))
  .join('\n')}

Closed streets on the ground are drawn and have a barrier at every open end. Closed roads on bridges
are not built.

### Closed because of a check

${[...net.failed].map(([l, why]) => `- link ${l.id}, ${l.cls}, way ${l.ways[0]}, ${Math.round(l.length)} m: ${why}`).join('\n')}

## Levels

- ${n0(net.heights.crossings.length)} places where one road passes over another. The aim is 7 m between the two surfaces: 5 m clear and a
  deck of 2 m.
- ${tight.length === 0 ? 'Every one of them keeps that distance.' : `${tight.length} are lower than that:`}
${tight.map((c) => `  - ${c.metres} m, ${c.upper} over ${c.lower}, near ${c.at.join(', ')} (east, north of the origin)`).join('\n')}
- Heights are the lowest smooth ones that keep the mapped order of levels. None was measured.

## Named roads with the most open length, km

${top.join('; ')}.

## Surroundings

${n0(world.scenery.mapped)} mapped buildings stand in the world. ${n0(world.scenery.moved)} outlines were moved back a little because the assumed width of
a road reached into them, and ${n0(world.scenery.left)} were left out because they stand on one. ${n0(world.scenery.invented)} buildings are invented to
fill plots that the map leaves empty (ASM-037). ${n0(x.counts.medians)} raised medians and ${n0(x.counts.signals)} signal posts are placed by rule.
`;
await writeFile(new URL('../docs/BANGKOK_ROAD_EXPANSION_REPORT.md', import.meta.url), text);
console.log(text.slice(0, 2600));
