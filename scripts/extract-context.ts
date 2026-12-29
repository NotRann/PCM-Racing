import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

/**
 * Takes scenery out of two OpenStreetMap extracts that are too large for the repository:
 * `npm run context:extract -- osm-connections.json osm-buildings.json`. Minor streets, water, green
 * areas, trees and railways only. The 70 researched roads are left out; they have their own records.
 */
interface Element {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}
const root = new URL('../', import.meta.url);
const [roadsFile, buildingsFile] = process.argv.slice(2);
if (!roadsFile || !buildingsFile)
  throw new Error('usage: npm run context:extract -- osm-connections.json osm-buildings.json');
const read = async (path: string) => {
  const bytes = await readFile(path);
  return {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    elements: (JSON.parse(bytes.toString('utf8')) as { elements: Element[] }).elements,
  };
};
const area = JSON.parse(
  await readFile(new URL('references/areas/BKK-DDM-BOUNDARY-02.geojson', root), 'utf8'),
) as { features: { geometry: { coordinates: [number, number][][] } }[] };
const ring = area.features[0].geometry.coordinates[0];
const M = { lon: 108151, lat: 110605 };
/** Metres from a point to the boundary line, 0 inside. */
const outside = (lon: number, lat: number): number => {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j];
    const [bx, by] = ring[i];
    if (by > lat !== ay > lat && lon < ((ax - bx) * (lat - by)) / (ay - by) + bx) inside = !inside;
    const dx = (bx - ax) * M.lon;
    const dy = (by - ay) * M.lat;
    const px = (lon - ax) * M.lon;
    const py = (lat - ay) * M.lat;
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(px - t * dx, py - t * dy));
  }
  return inside ? 0 : best;
};
const REACH = 320;
const known = new Set<string>();
for (let i = 1; i <= 70; i++) {
  const id = `LOC-BKK-DDM-${String(i).padStart(4, '0')}`;
  const loc = JSON.parse(
    await readFile(new URL(`references/loc/${id}.json`, root), 'utf8'),
  ) as { sourceWays: string[] };
  loc.sourceWays.forEach((w) => known.add(w));
}
const line = (e: Element) => e.geometry!.map((g) => [+g.lon.toFixed(6), +g.lat.toFixed(6)]);
const near = (e: Element) => e.geometry?.some((g) => outside(g.lon, g.lat) < REACH) ?? false;
const roads = await read(roadsFile);
const buildings = await read(buildingsFile);
const STREET = /^(residential|service|unclassified|tertiary|tertiary_link|secondary|secondary_link|primary|primary_link|living_street)$/; // prettier-ignore
const streets = roads.elements
  .filter((e) => e.type === 'way' && !known.has(`way/${e.id}`) && near(e))
  .filter((e) => STREET.test(e.tags?.highway ?? '') && !e.tags?.tunnel)
  .map((e) => ({
    osm: e.id,
    kind: e.tags!.highway,
    layer: Number(e.tags!.layer ?? 0),
    line: line(e),
  }));
const closed = (e: Element) => e.nodes !== undefined && e.nodes[0] === e.nodes.at(-1);
const kindOf = (t: Record<string, string>) =>
  t.natural === 'water'
    ? 'water'
    : /^(grass|forest|recreation_ground|meadow|village_green)$/.test(t.landuse ?? '') ||
        /^(park|garden|pitch)$/.test(t.leisure ?? '') ||
        /^(wood|grassland|scrub)$/.test(t.natural ?? '')
      ? 'green'
      : /^(construction|brownfield)$/.test(t.landuse ?? '')
        ? 'bare'
        : null;
const areas = buildings.elements
  .filter((e) => e.type === 'way' && e.tags && closed(e) && kindOf(e.tags) && near(e))
  .map((e) => ({ osm: e.id, kind: kindOf(e.tags!), line: line(e) }));
const canals = buildings.elements
  .filter((e) => e.type === 'way' && e.tags?.waterway && near(e))
  .filter((e) => !e.tags!.tunnel)
  .map((e) => ({ osm: e.id, kind: e.tags!.waterway, line: line(e) }));
const rails = buildings.elements
  .filter((e) => e.type === 'way' && e.tags?.railway === 'rail' && near(e))
  .map((e) => ({ osm: e.id, layer: Number(e.tags!.layer ?? 0), line: line(e) }));
const trees = buildings.elements
  .filter((e) => e.type === 'node' && e.tags?.natural === 'tree')
  .filter((e) => outside(e.lon!, e.lat!) < REACH)
  .map((e) => [+e.lon!.toFixed(6), +e.lat!.toFixed(6)]);
const list = (items: unknown[]) => items.map((i) => `    ${JSON.stringify(i)}`).join(',\n');
const out = `{
  "title": "Scenery around the prototype, from OpenStreetMap",
  "attribution": "© OpenStreetMap contributors, ODbL 1.0",
  "references": ["REF-BKK-DDM-0003", "REF-BKK-DDM-0022"],
  "sha256": ${JSON.stringify([roads.sha256, buildings.sha256])},
  "reachMetres": ${REACH},
  "note": "Scenery only. None of these streets may be driven, and their widths and heights are placeholders.",
  "streets": [\n${list(streets)}\n  ],
  "areas": [\n${list(areas)}\n  ],
  "canals": [\n${list(canals)}\n  ],
  "rails": [\n${list(rails)}\n  ],
  "trees": ${JSON.stringify(trees)}
}
`;
await writeFile(new URL('world-data/bkk-ddm-01/osm-context.json', root), out);
console.log(
  `${streets.length} streets, ${areas.length} areas, ${canals.length} canals, ${rails.length} rails, ${trees.length} trees, ${(out.length / 1024).toFixed(0)} KiB`,
);
