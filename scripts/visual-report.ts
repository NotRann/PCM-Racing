import { readFile, writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';

/** Writes the two ground-level documents from the catalogue. Usage: npm run visual:report */
export const AREAS = ['Din Daeng', 'Expressway corridor', 'Makkasan'] as const;
export const COLUMNS = [
  'Road surface',
  'Structures',
  'Buildings',
  'Roadside details',
  'Lighting',
] as const;
export const SUBJECTS = {
  'A. Road surfaces and markings': [
    'asphalt texture',
    'lane markings',
    'road arrows',
    'stop lines',
    'road patches',
    'drainage and road edges',
  ],
  'B. Expressway infrastructure': [
    'concrete barriers',
    'metal guardrails',
    'bridge decks',
    'support columns',
    'expansion joints',
    'roadside lighting',
    'noise barriers',
    'sign gantries',
    'elevated-road undersides',
  ],
  'C. Urban surroundings': [
    'commercial buildings',
    'residential buildings',
    'shophouses',
    'construction sites',
    'empty lots',
    'walls and fences',
    'vegetation',
    'utility poles',
    'electrical wires',
    'street furniture',
  ],
  'D. Traffic environment': [
    'passenger vehicles',
    'pickup trucks',
    'buses',
    'trucks',
    'motorcycles',
    'taxis',
    'traffic density',
    'vehicle spacing',
    'lane-changing behaviour',
    'congestion',
  ],
  'E. Roadside details': [
    'Thai traffic signs',
    'expressway signs',
    'direction signs',
    'CCTV equipment',
    'roadside cabinets',
    'drainage structures',
    'reflectors',
    'delineators',
  ],
  'F. Lighting and atmosphere': [
    'bright daylight',
    'overcast sky',
    'haze',
    'rain',
    'wet asphalt',
    'night lighting',
    'headlights and taillights',
    'shadows under elevated roads',
  ],
} as const;

export interface VisualReference {
  id: string;
  kind: 'photograph' | 'video';
  title: string;
  url: string;
  alsoAt: string[];
  publisher: string;
  creator: string;
  taken: string | null;
  published: string | null;
  position: { lat: number; lon: number } | null;
  /** Work package 4 record, for the videos catalogued there. */
  reference: string | null;
  scope: 'corridor' | 'nearby' | 'general' | 'generic';
  locationConfidence: 'strong' | 'probable' | 'uncertain';
  where: string;
  roads: string[];
  subjects: string[];
  cells: [area: string, column: string][];
  moments: { at: number; text: string }[];
  licence: { name: string; proof: string; reuse: string };
  quality: string;
  shows: string;
  use: string;
}
export interface VisualFile {
  boundary: string;
  method: string;
  references: VisualReference[];
  matrix: Record<string, Record<string, { rating: 'good' | 'partial' | 'none'; note: string }>>;
  recurring: { text: string; seenIn: string[]; caution: string }[];
  notUsed: { url: string; why: string }[];
}

const SCOPES = {
  corridor: 'Din Daeng–Makkasan',
  nearby: 'Nearby Bangkok',
  general: 'General Bangkok',
  generic: 'Generic, not Bangkok',
} as const;

const cell = (s: string) => s.replaceAll('|', '/').replaceAll('#', '\\#');
const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => '---'), ...rows].map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n');
const short = (id: string) => `G${id.slice(-2)}`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function renderCatalogue(file: VisualFile): string {
  const { references } = file;
  const count = (test: (r: VisualReference) => boolean) => String(references.filter(test).length);
  const scopes = Object.keys(SCOPES) as (keyof typeof SCOPES)[];
  const entry = (r: VisualReference) => {
    const facts = [
      `**Where:** ${SCOPES[r.scope]}, location ${r.locationConfidence}. ${r.where}.`,
      `**By:** ${r.creator}, ${r.publisher}. Taken ${r.taken ?? 'unknown'}${r.kind === 'video' ? `, published ${r.published}` : ''}.`,
      `**Licence:** ${r.licence.proof ? `[${r.licence.name}](${r.licence.proof})` : r.licence.name}. ${r.licence.reuse}.`,
      `**Quality:** ${r.quality}.`,
      `**Shows:** ${r.shows}.`,
      `**Use:** ${r.use}.`,
      ...(r.position
        ? [`**Position given:** ${r.position.lat}, ${r.position.lon} (EPSG:4326)`]
        : []),
      ...(r.roads.length > 0 ? [`**Roads:** ${r.roads.map((x) => x.slice(-4)).join(', ')}`] : []),
      `**Subjects:** ${r.subjects.join(', ')}`,
      ...(r.reference
        ? [
            `**Details:** ${r.reference} in the [observations](BANGKOK_PROTOTYPE_01_ROAD_LEVEL_OBSERVATIONS.md)`,
          ]
        : []),
      ...(r.alsoAt.length > 0
        ? [`**Same or companion picture:** ${r.alsoAt.map((u) => `<${u}>`).join(', ')}`]
        : []),
      ...r.moments.map((m) => `[${clock(m.at)}](${r.url}&t=${m.at}s) ${m.text}`),
    ];
    return `### ${short(r.id)}: [${cell(r.title)}](${r.url})\n\n${facts.map((f) => `- ${cell(f)}`).join('\n')}`;
  };
  return `# Bangkok Prototype 01: ground-level references

Work package 7 of the [reference pipeline](BANGKOK_REFERENCE_PIPELINE.md#work-packages), done remotely. Generated by \`npm run visual:report\`; do not edit by hand. Data: \`references/ground-level/BKK-DDM-VISUAL.json\`. What is covered and what is missing: [visual coverage](BANGKOK_PROTOTYPE_01_VISUAL_COVERAGE.md).

**No picture or frame is stored in this repository.** These are links and descriptions. ${file.method}

Ids are shortened: G01 means \`VIS-BKK-DDM-0001\`, 0008 means \`LOC-BKK-DDM-0008\`. Nothing here is a measurement.

## Where the references come from

${table(
  ['Scope', 'Photographs', 'Videos', 'Open licence'],
  scopes.map((s) => [
    SCOPES[s],
    count((r) => r.scope === s && r.kind === 'photograph'),
    count((r) => r.scope === s && r.kind === 'video'),
    count((r) => r.scope === s && r.licence.proof !== ''),
  ]),
)}

"Location strong" means the picture itself shows where it is. "Probable" means the caption, geotag or route fits. "Uncertain" means it must not be used as evidence for a place.

## Recurring characteristics

Seen in several references. No size is implied, and other Bangkok roads may differ.

${table(
  ['What', 'Seen in', 'Caution'],
  file.recurring.map((r) => [r.text, r.seenIn.map(short).join(', '), r.caution]),
)}

## Licences

- Open-licence photographs can be reused with credit. "BY-SA" pictures pass their licence on to anything adapted from them, so clear that before using one in a texture.
- Videos carry no open licence. Watch them and describe them; take no frames.
- An open licence covers the photographer's rights only. Adverts, logos, number plates and faces in a picture are not cleared.

${scopes
  .filter((s) => references.some((r) => r.scope === s))
  .map(
    (s) =>
      `## ${SCOPES[s]}\n\n${references
        .filter((r) => r.scope === s)
        .map(entry)
        .join('\n\n')}`,
  )
  .join('\n\n')}

## Found but not used

${file.notUsed.map((n) => `- <${n.url}>: ${n.why}.`).join('\n')}
`;
}

export function renderCoverage(file: VisualFile): string {
  const { references, matrix } = file;
  const inCell = (a: string, c: string) =>
    references.filter((r) => r.cells.some(([x, y]) => x === a && y === c)).map((r) => short(r.id));
  const word = { good: '**Good**', partial: 'Partial', none: 'NONE' };
  const seen = (s: string, scope: (r: VisualReference) => boolean) =>
    references.filter((r) => r.subjects.includes(s) && scope(r)).map((r) => short(r.id));
  const missing = Object.values(SUBJECTS)
    .flat()
    .filter((s) => seen(s, (r) => r.scope === 'corridor').length === 0);
  return `# Bangkok Prototype 01: visual coverage

Work package 7. Generated by \`npm run visual:report\`; do not edit by hand. G01 means \`VIS-BKK-DDM-0001\` in the [catalogue](BANGKOK_PROTOTYPE_01_GROUND_LEVEL_REFERENCES.md).

## Coverage matrix

${table(
  ['Area', ...COLUMNS],
  AREAS.map((a) => [
    a,
    ...COLUMNS.map((c) => `${word[matrix[a][c].rating]}: ${inCell(a, c).join(', ') || '-'}`),
  ]),
)}

"Good" means enough to understand what is there and what it looks like. It does not mean enough to model from: positions and sizes are still UNKNOWN.

${AREAS.map(
  (a) => `### ${a}\n\n${COLUMNS.map((c) => `- **${c}:** ${matrix[a][c].note}.`).join('\n')}`,
).join('\n\n')}

## Subjects

${Object.entries(SUBJECTS)
  .map(
    ([group, subjects]) =>
      `### ${group}\n\n${table(
        ['Subject', 'In the corridor', 'Elsewhere in Bangkok'],
        subjects.map((s) => [
          s,
          seen(s, (r) => r.scope === 'corridor').join(', ') || '**none**',
          seen(s, (r) => r.scope !== 'corridor').join(', ') || '-',
        ]),
      )}`,
  )
  .join('\n\n')}

## Gaps

**No reference from the corridor:** ${missing.join(', ')}.

Also missing:

- A night view from a car that is certainly inside the area. The night picture of Makkasan (G15) is from 2011 and from above.
- Rain on the expressway itself. Rain and wet roads were only seen on Din Daeng Road (G24, G25).
- The inside of the Din Daeng underpass.
- Streets under the Makkasan ramps, apart from one narrow street (G20).
- Close views of asphalt, joints, patches, drains and column surfaces. These need our own photographs or licensed ones.
- Lane-changing behaviour and vehicle mix. Stills cannot show either; a count from continuous video is needed.

Many of the open-licence photographs are from 2009 to 2015. Billboards, towers, lamps and the Orange Line works have changed since, so check each against the 2024 to 2026 videos.
`;
}

if (process.argv[1]?.endsWith('visual-report.ts')) {
  const root = new URL('../', import.meta.url);
  const file = JSON.parse(
    await readFile(new URL('references/ground-level/BKK-DDM-VISUAL.json', root), 'utf8'),
  ) as VisualFile;
  const options = await resolveConfig(new URL('package.json', root).pathname);
  const save = async (path: string, text: string) =>
    writeFile(new URL(path, root), await format(text, { ...options, parser: 'markdown' }));
  await save('docs/BANGKOK_PROTOTYPE_01_GROUND_LEVEL_REFERENCES.md', renderCatalogue(file));
  await save('docs/BANGKOK_PROTOTYPE_01_VISUAL_COVERAGE.md', renderCoverage(file));
  console.log(`${file.references.length} visual references`);
}
