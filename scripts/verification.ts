import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { EXCLUDED_MARK } from './exclusion';

/** Work package 10.2: position checks and lane counts, and the rules they must keep. */
export const LEVELS = ['VERIFIED', 'HIGH CONFIDENCE', 'ESTIMATED', 'UNKNOWN'];
/** Greatest distance from the true position for VERIFIED, metres. */
export const VERIFIED_LIMIT = 1;
/** For HIGH CONFIDENCE: the two makers agree within this for 95 % of the points. */
export const HIGH_LIMIT = 5;
export const HIGH_COVERAGE = 0.9;
export const HIGH_POINTS = 20;
const MAX_AGE_MONTHS = 24;

export interface PositionSource {
  id: string;
  organisation: string;
  title: string;
  url: string;
  date: string | null;
  crs: string | null;
  datum: string | null;
  positionalAccuracy: number | null;
  resolution: string | null;
  licence: string | null;
  coverage: string;
  independentOfOsm: string;
  quantitative: boolean;
  verdict: string;
  reason: string;
  access: string;
  checked: string;
  reference: string | null;
}
export interface Offsets {
  mean: number;
  median: number;
  p95: number;
  max: number;
  rmse: number;
}
export interface Comparison {
  id: string;
  road: string;
  reference: string;
  referenceLines: string[];
  stations: number;
  matched: number;
  offset: Offsets;
  meanSide: number;
  meanEast: number;
  meanNorth: number;
  over5m: { from: number; to: number; max: number }[];
  samples: [number, number | null][];
}
export interface HeightLead {
  road: string;
  stations: number;
  publishedLow: number;
  publishedHigh: number;
  meanDifference: number;
  lowest: number;
  highest: number;
  insideRange: number;
}
export interface ComparisonFile {
  compared: string;
  mapReference: string;
  independentReference: string;
  crs: string;
  datum: string;
  uncertainty: { publishedAccuracyMetres: number | null; indicativeMetres: number; basis: string };
  pooled: Offsets & {
    stations: number;
    meanEast: number;
    meanNorth: number;
    within1m: number;
    within5m: number;
  };
  boundary: {
    southLatitude: number;
    crossings: { road: string; eastwardDifference: number }[];
    phetchaburiRoadToEdge: { low: number; high: number; basis: string };
  };
  comparisons: Comparison[];
  notCompared: { road: string; reason: string }[];
  heightLead: HeightLead[];
}
export interface LaneObservation {
  id: string;
  road: string;
  reference: string;
  at: number;
  published: string | null;
  recorded: string | null;
  url: string;
  where: string;
  throughLanes: number | null;
  extraLanes: number | null;
  extraKind: string | null;
  basis: string | null;
  shoulder: string;
  text: string;
  confidence: string;
  ambiguity: string | null;
  frame: null;
}
export interface LaneSection {
  name: string;
  throughLanes: number | null;
  extraLanes: number | null;
  extraKind: string | null;
  confidence: string;
  observations: string[];
}
export interface RoadLanes {
  road: string;
  target: boolean;
  direction: string;
  sections: LaneSection[];
  confidence: string;
  summary: string;
  unresolved: string | null;
  mapTag: string | null;
  observations: string[];
}
export interface RoadPosition {
  id: string;
  road: string;
  classification: string;
  uncertaintyMetres: number | null;
  comparison: string | null;
  reference: string | null;
  reason: string;
}
export interface PositionFile {
  roads: RoadPosition[];
  boundary: { file: string; status: string; reason: string };
}
export interface VerificationData {
  sources: { checked: string; sources: PositionSource[] };
  comparison: ComparisonFile;
  lanes: { checked: string; method: string; observations: LaneObservation[]; roads: RoadLanes[] };
  positions: PositionFile;
}
/** Records of other packages that this one must respect. */
export interface VerificationContext {
  references: Map<string, { published?: string | null; type: string; derivedFrom: string[] }>;
  roads: Map<string, string>;
  decisions: { id: string }[];
  boundary: { geometry: unknown; review: unknown; precision: unknown };
  turns: { id: string; status: string }[];
  readiness: { feature: string; status: string; firstVersion: string }[];
}

const readJson = <T>(root: URL, path: string) =>
  JSON.parse(readFileSync(new URL(path, root), 'utf8')) as T;
const DIR = 'references/verification/BKK-DDM-';

export const loadVerification = (root: URL): VerificationData => ({
  sources: readJson(root, `${DIR}POSITION-SOURCES.json`),
  comparison: readJson(root, `${DIR}POSITION-COMPARISON.json`),
  lanes: readJson(root, `${DIR}LANE-OBSERVATIONS.json`),
  positions: readJson(root, `${DIR}POSITION-VERIFICATION.json`),
});

export function loadVerificationContext(root: URL, files: string[]): VerificationContext {
  const refs = files
    .filter((f) => f.startsWith('ref/'))
    .map((f) =>
      readJson<{ id: string; published?: string; type: string; derivedFrom: string[] }>(
        root,
        `references/${f}`,
      ),
    );
  const roads = files
    .filter((f) => f.startsWith('loc/'))
    .map((f) => readJson<{ id: string; role: string }>(root, `references/${f}`));
  const area = readJson<{
    features: {
      geometry: unknown;
      properties: { review: unknown; geometry: unknown };
    }[];
  }>(root, 'references/areas/BKK-DDM-BOUNDARY-02.geojson').features[0];
  const audit = 'references/audit/BKK-DDM-';
  return {
    references: new Map(refs.map((r) => [r.id, r])),
    roads: new Map(roads.map((r) => [r.id, r.role])),
    decisions: readJson<{ decisions: { id: string }[] }>(root, `${audit}DECISIONS.json`).decisions,
    boundary: {
      geometry: area.geometry,
      review: area.properties.review,
      precision: area.properties.geometry,
    },
    turns: readJson<{ turns: { id: string; status: string }[] }>(root, `${audit}MOVEMENTS.json`)
      .turns,
    readiness: readJson<{ features: VerificationContext['readiness'] }>(
      root,
      `${audit}READINESS.json`,
    ).features,
  };
}

/** Fingerprints of what the owner approved on 2026-12-29. A change needs a new decision. */
export const APPROVED = {
  decisions: '760f63ecee7001cecc2703804c9dfdb882ceffa729c0bb629570b8412a19ad33',
  boundary: '39785f31c9f8e8cd5ab67ec01fca4891ff665810ea503e9c70ec296a2a8bd6d2',
  turns: '1f4a4f4130d78b6cbf120af43339c260f2354c8f648947b7a2f333f34b83e1bf',
};
export const fingerprint = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const turnList = (turns: { id: string; status: string }[]) =>
  turns.map((t) => `${t.id} ${t.status}`);

/** What the numbers allow; the same rule for every road. */
export function classify(
  c: Comparison | undefined,
  accuracy: number | null,
): { level: string; reason: string } {
  if (!c) return { level: 'UNKNOWN', reason: 'No independent line to compare with' };
  const share = c.matched / c.stations;
  if (accuracy !== null && accuracy + c.offset.max <= VERIFIED_LIMIT && share === 1)
    return { level: 'VERIFIED', reason: 'Within 1 m of a source of known accuracy' };
  const fails = [
    c.stations < HIGH_POINTS && `only ${c.stations} points`,
    share < HIGH_COVERAGE && `only ${Math.round(share * 100)} % of the road has a match`,
    c.offset.p95 > HIGH_LIMIT &&
      `95 % of the points lie within ${c.offset.p95} m, over the ${HIGH_LIMIT} m limit`,
  ].filter(Boolean);
  return fails.length
    ? { level: 'ESTIMATED', reason: `Compared, but ${fails.join('; ')}` }
    : {
        level: 'HIGH CONFIDENCE',
        reason: `95 % of the points lie within ${c.offset.p95} m of the published line. 1 m is not shown`,
      };
}

export function buildPositions(
  comparison: ComparisonFile,
  roads: Map<string, string>,
): PositionFile & Record<string, unknown> {
  const byRoad = new Map(comparison.comparisons.map((c) => [c.road, c]));
  const why = new Map(comparison.notCompared.map((n) => [n.road, n.reason]));
  const { indicativeMetres, publishedAccuracyMetres } = comparison.uncertainty;
  return {
    title: 'Position check of every road in Prototype 01',
    projectUse: EXCLUDED_MARK,
    schema: 1,
    checked: comparison.compared,
    criteria: {
      VERIFIED: `An independent source of known accuracy shows the line within ${VERIFIED_LIMIT} m`,
      'HIGH CONFIDENCE': `At least ${HIGH_POINTS} points, ${HIGH_COVERAGE * 100} % of the road matched, and 95 % of the points within ${HIGH_LIMIT} m. ${HIGH_LIMIT} m is what two lines of about ${indicativeMetres} m each may differ by`,
      ESTIMATED: 'Compared, but one of those conditions fails',
      UNKNOWN: 'No usable independent line',
    },
    boundary: {
      file: 'references/areas/BKK-DDM-BOUNDARY-02.geojson',
      status: 'approved; corner coordinates still approximate',
      reason:
        'The corners are chosen points with nothing to see on the ground, and no source here is known to be good to 1 m. The distance to Phetchaburi Road agrees with the decision',
    },
    roads: [...roads.keys()].sort().map((road) => {
      const c = byRoad.get(road);
      const { level, reason } = classify(c, publishedAccuracyMetres);
      const street = !/^(expressway|ramp)$/.test(roads.get(road)!);
      return {
        id: `PVR-${road.slice(4)}`,
        road,
        classification: level,
        uncertaintyMetres: c
          ? Math.round(Math.hypot(c.offset.p95, indicativeMetres) * 10) / 10
          : null,
        comparison: c?.id ?? null,
        reference: c?.reference ?? null,
        reason: c
          ? reason
          : (why.get(road) ?? (street ? 'No usable published line for streets was found' : reason)),
      };
    }),
  };
}

const months = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
const blank = (v: unknown) => typeof v !== 'string' || v.trim() === '';

/** Returns every problem found; an empty list means the records keep the rules. */
export function verificationProblems(data: VerificationData, context: VerificationContext) {
  const out: string[] = [];
  const { sources, comparison, lanes, positions } = data;
  const ids = [
    ...sources.sources,
    ...comparison.comparisons,
    ...lanes.observations,
    ...positions.roads,
  ].map((r) => r.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i)))
    out.push(`${id}: duplicate id`);
  const level = (where: string, v: string) => {
    if (!LEVELS.includes(v)) out.push(`${where}: invalid confidence ${v}`);
  };

  // Sources.
  for (const s of sources.sources) {
    for (const k of ['organisation', 'title', 'url', 'reason', 'checked', 'access'] as const)
      if (blank(s[k])) out.push(`${s.id}: missing ${k}`);
    if (!/^https?:\/\//.test(s.url)) out.push(`${s.id}: no address`);
    if (!['ACCEPTED', 'REJECTED', 'NOT ACCESSIBLE'].includes(s.verdict))
      out.push(`${s.id}: invalid verdict`);
    if (s.quantitative !== (s.verdict === 'ACCEPTED')) out.push(`${s.id}: verdict disagrees`);
    if (s.verdict !== 'ACCEPTED') continue;
    for (const k of ['date', 'crs', 'datum', 'licence'] as const)
      if (blank(s[k])) out.push(`${s.id}: accepted without ${k}`);
    if (!s.independentOfOsm.startsWith('YES')) out.push(`${s.id}: not independent of the map`);
    if (!s.reference || !context.references.has(s.reference))
      out.push(`${s.id}: no reference record`);
  }

  // Comparison.
  const used = sources.sources.find((s) => s.reference === comparison.independentReference);
  if (used?.verdict !== 'ACCEPTED') out.push('compared with a source that was not accepted');
  if (used && (used.crs !== comparison.crs || used.datum !== comparison.datum))
    out.push('coordinate systems of source and comparison differ');
  if (context.references.get(comparison.independentReference)?.derivedFrom.length)
    out.push('the comparison source is derived from another record');
  if (!(comparison.uncertainty.indicativeMetres > 0) || blank(comparison.uncertainty.basis))
    out.push('comparison: missing uncertainty');
  for (const c of comparison.comparisons) {
    if (!context.roads.has(c.road)) out.push(`${c.id}: unknown road ${c.road}`);
    if (!c.referenceLines.length) out.push(`${c.id}: no matched line`);
    const o = c.offset;
    const finite = [...Object.values(o), ...c.samples.map((s) => s[0])].every(Number.isFinite);
    if (!finite || !(o.median <= o.p95 && o.p95 <= o.max && o.mean <= o.rmse && o.rmse <= o.max))
      out.push(`${c.id}: impossible offsets`);
    const seen = c.samples.map((s) => s[1]).filter((v) => v !== null);
    if (c.samples.length !== c.stations || seen.length !== c.matched)
      out.push(`${c.id}: counts do not match the samples`);
    if (c.samples.some((s, i) => i > 0 && s[0] <= c.samples[i - 1][0]))
      out.push(`${c.id}: samples are out of order`);
    if (seen.some((v) => Math.abs(v) > o.max + 0.011)) out.push(`${c.id}: sample beyond maximum`);
  }

  // Positions.
  const byRoad = new Map(comparison.comparisons.map((c) => [c.road, c]));
  for (const road of context.roads.keys())
    if (positions.roads.filter((p) => p.road === road).length !== 1)
      out.push(`${road}: needs exactly one position record`);
  for (const p of positions.roads) {
    level(p.id, p.classification);
    if (blank(p.reason)) out.push(`${p.id}: no reason`);
    const c = byRoad.get(p.road);
    const allowed = classify(c, comparison.uncertainty.publishedAccuracyMetres).level;
    if (LEVELS.indexOf(p.classification) < LEVELS.indexOf(allowed))
      out.push(`${p.id}: ${p.classification} is not supported, the evidence gives ${allowed}`);
    if (c && !(Number(p.uncertaintyMetres) > 0)) out.push(`${p.id}: missing uncertainty`);
  }

  // Lanes.
  const seen = new Map(lanes.observations.map((o) => [o.id, o]));
  const recent = (o: LaneObservation) =>
    !!o.published && months(lanes.checked) - months(o.published) <= MAX_AGE_MONTHS;
  for (const o of lanes.observations) {
    level(o.id, o.confidence);
    if (!context.roads.has(o.road)) out.push(`${o.id}: unknown road ${o.road}`);
    const ref = context.references.get(o.reference);
    if (ref?.type !== 'video') out.push(`${o.id}: not from a video record`);
    if (blank(o.published)) out.push(`${o.id}: no video date`);
    else if (ref && ref.published !== o.published) out.push(`${o.id}: wrong video date`);
    if (!Number.isInteger(o.at) || o.at <= 0 || !o.url.includes(`t=${o.at}s`))
      out.push(`${o.id}: no timestamp`);
    if (blank(o.text)) out.push(`${o.id}: no notes`);
    if (o.throughLanes === null && o.confidence !== 'UNKNOWN')
      out.push(`${o.id}: no count, so it must be UNKNOWN`);
    if (o.throughLanes !== null && blank(o.basis)) out.push(`${o.id}: count without a basis`);
    if (o.extraLanes && blank(o.extraKind)) out.push(`${o.id}: extra lanes not explained`);
    if (o.confidence === 'VERIFIED') out.push(`${o.id}: one look at a video is not VERIFIED`);
  }
  for (const r of lanes.roads) {
    level(r.road, r.confidence);
    for (const s of r.sections) {
      const where = `${r.road}, ${s.name}`;
      level(where, s.confidence);
      const list = s.observations.map((id) => seen.get(id)).filter((o) => o !== undefined);
      if (list.length !== s.observations.length || !list.length)
        out.push(`${where}: unknown or missing observation`);
      const counts = new Set(
        list.filter((o) => o.confidence === 'HIGH CONFIDENCE').map((o) => o.throughLanes),
      );
      if (counts.size > 1) out.push(`${where}: conflicting lane counts ${[...counts].join(', ')}`);
      if (s.throughLanes !== null && !counts.has(s.throughLanes))
        out.push(`${where}: ${s.throughLanes} lanes, but no clear observation says so`);
      if (s.throughLanes === null && s.confidence !== 'UNKNOWN')
        out.push(`${where}: no count, so it must be UNKNOWN`);
      if (s.confidence !== 'UNKNOWN' && !list.some(recent))
        out.push(`${where}: no video of the last ${MAX_AGE_MONTHS} months`);
      if (s.confidence === 'VERIFIED') out.push(`${where}: lane counts are not VERIFIED yet`);
    }
    const weakest = Math.max(...r.sections.map((s) => LEVELS.indexOf(s.confidence)));
    if (LEVELS.indexOf(r.confidence) < weakest)
      out.push(`${r.road}: more certain than its weakest section`);
  }

  // The owner's decisions and the rules that protect them.
  // Later decisions may be added after the four of 2026-12-29 that this protects.
  if (fingerprint(context.decisions.slice(0, 4)) !== APPROVED.decisions)
    out.push('the four owner decisions were changed');
  if (fingerprint(context.boundary.geometry) !== APPROVED.boundary)
    out.push('the approved boundary was moved');
  if (
    JSON.stringify(context.boundary.review) !== '{"by":"Rann Teva","date":"2026-12-29"}' ||
    context.boundary.precision !== 'approximate'
  )
    out.push('the boundary approval or its approximate status was changed');
  if (fingerprint(turnList(context.turns)) !== APPROVED.turns)
    out.push('a movement status was changed');
  for (const f of context.readiness) {
    const role = context.roads.get(f.feature);
    const main = role === 'expressway' || role === 'ramp';
    if (f.firstVersion !== 'drivable') continue;
    if (!main) out.push(`${f.feature}: an ordinary street is marked drivable`);
    else if (f.status === 'BLOCKED') out.push(`${f.feature}: an unconfirmed road is drivable`);
  }
  return out;
}
