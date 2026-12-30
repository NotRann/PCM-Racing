import { FRAME_STRIDE, type SectorTile } from '../world/worldFormat';
import { sectorOrigin, parseSectorId, type SectorId } from '../world/sectorGrid';
import type { SectorConsumer } from '../world/sectorStreamer';
import type { WallSegment } from './types';

const CELL = 32;
/** Cars collide with the foot of a parapet, not with its middle. */
const PARAPET_HALF = 0.1;

/** Barriers of the active sectors, in a grid for quick lookup. World coordinates. */
export class WallIndex implements SectorConsumer {
  private readonly cells = new Map<string, WallSegment[]>();
  private readonly bySector = new Map<SectorId, { key: string; wall: WallSegment }[]>();

  activateSector(tile: SectorTile): void {
    const origin = sectorOrigin(parseSectorId(tile.id));
    const own: { key: string; wall: WallSegment }[] = [];
    const add = (a: readonly number[], b: readonly number[], half: number) => {
      const wall: WallSegment = {
        ax: a[0] + origin.x,
        az: a[2] + origin.z,
        bx: b[0] + origin.x,
        bz: b[2] + origin.z,
        y: (a[1] + b[1]) / 2,
        half,
      };
      const x0 = Math.floor(Math.min(wall.ax, wall.bx) / CELL);
      const x1 = Math.floor(Math.max(wall.ax, wall.bx) / CELL);
      const z0 = Math.floor(Math.min(wall.az, wall.bz) / CELL);
      const z1 = Math.floor(Math.max(wall.az, wall.bz) / CELL);
      for (let i = x0; i <= x1; i++) {
        for (let j = z0; j <= z1; j++) {
          const key = `${i},${j}`;
          const cell = this.cells.get(key);
          if (cell) cell.push(wall);
          else this.cells.set(key, [wall]);
          own.push({ key, wall });
        }
      }
    };
    for (const piece of tile.roads) {
      const { edges, frames: f } = piece;
      if (!edges) continue;
      for (const b of piece.barriers) {
        const side = b.side === 'left' ? 0 : 1;
        let previous: number[] | null = null;
        for (let i = 0; i < f.length / FRAME_STRIDE; i++) {
          const k = i * FRAME_STRIDE;
          if (f[k] < b.fromS - 5 || f[k] > (b.toS ?? Infinity) + 5) {
            previous = null;
            continue;
          }
          const h = Math.hypot(f[k + 4], f[k + 6]) || 1;
          const o = edges[i * 2 + side] + (side ? PARAPET_HALF : -PARAPET_HALF);
          const p = [f[k + 1] - (f[k + 6] / h) * o, f[k + 2], f[k + 3] + (f[k + 4] / h) * o];
          // Only whole intervals inside the range; the ends of a range are cut at its stations.
          const inside = f[k] >= b.fromS - 1e-3 && f[k] <= (b.toS ?? Infinity) + 1e-3;
          if (previous && inside) add(previous, p, PARAPET_HALF);
          previous = inside ? p : null;
        }
      }
    }
    // Buildings close to a road stop a car; those further back cannot be reached.
    for (const { ring, near } of tile.scenery?.buildings ?? []) {
      if (!near) continue;
      for (let i = 0; i < ring.length; i += 2) {
        const j = (i + 2) % ring.length;
        const y = tile.groundElevation + 0.1;
        add([ring[i], y, ring[i + 1]], [ring[j], y, ring[j + 1]], 0.05);
      }
    }
    for (const w of tile.scenery?.walls ?? []) {
      for (let i = 3; i < w.path.length; i += 3) {
        add(w.path.slice(i - 3, i), w.path.slice(i, i + 3), w.thickness / 2);
      }
    }
    this.bySector.set(tile.id, own);
  }

  deactivateSector(id: SectorId): void {
    for (const { key, wall } of this.bySector.get(id) ?? []) {
      const cell = this.cells.get(key);
      if (!cell) continue;
      const left = cell.filter((w) => w !== wall);
      if (left.length > 0) this.cells.set(key, left);
      else this.cells.delete(key);
    }
    this.bySector.delete(id);
  }

  /** Walls near a point whose foot is about level with `y`. */
  near(x: number, z: number, y: number, reach: number): WallSegment[] {
    const out = new Set<WallSegment>();
    for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) {
      for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) {
        for (const w of this.cells.get(`${i},${j}`) ?? []) {
          if (Math.abs(w.y - y) > 1.6) continue;
          if (distance(w, x, z) <= reach) out.add(w);
        }
      }
    }
    return [...out];
  }
}

function distance(w: WallSegment, x: number, z: number): number {
  const dx = w.bx - w.ax;
  const dz = w.bz - w.az;
  const t = ((x - w.ax) * dx + (z - w.az) * dz) / (dx * dx + dz * dz || 1);
  const u = Math.min(1, Math.max(0, t));
  return Math.hypot(x - w.ax - dx * u, z - w.az - dz * u);
}
