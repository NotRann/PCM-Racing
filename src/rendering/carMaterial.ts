import { Color, MeshPhysicalNodeMaterial, Vector3, Vector4 } from 'three/webgpu';
import {
  attribute,
  float,
  fract,
  int,
  mix,
  normalWorld,
  positionLocal,
  sin,
  smoothstep,
  step,
  uniform,
  uniformArray,
  varying,
  vec3,
} from 'three/tsl';
import type { WorldUniforms } from './materials';

/** Kinds of surface, in the order of PARTS in tools/vehicles/kit.py. */
export const PARTS = [
  'paint', 'glass', 'trim', 'head', 'tail', 'rim', 'plate', 'tint', 'gap', 'chrome', 'lens',
  'rubber', 'cabin', 'fabric', 'roofliner', 'display', 'mirror', 'metal', 'signal', 'lower',
] as const; // prettier-ignore
export type Part = (typeof PARTS)[number];
export const partIndex = (name: Part): number => PARTS.indexOf(name);

/** Linear colour, roughness and metalness of each kind. */
const LOOK: Record<Part, [r: number, g: number, b: number, rough: number, metal: number]> = {
  paint: [1, 1, 1, 0.36, 0.3],
  glass: [0.012, 0.015, 0.017, 0.04, 0],
  trim: [0.016, 0.016, 0.017, 0.62, 0],
  head: [0.62, 0.64, 0.66, 0.12, 0.2],
  tail: [0.3, 0.008, 0.008, 0.12, 0],
  rim: [0.4, 0.41, 0.43, 0.28, 0.85],
  plate: [0.7, 0.7, 0.66, 0.5, 0],
  tint: [0.6, 0.6, 0.57, 0.5, 0.1],
  gap: [0.004, 0.004, 0.004, 0.95, 0],
  chrome: [0.6, 0.61, 0.63, 0.12, 0.95],
  lens: [0.8, 0.84, 0.88, 0.03, 0],
  rubber: [0.013, 0.013, 0.014, 0.86, 0],
  cabin: [0.03, 0.03, 0.032, 0.68, 0],
  fabric: [0.042, 0.041, 0.044, 0.93, 0],
  roofliner: [0.36, 0.345, 0.32, 0.95, 0],
  display: [0.01, 0.01, 0.012, 0.2, 0],
  mirror: [0.7, 0.72, 0.74, 0.03, 1],
  metal: [0.22, 0.22, 0.23, 0.42, 0.85],
  signal: [0.7, 0.2, 0.01, 0.25, 0],
  lower: [1, 1, 1, 0.45, 0.1],
};

/** Shares of paint colours by eye: white, silver, grey and black make up most of the traffic. */
const PAINTS: [share: number, color: number][] = [
  [0.27, 0xe9e8e4], [0.14, 0x9da1a3], [0.13, 0x54585b], [0.19, 0x111214], [0.06, 0x7d0f12],
  [0.05, 0x16305e], [0.05, 0xb9ad97], [0.04, 0x3f2f25], [0.03, 0x1f4c3a], [0.04, 0xc7a11e],
]; // prettier-ignore

export function paintFor(pick: number): Color {
  let left = pick % 1;
  for (const [share, hex] of PAINTS) {
    left -= share;
    if (left <= 0) return new Color(hex);
  }
  return new Color(PAINTS[0][1]);
}

/** Values of a single car that is not drawn as an instance. */
export interface CarState {
  paint: { value: Color };
  /** Brake, indicator (-1, 0, 1) and head lamps. */
  lights: { value: Vector3 };
}
export const carState = (): CarState => ({
  paint: uniform(new Color()) as unknown as CarState['paint'],
  lights: uniform(new Vector3()) as unknown as CarState['lights'],
});

/**
 * One material for a whole vehicle: the attribute `surface` says for each point what it is made of
 * and how much sky it sees. Colours and lamps come from instance data, or from `own`.
 */
export function carMaterial(
  uniforms: WorldUniforms,
  options: { parked?: boolean; own?: CarState; cabin?: boolean } = {},
): MeshPhysicalNodeMaterial {
  const m = new MeshPhysicalNodeMaterial();
  const night = uniforms.night as unknown as ReturnType<typeof float>;
  const wet = uniforms.wetness as unknown as ReturnType<typeof float>;
  const surface = attribute<'vec2'>('surface', 'vec2');
  const kind = int(surface.x.add(0.5));
  const looks = uniformArray(PARTS.map((p) => new Vector4(...LOOK[p].slice(0, 4))));
  const metals = uniformArray(PARTS.map((p) => new Vector4(LOOK[p][4], 0, 0, 0)));
  const look = varying(looks.element(kind) as unknown as ReturnType<typeof vec3>) as unknown as {
    rgb: ReturnType<typeof vec3>;
    w: ReturnType<typeof float>;
  };
  const metal = varying((metals.element(kind) as unknown as ReturnType<typeof vec3>).x);
  const open = surface.y;
  const part = surface.x;
  const is = (name: Part) => {
    const i = partIndex(name);
    return step(i - 0.5, part).mul(step(part, i + 0.5));
  };
  const paint = options.own
    ? (options.own.paint as unknown as ReturnType<typeof vec3>)
    : attribute<'vec3'>('paint', 'vec3');
  const lower = options.own ? paint : attribute<'vec3'>('lower', 'vec3');
  const lights = options.own
    ? (options.own.lights as unknown as ReturnType<typeof vec3>)
    : attribute<'vec3'>('lights', 'vec3');

  const painted = is('paint');
  const second = is('lower');
  const body = mix(lower, paint, smoothstep(0.78, 0.8, positionLocal.y));
  // Road film grows towards the sills; it is dull and hides the clear coat.
  const speck = fract(sin(positionLocal.z.mul(23.1).floor().add(positionLocal.y.mul(17.7).floor().mul(7.3))).mul(437.5)); // prettier-ignore
  const dust = options.cabin
    ? float(0)
    : smoothstep(0.85, 0.2, positionLocal.y)
        .mul(speck.mul(0.12).add(0.3))
        .mul(is('glass').oneMinus())
        .mul(wet.mul(0.6).oneMinus());
  const base = look.rgb
    .mul(painted.add(second).oneMinus())
    .add(body.mul(painted))
    .add(lower.mul(second));
  m.colorNode = mix(base, vec3(0.16, 0.142, 0.118), dust).mul(mix(float(0.42), float(1), open));
  m.roughnessNode = mix(look.w, float(0.9), dust.mul(0.8));
  m.metalnessNode = metal.mul(dust.oneMinus());
  // Under the roof only what comes through the windows is left of the sky.
  m.aoNode = options.cabin ? open.mul(open).mul(0.3) : open;
  // Paint seen at a flat angle would otherwise mirror the haze like chrome.
  m.specularIntensityNode = mix(float(1), float(0.45), painted);
  if (!options.cabin) {
    m.clearcoatNode = painted.add(second).mul(0.75).add(is('glass').mul(0.6)).mul(dust.mul(-2).add(1)).clamp(0, 1); // prettier-ignore
    m.clearcoatRoughnessNode = mix(float(0.05), float(0.02), wet);
  }
  if (options.parked) return m;
  const head = is('head');
  const tail = is('tail');
  const signal = is('signal');
  const amber = vec3(1, 0.36, 0.02);
  const side = step(0, positionLocal.x.mul(lights.y)).mul(step(0.5, lights.y.abs()));
  const facing = normalWorld.y.mul(0.2).add(1);
  m.emissiveNode = vec3(1, 0.93, 0.8)
    .mul(head)
    .mul(lights.z.mul(night.mul(9).add(1.2)))
    .add(
      vec3(1, 0.02, 0.012)
        .mul(tail)
        .mul(lights.x.mul(5).add(lights.z.mul(night).mul(1.1))),
    )
    .add(
      amber
        .mul(signal.add(tail.mul(0.7)))
        .mul(side)
        .mul(5),
    )
    .mul(facing);
  return m;
}
