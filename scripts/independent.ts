import type { Inputs, LaneSegment } from './reconciliation';
import { TARGETS } from './vertical';

/**
 * Work package 10.4: the current records of the 12 roads. They use the map, the videos and the
 * owner's decisions. Nothing here may read a record of the excluded expressway layer.
 */
export type Current = Pick<
  Inputs,
  'relationships' | 'rails' | 'lanes' | 'turns' | 'drivable' | 'pictures' | 'secondReader'
>;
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
const OSM = 'REF-BKK-DDM-0003';
const DRT = 'REF-BKK-DDM-0035';
const short = (id: string) => id.slice(-4);
const uniq = <T>(list: T[]) => [...new Set(list)];
const street = (id: string) => /00(2[3-9]|[345]\d|6[0-2]|69|70)$/.test(id);

const RAIL_RULES = [
  { rule: 'Top of rail to the lowest part of a structure above, no overhead wires', metres: 6, reference: DRT }, // prettier-ignore
  { rule: 'The same, with overhead wires', metres: 7.25, reference: DRT },
];

/** Where railways cross the roads: order only, from the map and from videos. */
export function railCrossings(input: Current) {
  const unknown = (needed: string) => ({ value: null as number | null, status: 'UNKNOWN', needed });
  const none = (needed: string) => ({ value: null as number | null, status: 'NOT APPLICABLE', needed }); // prettier-ignore
  return input.rails
    .filter((r) => TARGETS.includes(r.road))
    .map((r) => {
      const kind = r.railLayer === '4' ? 'ARL' : r.railLayer === '-2' ? 'ORANGE' : 'GROUND';
      const above = kind === 'ARL';
      const [upper, lower] = above ? ['railway', 'expressway'] : ['expressway', 'railway'];
      return {
        rail: r.rail,
        line: { ARL: 'Airport Rail Link', ORANGE: 'MRT Orange Line, under construction', GROUND: /Mae Nam/.test(r.name ?? '') ? 'Mae Nam Line' : 'Eastern Line' }[kind], // prettier-ignore
        road: r.road,
        upper,
        lower,
        orderConfidence: above ? 'HIGH CONFIDENCE' : 'ESTIMATED',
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
          railwayDeckElevation: above ? unknown('Viaduct drawing of the State Railway, or a survey') : none('The track does not stand on a bridge here'), // prettier-ignore
          bottomOfRailwayStructure: above ? unknown('Viaduct drawing, or a laser distance from the road') : none('Nothing of the railway stands above the road'), // prettier-ignore
          expresswaySurface: unknown('A level from a source that the owner allows'),
          expresswayUnderside: unknown('Section drawing of the expressway deck'),
          vehicleClearance: above ? unknown('Clear height from the road to the viaduct: a height sign, a drawing or a survey') : none('Cars pass above the railway, so no clearance for cars is involved'), // prettier-ignore
          railwayClearance: above ? none('Nothing passes over the railway here') : unknown('Distance from the top of rail to the underside of the deck'), // prettier-ignore
        },
        electrical: 'Not assessed. Wires seen in a picture say nothing about distances',
      };
    });
}

export function independentRecords(input: Current) {
  const rails = railCrossings(input);
  const over = input.relationships.filter((r) => !/joins/.test(r.kind));
  const crossingsOf = (road: string) => over.filter((r) => r.upper === road || r.lower === road);
  const layered = (r: (typeof over)[number]) => r.upperLayer !== null && r.lowerLayer !== null;
  const structures = over.filter(
    (r) =>
      (TARGETS.includes(r.upper) || TARGETS.includes(r.lower)) &&
      !street(r.upper) &&
      !street(r.lower) &&
      r.kind !== 'footbridge above road',
  );
  const clearances = {
    crossings: [
      ...structures.map((r) => ({
        kind: 'expressway over expressway',
        record: r.id,
        upper: r.upper,
        lower: r.lower,
        order: layered(r) ? 'Map layers' : 'Map: upper is a bridge, lower has no layer',
        deckThickness: null as number | null,
        clearance: null as number | null,
        status: 'UNKNOWN',
      })),
      ...rails
        .filter((r) => r.upper === 'railway')
        .map((r) => ({
          kind: 'railway over expressway',
          record: r.rail,
          upper: r.line,
          lower: r.road,
          order: 'Map layers and video',
          deckThickness: null as number | null,
          clearance: null as number | null,
          status: 'UNKNOWN',
        })),
    ],
    rules: [
      { rule: 'Department of Highways, toll motorways: preferred clear height', metres: 5.25, reference: 'REF-BKK-DDM-0021' }, // prettier-ignore
      { rule: 'Department of Highways, toll motorways: smallest clear height', metres: 5, reference: 'REF-BKK-DDM-0021' }, // prettier-ignore
      ...RAIL_RULES,
    ],
    pictures: input.pictures.map((p) => p.id),
  };

  // A skipped reading is no reading: it never lifts the lane gate.
  const review = input.secondReader.status;
  const roads = TARGETS.map((road) => {
    const l = input.lanes.roads.find((x) => x.road === road)!;
    const segments = input.lanes.segments.filter((s) => s.road === road);
    const turns = input.turns.filter((t) => t.from === road || t.to === road);
    const confirmed = turns.filter((t) => t.status === 'CONFIRMED');
    const open = turns.filter((t) => t.status !== 'CONFIRMED');
    // A turn is meant to be driven when both its roads are in the first version.
    const playable = turns.filter((t) => input.drivable.has(t.from) && input.drivable.has(t.to));
    const mine = crossingsOf(road);
    const rail = rails.filter((r) => r.road === road);
    const label = (id: string) => (street(id) ? `street ${short(id)}` : short(id));
    const under = uniq([
      ...mine.filter((r) => r.lower === road).map((r) => (r.kind === 'footbridge above road' ? 'a footbridge' : label(r.upper))), // prettier-ignore
      ...rail.filter((r) => r.upper === 'railway').map((r) => r.line),
    ]);
    const above = uniq([
      ...mine.filter((r) => r.upper === road).map((r) => label(r.lower)),
      ...rail.filter((r) => r.lower === 'railway').map((r) => r.line),
    ]);
    const without = mine.filter((r) => !layered(r)).length;
    const names = (s: LaneSegment[]) => s.map((x) => `${x.from} to ${x.to} m`).join(', ');
    const missing = segments.filter((s) => s.confidence === 'UNKNOWN');
    const rough = segments.filter((s) => s.confidence === 'ESTIMATED');
    const gate = (id: GateId, result: string, why: string) => ({ gate: id, result, why });
    const second = `The independent second reading is ${review}`;
    const gates = [
      gate('G1', 'FAIL', 'The map line is the only line in use. No allowed source checks it, so its error is unknown'), // prettier-ignore
      missing.length
        ? gate('G2', 'FAIL', `Direction known. No lane count on ${names(missing)}. ${second}`)
        : gate('G2', 'CONDITIONAL PASS', `Direction known. ${rough.length ? `Lane count only estimated on ${names(rough)}` : 'Every stretch counted on recent video and looked at again by the same reader'}. ${second}`), // prettier-ignore
      playable.length > 0 && playable.every((t) => t.status === 'CONFIRMED')
        ? gate('G3', 'PASS', `${playable.length} turns between the 12 roads, all confirmed. ${open.length ? `${open.length} other turns stay closed` : 'No other turn is open'}`) // prettier-ignore
        : gate('G3', 'FAIL', 'A turn between drivable roads is not confirmed'),
      gate('G4', 'FAIL', 'No height datum and no reference level. The only published heights are excluded by the owner'), // prettier-ignore
      gate('G5', 'FAIL', 'No height profile rests on evidence. Only the estimate of package 6 is left, and it follows from assumptions'), // prettier-ignore
      gate('G6', 'CONDITIONAL PASS', `Order at ${mine.length} mapped crossings comes from the map${without ? `; at ${without} of them the lower road has no layer tag` : ' layers'}. No second source checks most of it`), // prettier-ignore
      gate('G7', 'FAIL', under.length ? `Blocked: no clear height and no deck thickness is known below ${under.join(', ')}` : 'Blocked: nothing passes above it, but the clear height it leaves for the roads below is unknown'), // prettier-ignore
      gate('G8', 'CONDITIONAL PASS', 'The map line may be used under ODbL, with credit and share-alike. No height source is in use, so none could be judged'), // prettier-ignore
      gate('G9', 'PASS', 'Records pass every structural and cross-reference check. This says nothing about the road'), // prettier-ignore
    ];
    return {
      road,
      horizontalPosition: { source: OSM, use: 'WORKING LINE', uncertaintyMetres: null, confidence: 'ESTIMATED', note: 'Not survey-accurate. Error not measured' }, // prettier-ignore
      laneLayout: { direction: l.direction, summary: l.summary, confidence: l.confidence, segments: segments.map((s) => s.id), secondReading: review }, // prettier-ignore
      movements: { confirmed: confirmed.map((t) => t.id), unconfirmed: open.map((t) => t.id) },
      verticalReference: { datum: null, referenceLevel: null, status: 'UNKNOWN' },
      verticalProfile: { value: null, status: 'UNKNOWN', estimateOnFile: 'references/elevation/BKK-DDM-ESTIMATED-PROFILE.json', estimateUse: 'Design assumption of package 6. Not to be built from' }, // prettier-ignore
      structures: { passesUnder: under, passesOver: above, railways: rail.map((r) => ({ rail: r.rail, line: r.line, order: `${r.upper} above` })) }, // prettier-ignore
      vehicleClearance: { value: null as number | null, deckThickness: null as number | null, status: 'UNKNOWN' }, // prettier-ignore
      sourceRights: { geometry: 'ODbL 1.0, CONFIRMED', heights: 'NO SOURCE IN USE', videos: 'Watched only; facts cited, nothing copied' }, // prettier-ignore
      dataValidation: 'PASS',
      gates,
      overall: gates.some((g) => g.result === 'FAIL') ? 'FAIL' : gates.some((g) => g.result !== 'PASS') ? 'CONDITIONAL PASS' : 'PASS', // prettier-ignore
      mayBeBuilt: false,
      mayBeDriven: false,
    };
  });
  const c = (n: number, topic: string, roads: string[], a: string, b: string, evidence: string, decision: string) => ({ id: `CFL-BKK-DDM-${String(n).padStart(3, '0')}`, topic, roads, sideA: a, sideB: b, evidence, decision }); // prettier-ignore
  const conflicts = [
    c(4, 'Lanes of 0006 between its fork and joint', ['LOC-BKK-DDM-0006'], 'Map tag: 5', 'Video of November 2026: 3', 'LNO-BKK-DDM-078 to 080', 'Use 3. Read again in package 10.4 with the same result. The map record is not changed'), // prettier-ignore
    c(5, 'Lanes of 0022 at its end', ['LOC-BKK-DDM-0022'], 'Packages 10.2 and 10.3: 3 before the joint', 'Read again: 2 up to the joint', 'LNO-BKK-DDM-093 to 096', 'Use 2, as the map tags. The third lane opens on the left at the joint and belongs to 0020'), // prettier-ignore
    c(10, 'Booths at the Din Daeng toll plaza', ['LOC-BKK-DDM-0001'], 'Notices of 2025: channels 1 to 10', 'Notice of February 2026: channel 10 shut until the end of 2028', 'references/verification/BKK-DDM-TOLL-PLAZA-LANES.json', 'Both hold, at different dates: 10 channels stand, 9 may be used in 2026'), // prettier-ignore
  ];
  return { rails: { rules: RAIL_RULES, crossings: rails }, clearances, integrated: { conflicts, roads } }; // prettier-ignore
}
