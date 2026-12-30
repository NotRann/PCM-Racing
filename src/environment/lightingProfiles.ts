import { clamp, lerp } from '../core/math';

type Rgb = readonly [r: number, g: number, b: number];

/** Light at one height of the sun, clear sky, linear colours. */
export interface LightKey {
  /** Degrees above the horizon. */
  elevation: number;
  sun: Rgb;
  sunIntensity: number;
  /** Share of the sky's own light that reaches surfaces from all sides. */
  sky: number;
  /** Fill light from above and below: haze lit from behind, lit streets, twilight. */
  above: Rgb;
  below: Rgb;
  fill: number;
  haze: Rgb;
  /** Light added to the sky dome after sunset: overhead, at the horizon, and towards the sun. */
  zenith: Rgb;
  horizon: Rgb;
  afterglow: Rgb;
  exposure: number;
  /** 0 by day, 1 when street lamps, windows and head lights do all the work. */
  lamps: number;
}

/** A climate's daylight, from the deepest night to the highest sun. Data, not renderer code. */
export type LightingProfile = readonly LightKey[];

/**
 * Hazy tropical city near sea level. Sun colours follow the path of light through a warm, dusty
 * atmosphere; the rest is balanced by eye. No measurement of Bangkok's light stands behind it.
 */
export const TROPICAL_CITY: LightingProfile = [
  { elevation: -12, sun: [1, 0.3, 0.1], sunIntensity: 0, sky: 0.12, above: [0.62, 0.55, 0.54], below: [0.36, 0.29, 0.22], fill: 0.55, haze: [0.05, 0.039, 0.036], zenith: [0.004, 0.0048, 0.008], horizon: [0.05, 0.036, 0.031], afterglow: [0, 0, 0], exposure: 1.15, lamps: 1 },
  { elevation: -7, sun: [1, 0.3, 0.1], sunIntensity: 0, sky: 0.3, above: [0.42, 0.45, 0.62], below: [0.34, 0.28, 0.23], fill: 0.6, haze: [0.075, 0.066, 0.078], zenith: [0.011, 0.018, 0.044], horizon: [0.062, 0.05, 0.058], afterglow: [0.09, 0.032, 0.014], exposure: 1.3, lamps: 1 },
  { elevation: -4, sun: [1, 0.3, 0.1], sunIntensity: 0, sky: 0.6, above: [0.52, 0.55, 0.74], below: [0.34, 0.29, 0.26], fill: 0.85, haze: [0.16, 0.145, 0.175], zenith: [0.034, 0.055, 0.12], horizon: [0.13, 0.11, 0.13], afterglow: [0.36, 0.135, 0.05], exposure: 1.3, lamps: 0.85 },
  { elevation: -1, sun: [1, 0.32, 0.1], sunIntensity: 0, sky: 0.75, above: [0.72, 0.66, 0.72], below: [0.38, 0.32, 0.27], fill: 1.05, haze: [0.34, 0.27, 0.26], zenith: [0.05, 0.075, 0.14], horizon: [0.2, 0.15, 0.14], afterglow: [0.62, 0.25, 0.085], exposure: 1.12, lamps: 0.5 },
  { elevation: 1, sun: [1, 0.4, 0.15], sunIntensity: 0.55, sky: 0.75, above: [0.82, 0.71, 0.68], below: [0.42, 0.34, 0.27], fill: 1.0, haze: [0.46, 0.345, 0.285], zenith: [0.03, 0.045, 0.08], horizon: [0.13, 0.09, 0.075], afterglow: [0.42, 0.18, 0.06], exposure: 1.02, lamps: 0.22 },
  { elevation: 5, sun: [1, 0.55, 0.27], sunIntensity: 1.9, sky: 0.6, above: [0.86, 0.79, 0.76], below: [0.46, 0.37, 0.28], fill: 0.72, haze: [0.6, 0.485, 0.4], zenith: [0.035, 0.045, 0.06], horizon: [0.12, 0.09, 0.07], afterglow: [0.1, 0.045, 0.015], exposure: 0.88, lamps: 0 },
  { elevation: 11, sun: [1, 0.7, 0.44], sunIntensity: 3.3, sky: 0.42, above: [0.88, 0.85, 0.82], below: [0.48, 0.41, 0.32], fill: 0.5, haze: [0.63, 0.57, 0.52], zenith: [0.045, 0.052, 0.06], horizon: [0.12, 0.11, 0.1], afterglow: [0, 0, 0], exposure: 0.76, lamps: 0 },
  { elevation: 22, sun: [1, 0.83, 0.65], sunIntensity: 4.6, sky: 0.3, above: [0.88, 0.88, 0.87], below: [0.5, 0.45, 0.37], fill: 0.36, haze: [0.63, 0.63, 0.625], zenith: [0.03, 0.034, 0.038], horizon: [0.06, 0.06, 0.06], afterglow: [0, 0, 0], exposure: 0.68, lamps: 0 },
  { elevation: 50, sun: [1, 0.92, 0.82], sunIntensity: 5.7, sky: 0.24, above: [0.9, 0.92, 0.94], below: [0.52, 0.48, 0.41], fill: 0.32, haze: [0.62, 0.665, 0.7], zenith: [0, 0, 0], horizon: [0, 0, 0], afterglow: [0, 0, 0], exposure: 0.62, lamps: 0 },
]; // prettier-ignore

const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** The light at any height of the sun, smooth between the keys. */
export function lightAt(profile: LightingProfile, elevation: number): LightKey {
  const last = profile.length - 1;
  if (elevation <= profile[0].elevation) return profile[0];
  if (elevation >= profile[last].elevation) return profile[last];
  let i = 1;
  while (profile[i].elevation < elevation) i++;
  const [a, b] = [profile[i - 1], profile[i]];
  const x = clamp((elevation - a.elevation) / (b.elevation - a.elevation), 0, 1);
  const out: Record<string, number | Rgb> = {};
  for (const key of Object.keys(a) as (keyof LightKey)[]) {
    const [p, q] = [a[key], b[key]];
    out[key] = typeof p === 'number' ? lerp(p, q as number, x) : mixRgb(p, q as Rgb, x);
  }
  return out as unknown as LightKey;
}
