import {
  laneCenterOffset,
  type BarrierRange,
  type CrossSection,
  type Lane,
  type LaneLink,
  type NetworkPoint,
  type Provenance,
  type RoadData,
  type RoadNetwork,
  type RoadNode,
} from '../../src/roads/model';

/**
 * Engineering Test 01: an invented road layout that exercises the engine.
 *
 * It is NOT Bangkok or any other real place. Its origin is deliberately in the open water of the
 * Gulf of Thailand, about 128 km from the projection origin, so it cannot be mistaken for a real
 * road and so 32-bit rendering precision is tested far from the origin.
 *
 * Contents: a 6 km dual carriageway (ground, embankment, elevated) closed by two turnarounds, an
 * exit ramp, an arterial passing underneath, a cross street, and two at-grade junctions.
 */
const provenance: Provenance = {
  source: 'synthetic',
  reference: 'world-data/engineering-test-01/network.ts',
  verified: false,
};

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

// ---- Dual carriageway: centre alignment as east = f(north) ---------------------------------

const LENGTH = 6000;
const east = (n: number) =>
  180 * Math.sin((2 * Math.PI * n) / 3000) * smooth(n / 600) * smooth((LENGTH - n) / 600);
const elevation = (n: number) =>
  12 * smooth((n - 60) / 540) * smooth((LENGTH - 60 - n) / 540) +
  4 * smooth((n - 2600) / 350) * smooth((3400 - n) / 350);
const slope = (f: (n: number) => number, n: number) => (f(n + 0.01) - f(n - 0.01)) / 0.02;

/** Northbound is west of southbound, because traffic keeps left. */
const NORTHBOUND = -9;
const SOUTHBOUND = 9;

const at = (n: number, offset: number): NetworkPoint => {
  const k = slope(east, n);
  const h = Math.hypot(1, k);
  return [east(n) + offset / h, n - (offset * k) / h, elevation(n)];
};
const northward = (n: number): NetworkPoint => [slope(east, n), 1, slope(elevation, n)];
const reversed = ([e, n, u]: NetworkPoint): NetworkPoint => [-e, -n, -u];

const drive = (direction: Lane['direction'], width = 3.5): Lane => ({
  type: 'driving',
  width,
  direction,
});
const shoulder = (width: number, direction: Lane['direction'] = 'forward'): Lane => ({
  type: 'shoulder',
  width,
  direction,
});
const repeat = (count: number, lane: Lane) => Array.from({ length: count }, () => lane);

const MAINLINE: CrossSection = {
  lanes: [shoulder(2), ...repeat(3, drive('forward')), shoulder(0.75)],
  centerOffset: 0,
};
/** Adds an exit lane on the left; the offset keeps the other lanes where they were. */
const MAINLINE_WITH_EXIT: CrossSection = {
  lanes: [shoulder(2), ...repeat(4, drive('forward')), shoulder(0.75)],
  centerOffset: -1.75,
};
const RAMP: CrossSection = {
  lanes: [shoulder(2), drive('forward'), shoulder(0.75)],
  centerOffset: 0,
};
const ARTERIAL: CrossSection = {
  lanes: [
    shoulder(1.5),
    ...repeat(2, drive('forward', 3.25)),
    ...repeat(2, drive('backward', 3.25)),
    shoulder(1.5, 'backward'),
  ],
  centerOffset: 0,
};
const STREET: CrossSection = {
  lanes: [
    shoulder(1.5),
    drive('forward', 3.25),
    drive('backward', 3.25),
    shoulder(1.5, 'backward'),
  ],
  centerOffset: 0,
};

const BOTH_SIDES: BarrierRange[] = [
  { side: 'left', fromS: 0 },
  { side: 'right', fromS: 0 },
];
/** Length after the exit where the ramp and mainline decks still touch. */
const GORE = 95;

function carriageway(
  id: string,
  from: string,
  to: string,
  fromNorth: number,
  toNorth: number,
  options: Pick<RoadData, 'structure'> & Partial<RoadData>,
): RoadData {
  const forward = toNorth > fromNorth;
  const offset = forward ? NORTHBOUND : SOUTHBOUND;
  const count = Math.max(1, Math.round(Math.abs(toNorth - fromNorth) / 40));
  const heading = (n: number) => (forward ? northward(n) : reversed(northward(n)));
  return {
    id,
    from,
    to,
    roadClass: 'expressway',
    points: Array.from({ length: count + 1 }, (_, i) =>
      at(fromNorth + ((toNorth - fromNorth) * i) / count, offset),
    ),
    startTangent: heading(fromNorth),
    endTangent: heading(toNorth),
    section: MAINLINE,
    surface: 'concrete',
    barriers: BOTH_SIDES,
    speedLimitKph: 80,
    provenance,
    ...options,
  };
}

const EXIT_NORTH = 2500;
const JUNCTION_1: NetworkPoint = [-260, 3000, 0];
const JUNCTION_2: NetworkPoint = [250, 3000, 0];

/** The ramp's exit lane lines up with the mainline's exit lane where they part. */
function exitRamp(): RoadData {
  const lateral = NORTHBOUND + laneCenterOffset(MAINLINE_WITH_EXIT, 1) - laneCenterOffset(RAMP, 1);
  const start = at(EXIT_NORTH, lateral);
  const heading = northward(EXIT_NORTH);
  const h = Math.hypot(heading[0], heading[1]);
  const end: NetworkPoint = [JUNCTION_1[0], JUNCTION_1[1] - 14, 0];
  const handle = 190;
  const c1 = [start[0] + (heading[0] / h) * handle, start[1] + (heading[1] / h) * handle];
  const c2 = [end[0], end[1] - handle];
  const steps = 14;
  const points = Array.from({ length: steps + 1 }, (_, i): NetworkPoint => {
    const t = i / steps;
    const b = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
    const mix = (k: 0 | 1) => b[0] * start[k] + b[1] * c1[k] + b[2] * c2[k] + b[3] * end[k];
    return [mix(0), mix(1), start[2] * (1 - smooth((t - 0.16) / 0.8))];
  });
  return {
    id: 'EX-R1',
    roadClass: 'ramp',
    from: 'n-split',
    to: 'j-1',
    points,
    startTangent: heading,
    endTangent: [0, 1, 0],
    section: RAMP,
    structure: 'elevated',
    surface: 'concrete',
    barriers: [
      { side: 'left', fromS: 0, toS: 400 },
      { side: 'right', fromS: GORE, toS: 400 },
    ],
    speedLimitKph: 50,
    provenance,
  };
}

/** Teardrop turnaround joining the two carriageways. `sign` +1 at the north end, -1 at the south. */
function turnaround(id: string, from: string, to: string, baseNorth: number, sign: 1 | -1) {
  const shape: [number, number][] = [
    [-9, 0],
    [-22, 45],
    [-43, 88],
    [-46, 118],
    [-33, 146],
    [0, 160],
    [33, 146],
    [46, 118],
    [43, 88],
    [22, 45],
    [9, 0],
  ];
  const road: RoadData = {
    id,
    from,
    to,
    roadClass: 'ramp',
    points: shape.map(([e, n]): NetworkPoint => [e * sign, baseNorth + n * sign, 0]),
    startTangent: [0, sign, 0],
    endTangent: [0, -sign, 0],
    section: MAINLINE,
    structure: 'ground',
    surface: 'asphalt',
    barriers: [],
    speedLimitKph: 40,
    provenance,
  };
  return road;
}

const surfaceRoad = (
  id: string,
  from: string,
  to: string,
  start: [number, number],
  end: [number, number],
  section: CrossSection,
): RoadData => ({
  id,
  from,
  to,
  roadClass: section === ARTERIAL ? 'arterial' : 'collector',
  points: [
    [start[0], start[1], 0],
    [end[0], end[1], 0],
  ],
  section,
  structure: 'ground',
  surface: 'asphalt',
  barriers: [],
  speedLimitKph: section === ARTERIAL ? 60 : 50,
  provenance,
});

const roads: RoadData[] = [
  carriageway('EX-N1', 'n-0', 'n-1', 0, 240, { structure: 'embankment' }),
  carriageway('EX-N2', 'n-1', 'n-2', 240, 2200, { structure: 'elevated' }),
  carriageway('EX-N3', 'n-2', 'n-split', 2200, EXIT_NORTH, {
    structure: 'elevated',
    section: MAINLINE_WITH_EXIT,
  }),
  carriageway('EX-N4', 'n-split', 'n-3', EXIT_NORTH, 5760, {
    structure: 'elevated',
    barriers: [
      { side: 'left', fromS: GORE },
      { side: 'right', fromS: 0 },
    ],
  }),
  carriageway('EX-N5', 'n-3', 'n-4', 5760, LENGTH, { structure: 'embankment' }),
  turnaround('EX-T1', 'n-4', 's-0', LENGTH, 1),
  carriageway('EX-S1', 's-0', 's-1', LENGTH, 5760, { structure: 'embankment' }),
  carriageway('EX-S2', 's-1', 's-2', 5760, 240, { structure: 'elevated' }),
  carriageway('EX-S3', 's-2', 's-3', 240, 0, { structure: 'embankment' }),
  turnaround('EX-T2', 's-3', 'n-0', 0, -1),
  exitRamp(),
  surfaceRoad('AR-1', 't-w', 'j-1', [-900, 3000], [-272, 3000], ARTERIAL),
  surfaceRoad('AR-2', 'j-1', 'j-2', [-248, 3000], [238, 3000], ARTERIAL),
  surfaceRoad('AR-3', 'j-2', 't-e', [262, 3000], [900, 3000], ARTERIAL),
  surfaceRoad('ST-1', 't-s', 'j-2', [250, 2600], [250, 2986], STREET),
  surfaceRoad('ST-2', 'j-2', 't-n', [250, 3014], [250, 3400], STREET),
];

const join = (id: string, position: NetworkPoint): RoadNode => ({
  id,
  kind: 'join',
  position,
  radius: 0.01,
});
const terminus = (id: string, position: NetworkPoint): RoadNode => ({
  id,
  kind: 'terminus',
  position,
  radius: 0.01,
});

const nodes: RoadNode[] = [
  join('n-0', at(0, NORTHBOUND)),
  join('n-1', at(240, NORTHBOUND)),
  join('n-2', at(2200, NORTHBOUND)),
  { id: 'n-split', kind: 'split', position: at(EXIT_NORTH, NORTHBOUND), radius: 8 },
  join('n-3', at(5760, NORTHBOUND)),
  join('n-4', at(LENGTH, NORTHBOUND)),
  join('s-0', at(LENGTH, SOUTHBOUND)),
  join('s-1', at(5760, SOUTHBOUND)),
  join('s-2', at(240, SOUTHBOUND)),
  join('s-3', at(0, SOUTHBOUND)),
  { id: 'j-1', kind: 'junction', position: JUNCTION_1, radius: 16 },
  { id: 'j-2', kind: 'junction', position: JUNCTION_2, radius: 16 },
  terminus('t-w', [-900, 3000, 0]),
  terminus('t-e', [900, 3000, 0]),
  terminus('t-s', [250, 2600, 0]),
  terminus('t-n', [250, 3400, 0]),
];

const link = (
  node: string,
  fromRoad: string,
  toRoad: string,
  ...lanes: [number, number][]
): LaneLink[] => lanes.map(([fromLane, toLane]) => ({ node, fromRoad, fromLane, toRoad, toLane }));
const THROUGH: [number, number][] = [
  [1, 1],
  [2, 2],
  [3, 3],
];

const laneLinks: LaneLink[] = [
  ...link('n-1', 'EX-N1', 'EX-N2', ...THROUGH),
  ...link('n-2', 'EX-N2', 'EX-N3', [1, 1], [1, 2], [2, 3], [3, 4]),
  ...link('n-split', 'EX-N3', 'EX-R1', [1, 1]),
  ...link('n-split', 'EX-N3', 'EX-N4', [2, 1], [3, 2], [4, 3]),
  ...link('n-3', 'EX-N4', 'EX-N5', ...THROUGH),
  ...link('n-4', 'EX-N5', 'EX-T1', ...THROUGH),
  ...link('s-0', 'EX-T1', 'EX-S1', ...THROUGH),
  ...link('s-1', 'EX-S1', 'EX-S2', ...THROUGH),
  ...link('s-2', 'EX-S2', 'EX-S3', ...THROUGH),
  ...link('s-3', 'EX-S3', 'EX-T2', ...THROUGH),
  ...link('n-0', 'EX-T2', 'EX-N1', ...THROUGH),
  // Ramp to arterial: left turn west, right turn east.
  ...link('j-1', 'EX-R1', 'AR-1', [1, 4]),
  ...link('j-1', 'EX-R1', 'AR-2', [1, 2]),
  ...link('j-1', 'AR-1', 'AR-2', [1, 1], [2, 2]),
  ...link('j-1', 'AR-2', 'AR-1', [3, 3], [4, 4]),
  ...link('j-2', 'AR-2', 'AR-3', [1, 1], [2, 2]),
  ...link('j-2', 'AR-3', 'AR-2', [3, 3], [4, 4]),
  ...link('j-2', 'ST-1', 'ST-2', [1, 1]),
  ...link('j-2', 'ST-2', 'ST-1', [2, 2]),
  ...link('j-2', 'AR-2', 'ST-2', [1, 1]),
  ...link('j-2', 'AR-3', 'ST-1', [4, 2]),
  ...link('j-2', 'ST-1', 'AR-2', [1, 4]),
  ...link('j-2', 'ST-2', 'AR-3', [2, 1]),
];

const carriagewaySpawn = (name: string, n: number) => ({
  name,
  position: at(n, NORTHBOUND + laneCenterOffset(MAINLINE, 2)),
  heading: Math.atan(slope(east, n)),
});

export const engineeringTestNetwork: RoadNetwork = {
  id: 'engineering-test-01',
  title: 'Engineering Test 01',
  geographicStatus: 'synthetic',
  notice: 'Synthetic test roads. Not Bangkok, and not any real place.',
  attribution: [],
  origin: { east: -16384, north: -127488 },
  groundElevation: -0.12,
  nodes,
  roads,
  laneLinks,
  spawns: [
    carriagewaySpawn('Expressway', 700),
    carriagewaySpawn('Before exit', 2050),
    {
      name: 'Arterial',
      position: [-600, 3000 - laneCenterOffset(ARTERIAL, 1), 0],
      heading: Math.PI / 2,
    },
    {
      name: 'Under viaduct',
      position: [-70, 3000 - laneCenterOffset(ARTERIAL, 1), 0],
      heading: Math.PI / 2,
    },
    carriagewaySpawn('North turnaround', 5850),
  ],
};
