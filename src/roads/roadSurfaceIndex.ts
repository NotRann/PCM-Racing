import type { SurfaceQuery, SurfaceSample } from '../physics/types';
import type { SectorConsumer } from '../world/sectorStreamer';
import {
  SECTOR_SIZE,
  parseSectorId,
  sectorAt,
  sectorId,
  sectorOrigin,
  type SectorId,
} from '../world/sectorGrid';
import {
  FRAME_STRIDE,
  type JunctionPatch,
  type RoadPiece,
  type SectorTile,
} from '../world/worldFormat';
import { sectionEdges } from './model';
import { rightOf } from './referenceCurve';

interface IndexedPiece {
  piece: RoadPiece;
  left: number;
  right: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface IndexedSector {
  tile: SectorTile;
  origin: { x: number; z: number };
  pieces: IndexedPiece[];
  junctions: { patch: JunctionPatch; box: [number, number, number, number] }[];
}

/** Metres that a surface may reach beyond the sector it is filed under. */
const OVERHANG = 95;
const END_TOLERANCE = 0.05;
/** Roads built side by side may leave hairline gaps, which a tyre would bridge. */
const EDGE_TOLERANCE = 0.25;

/**
 * Drivable surface of the active sectors, for physics. Handles stacked roads: the highest surface
 * not above `maxY` wins, so a car under an expressway stays on the street.
 */
export class RoadSurfaceIndex implements SurfaceQuery, SectorConsumer {
  private readonly sectors = new Map<SectorId, IndexedSector>();

  activateSector(tile: SectorTile): void {
    this.sectors.set(tile.id, {
      tile,
      origin: sectorOrigin(parseSectorId(tile.id)),
      pieces: tile.roads.map(indexPiece),
      junctions: tile.junctions.map((patch) => {
        const xs = patch.outline.filter((_, i) => i % 3 === 0);
        const zs = patch.outline.filter((_, i) => i % 3 === 2);
        return { patch, box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
      }),
    });
  }

  deactivateSector(id: SectorId): void {
    this.sectors.delete(id);
  }

  sample(x: number, z: number, maxY: number): SurfaceSample | null {
    const here = sectorAt(x, z);
    const home = this.sectors.get(sectorId(here));
    if (!home) return null;
    let best: SurfaceSample | null = null;
    const consider = (candidate: SurfaceSample) => {
      if (candidate.height <= maxY && (!best || candidate.height > best.height)) best = candidate;
    };
    // A wide road or a junction can overhang its sector, so look slightly beyond the boundary.
    const x0 = sectorOrigin(here).x;
    const z0 = sectorOrigin(here).z;
    for (let n = 0; n < 9; n++) {
      const [i, k] = [(n % 3) - 1, Math.floor(n / 3) - 1];
      if (i < 0 && x - x0 > OVERHANG) continue;
      if (i > 0 && x0 + SECTOR_SIZE - x > OVERHANG) continue;
      if (k < 0 && z - z0 > OVERHANG) continue;
      if (k > 0 && z0 + SECTOR_SIZE - z > OVERHANG) continue;
      const sector = i === 0 && k === 0 ? home : this.sectors.get(sectorId({ ix: here.ix + i, iz: here.iz + k })); // prettier-ignore
      if (!sector) continue;
      const lx = x - sector.origin.x;
      const lz = z - sector.origin.z;
      for (const p of sector.pieces) {
        if (lx < p.minX || lx > p.maxX || lz < p.minZ || lz > p.maxZ) continue;
        const hit = samplePiece(p, lx, lz);
        if (hit) consider(hit);
      }
      for (const { patch: j, box } of sector.junctions) {
        if (lx < box[0] || lx > box[1] || lz < box[2] || lz > box[3]) continue;
        const height = heightOnConvexPatch(j.outline, lx, lz);
        if (height !== null) {
          consider({ height, normal: UP, surface: j.surface, roadId: null });
        }
      }
    }
    return (
      best ?? {
        height: home.tile.groundElevation,
        normal: UP,
        surface: 'ground',
        roadId: null,
      }
    );
  }
}

const UP = { x: 0, y: 1, z: 0 };

function indexPiece(piece: RoadPiece): IndexedPiece {
  const { left, right } = piece.edges
    ? {
        left: Math.min(...piece.edges.filter((_, i) => i % 2 === 0)) - EDGE_TOLERANCE,
        right: Math.max(...piece.edges.filter((_, i) => i % 2 === 1)) + EDGE_TOLERANCE,
      }
    : sectionEdges(piece.section);
  const reach = Math.max(Math.abs(left), Math.abs(right));
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < piece.frames.length; i += FRAME_STRIDE) {
    minX = Math.min(minX, piece.frames[i + 1]);
    maxX = Math.max(maxX, piece.frames[i + 1]);
    minZ = Math.min(minZ, piece.frames[i + 3]);
    maxZ = Math.max(maxZ, piece.frames[i + 3]);
  }
  return {
    piece,
    left,
    right,
    minX: minX - reach,
    maxX: maxX + reach,
    minZ: minZ - reach,
    maxZ: maxZ + reach,
  };
}

function samplePiece(p: IndexedPiece, x: number, z: number): SurfaceSample | null {
  const f = p.piece.frames;
  let bestDistance = Infinity;
  let bestIndex = -1;
  let bestT = 0;
  let overrun = 0;
  for (let i = 0; i + FRAME_STRIDE < f.length; i += FRAME_STRIDE) {
    const dx = f[i + FRAME_STRIDE + 1] - f[i + 1];
    const dz = f[i + FRAME_STRIDE + 3] - f[i + 3];
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq === 0) continue;
    const raw = ((x - f[i + 1]) * dx + (z - f[i + 3]) * dz) / lengthSq;
    const t = Math.min(1, Math.max(0, raw));
    const distance = Math.hypot(x - f[i + 1] - dx * t, z - f[i + 3] - dz * t);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = i;
      bestT = t;
      overrun = Math.abs(raw - t) * Math.sqrt(lengthSq);
    }
  }
  if (bestIndex < 0) return null;
  const isEnd =
    (bestIndex === 0 && bestT === 0) || (bestIndex + 2 * FRAME_STRIDE >= f.length && bestT === 1);
  if (isEnd && overrun > (p.piece.edges ? EDGE_TOLERANCE * 4 : END_TOLERANCE)) return null;

  const a = bestIndex;
  const b = bestIndex + FRAME_STRIDE;
  const mix = (k: number) => f[a + k] + (f[b + k] - f[a + k]) * bestT;
  const tangent = { x: mix(4), y: mix(5), z: mix(6) };
  const r = rightOf(tangent);
  const lateral = (x - mix(1)) * r.x + (z - mix(3)) * r.z;
  if (lateral < p.left || lateral > p.right) return null;
  const { edges } = p.piece;
  if (edges) {
    const k = (a / FRAME_STRIDE) * 2;
    const left = edges[k] + (edges[k + 2] - edges[k]) * bestT;
    const right = edges[k + 1] + (edges[k + 3] - edges[k + 1]) * bestT;
    if (lateral < left - EDGE_TOLERANCE || lateral > right + EDGE_TOLERANCE) return null;
  }
  const h = Math.hypot(tangent.x, tangent.z) || 1;
  const n = Math.hypot(h, tangent.y) || 1;
  return {
    height: mix(2),
    normal: {
      x: (-tangent.x / h) * (tangent.y / n),
      y: h / n,
      z: (-tangent.z / h) * (tangent.y / n),
    },
    surface: p.piece.surface,
    roadId: p.piece.roadId,
  };
}

/** Height from the triangle fan used for rendering, or null outside the outline. */
function heightOnConvexPatch(outline: readonly number[], x: number, z: number): number | null {
  const at = (i: number) => outline.slice(i * 3, i * 3 + 3);
  const a = at(0);
  for (let i = 1; i < outline.length / 3 - 1; i++) {
    const b = at(i);
    const c = at(i + 1);
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
    const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    const w = 1 - u - v;
    if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) return u * a[1] + v * b[1] + w * c[1];
  }
  return null;
}
