import type { TimedCourse } from '../../src/gameplay/timedRun';
import type { WorldParameters } from '../../src/world/data/assumptions/world-parameters';
import type { CorridorEnd, CorridorSpec, LaneSpan } from '../../src/roads/corridor';

/**
 * How the researched roads are assembled. Lane counts come from
 * references/verification/BKK-DDM-LANE-SEGMENTS.json; where a lane begins or ends exactly, and which
 * edge stays straight, are choices of the game. Road ids are those of the research records.
 */
export type RoadUse = 'drivable' | 'closed' | 'scenery';

interface Row {
  use: RoadUse;
  /** Lanes are listed by index from the right: [index, from, to, taperIn, taperOut]. */
  lanes: (joint: (ramp: string) => number, length: number, taper: number) => number[][];
  rightLanes: number;
  /** Stations that the player may reach, on the map line. */
  range?: [number, number];
  median?: string;
  leftOf?: string[];
  start?: CorridorEnd;
  end?: CorridorEnd;
  ramp?: boolean;
}

const beside = (road: string, closed = false): CorridorEnd => ({ kind: 'beside', road, closed });
const continues = (road: string): CorridorEnd => ({ kind: 'continues', road });
const plain =
  (n: number): Row['lanes'] =>
  (_, length) =>
    Array.from({ length: n }, (_x, i) => [i + 1, 0, length, 0, 0]);

export const MAIN_ROADS: Record<string, Row> = {
  '0001': {
    use: 'drivable',
    range: [6, 2945],
    rightLanes: 1.5,
    median: '0002',
    lanes: (at, end, t) => [
      ...[1, 2, 3].map((i) => [i, 0, end, 0, 0]),
      [4, 0, at('0013'), 0, t + 15],
      [4, at('0019'), end, 0, 0],
      [5, at('0019'), 2235, 0, t],
      [6, at('0019'), 2195, 0, t],
    ],
  },
  '0002': {
    use: 'drivable',
    range: [628, 2990],
    rightLanes: 1.5,
    median: '0001',
    lanes: (at, end, t) => [
      ...[1, 2, 3].map((i) => [i, 0, end, 0, 0]),
      [4, 0, at('0021'), 0, 0],
      [5, 1440, at('0021'), t - 10, 0],
      [4, at('0018'), 2350, 0, t],
      [5, at('0018'), 2262, 0, t],
    ],
  },
  '0005': {
    use: 'drivable',
    range: [348, 1890],
    rightLanes: 1.5,
    median: '0006',
    lanes: (at, end, t) => [
      ...[1, 2, 3].map((i) => [i, 0, end, 0, 0]),
      [4, 0, at('0014'), 0, 0],
      [4, at('0016'), end, t, 0],
    ],
  },
  '0006': {
    use: 'drivable',
    range: [168, 1712],
    rightLanes: 1.5,
    median: '0005',
    lanes: (at, end, t) => [
      ...[1, 2, 3].map((i) => [i, 0, end, 0, 0]),
      [4, 0, at('0022'), 0, 0],
      [5, 385, at('0022'), t - 10, 0],
      [4, at('0017'), end, 0, 0],
    ],
  },
  '0014': {
    use: 'drivable',
    ramp: true,
    rightLanes: 1,
    start: beside('0005'),
    end: continues('0020'),
    lanes: (_, end, t) => [
      [1, 0, end, 0, 0],
      [2, 20, end, t, 0],
    ],
  },
  '0015': {
    use: 'drivable',
    ramp: true,
    rightLanes: 2,
    start: continues('0021'),
    end: continues('0016'),
    lanes: (_, end, t) => [
      ...[1, 2].map((i) => [i, 0, end, 0, 0]),
      [3, 0, end, t, 0],
      [4, 30, end, t, 0],
    ],
  },
  '0016': {
    use: 'closed',
    ramp: true,
    rightLanes: 1,
    start: continues('0015'),
    end: beside('0005', true),
    lanes: (_, end, t) => [
      [1, 0, end, 0, 0],
      [2, 0, end - 30, 0, t],
    ],
  },
  '0017': {
    use: 'drivable',
    ramp: true,
    rightLanes: 1,
    start: beside('0016'),
    end: beside('0006'),
    lanes: (_, end, t) => [
      [1, 0, end, 0, 0],
      [2, 0, end - 15, 0, t],
    ],
  },
  '0018': {
    use: 'drivable',
    ramp: true,
    rightLanes: 1,
    start: continues('0020'),
    end: beside('0002'),
    lanes: plain(2),
  },
  '0019': {
    use: 'drivable',
    ramp: true,
    rightLanes: 1.5,
    start: beside('0018'),
    end: beside('0001'),
    lanes: plain(3),
  },
  '0020': {
    use: 'drivable',
    ramp: true,
    rightLanes: 2.5,
    start: continues('0014'),
    end: continues('0018'),
    lanes: (_, end, t) => [...[1, 2, 3, 4].map((i) => [i, 0, end, 0, 0]), [5, 10, end, t, 0]],
  },
  '0021': {
    use: 'drivable',
    ramp: true,
    rightLanes: 1,
    start: beside('0002'),
    end: continues('0015'),
    lanes: plain(2),
  },
  '0022': {
    use: 'drivable',
    ramp: true,
    rightLanes: 1,
    start: beside('0006'),
    end: beside('0014'),
    lanes: plain(2),
  },
  // Ramps without a confirmed connection: they can be seen, and barriers keep them shut.
  '0003': { use: 'closed', rightLanes: 1.5, lanes: plain(3) },
  '0004': { use: 'closed', rightLanes: 1.5, lanes: plain(3) },
  '0007': { use: 'closed', ramp: true, rightLanes: 0.5, start: beside('0003'), lanes: plain(1) },
  '0008': { use: 'closed', ramp: true, rightLanes: 0.5, leftOf: ['0011', '0001'], start: beside('0003'), end: beside('0011'), lanes: plain(1) }, // prettier-ignore
  '0009': { use: 'closed', ramp: true, rightLanes: 0.5, end: beside('0004'), lanes: plain(1) },
  '0011': { use: 'closed', ramp: true, rightLanes: 0.5, leftOf: ['0001'], start: beside('0001', true), end: continues('0012'), lanes: plain(1) }, // prettier-ignore
  '0012': { use: 'closed', ramp: true, rightLanes: 1, leftOf: ['0001'], start: continues('0011'), end: beside('0021', true), lanes: plain(2) }, // prettier-ignore
  '0013': { use: 'closed', ramp: true, rightLanes: 0.5, start: beside('0001', true), lanes: plain(1) }, // prettier-ignore
  '0064': { use: 'closed', ramp: true, rightLanes: 0.5, start: beside('0001', true), lanes: plain(1) }, // prettier-ignore
};

/**
 * Left out of the game: their lines and estimated heights cut into road 0002 south of the closed
 * end, and nothing better is known. The research records keep them.
 */
export const LEFT_OUT = ['0010', '0065', '0066', '0067'];

/** Lanes of the other roads where the records give none; scenery only. */
const DEFAULT_LANES = { expressway: 3, ramp: 1, 'surface-related': 3, 'surface-other': 2 };

export interface SourceRoad {
  id: string;
  role: string;
  line: [number, number][];
  heights: [number, number][];
  taggedLanes: number | null;
}

export const shortId = (id: string): string => id.slice(-4);
export const longId = (short: string): string => `LOC-BKK-DDM-${short}`;

const lengthOf = (l: readonly (readonly [number, number])[]) =>
  l.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);

/** Station of the point on `line` nearest to `p`. */
export function stationOn(line: readonly (readonly [number, number])[], p: readonly number[]) {
  let best = { distance: Infinity, station: 0 };
  let s = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const dx = line[i][0] - ax;
    const dy = line[i][1] - ay;
    const l = Math.hypot(dx, dy) || 1e-9;
    const t = Math.min(1, Math.max(0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (l * l)));
    const distance = Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy);
    if (distance < best.distance) best = { distance, station: s + t * l };
    s += l;
  }
  return best;
}

export function corridorSpec(
  road: SourceRoad,
  all: ReadonlyMap<string, SourceRoad>,
  p: WorldParameters,
): CorridorSpec {
  const short = shortId(road.id);
  const row = MAIN_ROADS[short];
  const length = lengthOf(road.line);
  const toLong = (e?: CorridorEnd): CorridorEnd =>
    !e || e.kind === 'free' ? { kind: 'free' } : { ...e, road: longId(e.road) };
  if (!row) {
    const n = road.taggedLanes ?? DEFAULT_LANES[road.role as keyof typeof DEFAULT_LANES] ?? 2;
    return {
      id: road.id,
      line: road.line,
      heights: road.heights,
      laneWidth: road.role === 'ramp' ? p.rampLaneWidth : p.laneWidth,
      rightLanes: n / 2,
      lanes: plain(n)(() => 0, length, 0).map(toSpan),
      start: { kind: 'free' },
      end: { kind: 'free' },
    };
  }
  const joint = (ramp: string): number => {
    const other = all.get(longId(ramp))!;
    const a = stationOn(road.line, other.line[0]);
    const b = stationOn(road.line, other.line[other.line.length - 1]);
    const best = a.distance < b.distance ? a : b;
    if (best.distance > 2) throw new Error(`${ramp} does not touch ${short}`);
    return best.station;
  };
  return {
    id: road.id,
    line: road.line,
    heights: road.heights,
    laneWidth: row.ramp ? p.rampLaneWidth : p.laneWidth,
    rightLanes: row.rightLanes,
    lanes: row.lanes(joint, length, p.laneTaper).map(toSpan),
    ...(row.median && { median: longId(row.median) }),
    ...(row.leftOf && { leftOf: row.leftOf.map(longId) }),
    ...(short === '0001' && { apron: plazaApron(p) }),
    start: toLong(row.start),
    end: toLong(row.end),
  };
}

const toSpan = ([index, from, to, taperIn, taperOut]: number[]): LaneSpan => ({
  index,
  from,
  to,
  taperIn,
  taperOut,
});

/** The toll plaza on road 0001. Stations are from BKK-DDM-TOLL-PLAZA-LANES.json. */
export const PLAZA = {
  road: longId('0001'),
  widens: 430,
  booths: 597,
  narrow: 705,
  channels: 10,
  /** Counted from the left; closed in 2026. */
  closedChannels: [10],
  cashChannels: [1, 2, 3, 4],
  /** Metres from the map line to the right edge of the outermost channel. */
  right: 22.4,
};

function plazaApron(p: WorldParameters) {
  const lanesRight = 1.5 * p.laneWidth;
  const lanesLeft = 2.5 * p.laneWidth;
  const total = PLAZA.channels * p.channelWidth;
  const right = PLAZA.right - lanesRight;
  const left = total - PLAZA.right - lanesLeft;
  // The left side has to close before the mouth of ramp 0011.
  const rows = (v: number, flat: number, end: number): [number, number][] => {
    const out: [number, number][] = [];
    const ease = (t: number) => t * t * (3 - 2 * t);
    const from = PLAZA.widens;
    const to = PLAZA.booths - 30;
    for (let k = 0; k <= 10; k++) out.push([from + (k / 10) * (to - from), v * ease(k / 10)]);
    const a = PLAZA.booths + flat;
    for (let k = 0; k <= 10; k++) out.push([a + (k / 10) * (end - a), v * (1 - ease(k / 10))]);
    return out;
  };
  return { left: rows(left, 15, 664), right: rows(right, 26, PLAZA.narrow) };
}

/**
 * The stretch that is finished to a higher standard. Buildings, streets and roadside within reach
 * of it get geometry of their own; the road itself is not moved. Stations as in the reference.
 */
export const SHOWCASE = { road: '0002', from: 1539, to: 2350, buildings: 80, streets: 110 };

/** Timed run over the finished stretch. A game activity; there is no such event or reference time. */
export const COURSES: TimedCourse[] = [
  {
    id: 'din-daeng-run',
    title: 'Din Daeng run',
    notice:
      'A drive against the clock on the game’s own road model, 1.1 km northbound. Not a real event, and no reference for real driving times.',
    roadId: longId('0002'),
    laneId: '0002-2',
    start: 1380,
    checkpoints: [1539, 1750, 1950, 2150, 2350],
    finish: 2480,
  },
];
