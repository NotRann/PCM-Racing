/** Minimal double-precision vector used by all simulation code (no renderer types). */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Wraps an angle in radians to (-PI, PI]. */
export function wrapAngle(a: number): number {
  const r = a % (2 * Math.PI);
  if (r > Math.PI) return r - 2 * Math.PI;
  if (r <= -Math.PI) return r + 2 * Math.PI;
  return r;
}

export const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

/** Frame-rate independent exponential smoothing factor for a given time constant. */
export const smoothing = (dt: number, timeConstant: number): number =>
  timeConstant <= 0 ? 1 : 1 - Math.exp(-dt / timeConstant);
