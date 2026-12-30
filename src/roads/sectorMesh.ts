import { quantize } from '../world/sectorGrid';
import { FRAME_STRIDE, type Pier, type RoadPiece, type SectorTile } from '../world/worldFormat';
import { addCorridorPiece, addWall, addStrip } from './corridorMesh';
import { decimateFrames, sliceFrames } from './frames';
import { laneMarkings, sectionEdges, type MarkingStyle } from './model';
import { rightOf } from './referenceCurve';

/** Renderer-neutral geometry, so meshing can be unit tested and later moved to a worker. */
export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  colors: Float32Array | null;
  indices: Uint32Array;
}

export interface SectorMeshes {
  pavement: MeshData | null;
  /** Paved strips of concrete: minor lanes and rail decks. */
  slab: MeshData | null;
  concrete: MeshData | null;
  markings: MeshData | null;
  metal: MeshData | null;
  /** Small painted objects with their colour per vertex. */
  paint: MeshData | null;
  shade: MeshData | null;
}

export type MeshDetail = 'full' | 'reduced';

const DECK_THICKNESS = 1.2;
const PARAPET_WIDTH = 0.35;
const PARAPET_HEIGHT = 0.95;
const PIER_WIDTH = 1.8;
const MARKING_LIFT = 0.012;
const MARKING_WIDTH = 0.12;
/** Test pattern only. Thai Department of Highways values must be confirmed before v0.5. */
const DASH = { length: 3, period: 12 };

/** No deck joints and no lamps: see addCorridorPiece for the meaning of the channels. */
/** Flat ground without edges; see the colours in corridorMesh.ts. */
const PLAIN = [400, 400, 1] as const;

const WHITE = [0.82, 0.82, 0.8] as const;
const YELLOW = [0.85, 0.58, 0.05] as const;

type ProfilePoint = readonly [lateral: number, height: number];

export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  vertex(
    p: readonly number[],
    n: readonly number[],
    uv: readonly number[],
    color?: readonly number[],
  ): number {
    if (color) this.colors.push(color[0], color[1], color[2]);
    this.positions.push(quantize(p[0]), quantize(p[1]), quantize(p[2]));
    this.normals.push(n[0], n[1], n[2]);
    this.uvs.push(uv[0], uv[1]);
    return this.positions.length / 3 - 1;
  }

  /** Two triangles, counter-clockwise seen from the visible side: a, b, c, d around the outline. */
  quad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  /**
   * Sweeps one straight profile edge along the frames. Seen facing along the road, the visible
   * side is on the left of the edge direction (so left-to-right edges face up).
   */
  sweep(
    frames: readonly number[],
    a: ProfilePoint | ((y: number) => ProfilePoint),
    b: ProfilePoint | ((y: number) => ProfilePoint),
    color?: readonly number[],
  ): void {
    let previous = -1;
    for (let i = 0; i < frames.length; i += FRAME_STRIDE) {
      const [s, x, y, z, tx, ty, tz] = frames.slice(i, i + FRAME_STRIDE);
      const r = rightOf({ x: tx, z: tz });
      const pa = typeof a === 'function' ? a(y) : a;
      const pb = typeof b === 'function' ? b(y) : b;
      const dl = pb[0] - pa[0];
      const dh = pb[1] - pa[1];
      const length = Math.hypot(dl, dh) || 1;
      // The road's own up vector, tilted by its gradient.
      const h = Math.hypot(tx, tz) || 1;
      const up = [(-tx / h) * ty, h, (-tz / h) * ty];
      const nl = -dh / length;
      const nu = dl / length;
      const n = [r.x * nl + up[0] * nu, up[1] * nu, r.z * nl + up[2] * nu];
      const ia = this.vertex([x + r.x * pa[0], y + pa[1], z + r.z * pa[0]], n, [0, s]);
      const ib = this.vertex([x + r.x * pb[0], y + pb[1], z + r.z * pb[0]], n, [length, s]);
      if (color) this.colors.push(...color, ...color);
      if (previous >= 0) {
        this.indices.push(previous, previous + 1, ia, previous + 1, ib, ia);
      }
      previous = ia;
    }
  }

  sweepProfile(frames: readonly number[], profile: readonly ProfilePoint[]): void {
    for (let i = 1; i < profile.length; i++) this.sweep(frames, profile[i - 1], profile[i]);
  }

  convexPatch(outline: readonly number[]): void {
    const first = this.positions.length / 3;
    const count = outline.length / 3;
    for (let i = 0; i < count; i++) {
      const p = outline.slice(i * 3, i * 3 + 3);
      this.vertex(p, [0, 1, 0], [p[0], -p[2]], PLAIN);
    }
    for (let i = 1; i < count - 1; i++) this.indices.push(first, first + i, first + i + 1);
  }

  column(
    x: number,
    z: number,
    bottom: number,
    top: number,
    heading: number,
    width: number,
    color?: readonly number[],
  ): void {
    // Four walls, swept vertically by hand; the ends are hidden by the deck and the ground.
    const h = width / 2;
    for (let side = 0; side < 4; side++) {
      const angle = heading + (side * Math.PI) / 2;
      const n = [Math.sin(angle), 0, -Math.cos(angle)];
      const r = [Math.cos(angle), 0, Math.sin(angle)];
      const corner = (l: number, y: number) => [
        x + n[0] * h + r[0] * l,
        y,
        z + n[2] * h + r[2] * l,
      ];
      const a = this.vertex(corner(h, bottom), n, [0, bottom], color);
      const b = this.vertex(corner(-h, bottom), n, [width, bottom], color);
      const c = this.vertex(corner(-h, top), n, [width, top], color);
      const d = this.vertex(corner(h, top), n, [0, top], color);
      this.indices.push(a, b, c, a, c, d);
    }
  }

  build(): MeshData | null {
    if (this.indices.length === 0) return null;
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      colors: this.colors.length > 0 ? new Float32Array(this.colors) : null,
      indices: new Uint32Array(this.indices),
    };
  }
}

export function buildSectorMeshes(tile: SectorTile, detail: MeshDetail): SectorMeshes {
  const pavement = new MeshBuilder();
  const concrete = new MeshBuilder();
  const markings = new MeshBuilder();
  // Far away, footways are drawn together with the other concrete: one mesh less for each sector.
  const slab = detail === 'full' ? new MeshBuilder() : concrete;
  const metal = new MeshBuilder();
  const paint = new MeshBuilder();
  const shade = new MeshBuilder();
  // Dirt along kerbs is less than half a metre wide: from 200 m on it covers no pixel.
  const near = detail === 'full' && { shade };
  const corridor = { pavement, concrete, markings, metal, paint, ...near };

  for (const piece of tile.roads) {
    if (piece.edges) {
      const target = piece.surface === 'concrete' ? { ...corridor, pavement: slab } : corridor;
      addCorridorPiece(piece, target, tile.groundElevation, detail === 'full');
      continue;
    }
    const frames = detail === 'full' ? piece.frames : decimateFrames(piece.frames, 4);
    const { left, right } = sectionEdges(piece.section);
    pavement.sweep(frames, [left, 0], [right, 0], PLAIN);
    if (piece.structure === 'elevated' || piece.structure === 'bridge') {
      concrete.sweepProfile(frames, [
        [right, 0],
        [right, -DECK_THICKNESS],
        [left, -DECK_THICKNESS],
        [left, 0],
      ]);
    } else if (piece.structure === 'embankment') {
      const toGround = (lateral: number) => (y: number) =>
        [lateral, Math.min(0, tile.groundElevation - y)] as const;
      concrete.sweep(frames, [right, 0], toGround(right));
      concrete.sweep(frames, toGround(left), [left, 0]);
    }
    addBarriers(concrete, piece, frames);
    if (detail === 'full') addMarkings(markings, piece);
  }
  for (const j of tile.junctions) pavement.convexPatch(j.outline);
  if (detail === 'full' && tile.marks) addMarks(markings, tile.marks);
  for (const w of tile.scenery?.walls ?? []) addWall(corridor, w);
  for (const s of tile.scenery?.strips ?? []) addStrip({ ...corridor, slab }, s);
  for (const p of tile.piers) {
    if (p.cap) {
      addCappedColumn(concrete, p, p.cap);
      if (detail === 'full') addPierFittings(metal, paint, p, p.cap);
      continue;
    }
    concrete.column(p.x, p.z, p.bottom, p.top - DECK_THICKNESS / 2, p.heading, PIER_WIDTH);
  }
  return {
    pavement: pavement.build(),
    slab: slab === concrete ? null : slab.build(),
    concrete: concrete.build(),
    markings: markings.build(),
    metal: metal.build(),
    paint: paint.build(),
    shade: shade.build(),
  };
}

/** A column with a tapering cross beam that carries the deck. */
/** Bearings under the beams, the drain that runs down the column, and its striped foot. */
function addPierFittings(
  metal: MeshBuilder,
  paint: MeshBuilder,
  p: Pier,
  [left, right]: [number, number],
): void {
  const f = [Math.sin(p.heading), -Math.cos(p.heading)];
  const r = [Math.cos(p.heading), Math.sin(p.heading)];
  const width = p.width ?? PIER_WIDTH;
  const at = (o: number, d: number) => [p.x + r[0] * o + f[0] * d, p.z + r[1] * o + f[1] * d];
  const bottom = p.top - 1.5;
  for (const o of [left * 0.6, left * 0.2, right * 0.2, right * 0.6]) {
    const [x, z] = at(o, width * 0.3);
    metal.column(x, z, p.top - 0.02, p.top + 0.16, p.heading, 0.55);
  }
  if (bottom - p.bottom < 2.5) return;
  const side = width / 2 + 0.09;
  const [x, z] = at(side, width * 0.22);
  metal.column(x, z, p.bottom + 0.25, p.top - 0.5, p.heading, 0.16);
  for (let h = p.bottom + 1.2; h < bottom; h += 2.4) {
    metal.column(x, z, h, h + 0.07, p.heading, 0.24);
  }
  for (let i = 0; i < 6; i++) {
    const h = p.bottom + 0.05 + i * 0.25;
    const color = i % 2 ? [0.02, 0.02, 0.02] : [0.62, 0.4, 0.03];
    paint.column(p.x, p.z, h, h + 0.25, p.heading, width + 0.012, color);
  }
}

function addCappedColumn(out: MeshBuilder, p: Pier, [left, right]: [number, number]): void {
  const width = p.width ?? PIER_WIDTH;
  const beam = 1.5;
  out.column(p.x, p.z, p.bottom, p.top - beam * 0.6, p.heading, width);
  const f = [Math.sin(p.heading), 0, -Math.cos(p.heading)];
  const r = [Math.cos(p.heading), 0, Math.sin(p.heading)];
  const half = width * 0.55;
  const l = Math.min(left, -width / 2);
  const q = Math.max(right, width / 2);
  // Outline seen facing along the road, clockwise from the lower left of the column.
  const outline: [number, number][] = [
    [-width / 2, -beam],
    [l, -0.55],
    [l, 0.02],
    [q, 0.02],
    [q, -0.55],
    [width / 2, -beam],
  ];
  const at = ([o, h]: [number, number], d: number) => [
    p.x + r[0] * o + f[0] * d,
    p.top + h,
    p.z + r[2] * o + f[2] * d,
  ];
  for (const side of [-1, 1]) {
    const n = f.map((v) => v * side);
    const v = outline.map((c) => out.vertex(at(c, half * side), n, c));
    for (let i = 1; i < v.length - 1; i++) {
      if (side < 0) out.triangle(v[0], v[i + 1], v[i]);
      else out.triangle(v[0], v[i], v[i + 1]);
    }
  }
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    const l2 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nl = -(b[1] - a[1]) / l2;
    const nu = (b[0] - a[0]) / l2;
    const n = [r[0] * nl, nu, r[2] * nl];
    out.quad(
      out.vertex(at(a, -half), n, [0, a[0]]),
      out.vertex(at(b, -half), n, [0, b[0]]),
      out.vertex(at(b, half), n, [2 * half, b[0]]),
      out.vertex(at(a, half), n, [2 * half, a[0]]),
    );
  }
}

function addMarks(out: MeshBuilder, marks: readonly number[]): void {
  for (let i = 0; i < marks.length; i += 12) {
    const v = [0, 3, 6, 9].map((k) =>
      out.vertex(marks.slice(i + k, i + k + 3), [0, 1, 0], [0, 0], WHITE),
    );
    out.quad(v[0], v[1], v[2], v[3]);
  }
}

function addBarriers(out: MeshBuilder, piece: RoadPiece, frames: readonly number[]): void {
  const { left, right } = sectionEdges(piece.section);
  for (const range of piece.barriers) {
    const part = sliceFrames(frames, range.fromS, range.toS ?? Infinity);
    if (!part) continue;
    const a = range.side === 'left' ? left : right - PARAPET_WIDTH;
    const b = a + PARAPET_WIDTH;
    out.sweepProfile(part, [
      [a, 0],
      [a, PARAPET_HEIGHT],
      [b, PARAPET_HEIGHT],
      [b, 0],
    ]);
  }
}

function addMarkings(out: MeshBuilder, piece: RoadPiece): void {
  const strip = (frames: readonly number[], offset: number, style: MarkingStyle) =>
    out.sweep(
      frames,
      [offset - MARKING_WIDTH / 2, MARKING_LIFT],
      [offset + MARKING_WIDTH / 2, MARKING_LIFT],
      style === 'solid-yellow' ? YELLOW : WHITE,
    );
  const start = piece.frames[0];
  const end = piece.frames[piece.frames.length - FRAME_STRIDE];
  for (const { offset, style } of laneMarkings(piece.section)) {
    if (style !== 'dashed-white') {
      strip(piece.frames, offset, style);
      continue;
    }
    // Dashes are placed by road station, so the rhythm continues across sector boundaries.
    for (let k = Math.floor(start / DASH.period); k * DASH.period < end; k++) {
      const dash = sliceFrames(piece.frames, k * DASH.period, k * DASH.period + DASH.length);
      if (dash) strip(dash, offset, style);
    }
  }
}
