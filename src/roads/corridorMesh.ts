import { lerp } from '../core/math';
import {
  FRAME_STRIDE,
  type LineStyle,
  type RoadPiece,
  type Strip,
  type Wall,
} from '../world/worldFormat';
import type { MeshBuilder } from './sectorMesh';

/** One cross-section of a road whose width changes. */
export interface Row {
  s: number;
  x: number;
  y: number;
  z: number;
  /** Unit vector to the right, in plan. */
  rx: number;
  rz: number;
  /** Uphill slope. */
  slope: number;
  left: number;
  right: number;
  /** Offset of the first lane's right edge, for wheel tracks. */
  lane: number;
}

export interface CorridorMeshes {
  pavement: MeshBuilder;
  concrete: MeshBuilder;
  markings: MeshBuilder;
  metal: MeshBuilder;
  paint: MeshBuilder;
  /** Darkening of the ground below decks. */
  shade?: MeshBuilder;
}

type P = readonly [lateral: number, height: number];

export const PARAPET = { width: 0.35, height: 0.95 };
/** Decks lower than this stand on walls, so nothing hangs just above the street. */
const WALL_BELOW = 4;
const WHITE = [0.8, 0.8, 0.78] as const;
const YELLOW = [0.83, 0.52, 0.04] as const;
const LINE: Record<LineStyle, { width: number; dash: number; period: number }> = {
  'solid-white': { width: 0.15, dash: 0, period: 0 },
  'solid-yellow': { width: 0.15, dash: 0, period: 0 },
  // MRK-TH-005 and MRK-TH-007 in references/traffic/TH-ROAD-MARKINGS.json.
  'dashed-white': { width: 0.15, dash: 3, period: 12 },
  'dashed-yellow': { width: 0.13, dash: 3, period: 12 },
  'wide-white': { width: 0.25, dash: 2, period: 6 },
};
const LIFT = 0.012;

export function piecePoints(piece: RoadPiece): Row[] {
  const { frames: f, edges } = piece;
  const rows: Row[] = [];
  const guide = piece.lines?.[0]?.points;
  for (let i = 0, k = 0; i < f.length; i += FRAME_STRIDE, k += 2) {
    const [s, x, y, z, tx, ty, tz] = f.slice(i, i + FRAME_STRIDE);
    const h = Math.hypot(tx, tz) || 1;
    const right = edges![k + 1];
    rows.push({
      s, x, y, z, rx: -tz / h, rz: tx / h, slope: ty / h, left: edges![k], right,
      lane: guide ? lineAt(guide, s) - 0.08 : right,
    }); // prettier-ignore
  }
  return rows;
}

function lineAt(points: readonly number[], s: number): number {
  if (s <= points[0]) return points[1];
  for (let i = 2; i < points.length; i += 2) {
    if (s <= points[i]) {
      const t = (s - points[i - 2]) / (points[i] - points[i - 2] || 1);
      return lerp(points[i - 1], points[i + 1], t);
    }
  }
  return points[points.length - 1];
}

function rowAt(rows: readonly Row[], s: number): Row {
  let i = 1;
  while (i < rows.length - 1 && rows[i].s < s) i++;
  const a = rows[i - 1];
  const b = rows[i];
  const t = (s - a.s) / (b.s - a.s || 1);
  const out = { ...a };
  for (const k of Object.keys(a) as (keyof Row)[]) out[k] = lerp(a[k], b[k], t);
  return out;
}

/** The rows between two stations, with exact ends; empty when they do not overlap. */
export function sliceRows(rows: readonly Row[], from: number, to: number): Row[] {
  const start = Math.max(from, rows[0].s);
  const end = Math.min(to, rows[rows.length - 1].s);
  if (end - start < 1e-3) return [];
  return [
    rowAt(rows, start),
    ...rows.filter((r) => r.s > start + 1e-6 && r.s < end - 1e-6),
    rowAt(rows, end),
  ];
}

/** Sweeps the edge a-b along the rows. The visible side faces up for left-to-right edges. */
function strip(
  out: MeshBuilder,
  rows: readonly Row[],
  a: (r: Row) => P,
  b: (r: Row) => P,
  options: {
    color?: readonly number[] | ((r: Row, lateral: number) => readonly number[]);
    road?: boolean;
  } = {},
): void {
  let previous = -1;
  for (const r of rows) {
    const pa = a(r);
    const pb = b(r);
    const dl = pb[0] - pa[0];
    const dh = pb[1] - pa[1];
    const length = Math.hypot(dl, dh) || 1;
    const nl = -dh / length;
    const nu = dl / length;
    const q = Math.hypot(1, r.slope);
    // Forward is right turned to the left: (rz, -rx).
    const n = [
      r.rx * nl - (r.rz * r.slope * nu) / q,
      nu / q,
      r.rz * nl + (r.rx * r.slope * nu) / q,
    ];
    const at = (p: P) => [r.x + r.rx * p[0], r.y + p[1], r.z + r.rz * p[0]];
    const ua = options.road ? r.lane - pa[0] : 0;
    const ub = options.road ? r.lane - pb[0] : length;
    const color = (lateral: number) =>
      typeof options.color === 'function' ? options.color(r, lateral) : options.color;
    const ia = out.vertex(at(pa), n, [ua, r.s], color(pa[0]));
    const ib = out.vertex(at(pb), n, [ub, r.s], color(pb[0]));
    if (previous >= 0) out.quad(previous, previous + 1, ib, ia);
    previous = ia;
  }
}

function profile(out: MeshBuilder, rows: readonly Row[], points: ((r: Row) => P)[]): void {
  for (let i = 1; i < points.length; i++) strip(out, rows, points[i - 1], points[i]);
}

export function addCorridorPiece(
  piece: RoadPiece,
  out: CorridorMeshes,
  ground: number,
  full: boolean,
): void {
  const all = piecePoints(piece);
  // Streets have frames only where they bend, so there is nothing to leave out.
  const dense = all[all.length - 1].s - all[0].s < all.length * 7;
  const rows = full || !dense ? all : all.filter((_, i) => i % 4 === 0 || i === all.length - 1);
  // Red: 1000 on a deck, with joints, plus the distance from the left edge. Green: 1000 with lamp
  // light, plus the distance from the right edge. Blue: use.
  const color = (r: Row, lateral = 0) => [
    (r.y - ground > 1 ? 1000 : 0) + lateral - r.left,
    (piece.lampSpacing ? 1000 : 0) + r.right - lateral,
    piece.use === 'scenery' ? 0 : 1,
  ];
  strip(
    out.pavement,
    rows,
    (r) => [r.left, 0],
    (r) => [r.right, 0],
    { road: true, color },
  );
  if (piece.deck === undefined) {
    if (full && piece.lines) addLines(out.markings, piece, all);
    return;
  }
  addDeck(out.concrete, rows, piece.deck, ground);
  if (out.shade && full) addShade(out.shade, rows, ground);
  for (const b of piece.barriers) {
    const part = sliceRows(rows, b.fromS, b.toS ?? Infinity);
    if (part.length > 1) addParapet(out, part, b.side, b.style === 'works', full);
  }
  if (full) addLines(out.markings, piece, all);
}

/** Strip on the ground below a deck: darkest in the middle, gone some metres beside it. */
function addShade(out: MeshBuilder, rows: readonly Row[], ground: number): void {
  const level = (r: Row): number => {
    const clear = r.y - ground;
    // High decks let more light in from the sides; ramps near the ground have no underside.
    return clear < 2.5 ? 0 : Math.min(0.62, 0.72 * Math.min(1, 7 / clear));
  };
  const reach = (r: Row) => Math.min(5, (r.y - ground) * 0.6);
  const down = (r: Row) => ground - r.y + 0.055;
  const across: [(r: Row) => number, number][] = [
    [(r) => r.left - reach(r), 0],
    [(r) => r.left + 0.6, 0.75],
    [(r) => (r.left + r.right) / 2, 1],
    [(r) => r.right - 0.6, 0.75],
    [(r) => r.right + reach(r), 0],
  ];
  for (let i = 1; i < across.length; i++) {
    const [a, b] = [across[i - 1], across[i]];
    let first = true;
    strip(
      out,
      rows,
      (r) => [a[0](r), down(r)],
      (r) => [b[0](r), down(r)],
      {
        // Called for the left and then the right end of each row.
        color: (r) => {
          const share = first ? a[1] : b[1];
          first = !first;
          return [level(r) * share, 0, 0];
        },
      },
    );
  }
}

function addDeck(out: MeshBuilder, rows: readonly Row[], deck: number, ground: number): void {
  const w = PARAPET.width;
  const low = (r: Row, depth: number) =>
    r.y - ground < WALL_BELOW ? -(r.y - ground) - 0.05 : -depth;
  const inset = (r: Row, d: number) => Math.min(d, (r.right - r.left) * 0.3);
  profile(out, rows, [
    (r) => [r.right + w, 0],
    (r) => [r.right + w, low(r, 0.32)],
    (r) => [r.right - inset(r, 1.3), low(r, 0.45)],
    (r) => [r.right - inset(r, 1.9), low(r, deck)],
    (r) => [r.left + inset(r, 1.9), low(r, deck)],
    (r) => [r.left + inset(r, 1.3), low(r, 0.45)],
    (r) => [r.left - w, low(r, 0.32)],
    (r) => [r.left - w, 0],
  ]);
}

function addParapet(
  out: CorridorMeshes,
  rows: readonly Row[],
  side: 'left' | 'right',
  works: boolean,
  full: boolean,
): void {
  const h = works ? 0.85 : PARAPET.height;
  const shape: P[] = [
    [0, 0],
    [0.05, 0.08],
    [0.15, 0.32],
    [0.19, h],
    [PARAPET.width, h],
    [PARAPET.width, -0.02],
  ];
  const at = (p: P) => (r: Row) =>
    [side === 'right' ? r.right + p[0] : r.left - p[0], p[1]] as const;
  const points = side === 'right' ? shape : [...shape].reverse();
  if (works) {
    // Red and white plastic blocks, 2 m each.
    for (let s = Math.floor(rows[0].s / 2) * 2; s < rows[rows.length - 1].s; s += 2) {
      const part = sliceRows(rows, s, s + 1.94);
      if (part.length < 2) continue;
      const color = Math.round(s / 2) % 2 ? [0.72, 0.09, 0.05] : [0.78, 0.77, 0.74];
      for (let i = 1; i < points.length; i++) {
        strip(out.paint, part, at(points[i - 1]), at(points[i]), { color });
      }
    }
    return;
  }
  profile(out.concrete, rows, points.map(at));
  if (!full) return;
  const c = side === 'right' ? 0.27 : -0.27;
  const edge = (r: Row) => (side === 'right' ? r.right : r.left) + c;
  const rail: P[] = [
    [-0.04, 1.2],
    [-0.04, 1.28],
    [0.04, 1.28],
    [0.04, 1.2],
    [-0.04, 1.2],
  ];
  profile(
    out.metal,
    rows,
    rail.map((p) => (r: Row) => [edge(r) + p[0], p[1]] as const),
  );
  // Amber reflectors on the face towards the traffic.
  for (let s = Math.ceil(rows[0].s / 12) * 12; s < rows[rows.length - 1].s; s += 12) {
    const part = sliceRows(rows, s, s + 0.12);
    if (part.length < 2) continue;
    const face = side === 'right' ? 0.155 : -0.155;
    const from = (h0: number) => (r: Row) =>
      [(side === 'right' ? r.right : r.left) + face, h0] as const;
    const list = side === 'right' ? [from(0.62), from(0.72)] : [from(0.72), from(0.62)];
    strip(out.paint, part, list[0], list[1], { color: [0.9, 0.32, 0.02] });
  }
  for (let s = Math.ceil(rows[0].s / 3) * 3; s < rows[rows.length - 1].s; s += 3) {
    const r = rowAt(rows, s);
    const o = edge(r);
    out.metal.column(
      r.x + r.rx * o,
      r.z + r.rz * o,
      r.y + h,
      r.y + 1.22,
      Math.atan2(r.rx, -r.rz),
      0.06,
    );
  }
}

function addLines(out: MeshBuilder, piece: RoadPiece, rows: readonly Row[]): void {
  for (const line of piece.lines ?? []) {
    const { width, dash, period } = LINE[line.style];
    const color = line.style.endsWith('yellow') ? YELLOW : WHITE;
    const from = line.points[0];
    const to = line.points[line.points.length - 2];
    const paint = (a: number, b: number) => {
      const part = sliceRows(rows, a, b);
      if (part.length < 2) return;
      const o = part.map((r) => lineAt(line.points, r.s));
      const index = new Map(part.map((r, i) => [r, o[i]]));
      strip(
        out,
        part,
        (r) => [index.get(r)! - width / 2, LIFT],
        (r) => [index.get(r)! + width / 2, LIFT],
        { color },
      );
    };
    if (period === 0) paint(from, to);
    else {
      for (let k = Math.floor(from / period); k * period < to; k++) {
        paint(Math.max(from, k * period), Math.min(to, k * period + dash));
      }
    }
  }
}

function pathRows(path: readonly number[], width: number): Row[] {
  const n = path.length / 3;
  const rows: Row[] = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 3;
    const b = Math.min(n - 1, i + 1) * 3;
    const dx = path[b] - path[a];
    const dz = path[b + 2] - path[a + 2];
    const l = Math.hypot(dx, dz) || 1;
    if (i > 0) {
      s += Math.hypot(path[i * 3] - path[i * 3 - 3], path[i * 3 + 2] - path[i * 3 - 1]);
    }
    rows.push({
      s, x: path[i * 3], y: path[i * 3 + 1], z: path[i * 3 + 2],
      rx: -dz / l, rz: dx / l, slope: (path[b + 1] - path[a + 1]) / l,
      left: -width / 2, right: width / 2, lane: 0,
    }); // prettier-ignore
  }
  return rows;
}

/** Footways with a kerb, and walls of blocks between yard and street. */
export function addStrip(out: CorridorMeshes & { slab: MeshBuilder }, s: Strip): void {
  const rows = pathRows(s.path, s.width);
  if (rows.length < 2) return;
  const [l, r, h] = [-s.width / 2, s.width / 2, s.height];
  const at = (p: P) => () => p;
  if (s.kind === 'yard-wall') {
    profile(out.concrete, rows, [at([r, 0]), at([r, h]), at([l, h]), at([l, 0])].reverse());
    // Pillars and a cap, as cast on site.
    for (let k = 0; k < rows[rows.length - 1].s; k += 3) {
      const q = rowAt(rows, k);
      out.concrete.column(q.x, q.z, q.y, q.y + h + 0.12, Math.atan2(q.rz, q.rx), s.width + 0.1);
    }
    return;
  }
  strip(out.slab, rows, at([l + 0.15, h]), at([r - 0.15, h]));
  for (const side of [-1, 1]) {
    const points = [at([side * r, 0]), at([side * (r - 0.015), h]), at([side * (r - 0.15), h])];
    const list = side < 0 ? points : points.reverse();
    // Kerbstones painted red and white in turn would be a sign; these are left grey.
    profile(out.concrete, rows, list);
    // Water leaves its dirt in the angle between road and kerb.
    const dark = (lateral: number) => (Math.abs(lateral) > r + 0.1 ? [0, 0, 0] : [0.5, 0, 0]);
    const [near, far] = [at([side * r, 0.052]), at([side * (r + 0.42), 0.052])];
    if (out.shade)
      strip(out.shade, rows, side < 0 ? far : near, side < 0 ? near : far, {
        color: (_, lateral) => dark(lateral),
      });
  }
}

/** Barriers and islands that do not follow a road edge. */
export function addWall(out: CorridorMeshes, wall: Wall): void {
  const { height, thickness, kind } = wall;
  const rows = pathRows(wall.path, thickness);
  const s = rows[rows.length - 1].s;
  const t = thickness / 2;
  const top = kind === 'island' ? t - 0.04 : t * 0.45;
  const block = (part: readonly Row[], color: readonly number[]) => {
    const pts: P[] = [
      [-t, 0],
      [-top, height],
      [top, height],
      [t, 0],
    ];
    const target = out.paint;
    for (let i = 1; i < pts.length; i++) {
      strip(
        target,
        part,
        () => pts[i - 1],
        () => pts[i],
        { color },
      );
    }
    for (const [r, sign] of [
      [part[0], -1],
      [part[part.length - 1], 1],
    ] as const) {
      const normal = [r.rz * sign, 0, -r.rx * sign];
      const v = pts.map((p) =>
        target.vertex([r.x + r.rx * p[0], r.y + p[1], r.z + r.rz * p[0]], normal, [0, 0], color),
      );
      if (sign < 0) target.quad(v[0], v[3], v[2], v[1]);
      else target.quad(v[0], v[1], v[2], v[3]);
    }
  };
  const length = kind === 'island' ? 1 : 1.5;
  for (let k = 0; k * length < s; k++) {
    const part = sliceRows(rows, k * length, Math.min(s, (k + 1) * length - (kind === 'island' ? 0 : 0.05))); // prettier-ignore
    if (part.length < 2) continue;
    const odd = k % 2 === 1;
    const color =
      kind === 'island'
        ? odd
          ? [0.05, 0.05, 0.05]
          : [0.78, 0.5, 0.03]
        : odd
          ? [0.72, 0.09, 0.05]
          : [0.78, 0.77, 0.74];
    block(part, color);
  }
}
