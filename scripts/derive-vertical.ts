import { readFile, writeFile } from 'node:fs/promises';

/**
 * Writes world-data/bkk-ddm-01/vertical-profiles.json from the package 6 estimate. The research file
 * stays as it is. Edit the result by hand to change a height in the game; run this script again only
 * to throw those edits away.
 */
const root = new URL('../', import.meta.url);
const read = async <T>(path: string): Promise<T> =>
  JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;
interface Station {
  at: number;
  lat: number;
  lon: number;
  height: number;
  low: number;
  high: number;
}
const estimate = await read<{ roads: { id: string; stations: Station[] }[] }>(
  'references/elevation/BKK-DDM-ESTIMATED-PROFILE.json',
);
const TOLERANCE = 0.12;
const simplify = (p: Station[]): Station[] => {
  if (p.length < 3) return p;
  const a = p[0];
  const b = p[p.length - 1];
  let worst = 0;
  let at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const t = (p[i].at - a.at) / (b.at - a.at || 1);
    const e = Math.abs(p[i].height - a.height - t * (b.height - a.height));
    if (e > worst) [worst, at] = [e, i];
  }
  return worst < TOLERANCE
    ? [a, b]
    : [...simplify(p.slice(0, at + 1)).slice(0, -1), ...simplify(p.slice(at))];
};
const roads = estimate.roads.map(({ id, stations }) => {
  const points = simplify(stations).map((s) =>
    JSON.stringify({ lon: s.lon, lat: s.lat, height: s.height, low: s.low, high: s.high }),
  );
  return `    ${JSON.stringify(id)}: [\n      ${points.join(',\n      ')}\n    ]`;
});
await writeFile(
  new URL('world-data/bkk-ddm-01/vertical-profiles.json', root),
  `{
  "title": "Height control points used by the game",
  "status": "ESTIMATED",
  "source": "references/elevation/BKK-DDM-ESTIMATED-PROFILE.json, thinned to ${TOLERANCE} m",
  "unit": "metres above the assumed flat street (ASM-012)",
  "note": "Design estimate, not a survey. No height or clear height was measured. Low and high are the range of the estimate. Edit freely: a change here moves neither lines, lanes nor connections.",
  "roads": {\n${roads.join(',\n')}\n  }
}
`,
);
console.log(`${roads.length} roads`);
