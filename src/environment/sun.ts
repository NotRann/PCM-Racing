import type { Vec3 } from '../core/math';
import type { GeoPoint } from '../geography/transverseMercator';

export interface SunPosition {
  /** Radians above the horizon (negative at night), without refraction. */
  elevation: number;
  /** Radians clockwise from true north. */
  azimuth: number;
}

const DEG = Math.PI / 180;

/** Low-precision solar position (Astronomical Almanac formula, about 0.01 degrees, 1950-2050). */
export function sunPosition(date: Date, at: GeoPoint): SunPosition {
  const days = date.getTime() / 86400000 + 2440587.5 - 2451545;
  const meanLongitude = 280.46 + 0.9856474 * days;
  const meanAnomaly = (357.528 + 0.9856003 * days) * DEG;
  const eclipticLongitude =
    (meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * DEG;
  const obliquity = (23.439 - 0.0000004 * days) * DEG;
  const rightAscension = Math.atan2(
    Math.cos(obliquity) * Math.sin(eclipticLongitude),
    Math.cos(eclipticLongitude),
  );
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
  const siderealDegrees = 280.46061837 + 360.98564736629 * days + at.lon;
  const hourAngle = siderealDegrees * DEG - rightAscension;
  const lat = at.lat * DEG;
  const elevation = Math.asin(
    Math.sin(lat) * Math.sin(declination) +
      Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle),
  );
  const azimuth = Math.atan2(
    -Math.sin(hourAngle),
    Math.tan(declination) * Math.cos(lat) - Math.sin(lat) * Math.cos(hourAngle),
  );
  return { elevation, azimuth: (azimuth + 2 * Math.PI) % (2 * Math.PI) };
}

/** Unit vector pointing from the ground towards the sun, in world axes. */
export function sunDirection({ elevation, azimuth }: SunPosition): Vec3 {
  const h = Math.cos(elevation);
  return { x: h * Math.sin(azimuth), y: Math.sin(elevation), z: -h * Math.cos(azimuth) };
}
