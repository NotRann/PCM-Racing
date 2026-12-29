import {
  parseSectorId,
  quantize,
  sectorAt,
  sectorId,
  sectorOrigin,
  type SectorId,
} from '../world/sectorGrid';
import {
  WORLD_FORMAT_VERSION,
  type LineStyle,
  type RoadUse,
  type Scenery,
  type SectorTile,
} from '../world/worldFormat';
import { round6, sampleFrames, sectorCrossings } from './compileNetwork';
import { Corridor } from './corridor';
import type { BarrierRange } from './model';

export interface CorridorUse {
  corridor: Corridor;
  use: RoadUse;
  /** Roads of the expressway system have parapets, lamps and columns. */
  structure: boolean;
  surface: 'asphalt' | 'concrete';
  /** Lifts surface streets by a few millimetres each, so that crossings do not flicker. */
  lift: number;
  markings: boolean;
}

export interface CorridorOptions {
  groundElevation: number;
  deck: number;
  columnSpacing: number;
  columnWidth: number;
  lampSpacing: number;
  /** Decks lower than this above ground stand on walls instead of columns. */
  wallBelow: number;
}

export const emptyScenery = (): Scenery => ({
  buildings: [],
  areas: [],
  walls: [],
  props: {},
  cables: [],
  canopies: [],
});

/** Collects tiles; everything is filed under the sector that contains its reference point. */
export class TileSet {
  readonly tiles = new Map<SectorId, SectorTile>();
  constructor(private readonly groundElevation: number) {}

  at(x: number, z: number): { tile: SectorTile; origin: { x: number; z: number } } {
    const coord = sectorAt(x, z);
    return { tile: this.get(sectorId(coord)), origin: sectorOrigin(coord) };
  }

  get(id: SectorId): SectorTile {
    let t = this.tiles.get(id);
    if (!t) {
      t = {
        formatVersion: WORLD_FORMAT_VERSION,
        id,
        groundElevation: this.groundElevation,
        roads: [],
        junctions: [],
        piers: [],
      };
      this.tiles.set(id, t);
    }
    return t;
  }

  scenery(x: number, z: number): { scenery: Scenery; origin: { x: number; z: number } } {
    const { tile, origin } = this.at(x, z);
    tile.scenery ??= emptyScenery();
    return { scenery: tile.scenery, origin };
  }
}

/** Ranges of [0, length] not covered by `holes`. */
export function outsideOf(length: number, holes: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let at = 0;
  for (const [a, b] of [...holes].sort((p, q) => p[0] - q[0])) {
    if (a > at + 0.5) out.push([at, a]);
    at = Math.max(at, b);
  }
  if (length > at + 0.5) out.push([at, length]);
  return out;
}

export function corridorBarriers(c: Corridor, use: RoadUse): BarrierRange[] {
  const { length } = c.curve;
  const range = (side: 'left' | 'right', style?: 'works') => (r: [number, number]) => ({
    side,
    fromS: r[0],
    toS: r[1],
    ...(style && { style }),
  });
  const besides = [c.besideStart, c.besideEnd].filter((o) => o !== null);
  const span = (o: { from: number; to: number }): [number, number] => [o.from, o.to];
  return [
    // The edge jumps where lanes are handed over; the parapet must not follow it across the road.
    ...outsideOf(
      length,
      c.openings.map((o): [number, number] => [o.from - 0.1, o.to + 0.1]),
    ).map(range('left')),
    // A closed mouth keeps its shape and gets movable barriers, on the open road's side.
    ...c.openings
      .filter((o) => o.closed && use === 'drivable')
      .map(span)
      .map(range('left', 'works')),
    ...outsideOf(length, besides.map(span)).map(range('right')),
  ];
}

interface Line {
  style: LineStyle;
  points: number[];
}

function corridorLines(c: Corridor, stations: number[]): Line[] {
  const { spec } = c;
  const n = c.laneCount;
  const rows = stations.map((s) => {
    const [l, r] = c.apron(s);
    return { s, b: c.boundaries(s), hidden: Math.max(l, r) > 0.6 };
  });
  const lines: Line[] = [];
  const run = (
    style: (s: number) => LineStyle,
    offset: (b: number[]) => number,
    shown: (b: number[], s: number) => boolean,
  ) => {
    let current: Line | null = null;
    for (const { s, b, hidden } of rows) {
      const want = style(s);
      if (hidden || !shown(b, s)) {
        current = null;
        continue;
      }
      if (current && current.style !== want) {
        current.points.push(round6(s), quantize(offset(b)));
        current = null;
      }
      if (!current) lines.push((current = { style: want, points: [] }));
      current.points.push(round6(s), quantize(offset(b)));
    }
  };
  const besides = [c.besideStart, c.besideEnd].filter((o) => o !== null);
  const inGore = (s: number) => besides.some((o) => s >= o.from && s <= o.to);
  run(
    (s) => (inGore(s) ? 'solid-white' : 'solid-yellow'),
    (b) => b[0] + 0.08,
    () => true,
  );
  run(
    () => 'solid-white',
    (b) => b[n] - 0.08,
    () => true,
  );
  const nearJoint = (s: number) => c.openings.some((o) => s > o.from - 170 && s < o.to + 170);
  for (let i = 1; i < n; i++) {
    run(
      (s) => (i >= 3 && nearJoint(s) ? 'wide-white' : 'dashed-white'),
      (b) => b[i],
      (b) => b[i] - b[i + 1] > spec.laneWidth * 0.45 && b[i - 1] - b[i] > spec.laneWidth * 0.45,
    );
  }
  return lines.filter((l) => l.points.length >= 4);
}

const sliceLine = (points: number[], from: number, to: number): number[] | null => {
  const out: number[] = [];
  const add = (s: number, o: number) => {
    if (out.length === 0 || s > out[out.length - 2] + 1e-6) out.push(s, quantize(o));
  };
  for (let i = 0; i < points.length; i += 2) {
    const s = points[i];
    if (i > 0) {
      const s0 = points[i - 2];
      for (const cut of [from, to]) {
        if (cut > s0 && cut < s) {
          const t = (cut - s0) / (s - s0);
          add(round6(cut), points[i - 1] + (points[i + 1] - points[i - 1]) * t);
        }
      }
    }
    if (s >= from - 1e-9 && s <= to + 1e-9) add(s, points[i + 1]);
  }
  return out.length >= 4 ? out : null;
};

/** Adds the road pieces and columns of all corridors to the tiles. */
export function compileCorridors(list: CorridorUse[], tiles: TileSet, o: CorridorOptions): void {
  for (const { corridor: c, use, structure, surface, lift, markings } of list) {
    const { curve } = c;
    const joints = [
      ...c.openings.flatMap((x) => [x.from, x.to]),
      ...c.spec.lanes.flatMap((l) => [
        ...(l.taperIn === 0 ? [c.fromSource(l.from) - 0.06, c.fromSource(l.from) + 0.06] : []),
        ...(l.taperOut === 0 ? [c.fromSource(l.to) - 0.06, c.fromSource(l.to) + 0.06] : []),
      ]),
    ].filter((s) => s > 0.2 && s < curve.length - 0.2);
    const frames = sampleFrames(curve, joints, structure ? 5 : 12);
    const lines = markings
      ? corridorLines(
          c,
          frames.map((f) => f.s),
        )
      : [];
    const barriers = structure ? corridorBarriers(c, use) : [];
    const cuts = [0, ...sectorCrossings(curve), curve.length];
    for (let i = 1; i < cuts.length; i++) {
      const middle = curve.sample((cuts[i - 1] + cuts[i]) / 2).position;
      const { tile, origin } = tiles.at(middle.x, middle.z);
      const own = frames.filter((f) => f.s >= cuts[i - 1] && f.s <= cuts[i]);
      if (own.length < 2) continue;
      const elevated = own.some((f) => f.position.y - o.groundElevation > 0.6);
      const pieceLines = lines.flatMap((l) => {
        const points = sliceLine(l.points, own[0].s, own[own.length - 1].s);
        return points ? [{ style: l.style, points }] : [];
      });
      tile.roads.push({
        roadId: c.id,
        structure: elevated ? 'elevated' : 'ground',
        surface,
        section: { lanes: [], centerOffset: 0 },
        barriers: barriers.filter(
          (b) => b.fromS < own[own.length - 1].s && (b.toS ?? Infinity) > own[0].s,
        ),
        frames: own.flatMap(({ s, position: p, tangent: t }) => [
          round6(s),
          p.x - origin.x,
          quantize(p.y + lift),
          p.z - origin.z,
          t.x,
          t.y,
          t.z,
        ]),
        edges: own.flatMap((f) => c.paved(f.s).map(quantize)),
        ...(pieceLines.length > 0 && { lines: pieceLines }),
        ...(structure && { deck: o.deck, lampSpacing: o.lampSpacing }),
        use,
        startSeam: i > 1,
        endSeam: i < cuts.length - 1,
      });
    }
  }
  addColumns(list, tiles, o);
}

function addColumns(list: CorridorUse[], tiles: TileSet, o: CorridorOptions): void {
  const footprint = list.map(({ corridor: c, structure }) => {
    const rows: { x: number; y: number; z: number; rx: number; rz: number; l: number; r: number }[] = []; // prettier-ignore
    for (let s = 0; s <= c.curve.length; s += 4) {
      const { position: p, tangent: t } = c.curve.sample(s);
      const h = Math.hypot(t.x, t.z) || 1;
      const [l, r] = c.paved(s);
      rows.push({ x: p.x, y: p.y, z: p.z, rx: -t.z / h, rz: t.x / h, l, r });
    }
    return { c, rows, structure };
  });
  const blocked = (self: Corridor, x: number, z: number, top: number) =>
    footprint.some(
      ({ c, rows, structure }) =>
        c !== self &&
        rows.some((q) => {
          if (q.y > top - 3) return false;
          const dx = x - q.x;
          const dz = z - q.z;
          if (Math.abs(dx) > 40 || Math.abs(dz) > 40) return false;
          const side = dx * q.rx + dz * q.rz;
          const along = Math.abs(dx * q.rz - dz * q.rx);
          const room = o.columnWidth / 2 + (structure ? 1 : 0.4);
          return along < 3 && side > q.l - room && side < q.r + room;
        }),
    );
  for (const { corridor: c, structure } of list) {
    if (!structure) continue;
    for (let s = o.columnSpacing / 2; s < c.curve.length; s += o.columnSpacing) {
      place: for (const shift of [0, 5, -5, 10, -10]) {
        for (const move of [0, -3, 3, -5.5, 5.5]) {
          const at = s + shift;
          if (at < 1 || at > c.curve.length - 1) continue;
          const { position: p, tangent: t } = c.curve.sample(at);
          if (p.y - o.groundElevation < o.wallBelow) break place;
          const h = Math.hypot(t.x, t.z) || 1;
          const [l, r] = c.paved(at);
          const mid = (l + r) / 2 + move;
          const x = p.x - (t.z / h) * mid;
          const z = p.z + (t.x / h) * mid;
          if (blocked(c, x, z, p.y)) continue;
          const { tile, origin } = tiles.at(x, z);
          tile.piers.push({
            x: quantize(x - origin.x),
            z: quantize(z - origin.z),
            bottom: o.groundElevation,
            top: quantize(p.y - o.deck),
            heading: round6(Math.atan2(t.x, -t.z)),
            width: o.columnWidth,
            cap: [quantize(l - mid + 0.7), quantize(r - mid - 0.7)],
          });
          break place;
        }
      }
    }
  }
}

/** Neighbouring sectors get ground even where nothing stands. */
export function padTiles(tiles: TileSet, rings = 1): void {
  for (const id of [...tiles.tiles.keys()]) {
    const { ix, iz } = parseSectorId(id);
    for (let dx = -rings; dx <= rings; dx++) {
      for (let dz = -rings; dz <= rings; dz++) tiles.get(sectorId({ ix: ix + dx, iz: iz + dz }));
    }
  }
}

export interface Conflict {
  upper: string;
  lower: string;
  x: number;
  z: number;
  /** Distance between the two road surfaces, metres. */
  separation: number;
}

/**
 * Closest approach in height of every pair of roads that cover the same ground. Pairs that share a
 * joint are left out within `joined` metres of it.
 */
export function crossings(list: Corridor[], cell = 2.5): Conflict[] {
  const grid = new Map<string, Map<string, number>>();
  for (const c of list) {
    for (let s = 0; s <= c.curve.length; s += cell / 1.5) {
      const { position: p, tangent: t } = c.curve.sample(s);
      const h = Math.hypot(t.x, t.z) || 1;
      const [l, r] = c.paved(s);
      for (let o = l; o <= r; o += cell / 1.5) {
        const key = `${Math.floor((p.x - (t.z / h) * o) / cell)},${Math.floor((p.z + (t.x / h) * o) / cell)}`;
        let m = grid.get(key);
        if (!m) grid.set(key, (m = new Map()));
        if (!m.has(c.id)) m.set(c.id, p.y);
      }
    }
  }
  const worst = new Map<string, Conflict>();
  const joints = new Map<string, { x: number; z: number }[]>();
  const link = (a: string, b: string, p: { x: number; z: number }) => {
    const k = [a, b].sort().join();
    joints.set(k, [...(joints.get(k) ?? []), p]);
  };
  for (const c of list) {
    for (const [end, s] of [
      [c.spec.start, 0],
      [c.spec.end, c.curve.length],
    ] as const) {
      if (end.kind !== 'free') link(c.id, end.road, c.curve.sample(s).position);
    }
  }
  // Two roads that touch the same third road at one place also touch each other there.
  for (const a of list) {
    for (const b of list) {
      if (a.id >= b.id) continue;
      for (const s of [0, a.curve.length]) {
        for (const t of [0, b.curve.length]) {
          const p = a.curve.sample(s).position;
          const q = b.curve.sample(t).position;
          if (Math.hypot(p.x - q.x, p.z - q.z) < 25 && Math.abs(p.y - q.y) < 1.5)
            link(a.id, b.id, p);
        }
      }
    }
  }
  for (const [key, m] of grid) {
    if (m.size < 2) continue;
    const [i, j] = key.split(',').map(Number);
    const x = i * cell;
    const z = j * cell;
    const all = [...m];
    for (let a = 0; a < all.length; a++) {
      for (let b = a + 1; b < all.length; b++) {
        const [hi, lo] = all[a][1] >= all[b][1] ? [all[a], all[b]] : [all[b], all[a]];
        const k = [hi[0], lo[0]].sort().join();
        if (joints.get(k)?.some((p) => Math.hypot(p.x - x, p.z - z) < 130)) continue;
        const separation = hi[1] - lo[1];
        const old = worst.get(`${hi[0]}>${lo[0]}`);
        if (!old || separation < old.separation) {
          worst.set(`${hi[0]}>${lo[0]}`, { upper: hi[0], lower: lo[0], x, z, separation });
        }
      }
    }
  }
  return [...worst.values()].sort((a, b) => a.separation - b.separation);
}
