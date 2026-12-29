import type { Vec3 } from '../core/math';
import { SECTOR_SIZE } from '../world/sectorGrid';

/**
 * GPUs work in 32-bit floats, which are too coarse for a country-sized world. World positions stay
 * in 64-bit; the renderer draws everything relative to this origin, which follows the camera.
 */
export class FloatingOrigin {
  x = 0;
  z = 0;
  shifts = 0;

  /** Returns true when the origin moved and every root object must be repositioned. */
  follow(camera: Pick<Vec3, 'x' | 'z'>): boolean {
    if (Math.max(Math.abs(camera.x - this.x), Math.abs(camera.z - this.z)) < SECTOR_SIZE * 1.5) {
      return false;
    }
    // Whole sectors only, so sector offsets remain exact integers.
    this.x = Math.round(camera.x / SECTOR_SIZE) * SECTOR_SIZE;
    this.z = Math.round(camera.z / SECTOR_SIZE) * SECTOR_SIZE;
    this.shifts++;
    return true;
  }

  toRender(p: Vec3): [number, number, number] {
    return [p.x - this.x, p.y, p.z - this.z];
  }
}
