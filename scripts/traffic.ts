import { readFileSync } from 'node:fs';

/** Thai traffic-control standards: record types, loading and checks (work package 9). */

export const CONFIDENCE = ['VERIFIED', 'HIGH CONFIDENCE', 'ESTIMATED', 'UNKNOWN'] as const;
export const LICENCE_STATUS = [
  'PERMISSION_REQUIRED',
  'LICENCE_UNSPECIFIED',
  'OPEN_LICENCE',
  'PROJECT_OWN_WORK',
] as const;
export const BASIS = ['officially specified', 'commonly observed', 'supplier-specific'] as const;
type Confidence = (typeof CONFIDENCE)[number];

export interface Dimension {
  what: string;
  value: number | null;
  min: number | null;
  max: number | null;
  unit: string;
  when: string | null;
  source: string;
  page: string;
  confidence: Confidence;
  method?: string;
  conflict?: string;
}
export interface Licence {
  status: (typeof LICENCE_STATUS)[number];
  commercialUse: string;
  attribution: string;
  redistribution: string;
  diagrams: string;
  modification: string;
  writtenPermission: string;
  terms: string;
}
export interface Source {
  id: string;
  title: string;
  titleEn: string;
  authority: string;
  documentNumber: string | null;
  published: string | null;
  publishedBasis: string | null;
  url: string;
  pages: string;
  language: string;
  type: string;
  access: string;
  readAs: string;
  accessed: string;
  licence: Licence;
  supersession: string;
  limitations: string;
}
export interface Item {
  id: string;
  nameTh: string | null;
  nameEn: string;
  description: string;
  roads: string[];
  source: string;
  page: string;
  confidence: Confidence;
  artwork: string;
  notes: string | null;
  code?: string | null;
  dimensions?: Dimension[];
}
export interface Sign extends Item {
  code: string | null;
  nameSource: string;
  categories: string[];
  shape: string;
  background: string;
  border: string;
  legend: string;
  sizes: {
    group: string;
    width: number;
    height: number;
    unit: string;
    source: string;
    page: string;
    confidence: Confidence;
    method?: string;
  }[];
  sizeNote: string | null;
  rules: string[];
}
export interface Rule {
  id: string;
  title: string;
  text: string;
  source: string;
  page: string;
  dimensions: Dimension[];
}
export interface Marking extends Item {
  category: string;
  colour: string;
  pattern: string;
  use: 'permanent' | 'temporary';
  dimensions: Dimension[];
}
export interface Device extends Item {
  basis: (typeof BASIS)[number];
  evidence: string[];
  dimensions: Dimension[];
  category?: string;
  group?: string;
  related?: string[];
}
export interface Conflict {
  id: string;
  topic: string;
  readings: { source: string; page: string; says: string }[];
  assessment: string;
}
export interface Gap {
  id: string;
  topic: string;
  effect: string;
  next: string;
}
export interface RoadType {
  key: string;
  name: string;
  rulebook: string;
  note: string;
}
export interface ColourChip {
  colour: string;
  paint: string;
  thermoplastic: string | null;
  source: string;
  page: string;
  confidence: Confidence;
  note: string | null;
}
export interface TrafficData {
  sources: { roadTypes: RoadType[]; sources: Source[]; conflicts: Conflict[]; gaps: Gap[] };
  signs: { sizeGroups: Record<string, string>; rules: Rule[]; items: Sign[] };
  markings: { items: Marking[]; materials: Dimension[]; colours: ColourChip[] };
  signals: { items: Device[] };
  equipment: { items: Device[] };
  expressway: { items: Device[] };
}

export const FILES = {
  sources: 'TH-TRAFFIC-STANDARDS-SOURCES.json',
  signs: 'TH-TRAFFIC-SIGNS.json',
  markings: 'TH-ROAD-MARKINGS.json',
  signals: 'TH-TRAFFIC-SIGNALS.json',
  equipment: 'TH-ROADSIDE-EQUIPMENT.json',
  expressway: 'TH-EXPRESSWAY-DEVICES.json',
} as const;

/** Throws if a file is missing or is not valid JSON. */
export function loadTraffic(root: URL): TrafficData {
  const read = (name: string): unknown =>
    JSON.parse(readFileSync(new URL(`references/traffic/${name}`, root), 'utf8'));
  return Object.fromEntries(
    Object.entries(FILES).map(([key, name]) => [key, read(name)]),
  ) as unknown as TrafficData;
}

/** Ids of the project's own pictures and references, which observed devices may cite. */
export function loadEvidenceIds(root: URL, refFiles: string[]): Set<string> {
  const visual = JSON.parse(
    readFileSync(new URL('references/ground-level/BKK-DDM-VISUAL.json', root), 'utf8'),
  ) as { references: { id: string }[] };
  return new Set([
    ...visual.references.map((r) => r.id),
    ...refFiles.map((f) => f.replace(/\.json$/, '')),
  ]);
}

const DATE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
const MEASURE =
  /\d(?:[.,]\d+)?\s?(?:mm|cm|m|km|kg|s|km\/h|metres?|meters?|centimetres?|seconds?|degrees?|percent|%|°)(?![\w/])/i;
const blank = (v: unknown) => typeof v !== 'string' || v.trim() === '';

/** Returns every problem found; an empty list means the data passes. */
export function trafficProblems(data: TrafficData, evidence: Set<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const unique = (id: string) => {
    if (blank(id)) out.push('record without an id');
    if (seen.has(id)) out.push(`${id}: duplicate id`);
    seen.add(id);
  };
  const sources = new Map(data.sources.sources.map((s) => [s.id, s]));
  const conflicts = new Set(data.sources.conflicts.map((c) => c.id));
  const roads = new Set(data.sources.roadTypes.map((r) => r.key));
  const cite = (where: string, source: string, page: string) => {
    if (!sources.has(source)) out.push(`${where}: unknown source ${source}`);
    if (blank(page)) out.push(`${where}: no page`);
  };
  const dated = (where: string, r: { source: string; confidence: string }) => {
    if (r.confidence === 'HIGH CONFIDENCE' && sources.get(r.source)?.published === null)
      out.push(`${where}: an undated source cannot give HIGH CONFIDENCE`);
  };
  const level = (where: string, r: { confidence: string; method?: string }, measured: boolean) => {
    if (!(CONFIDENCE as readonly string[]).includes(r.confidence))
      out.push(`${where}: invalid confidence ${r.confidence}`);
    if (r.confidence === 'VERIFIED') out.push(`${where}: VERIFIED needs a named reviewer`);
    if (measured && r.confidence === 'ESTIMATED' && blank(r.method))
      out.push(`${where}: estimated without a method`);
  };
  const text = (where: string, ...values: (string | null | undefined)[]) => {
    for (const v of values)
      if (v && MEASURE.test(v)) out.push(`${where}: measurement hidden in text: "${v}"`);
  };
  const dimension = (where: string, d: Dimension) => {
    const at = `${where} "${d.what}"`;
    cite(at, d.source, d.page);
    level(at, d, true);
    dated(at, d);
    if (blank(d.what) || blank(d.unit)) out.push(`${at}: needs a name and a unit`);
    const known = [d.value, d.min, d.max].filter((n) => n !== null);
    if (known.some((n) => typeof n !== 'number' || !Number.isFinite(n)))
      out.push(`${at}: not a number`);
    if (d.confidence === 'UNKNOWN' && known.length) out.push(`${at}: UNKNOWN but has a value`);
    if (d.confidence !== 'UNKNOWN' && !known.length) out.push(`${at}: no value and not UNKNOWN`);
    if (d.value === 0) out.push(`${at}: zero looks like a default for an unknown value`);
    if (d.value !== null && (d.min !== null || d.max !== null))
      out.push(`${at}: give a value or a range, not both`);
    if (d.min !== null && d.max !== null && d.min >= d.max) out.push(`${at}: range is reversed`);
    if (d.conflict && !conflicts.has(d.conflict)) out.push(`${at}: unknown conflict ${d.conflict}`);
    if (d.conflict && d.confidence === 'HIGH CONFIDENCE')
      out.push(`${at}: sources conflict, so it cannot be HIGH CONFIDENCE`);
  };
  const item = (r: Item) => {
    unique(r.id);
    cite(r.id, r.source, r.page);
    level(r.id, r, false);
    dated(r.id, r);
    if (blank(r.nameEn) || blank(r.description)) out.push(`${r.id}: needs a name and description`);
    if (blank(r.nameTh) && blank(r.notes)) out.push(`${r.id}: no Thai name and no note saying why`);
    if (!r.roads.length) out.push(`${r.id}: no road type`);
    for (const k of r.roads) if (!roads.has(k)) out.push(`${r.id}: unknown road type ${k}`);
    if (blank(r.artwork)) out.push(`${r.id}: no artwork status`);
    text(r.id, r.description, r.notes);
    for (const d of r.dimensions ?? []) dimension(r.id, d);
  };

  for (const s of data.sources.sources) {
    unique(s.id);
    for (const key of [
      'title',
      'titleEn',
      'authority',
      'url',
      'pages',
      'language',
      'type',
      'access',
      'readAs',
      'accessed',
      'supersession',
      'limitations',
    ] as const)
      if (blank(s[key])) out.push(`${s.id}: missing ${key}`);
    if (!URL.canParse(s.url) || !s.url.startsWith('https://')) out.push(`${s.id}: bad link`);
    if (s.published !== null && !DATE.test(s.published)) out.push(`${s.id}: bad date`);
    if (s.published !== null && blank(s.publishedBasis)) out.push(`${s.id}: date without a basis`);
    if (s.published === null && s.type.startsWith('official') && !/undated/i.test(s.supersession))
      out.push(`${s.id}: official document without a date must say it is undated`);
    if (!DATE.test(s.accessed)) out.push(`${s.id}: bad access date`);
    if (!(LICENCE_STATUS as readonly string[]).includes(s.licence.status))
      out.push(`${s.id}: invalid licence status`);
    for (const [k, v] of Object.entries(s.licence)) if (blank(v)) out.push(`${s.id}: licence ${k}`);
  }
  for (const c of data.sources.conflicts) {
    unique(c.id);
    if (c.readings.length < 2) out.push(`${c.id}: a conflict needs two readings`);
    for (const r of c.readings) cite(c.id, r.source, r.page);
    if (blank(c.assessment)) out.push(`${c.id}: no assessment`);
  }
  for (const g of data.sources.gaps) {
    unique(g.id);
    if (blank(g.topic) || blank(g.effect) || blank(g.next)) out.push(`${g.id}: incomplete`);
  }

  const ruleIds = new Set(data.signs.rules.map((r) => r.id));
  for (const r of data.signs.rules) {
    unique(r.id);
    cite(r.id, r.source, r.page);
    text(r.id, r.text);
    for (const d of r.dimensions) dimension(r.id, d);
  }
  const codes = new Set<string>();
  for (const s of data.signs.items) {
    item(s);
    if (s.code && codes.has(s.code)) out.push(`${s.id}: duplicate sign code ${s.code}`);
    if (s.code) codes.add(s.code);
    if (!s.categories.length) out.push(`${s.id}: no category`);
    for (const key of ['shape', 'background', 'border', 'legend'] as const)
      if (blank(s[key])) out.push(`${s.id}: missing ${key}`);
    if (!s.sizes.length && blank(s.sizeNote)) out.push(`${s.id}: no size and no reason`);
    text(s.id, s.sizeNote);
    for (const z of s.sizes) {
      cite(s.id, z.source, z.page);
      level(`${s.id} size`, z, true);
      if (!(z.width > 0 && z.height > 0)) out.push(`${s.id}: bad size`);
    }
    for (const r of s.rules) if (!ruleIds.has(r)) out.push(`${s.id}: unknown rule ${r}`);
    if (!s.rules.length) out.push(`${s.id}: no installation or sheeting rule`);
  }
  for (const m of data.markings.items) {
    item(m);
    if (blank(m.colour) || blank(m.pattern) || blank(m.category)) out.push(`${m.id}: incomplete`);
    if (!m.dimensions.length && blank(m.notes) && m.category !== 'text')
      out.push(`${m.id}: no dimensions and no reason`);
  }
  for (const d of data.markings.materials) dimension('materials', d);
  for (const c of data.markings.colours) {
    cite(`colour ${c.colour}`, c.source, c.page);
    level(`colour ${c.colour}`, c, false);
  }
  const devices = [data.signals, data.equipment, data.expressway].flatMap((f) => f.items);
  for (const d of devices) {
    item(d);
    if (!BASIS.includes(d.basis)) out.push(`${d.id}: invalid basis ${d.basis}`);
    for (const e of d.evidence) if (!evidence.has(e)) out.push(`${d.id}: unknown evidence ${e}`);
    const type = sources.get(d.source)?.type;
    if (d.basis === 'commonly observed' && !d.evidence.length)
      out.push(`${d.id}: observed without evidence`);
    if (d.basis === 'commonly observed' && d.dimensions.length)
      out.push(`${d.id}: an observation cannot give a standard dimension`);
    if (d.basis === 'officially specified' && ['supplier', 'news'].includes(type ?? ''))
      out.push(`${d.id}: ${type} source presented as official`);
    if (d.basis === 'supplier-specific' && type !== 'supplier')
      out.push(`${d.id}: supplier entry without a supplier source`);
  }
  for (const d of devices)
    for (const r of d.related ?? []) if (!seen.has(r)) out.push(`${d.id}: unknown record ${r}`);
  return out;
}

const n = (v: number) => String(v);
/** "10 cm", "20 to 30 cm", "at least 36 m", "at most 60 degrees" or "UNKNOWN". */
export function amount(d: Dimension): string {
  const unit = d.unit === 'count' ? '' : ` ${d.unit}`;
  if (d.value !== null)
    return d.unit.startsWith('± ') ? `±${n(d.value)} ${d.unit.slice(2)}` : `${n(d.value)}${unit}`;
  if (d.min !== null && d.max !== null) return `${n(d.min)} to ${n(d.max)}${unit}`;
  if (d.min !== null) return `at least ${n(d.min)}${unit}`;
  if (d.max !== null) return `at most ${n(d.max)}${unit}`;
  return 'UNKNOWN';
}
