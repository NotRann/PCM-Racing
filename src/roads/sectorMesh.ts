import { quantize } from '../world/sectorGrid';
import { FRAME_STRIDE, type RoadPiece, type SectorTile } from '../world/worldFormat';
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
  concrete: MeshData | null;
  markings: MeshData | null;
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

const WHITE = [0.82, 0.82, 0.8] as const;
const YELLOW = [0.85, 0.58, 0.05] as const;

type ProfilePoint = readonly [lateral: number, height: number];

class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  private vertex(p: readonly number[], n: readonly number[], uv: readonly number[]): number {
    this.positions.push(quantize(p[0]), quantize(p[1]), quantize(p[2]));
    this.normals.push(n[0], n[1], n[2]);
    this.uvs.push(uv[0], uv[1]);
    return this.positions.length / 3 - 1;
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
      this.vertex(p, [0, 1, 0], [p[0], -p[2]]);
    }
    for (let i = 1; i < count - 1; i++) this.indices.push(first, first + i, first + i + 1);
  }

  column(x: number, z: number, bottom: number, top: number, heading: number, width: number): void {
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
      const a = this.vertex(corner(h, bottom), n, [0, bottom]);
      const b = this.vertex(corner(-h, bottom), n, [width, bottom]);
      const c = this.vertex(corner(-h, top), n, [width, top]);
      const d = this.vertex(corner(h, top), n, [0, top]);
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

  for (const piece of tile.roads) {
    const frames = detail === 'full' ? piece.frames : decimateFrames(piece.frames, 4);
    const { left, right } = sectionEdges(piece.section);
    pavement.sweep(frames, [left, 0], [right, 0]);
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
  for (const p of tile.piers) {
    concrete.column(p.x, p.z, p.bottom, p.top - DECK_THICKNESS / 2, p.heading, PIER_WIDTH);
  }
  return { pavement: pavement.build(), concrete: concrete.build(), markings: markings.build() };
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
