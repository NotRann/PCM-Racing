import { readFileSync, readdirSync } from 'node:fs';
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

/** Work package 10.3: joins heights, positions, lanes and rights into one record for each road. */
export const RIGHTS = ['CONFIRMED', 'UNCONFIRMED', 'NOT ALLOWED'];
export const RESULTS = ['PASS', 'CONDITIONAL PASS', 'FAIL'];
export const GATES = {
  G1: 'Horizontal geometry',
  G2: 'Direction and lane layout',
  G3: 'Road connections',
  G4: 'Vertical reference',
  G5: 'Vertical profile',
  G6: 'Structure relationships',
  G7: 'Vehicle clearance',
  G8: 'Source rights',
  G9: 'Data validation',
} as const;
export type GateId = keyof typeof GATES;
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
const DRT = 'REF-BKK-DDM-0035';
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
  relationships: { id: string; upper: string; lower: string; upperLayer: number | null; lowerLayer: number | null }[]; // prettier-ignore
  rails: { rail: string; name: string | null; railLayer: string | null; road: string }[];
  datum: DatumFile;
  sources: { ownerApproval: { status: string; question: string; recommendation: string; untilThen: string }; sources: GeometrySource[] }; // prettier-ignore
  lanes: LaneFile;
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

  // Railways.
  const unknown = (needed: string) => ({ value: null, status: 'UNKNOWN', needed });
  const rails = published.rails
    .map((r, i) => ({ r, info: input.rails[i] }))
    .filter(({ r }) => TARGETS.includes(r.road))
    .map(({ r, info }) => {
      const kind = info.railLayer === '4' ? 'ARL' : info.railLayer === '-2' ? 'ORANGE' : 'GROUND';
      const s = surface(r);
      const above = kind === 'ARL';
      const [upper, lower] = above ? ['railway', 'expressway'] : ['expressway', 'railway'];
      return {
        rail: r.rail,
        line: { ARL: 'Airport Rail Link', ORANGE: 'MRT Orange Line, under construction', GROUND: /Mae Nam/.test(info.name ?? '') ? 'Mae Nam Line' : 'Eastern Line' }[kind], // prettier-ignore
        road: r.road,
        roadAt: r.roadAt,
        upper,
        lower,
        orderConfidence: kind === 'ARL' ? 'HIGH CONFIDENCE' : 'ESTIMATED',
        orderBasis: {
          ARL: 'Map layer 4 above layer 2; videos of 2025 and 2026 pass under a viaduct with overhead-wire masts here',
          ORANGE: 'Map layer -2, a tunnel under construction. Nothing seen',
          GROUND:
            'The map gives the track no layer and the road layer 2 on a viaduct. The ministry lists level crossings of the Eastern Line on both sides of the expressway, so the tracks here run at ground level nearby',
        }[kind],
        references: { ARL: [OSM, 'REF-BKK-DDM-0031', 'REF-BKK-DDM-0032'], ORANGE: [OSM], GROUND: [OSM, 'REF-BKK-DDM-0039'] }[kind], // prettier-ignore
        quantities: {
          trackElevation: unknown('Railway drawing or survey'),
          topOfRail: unknown('Railway drawing or survey'),
          railwayDeckElevation: above
            ? unknown('Viaduct drawing of the State Railway, or a survey')
            : { value: null, status: 'NOT APPLICABLE', needed: 'The track does not stand on a bridge here' }, // prettier-ignore
          bottomOfRailwayStructure: above
            ? unknown('Viaduct drawing, or a laser distance from the road')
            : { value: null, status: 'NOT APPLICABLE', needed: 'Nothing of the railway stands above the road' }, // prettier-ignore
          expresswaySurface: s
            ? {
                value: s.adjustedZ,
                status: 'PUBLISHED Z, DATUM UNKNOWN',
                needed: 'Zero level of the layer',
                reference: EXAT,
              }
            : unknown('Published height'),
          expresswayUnderside: unknown('Section drawing of the expressway deck'),
          vehicleClearance: above
            ? unknown('Clear height from the road to the viaduct: a height sign, a drawing or a survey')
            : { value: null, status: 'NOT APPLICABLE', needed: 'Cars pass above the railway, so no clearance for cars is involved' }, // prettier-ignore
          railwayClearance: above
            ? { value: null, status: 'NOT APPLICABLE', needed: 'Nothing passes over the railway here' } // prettier-ignore
            : unknown('Distance from the top of rail to the underside of the deck'),
        },
        electrical: 'Not assessed. Wires seen in a picture say nothing about distances',
      };
    });
  const railRules = [
    {
      rule: 'Top of rail to the lowest part of a structure above, no overhead wires',
      metres: 6,
      reference: DRT,
    },
    { rule: 'The same, with overhead wires', metres: 7.25, reference: DRT },
  ];

  const clearances = {
    crossings: [
      ...crossings.map((c) => ({
        kind: 'expressway over expressway',
        record: c.relationship,
        upper: c.upper.road,
        lower: c.lower.road,
        surfaceDifference: c.surfaceDifference,
        deckThickness: null,
        clearance: null,
        status: 'UNKNOWN',
      })),
      ...rails
        .filter((r) => r.upper === 'railway')
        .map((r) => ({
          kind: 'railway over expressway',
          record: r.rail,
          upper: r.line,
          lower: r.road,
          surfaceDifference: null,
          deckThickness: null,
          clearance: null,
          status: 'UNKNOWN',
        })),
    ],
    rules: [
      { rule: 'Department of Highways, toll motorways: preferred clear height', metres: 5.25, reference: 'REF-BKK-DDM-0021' }, // prettier-ignore
      { rule: 'Department of Highways, toll motorways: smallest clear height', metres: 5, reference: 'REF-BKK-DDM-0021' }, // prettier-ignore
      ...railRules,
    ],
    pictures: input.pictures.map((p) => p.id),
  };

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

  // Integrated records and gates.
  const crossingsOf = (road: string) =>
    crossings.filter((c) => c.upper.road === road || c.lower.road === road);
  const integrated = TARGETS.map((road) => {
    const p = positions.find((x) => x.road === road)!;
    const v = reconciledRoads.find((x) => x.road === road)!;
    const l = input.lanes.roads.find((x) => x.road === road)!;
    const segments = input.lanes.segments.filter((s) => s.road === road);
    const turns = input.turns.filter((t) => t.from === road || t.to === road);
    const confirmed = turns.filter((t) => t.status === 'CONFIRMED');
    const open = turns.filter((t) => t.status !== 'CONFIRMED');
    // A turn is meant to be driven when both its roads are in the first version.
    const playable = turns.filter((t) => input.drivable.has(t.from) && input.drivable.has(t.to));
    const mine = crossingsOf(road);
    const rail = rails.filter((r) => r.road === road);
    const overStreets = published.crossings.filter(
      (c) => c.upper.road === road && !c.lower.line,
    ).length;
    const gate = (id: GateId, result: string, why: string) => ({ gate: id, result, why });
    const unknownLanes = segments.filter((s) => s.confidence === 'UNKNOWN');
    const roughLanes = segments.filter((s) => s.confidence === 'ESTIMATED');
    const names = (s: LaneSegment[]) => s.map((x) => `${x.from} to ${x.to} m`).join(', ');
    // The last points of a ramp may lack a height: the road it joins has one there.
    const wide = v.gaps.filter(([a, b]) => b - a >= 20);
    const hasGaps = wide.length > 0;
    const disagreements = mine.filter((c) => !c.orderAgrees);
    const under = [
      ...mine.filter((c) => c.lower.road === road).map((c) => short(c.upper.road)),
      ...rail.filter((r) => r.upper === 'railway').map((r) => r.line),
    ];
    const above = [
      ...mine.filter((c) => c.upper.road === road).map((c) => short(c.lower.road)),
      ...rail.filter((r) => r.lower === 'railway').map((r) => r.line),
      ...(overStreets
        ? [`other roads at ${overStreets} ${overStreets === 1 ? 'place' : 'places'}`]
        : []),
    ];
    const gates = [
      p.strategy === 'RETAIN OSM'
        ? gate('G1', 'CONDITIONAL PASS', `Line kept from the map, about ${p.uncertaintyMetres} m on the compared part. No source of known accuracy confirms it`) // prettier-ignore
        : gate('G1', 'FAIL', `${p.strategyReason}`),
      unknownLanes.length
        ? gate('G2', 'FAIL', `Direction known. No lane count on ${names(unknownLanes)}`)
        : roughLanes.length
          ? gate('G2', 'CONDITIONAL PASS', `Direction known. Lane count only estimated on ${names(roughLanes)}`) // prettier-ignore
          : gate('G2', 'PASS', 'Direction and every stretch supported by recent video, read once'),
      playable.every((t) => t.status === 'CONFIRMED') && playable.length > 0
        ? gate('G3', 'PASS', `${playable.length} turns between the 12 roads, all confirmed. ${open.length ? `${open.length} other turns stay closed` : 'No other turn is open'}`) // prettier-ignore
        : gate('G3', 'FAIL', 'A turn between drivable roads is not confirmed'),
      gate('G4', 'FAIL', 'The zero level and the meaning of the published heights are unknown, and the Package 6 estimate is contradicted. No other method has been defended'), // prettier-ignore
      hasGaps
        ? gate('G5', 'FAIL', `Repeatable, but there is no published height on ${wide.map(([a, b]) => `${a} to ${b} m`).join(', ')}`) // prettier-ignore
        : gate('G5', 'CONDITIONAL PASS', `Repeatable${v.gaps.length ? ', with a gap of one or two points at one end' : ' and without gaps'}; steepest part ${v.steepestAdjustedPercent} %. Conditional on G4`), // prettier-ignore
      disagreements.length
        ? gate('G6', 'FAIL', `Order disputed at ${disagreements.length} crossings`)
        : gate('G6', 'CONDITIONAL PASS', `${mine.length ? `Map and published heights agree on the order at ${mine.length} crossings` : 'It crosses no other expressway road'}. The order over streets and ground railways comes from the map alone`), // prettier-ignore
      gate('G7', 'FAIL', under.length ? `Blocked: no clear height is known below ${[...new Set(under)].join(', ')}` : 'Blocked: nothing passes above it, but the clear height it leaves for the roads below is unknown'), // prettier-ignore
      gate('G8', 'FAIL', `The line may be used under ODbL. The heights may not: rights to ${EXAT} are UNCONFIRMED`), // prettier-ignore
      gate('G9', 'PASS', 'Records pass every structural and cross-reference check'),
    ];
    return {
      road,
      geometry: { source: OSM, strategy: p.strategy, alternative: EXAT },
      positionUncertaintyMetres: p.uncertaintyMetres,
      positionConfidence: p.classification,
      direction: l.direction,
      lanes: { summary: l.summary, confidence: l.confidence, segments: segments.map((s) => s.id) },
      confirmedTurns: confirmed.map((t) => t.id),
      unconfirmedTurns: open.map((t) => t.id),
      verticalDatum: input.datum.datumStatus,
      zStatus: input.datum.zStatus,
      roadSurface: { ...v.adjusted, unit: 'm', zero: 'unnamed', confidence: 'ESTIMATED' },
      profile: 'references/elevation/BKK-DDM-RECONCILED-PROFILES.json',
      heightUncertaintyMetres: null,
      railways: rail.map((r) => ({ rail: r.rail, line: r.line, order: `${r.upper} above` })),
      structures: { passesUnder: [...new Set(under)], passesOver: [...new Set(above)] },
      clearance: 'UNKNOWN',
      rights: { geometry: 'ODbL 1.0, CONFIRMED', heights: 'UNCONFIRMED' },
      gates,
      overall: gates.some((g) => g.result === 'FAIL')
        ? 'FAIL'
        : gates.some((g) => g.result !== 'PASS')
          ? 'CONDITIONAL PASS'
          : 'PASS',
    };
  });
  const count = (list: Discontinuity[], cause: string) =>
    list.filter((d) => d.cause === cause).length;
  const used = discontinuities.filter((d) => d.roads.length);
  const conflicts = buildConflicts(reconciledRoads, positions, input);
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
    rails: { rules: railRules, crossings: rails },
    clearances,
    positions,
    integrated: { conflicts, roads: integrated },
  };
}
export type Reconciled = ReturnType<typeof reconcile>;

function buildConflicts(
  vertical: { road: string; conflictWithPackage6: string }[],
  positions: { road: string; classification: string }[],
  input: Inputs,
) {
  const low = positions.filter((p) => p.classification !== 'HIGH CONFIDENCE').map((p) => p.road);
  const c = (n: number, topic: string, roads: string[], a: string, b: string, evidence: string, decision: string) => ({ id: `CFL-BKK-DDM-${String(n).padStart(3, '0')}`, topic, roads, sideA: a, sideB: b, evidence, decision }); // prettier-ignore
  return [
    c(1, 'OSM and EXAT lines', low, 'Map line', 'Published line', 'references/verification/BKK-DDM-GEOMETRY-UNCERTAINTY.json', 'Not resolved. Neither has a known accuracy. The map stays as the working line and the stretches are named'), // prettier-ignore
    c(2, 'Height estimate and published heights', TARGETS, 'Package 6: Si Rat and the ramps at 6.5 to 16 m above the street', 'Published: the same roads at 8.2 to 20.5 m', vertical.map((v) => `${short(v.road)}: ${v.conflictWithPackage6}`).join('. '), 'Not resolved. Both are kept. The estimate must not be built from'), // prettier-ignore
    c(3, 'Largest height difference of package 10.2', ['LOC-BKK-DDM-0005'], 'Committed: 11.73 m', 'Now: the difference came from an end point that carries the height of ramp 0014', 'references/elevation/BKK-DDM-Z-DISCONTINUITIES.json', 'Corrected here. The old value stays in the old file, marked as false in the reports'), // prettier-ignore
    c(4, 'Lanes of 0006 between its fork and joint', ['LOC-BKK-DDM-0006'], 'Map tag: 5', 'Video of November 2026: 3', 'LNO-BKK-DDM-078 to 080', 'Use 3. The tag was probably left from the stretch before the fork. The map record is not changed'), // prettier-ignore
    c(5, 'Lanes of 0022', ['LOC-BKK-DDM-0022'], 'Map tag: 2 to the end', 'Video of May 2026: 3 before the joint', 'LNO-BKK-DDM-049 and 090 to 092', 'Both are right on their own stretch. The third lane starts between about 300 and 440 m'), // prettier-ignore
    c(6, 'Start of ramp 0022', ['LOC-BKK-DDM-0022'], 'Map: leaves 0006 about 90 m earlier', 'Published: later', 'No published line on the first 85 m', 'Not resolved. The point where a road splits is a drawing choice in both sources'), // prettier-ignore
    c(7, 'Chaturathit Road under the expressway', ['LOC-BKK-DDM-0001', 'LOC-BKK-DDM-0002', 'LOC-BKK-DDM-0021'], 'Package 6: this road at about 3 m, decks above it at about 10 m', 'Published: decks above it at 8.3 to 9.0 m', 'references/elevation/BKK-DDM-VERTICAL-RECONCILIATION.json', 'Not resolved. Taken together they leave about 5.4 m between the two road surfaces, before the deck is taken off. That is under any clear height for trucks once a deck is counted, so one of the two is wrong. The height of the road below stays UNKNOWN'), // prettier-ignore
    c(8, 'Turns and drawn ends', input.turns.length ? ['LOC-BKK-DDM-0018', 'LOC-BKK-DDM-0019', 'LOC-BKK-DDM-0021', 'LOC-BKK-DDM-0022'] : [], 'Confirmed turns say the roads join', 'The published lines stop 10 to 90 m short of the map joints', 'Unmatched ends in the uncertainty file', 'The turns stay confirmed. Only the drawn place of the joint is uncertain'), // prettier-ignore
    c(9, 'Licence of the published layer', ['LOC-BKK-DDM-0001'], 'Our record said that commercial use is allowed', 'Nothing published says so', 'REF-BKK-DDM-0033', 'Corrected to UNCONFIRMED for commercial use, derivatives and redistribution'), // prettier-ignore
  ];
}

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
      if (q.value !== null && k !== 'expresswaySurface')
        out.push(`${r.rail} over ${r.road}: ${k} without a source`);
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
    if (r.clearance === 'UNKNOWN' && result_('G7') !== 'FAIL')
      out.push(`${r.road}: G7 cannot pass without a clearance`);
    if (r.rights.heights === 'UNCONFIRMED' && result_('G8') === 'PASS')
      out.push(`${r.road}: G8 cannot pass with unconfirmed rights`);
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
  const head = (title: string) => ({
    title,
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
    [`${el}RAIL-CROSSINGS.json`, file({ ...head('Where railways cross the 12 roads'), rules: r.rails.rules, warning: 'A rule for new structures is not a measurement of an old one' }, { crossings: r.rails.crossings })], // prettier-ignore
    [`${el}CLEARANCES.json`, file({ ...head('Clearances: what is known, crossing by crossing'), warning: 'The difference between two road surfaces is not a clearance. No clearance is known', rules: r.clearances.rules, pictureEstimates: r.clearances.pictures }, { crossings: r.clearances.crossings })], // prettier-ignore
    ['references/verification/BKK-DDM-POSITION-RECONCILIATION.json', file({ title: 'Position and choice of line for the 12 roads', schema: 1, checked: CHECKED, generatedBy: 'npm run reconciliation:build', mapReference: OSM, independentReference: EXAT, note: 'HIGH CONFIDENCE means that two makers agree within 5 m on nearly all of the road. It is not survey accuracy. Absolute accuracy is UNKNOWN for every road' }, { roads: r.positions })], // prettier-ignore
    ['references/audit/BKK-DDM-INTEGRATED-ROADS.json', file({ title: 'The 12 roads of the Makkasan slice: one record each', schema: 1, checked: CHECKED, generatedBy: 'npm run reconciliation:build', gates: GATES, vehicleUse: 'None may be built or driven yet' }, { conflicts: r.integrated.conflicts, roads: r.integrated.roads })], // prettier-ignore
  ]);
}
