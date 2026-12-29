import { readFileSync, readdirSync } from 'node:fs';
import { EXCLUDED_MARK } from './exclusion';
import { GATES, independentRecords, type GateId } from './independent';
import { r2 } from './position';
import {
  CAUSES,
  DATA_ERROR,
  DATUM_UNKNOWN,
  Heights,
  MAX_GRADE,
  MIN_STEP,
  TARGETS,
  Z_UNKNOWN,
  findDiscontinuities,
  loadPublishedZ,
  profile,
  summarise,
  type Discontinuity,
  type EstimatedRoad,
  type Place,
  type PublishedZ,
} from './vertical';

/**
 * Work packages 10.3 and 10.4. The part on published heights and positions repeats the history of
 * 10.3 and is excluded from use; the current records come from independent.ts.
 */
export const RIGHTS = ['CONFIRMED', 'UNCONFIRMED', 'NOT ALLOWED'];
export const RESULTS = ['PASS', 'CONDITIONAL PASS', 'FAIL'];
export { GATES };
export const STRATEGIES = [
  'RETAIN OSM',
  'ADOPT ALTERNATIVE, SUBJECT TO RIGHTS',
  'REDRAW',
  'COMBINE',
  'UNRESOLVED',
];
const LEVELS = ['VERIFIED', 'HIGH CONFIDENCE', 'ESTIMATED', 'UNKNOWN'];
const CHECKED = '2026-12-29';
const EXAT = 'REF-BKK-DDM-0033';
const OSM = 'REF-BKK-DDM-0003';
const short = (id: string) => id.slice(-4);

export interface LaneObservation {
  id: string;
  road: string;
  reference: string;
  at: number;
  published: string;
  recorded: string | null;
  url: string;
  throughLanes: number | null;
  basis: string | null;
  text: string;
  confidence: string;
  reviewer?: string;
}
export interface LaneSegment {
  id: string;
  road: string;
  from: number;
  to: number;
  name: string;
  anchors: string;
  throughLanes: number | null;
  extraLanes: number | null;
  extraKind: string | null;
  confidence: string;
  observations: string[];
  note: string | null;
}
export interface LaneFile {
  checked: string;
  method: string;
  observations: LaneObservation[];
  segments: LaneSegment[];
  roads: {
    road: string;
    direction: string;
    directionConfidence: string;
    confidence: string;
    summary: string;
    unresolved: string | null;
    mapConflict: string | null;
  }[];
}
export interface GeometrySource {
  id: string;
  title: string;
  publisher: string;
  version: string;
  url: string;
  obtained: string;
  crs: string | null;
  geometryType: string;
  attributes: string;
  statedAccuracy: string | null;
  licence: string;
  licenceText: string;
  rights: Record<
    'commercialUse' | 'derivatives' | 'redistribution' | 'attribution' | 'inCommercialGame',
    string
  >;
  completeness: string;
  suitability: string;
  references: string[];
  verdict: string;
}
export interface DatumFile {
  datumStatus: string;
  zStatus: string;
  datumType: string | null;
  zeroLevel: string | null;
  verticalAccuracyMetres: number | null;
  howObtained: string;
  workingReading: string;
  projectDatum: string;
  independentTest: { question: string; result: string; spreadMetres: number; why: string };
  findings: { id: string; kind: string; text: string; source: string; references: string[] }[];
  bridges: {
    id: string;
    name: string;
    publishedZ: number;
    figure: number;
    figureMeans: string;
    difference: number;
  }[];
  evidenceNeeded: { what: string; closes: string }[];
}
interface Uncertainty {
  sensitivity: ({ case: string; what: string } & Record<
    'stations' | 'matched' | 'mean' | 'median' | 'p95' | 'max' | 'rmse' | 'meanEast' | 'meanNorth',
    number
  >)[];
  roads: {
    road: string;
    stations: number;
    matched: number;
    median: number;
    p95: number;
    max: number;
    meanEast: number;
    meanNorth: number;
    afterShift: { median: number; p95: number };
    unmatched: { from: number; to: number; why: string }[];
  }[];
}
interface Turn {
  id: string;
  connection: string;
  from: string;
  to: string;
  status: string;
}
export interface Inputs {
  published: PublishedZ;
  estimate: EstimatedRoad[];
  relationships: { id: string; kind: string; upper: string; lower: string; upperLayer: number | null; lowerLayer: number | null }[]; // prettier-ignore
  rails: { rail: string; name: string | null; railLayer: string | null; road: string }[];
  datum: DatumFile;
  sources: { ownerApproval: { status: string; question: string; recommendation: string; untilThen: string }; sources: GeometrySource[] }; // prettier-ignore
  lanes: LaneFile;
  secondReader: { status: string; readings: unknown[] };
  oldObservations: LaneObservation[];
  uncertainty: Uncertainty;
  positions: { road: string; classification: string; uncertaintyMetres: number | null }[];
  over5m: Map<string, { from: number; to: number; max: number }[]>;
  turns: Turn[];
  pictures: { id: string; quantity: string; value: number; low?: number; high?: number }[];
  references: Map<string, { type: string; licence: { status?: string; commercialUse: unknown } }>;
  drivable: Set<string>;
}
const readJson = <T>(root: URL, path: string) =>
  JSON.parse(readFileSync(new URL(path, root), 'utf8')) as T;

export function loadInputs(root: URL): Inputs {
  const el = 'references/elevation/BKK-DDM-';
  const vf = 'references/verification/BKK-DDM-';
  const refs = readdirSync(new URL('references/ref/', root)).map((f) =>
    readJson<{ id: string; type: string; licence: { commercialUse: unknown } }>(
      root,
      `references/ref/${f}`,
    ),
  );
  const pictures = readJson<Record<string, unknown>>(root, `${el}PICTURE-MEASUREMENTS.json`);
  return {
    published: loadPublishedZ(root),
    estimate: readJson<{ roads: EstimatedRoad[] }>(root, `${el}ESTIMATED-PROFILE.json`).roads,
    relationships: readJson<Pick<Inputs, 'relationships'>>(root, `${el}VERTICAL.json`)
      .relationships,
    rails: readJson<{ railCrossings: Inputs['rails'] }>(
      root,
      'references/buildings/BKK-DDM-BUILDING-RELATIONSHIPS.json',
    ).railCrossings,
    datum: readJson(root, `${el}VERTICAL-DATUM.json`),
    sources: readJson(root, `${vf}GEOMETRY-SOURCE-DECISIONS.json`),
    lanes: readJson(root, `${vf}LANE-SEGMENTS.json`),
    secondReader: readJson<{ review: Inputs['secondReader'] }>(
      root,
      `${vf}SECOND-READER-PACKET.json`,
    ).review,
    oldObservations: readJson<{ observations: LaneObservation[] }>(
      root,
      `${vf}LANE-OBSERVATIONS.json`,
    ).observations,
    uncertainty: readJson(root, `${vf}GEOMETRY-UNCERTAINTY.json`),
    positions: readJson<{ roads: Inputs['positions'] }>(root, `${vf}POSITION-VERIFICATION.json`)
      .roads,
    over5m: new Map(
      readJson<{ comparisons: { road: string; over5m: { from: number; to: number; max: number }[] }[] }>(root, `${vf}POSITION-COMPARISON.json`).comparisons.map((c) => [c.road, c.over5m]), // prettier-ignore
    ),
    turns: readJson<{ turns: Turn[] }>(root, 'references/audit/BKK-DDM-MOVEMENTS.json').turns,
    pictures: Object.values(pictures).find(Array.isArray) as Inputs['pictures'],
    references: new Map(refs.map((r) => [r.id, r])),
    drivable: new Set(
      readJson<{ features: { feature: string; firstVersion: string }[] }>(
        root,
        'references/audit/BKK-DDM-READINESS.json',
      )
        .features.filter((f) => f.firstVersion === 'drivable')
        .map((f) => f.feature),
    ),
  };
}

const UNKNOWN_THICKNESS = {
  value: null,
  status: 'UNKNOWN',
  needed: 'Section drawing, or a survey of the top and the underside of the upper deck',
};
const UNKNOWN_CLEARANCE = {
  value: null,
  status: 'UNKNOWN',
  needed:
    'A measured or signed clear height at this crossing. The difference between the two road surfaces is not a clearance',
};

/** Everything that can be worked out again from committed files. */
export function reconcile(input: Inputs) {
  const { published } = input;
  const discontinuities = findDiscontinuities(published);
  const heights = new Heights(published, discontinuities);
  const linesOf = new Map(published.roads.map((r) => [r.road, r.lines]));
  const surface = (p: Place) => {
    if (!p.line || p.lineAt === null) return null;
    const h = heights.adjusted(p.line, p.lineAt, linesOf.get(p.road)!);
    return {
      road: p.road,
      roadAt: p.roadAt,
      line: p.line,
      lineAt: p.lineAt,
      rawZ: r2(heights.raw(p.line, p.lineAt)),
      adjustedZ: h.z === null ? null : r2(h.z),
      method: h.method,
      source: EXAT,
    };
  };
  const estimated = (p: Place) => {
    const s = input.estimate.find((e) => e.id === p.road)?.stations;
    if (!s || p.roadAt === null) return null;
    return s.reduce((a, b) => (Math.abs(b.at - p.roadAt!) < Math.abs(a.at - p.roadAt!) ? b : a))
      .height;
  };
  const rel = new Map(input.relationships.map((r) => [r.id, r]));

  const profiles = published.roads.map((r) => ({
    road: r.road,
    target: TARGETS.includes(r.road),
    lines: r.lines,
    stations: profile(
      r,
      heights,
      input.estimate.find((e) => e.id === r.road),
    ),
  }));
  const crossings = published.crossings
    .filter((c) => c.upper.line && c.lower.line)
    .map((c) => {
      const [upper, lower] = [surface(c.upper)!, surface(c.lower)!];
      const r = rel.get(c.relationship)!;
      const difference =
        upper.adjustedZ === null || lower.adjustedZ === null
          ? null
          : r2(upper.adjustedZ - lower.adjustedZ);
      const [eu, el] = [estimated(c.upper), estimated(c.lower)];
      const agrees = difference !== null && difference > 0;
      return {
        relationship: c.relationship,
        upper,
        lower,
        mapLayers: [r.upperLayer, r.lowerLayer],
        orderAgrees: agrees,
        orderConfidence: agrees ? 'HIGH CONFIDENCE' : 'UNKNOWN',
        rawDifference: r2(upper.rawZ - lower.rawZ),
        surfaceDifference: difference,
        package6Difference: eu === null || el === null ? null : r2(eu - el),
        compatibleReferences:
          'Same layer and same unnamed zero, so the difference does not need the datum',
        differenceConfidence: difference === null ? 'UNKNOWN' : 'ESTIMATED',
        deckThickness: UNKNOWN_THICKNESS,
        clearance: UNKNOWN_CLEARANCE,
      };
    });

  // Chaturathit Road: what passes over it.
  const over = published.crossings
    .filter((c) => c.upper.line && /00(3[7-9]|4[0-5])$/.test(c.lower.road))
    .map((c) => {
      const u = surface(c.upper)!;
      return {
        relationship: c.relationship,
        road: c.lower.road,
        at: c.lower.roadAt,
        above: u.road,
        aboveZ: u.adjustedZ,
        package6Road: estimated(c.lower),
        package6Above: estimated(c.upper),
      };
    });
  const chaturathit = {
    roads: Array.from({ length: 9 }, (_, i) => `LOC-BKK-DDM-00${37 + i}`),
    atStreetLevel: { answer: 'NO', confidence: 'HIGH CONFIDENCE', references: [OSM, 'REF-BKK-DDM-0036'], basis: 'Announced in 2005 as an elevated road, about 1,600 m long over the Makkasan pond. The map tags all its parts here as viaduct, layer 1, except the short link 0039' }, // prettier-ignore
    elevated: { answer: 'YES', confidence: 'HIGH CONFIDENCE', references: [OSM, 'REF-BKK-DDM-0036'], basis: 'Two sources that do not depend on each other' }, // prettier-ignore
    crossesOver: { answer: 'Makkasan pond, Ratchaprarop Road and Asok-Din Daeng Road', confidence: 'HIGH CONFIDENCE', references: ['REF-BKK-DDM-0036'], basis: 'Named in the announcement of 2005. The two road crossings lie at or beyond the edge of the area' }, // prettier-ignore
    passesBeneath: { answer: `Expressway roads and ramps ${[...new Set(over.map((o) => short(o.above)))].sort().join(', ')}`, confidence: 'HIGH CONFIDENCE', references: [OSM, EXAT, 'REF-BKK-DDM-0036'], basis: 'Map layers put every one of them above it, and the announcement says that it continues under the expressway' }, // prettier-ignore
    connectedRamps: { answer: '0037 and 0038 are mapped as link ramps of this road, 0039 as a short link', confidence: 'ESTIMATED', references: [OSM], basis: 'Map only. No street junction was ever checked' }, // prettier-ignore
    heightAboveGround: { value: null, status: 'UNKNOWN', confidence: 'UNKNOWN' },
    clearanceBelowExpressway: { value: null, status: 'UNKNOWN', confidence: 'UNKNOWN' },
    package6Estimate: 'About 4 m, range 0 to 7 m. Kept as an estimate that no source supports',
    lowestAbove: over.reduce((a, b) => ((b.aboveZ ?? Infinity) < (a.aboveZ ?? Infinity) ? b : a)),
    crossings: over,
    missing: [
      'The level of its deck at any one place. The announcement gives lengths and lanes only, and the road is not in the published expressway layer',
      'The depth of the expressway deck above it, which decides how high it can be',
      'A dated picture with an object of known size beside a pier or below the deck',
      'Drawings of Chaturathit sections B to D, probably held by the Bangkok Metropolitan Administration',
    ],
  };

  const reconciledRoads = profiles
    .filter((p) => p.target)
    .map((p) => {
      const s = summarise(p.stations);
      const mine = discontinuities.filter((d) => d.roads.includes(p.road));
      const conflict = s.estimateMinusAdjusted!;
      const complete = s.gaps.length === 0;
      return {
        road: p.road,
        reference: EXAT,
        method:
          'Published Z read every 10 m along the map line at the nearest point of the matched published line. Adjusted: end points that carry the height of a crossing road are left out, and the road is joined in a straight line between its own points on both sides',
        datumStatus: input.datum.datumStatus,
        zStatus: input.datum.zStatus,
        ...s,
        discontinuities: mine.map((d) => d.id),
        dataErrors: mine.filter((d) => d.cause === DATA_ERROR).length,
        unknownCauses: mine.filter((d) => d.cause === 'UNKNOWN').length,
        uncertainty: {
          absoluteMetres: null,
          why: 'No accuracy is published, the zero level is unknown, and the bridge test shows no agreement better than about 5 m',
        },
        conflictWithPackage6: `The estimate lies ${Math.abs(conflict.mean)} m ${conflict.mean < 0 ? 'below' : 'above'} the published heights on average (${conflict.lowest} to ${conflict.highest} m). ${s.insideEstimatedRange} of ${s.compared} points fall inside its own range`,
        confidence: 'ESTIMATED',
        quantity: 'roadSurface, above an unnamed zero',
        blockers: [
          'Zero level and meaning of Z unknown',
          'Rights to the source unconfirmed, and the owner has not approved it',
          ...(complete ? [] : [`No published height on ${s.gaps.map(([a, b]) => `${a} to ${b} m`).join(', ')}`]), // prettier-ignore
        ],
      };
    });

  // Positions.
  const position = new Map(input.positions.map((p) => [p.road, p]));
  const spread = new Map(input.uncertainty.roads.map((u) => [u.road, u]));
  const positions = TARGETS.map((road) => {
    const p = position.get(road)!;
    const u = spread.get(road)!;
    const wide = input.over5m.get(road) ?? [];
    const high = p.classification === 'HIGH CONFIDENCE';
    const shift = r2(Math.hypot(u.meanEast, u.meanNorth));
    const open = [
      ...u.unmatched
        .filter((m) => m.to - m.from >= 20)
        .map((m) => ({ from: m.from, to: m.to, why: `No comparison: ${m.why}` })),
      ...wide.map((w) => ({ from: w.from, to: w.to, why: `The two lines lie up to ${w.max} m apart` })), // prettier-ignore
    ].sort((a, b) => a.from - b.from);
    const joined: typeof open = [];
    for (const o of open) {
      const last = joined.at(-1);
      if (last && last.why === o.why && o.from - last.to <= 10) last.to = o.to;
      else joined.push({ ...o });
    }
    const turns = input.turns.filter((t) => t.from === road || t.to === road);
    return {
      road,
      classification: p.classification,
      absolute: 'UNKNOWN',
      relative: { source: EXAT, median: u.median, p95: u.p95, max: u.max, matched: u.matched, stations: u.stations }, // prettier-ignore
      uncertaintyMetres: p.uncertaintyMetres,
      uncertaintyMeans:
        'Likely largest distance between the map line and the true road centre on the compared part, if the published lines are as good as their map scale suggests. Not a survey result',
      systematicOffset: { east: u.meanEast, north: u.meanNorth, metres: shift, p95AfterShift: u.afterShift.p95 }, // prettier-ignore
      strategy: high ? 'RETAIN OSM' : 'UNRESOLVED',
      strategyReason: high
        ? 'Usable rights and connections. The published line lies close to it everywhere it could be compared'
        : `The map line stays as the working line, but no line can be defended on: ${joined.map((o) => `${o.from} to ${o.to} m`).join(', ')}`,
      alternative: `${EXAT} once the owner approves it and its rights are confirmed`,
      unresolved: joined,
      legal: 'ODbL: usable with credit and share-alike for the road database',
      furtherEvidence: 'A source of known accuracy',
      mayProceed: false,
      direction: 'HIGH CONFIDENCE',
      forksAndJoints: turns.filter((t) => t.status === 'CONFIRMED').map((t) => t.connection).filter((c, i, l) => l.indexOf(c) === i), // prettier-ignore
      evidenceDates: { map: '2026-12-29', published: '2022-12' },
    };
  });

  // Current records: no published height or line takes part.
  const current = independentRecords(input);
  const count = (list: Discontinuity[], cause: string) =>
    list.filter((d) => d.cause === cause).length;
  const used = discontinuities.filter((d) => d.roads.length);
  return {
    discontinuities: {
      rule: `Two neighbouring points of one line count as a discontinuity when they differ by at least ${MIN_STEP} m and by more than ${MAX_GRADE * 100} % of their distance`,
      basis:
        '98 % of all pieces are flatter than 7.6 %. A limit of 10 % finds the same steps, and asking for 1 m instead of 0.5 m drops only the two small ones inside line F155',
      counts: {
        all: discontinuities.length,
        dataErrors: count(discontinuities, DATA_ERROR),
        unknown: count(discontinuities, 'UNKNOWN'),
        onUsedLines: used.length,
        onTargetRoads: discontinuities.filter((d) => d.roads.some((r) => TARGETS.includes(r)))
          .length,
      },
      records: discontinuities,
    },
    profiles,
    vertical: { roads: reconciledRoads, crossings, chaturathit },
    positions,
    ...current,
  };
}
export type Reconciled = ReturnType<typeof reconcile>;

/** Returns every problem found; an empty list means the records keep the rules. */
export function reconciliationProblems(input: Inputs, result: Reconciled): string[] {
  const out: string[] = [];
  const refs = input.references;
  const need = (where: string, ids: string[]) => {
    for (const id of ids) if (!refs.has(id)) out.push(`${where}: unknown reference ${id}`);
  };

  // Datum: a status may only change together with evidence.
  const d = input.datum;
  if (d.datumStatus === DATUM_UNKNOWN ? d.datumType !== null || d.zeroLevel !== null : !d.zeroLevel)
    out.push('datum: status and values disagree');
  if (d.zStatus !== Z_UNKNOWN && d.howObtained === 'UNKNOWN')
    out.push('datum: a meaning of Z needs a source');
  for (const f of d.findings) {
    if (!['FACT', 'INTERPRETATION', 'UNKNOWN'].includes(f.kind)) out.push(`${f.id}: invalid kind`);
    if (!f.source || !f.references.length) out.push(`${f.id}: no source`);
    need(f.id, f.references);
  }
  for (const b of d.bridges)
    if (Math.abs(b.publishedZ - b.figure - b.difference) > 0.011) out.push(`${b.id}: wrong sum`);

  // Published heights are never changed.
  if (!/^[0-9a-f]{64}$/.test(input.published.sourceSha256)) out.push('published Z: no checksum');
  const lines = new Map(input.published.lines.map((l) => [l.line, l]));
  for (const x of result.discontinuities.records) {
    const v = lines.get(x.line)?.vertices;
    if (v?.[x.vertex]?.[1] !== x.from.z || v?.[x.vertex + 1]?.[1] !== x.to.z)
      out.push(`${x.id}: published values were changed`);
    if (!CAUSES.includes(x.cause)) out.push(`${x.id}: invalid cause`);
    if (!x.basis || !x.action) out.push(`${x.id}: no reason or action`);
    if (x.cause === 'UNKNOWN' && !x.action.startsWith('None')) out.push(`${x.id}: adjusted without a known cause`); // prettier-ignore
  }
  for (const p of result.profiles)
    for (const s of p.stations) {
      if (s.method === 'published' && s.raw !== s.adjusted)
        out.push(`${p.road} at ${s.at} m: changed without a method`);
      if (s.raw === null && s.adjusted !== null)
        out.push(`${p.road} at ${s.at} m: invented height`);
    }

  // A clearance is never the distance between two road surfaces.
  for (const c of [...result.vertical.crossings, ...result.clearances.crossings]) {
    const value = 'record' in c ? c.clearance : c.clearance.value;
    const where = 'record' in c ? c.record : c.relationship;
    if (value !== null) out.push(`${where}: clearance without a measurement`);
  }
  for (const r of result.rails.crossings)
    for (const [k, q] of Object.entries(r.quantities)) {
      if (!q.needed) out.push(`${r.rail} over ${r.road}: ${k} names no missing evidence`);
      if (q.value !== null) out.push(`${r.rail} over ${r.road}: ${k} without a source`);
    }
  const { heightAboveGround: h, missing } = result.vertical.chaturathit;
  if (h.value !== null || !missing.length) out.push('Chaturathit Road: height without a source');

  // Sources and rights.
  const ids = new Set<string>();
  for (const s of input.sources.sources) {
    if (ids.has(s.id)) out.push(`${s.id}: duplicate id`);
    ids.add(s.id);
    need(s.id, s.references);
    for (const k of ['publisher', 'version', 'url', 'licence', 'licenceText', 'verdict'] as const)
      if (!s[k]) out.push(`${s.id}: missing ${k}`);
    for (const k of ['commercialUse', 'derivatives', 'redistribution', 'inCommercialGame'] as const)
      if (!RIGHTS.some((r) => s.rights[k].startsWith(r))) out.push(`${s.id}: ${k} has no status`);
    const sure = Object.values(s.rights).some((r) => r.startsWith('CONFIRMED'));
    if (sure && !/^https?:/.test(s.licenceText)) out.push(`${s.id}: rights claimed without a licence text`); // prettier-ignore
    for (const id of s.references) {
      const known = refs.get(id);
      if (!sure && known?.licence.commercialUse)
        out.push(`${id}: the record claims rights that ${s.id} calls unconfirmed`);
    }
  }
  if (!input.sources.ownerApproval.status.includes('NOT GIVEN'))
    out.push('an approval of the owner needs a decision record');

  // Lanes.
  const seen = new Map([...input.oldObservations, ...input.lanes.observations].map((o) => [o.id, o])); // prettier-ignore
  if (seen.size !== input.oldObservations.length + input.lanes.observations.length)
    out.push('lanes: an observation id is used twice');
  for (const o of input.lanes.observations) {
    if (refs.get(o.reference)?.type !== 'video') out.push(`${o.id}: not from a video record`);
    if (!o.url.includes(`t=${o.at}s`)) out.push(`${o.id}: no timestamp`);
    if (!o.published || !o.reviewer || !o.text) out.push(`${o.id}: no date, reviewer or notes`);
    if (o.throughLanes === null && o.confidence !== 'UNKNOWN')
      out.push(`${o.id}: no count, so it must be UNKNOWN`);
  }
  const months = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7));
  for (const road of TARGETS) {
    const list = input.lanes.segments.filter((s) => s.road === road);
    const inside = input.published.roads.find((r) => r.road === road)!.stations;
    if (!list.length) {
      out.push(`${road}: no lane segment`);
      continue;
    }
    if (list[0].from > inside[0][0] || list.at(-1)!.to < inside.at(-1)![0])
      out.push(`${road}: lane segments do not cover the road`);
    list.forEach((s, i) => {
      if (s.to <= s.from || (i > 0 && s.from !== list[i - 1].to))
        out.push(`${s.id}: gap or overlap between lane segments`);
      const own = s.observations.map((id) => seen.get(id)).filter((o) => o !== undefined);
      if (own.length !== s.observations.length || !own.length)
        out.push(`${s.id}: unknown or missing observation`);
      if (own.some((o) => o.road !== road)) out.push(`${s.id}: observation of another road`);
      if (!LEVELS.includes(s.confidence) || s.confidence === 'VERIFIED') out.push(`${s.id}: invalid confidence`); // prettier-ignore
      if ((s.throughLanes === null) !== (s.confidence === 'UNKNOWN'))
        out.push(`${s.id}: a missing count must be UNKNOWN, and only that`);
      const clear = own.filter((o) => o.confidence === 'HIGH CONFIDENCE');
      if (s.confidence === 'HIGH CONFIDENCE') {
        if (!clear.some((o) => o.throughLanes === s.throughLanes))
          out.push(`${s.id}: no clear observation supports ${s.throughLanes} lanes`);
        if (clear.some((o) => o.throughLanes !== s.throughLanes))
          out.push(`${s.id}: conflicting lane counts`);
        if (!clear.some((o) => months(CHECKED) - months(o.published) <= 24))
          out.push(`${s.id}: no video of the last 24 months`);
      }
    });
    const r = input.lanes.roads.find((x) => x.road === road);
    const weakest = Math.max(...list.map((s) => LEVELS.indexOf(s.confidence)));
    if (!r || LEVELS.indexOf(r.confidence) !== weakest)
      out.push(`${road}: lane level differs from its weakest segment`);
  }

  // The second reading is done by another person, or it is not done.
  const { status, readings } = input.secondReader;
  if (!['PENDING', 'SKIPPED BY OWNER'].includes(status) || readings.length)
    out.push('second reading: only a separate person may complete it, with a decision record');

  // Positions and gates.
  for (const p of result.positions) {
    if (p.classification === 'VERIFIED') out.push(`${p.road}: agreement does not make a position VERIFIED`); // prettier-ignore
    if (!STRATEGIES.includes(p.strategy)) out.push(`${p.road}: invalid strategy`);
    if (!(Number(p.uncertaintyMetres) > 0)) out.push(`${p.road}: no uncertainty`);
    if (p.strategy !== 'UNRESOLVED' && p.classification !== 'HIGH CONFIDENCE')
      out.push(`${p.road}: a line was chosen that the evidence does not support`);
  }
  for (const r of result.integrated.roads) {
    if (r.gates.map((g) => g.gate).join() !== Object.keys(GATES).join())
      out.push(`${r.road}: gates G1 to G9 are not all listed`);
    for (const g of r.gates) {
      if (!RESULTS.includes(g.result) || !g.why)
        out.push(`${r.road} ${g.gate}: no result or reason`);
    }
    const result_ = (id: GateId) => r.gates.find((g) => g.gate === id)!.result;
    if (d.datumStatus === DATUM_UNKNOWN && result_('G4') === 'PASS')
      out.push(`${r.road}: G4 cannot pass while the datum is unknown`);
    if (r.vehicleClearance.value === null && result_('G7') !== 'FAIL')
      out.push(`${r.road}: G7 cannot pass without a clearance`);
    if (r.verticalProfile.value === null && result_('G5') !== 'FAIL')
      out.push(`${r.road}: G5 cannot pass without a profile`);
    if (r.horizontalPosition.uncertaintyMetres === null && result_('G1') !== 'FAIL')
      out.push(`${r.road}: G1 cannot pass with an unknown error`);
    if (input.secondReader.status !== 'COMPLETED' && result_('G2') === 'PASS')
      out.push(`${r.road}: G2 cannot pass without a second reading`);
    if (r.mayBeBuilt || r.mayBeDriven) out.push(`${r.road}: opened by a research package`);
    if (r.gates.some((g) => g.result === 'FAIL') && r.overall !== 'FAIL')
      out.push(`${r.road}: overall result hides a failed gate`);
    if (!input.drivable.has(r.road))
      out.push(`${r.road}: not among the roads of the first version`);
  }
  return out;
}

const list = (key: string, items: unknown[]) =>
  `  "${key}": [\n${items.map((i) => `    ${JSON.stringify(i)}`).join(',\n')}\n  ]`;
/** One record per line, so that a change shows as a change of one record. */
const file = (head: object, lists: Record<string, unknown[]>) =>
  `{\n${[
    ...Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`),
    ...Object.entries(lists).map(([k, v]) => list(k, v)),
  ].join(',\n')}\n}\n`;

/** The generated data files, by path from the project root. */
export function renderData(input: Inputs, r: Reconciled): Map<string, string> {
  const now = (title: string) => ({
    title,
    schema: 1,
    checked: CHECKED,
    generatedBy: 'npm run reconciliation:build',
  });
  const head = (title: string) => ({
    title,
    projectUse: EXCLUDED_MARK,
    schema: 1,
    checked: CHECKED,
    generatedBy: 'npm run reconciliation:build',
    source: EXAT,
    sourceSha256: input.published.sourceSha256,
    datumStatus: input.datum.datumStatus,
    zStatus: input.datum.zStatus,
  });
  const { records, ...rest } = r.discontinuities;
  const el = 'references/elevation/BKK-DDM-';
  const short_ = r.profiles.map((p) => ({
    ...p,
    stations: p.stations.map((s) => [s.at, s.line, s.lineAt, s.raw, s.adjusted, s.method, s.estimate, s.low, s.high]), // prettier-ignore
  }));
  return new Map([
    [`${el}Z-DISCONTINUITIES.json`, file({ ...head('Steps in the published heights'), ...rest }, { discontinuities: records })], // prettier-ignore
    [`${el}RECONCILED-PROFILES.json`, file({ ...head('Height profiles: published, adjusted, and the estimate of package 6 beside them'), columns: ['metres along the road', 'published line', 'metres along that line', 'raw Z', 'adjusted Z', 'method', 'package 6 estimate above the street', 'its low', 'its high'], warning: 'Raw and adjusted Z are road surface levels above an unnamed zero. The estimate is a height above a street taken as flat. They stand side by side for comparison and must not be mixed' }, { roads: short_ })], // prettier-ignore
    [`${el}VERTICAL-RECONCILIATION.json`, file({ ...head('Vertical records of the 12 roads and their crossings'), chaturathitRoad: r.vertical.chaturathit }, { roads: r.vertical.roads, crossings: r.vertical.crossings })], // prettier-ignore
    [`${el}RAIL-CROSSINGS.json`, file({ ...now('Where railways cross the 12 roads'), rules: r.rails.rules, warning: 'A rule for new structures is not a measurement of an old one' }, { crossings: r.rails.crossings })], // prettier-ignore
    [`${el}CLEARANCES.json`, file({ ...now('Clearances: what is known, crossing by crossing'), warning: 'No clear height and no deck thickness is known at any of these places. Neither may be worked out from the levels of two road surfaces', rules: r.clearances.rules, pictureEstimates: r.clearances.pictures }, { crossings: r.clearances.crossings })], // prettier-ignore
    ['references/verification/BKK-DDM-POSITION-RECONCILIATION.json', file({ title: 'Position and choice of line for the 12 roads', projectUse: EXCLUDED_MARK, schema: 1, checked: CHECKED, generatedBy: 'npm run reconciliation:build', mapReference: OSM, independentReference: EXAT, note: 'HIGH CONFIDENCE means that two makers agree within 5 m on nearly all of the road. It is not survey accuracy. Absolute accuracy is UNKNOWN for every road' }, { roads: r.positions })], // prettier-ignore
    ['references/audit/BKK-DDM-INTEGRATED-ROADS.json', file({ ...now('The 12 roads of the Makkasan slice: one record each'), replaces: 'The version of package 10.3 (commit 0d55148), which used an excluded source', excludedSources: 'references/audit/BKK-DDM-EXCLUDED-SOURCES.json', gates: GATES, vehicleUse: 'None may be built or driven yet' }, { conflicts: r.integrated.conflicts, roads: r.integrated.roads })], // prettier-ignore
  ]);
}
