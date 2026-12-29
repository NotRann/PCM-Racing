import { PointLight, type Scene } from 'three/webgpu';
import type { Vec3 } from '../core/math';
import type { FloatingOrigin } from './floatingOrigin';

/** Metres over which a lamp fades as another takes its place. */
const FADE = 18;

/**
 * Brightness of the `count` nearest lamps. The furthest of them fades out before it is swapped,
 * so lights never switch while driving. Distances must be sorted.
 */
export function lampShares(distances: readonly number[], count: number): number[] {
  const edge = distances[count] ?? Infinity;
  return distances.slice(0, count).map((d) => Math.min(1, Math.max(0, (edge - d) / FADE)));
}

/**
 * Real lights at the few lamps nearest to the driver. The road's own pools of light are part of
 * its surface; these add the shine on wet asphalt, paint and glass.
 */
export class StreetLights {
  private readonly lights: PointLight[];

  constructor(scene: Scene, count: number) {
    this.lights = Array.from({ length: count }, () => {
      const l = new PointLight(0xffd3a1, 0, 46, 1.7);
      scene.add(l);
      return l;
    });
  }

  get count(): number {
    return this.lights.length;
  }

  /** `heads` are lamp heads in world coordinates, nearest first, one more than there are lights. */
  update(heads: readonly { at: Vec3; distance: number }[], night: number, origin: FloatingOrigin) {
    const shares = lampShares(
      heads.map((h) => h.distance),
      this.lights.length,
    );
    this.lights.forEach((l, i) => {
      const h = heads[i];
      l.intensity = h ? 95 * night * shares[i] : 0;
      if (h) l.position.set(...origin.toRender(h.at));
    });
  }

  dispose(): void {
    this.lights.forEach((l) => l.removeFromParent());
  }
}
