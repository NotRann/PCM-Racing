import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import {
  MATCHES,
  RULES,
  flat,
  linePieces,
  match,
  mean,
  r2,
  stations,
  stats,
  within,
  type Clip,
  type Hit,
  type Rules,
} from './position';
import { EXCLUDED_MARK, historyOnly } from './exclusion';

/**
 * Repeats the position comparison of package 10.2 with other rules, to show how much the result
 * depends on them: `npm run position:sensitivity -- path/to/exat-clip.json --repeat-history`.
 */
const root = new URL('../', import.meta.url);
const readJson = async <T>(path: string) =>
  JSON.parse(await readFile(new URL(path, root), 'utf8')) as T;
const EXAT = 'REF-BKK-DDM-0033';
historyOnly();
const file = process.argv[2];
if (!file) throw new Error('usage: npm run position:sensitivity -- path/to/exat-clip.json');
const bytes = await readFile(file);
const reference = await readJson<{ file: { sha256: string } }>(`references/ref/${EXAT}.json`);
if (createHash('sha256').update(bytes).digest('hex') !== reference.file.sha256)
  throw new Error(`the file is not the one recorded as ${EXAT}`);
const pieces = linePieces(JSON.parse(bytes.toString('utf8')) as Clip);
const everything = [...pieces.values()].flat();
const { features } = await readJson<{
  features: { id: string; geometry: { coordinates: [number, number][] } }[];
}>('references/audit/BKK-DDM-ROAD-LINES.geojson');
const area = await readJson<{ features: { geometry: { coordinates: [number, number][][] } }[] }>(
  'references/areas/BKK-DDM-BOUNDARY-02.geojson',
);
const inside = within(area.features[0].geometry.coordinates[0].map(([lon, lat]) => flat(lon, lat)));
const roads = features.filter((f) => MATCHES[Number(f.id.slice(-4))]);

type Row = { at: number; hit: Hit | null }[];
function run(rules: Rules, free = false): Map<string, Row> {
  return new Map(
    roads.map((f) => {
      const segs = free
        ? everything
        : MATCHES[Number(f.id.slice(-4))].flatMap((l) => pieces.get(l)!);
      return [
        f.id,
        stations(f.geometry.coordinates, rules.step)
          .filter((s) => inside(s.p))
          .map((s) => ({ at: s.at, hit: match(s, segs, rules) })),
      ];
    }),
  );
}
const summary = (rows: Map<string, Row>) => {
  const all = [...rows.values()].flat();
  const hits = all.flatMap((r) => (r.hit ? [r.hit] : []));
  return {
    stations: all.length,
    matched: hits.length,
    ...stats(hits.map((h) => h.d)),
    meanEast: r2(mean(hits.map((h) => h.e))),
    meanNorth: r2(mean(hits.map((h) => h.n))),
  };
};
const cases: [string, Partial<Rules>, string, boolean?][] = [
  ['Package 10.2', {}, 'The committed comparison, repeated'],
  ['Point every 5 m', { step: 5 }, 'More points on the same lines'],
  ['Point every 20 m', { step: 20 }, 'Fewer points'],
  ['Reach 15 m', { reach: 15 }, 'Shorter search distance'],
  ['Reach 40 m', { reach: 40 }, 'Longer search distance'],
  ['Angle 10 degrees', { maxAngle: 10 }, 'Stricter direction rule'],
  ['Angle 45 degrees', { maxAngle: 45 }, 'Looser direction rule'],
  ['No square rule', { square: false }, 'Points past a line end are measured to that end'],
  ['No hand matching', {}, 'Nearest line of the whole layer that runs the same way', true],
];
const sensitivity = cases.map(([name, rules, what, free]) => ({
  case: name,
  what,
  rules: { ...RULES, ...rules, handMatched: !free },
  ...summary(run({ ...RULES, ...rules }, free)),
}));

const base = run(RULES);
const loose = run({ ...RULES, square: false, reach: 40 });
const perRoad = roads.map((f) => {
  const rows = base.get(f.id)!;
  const hits = rows.flatMap((r) => (r.hit ? [r.hit] : []));
  const e = mean(hits.map((h) => h.e));
  const n = mean(hits.map((h) => h.n));
  const why = (at: number) => {
    const l = loose.get(f.id)!.find((r) => r.at === at)!.hit;
    return l ? 'beyond the end of the published line' : 'no published line within 40 m';
  };
  const unmatched: { from: number; to: number; why: string }[] = [];
  for (const { at, hit } of rows) {
    if (hit) continue;
    const last = unmatched.at(-1);
    if (last && at - last.to <= RULES.step && last.why === why(at)) last.to = at;
    else unmatched.push({ from: at, to: at, why: why(at) });
  }
  return {
    road: f.id,
    stations: rows.length,
    matched: hits.length,
    median: stats(hits.map((h) => h.d)).median,
    p95: stats(hits.map((h) => h.d)).p95,
    max: stats(hits.map((h) => h.d)).max,
    meanEast: r2(e),
    meanNorth: r2(n),
    /** Distances left after moving this road by its own mean offset: the part a shift cannot explain. */
    afterShift: stats(hits.map((h) => Math.hypot(h.e - e, h.n - n))),
    unmatched,
  };
});
const list = (key: string, items: unknown[]) =>
  `  "${key}": [\n${items.map((i) => `    ${JSON.stringify(i)}`).join(',\n')}\n  ]`;
const head = {
  title: 'How far the position comparison depends on its rules',
  projectUse: EXCLUDED_MARK,
  schema: 1,
  checked: '2026-12-29',
  mapReference: 'REF-BKK-DDM-0003',
  independentReference: EXAT,
  sourceSha256: reference.file.sha256,
  note: 'Distances in metres between two sources. They measure agreement. Neither source has a known accuracy, so no figure here is an absolute error.',
  absoluteAccuracyMetres: null,
};
await writeFile(
  new URL('references/verification/BKK-DDM-GEOMETRY-UNCERTAINTY.json', root),
  `${JSON.stringify(head, null, 2).slice(0, -2)},\n${[
    list('sensitivity', sensitivity),
    list('roads', perRoad),
  ].join(',\n')}\n}\n`,
);
for (const s of sensitivity)
  console.log(`${s.case}: ${s.matched}/${s.stations}, median ${s.median}, 95 % ${s.p95}, max ${s.max}`); // prettier-ignore
