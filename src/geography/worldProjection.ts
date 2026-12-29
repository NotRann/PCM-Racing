import type { Vec3 } from '../core/math';
import { TransverseMercator, type GeoPoint } from './transverseMercator';

/**
 * The single datum shared by every PCM Racing world tile.
 *
 * lon0/lat0 are round numbers near central Bangkok, chosen only to keep distortion low there.
 * They do not mark a landmark. Changing them invalidates all compiled world data.
 */
export const BANGKOK_PROJECTION_PARAMS = {
  lon0: 100.55,
  lat0: 13.75,
  k0: 1,
  falseEast: 0,
  falseNorth: 0,
} as const;

/** World axes: +X east, +Y up, -Z north (right-handed), in metres. */
export class WorldProjection {
  private readonly projection = new TransverseMercator(BANGKOK_PROJECTION_PARAMS);

  /** `elevation` is metres above the vertical datum named in docs/GEOGRAPHIC_DATA.md. */
  toWorld(point: GeoPoint, elevation = 0): Vec3 {
    const { east, north } = this.projection.forward(point);
    return { x: east, y: elevation, z: -north };
  }

  toGeo(world: Pick<Vec3, 'x' | 'z'>): GeoPoint {
    return this.projection.inverse({ east: world.x, north: -world.z });
  }
}
