import { Color, MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  attribute,
  float,
  mix,
  normalWorld,
  positionLocal,
  smoothstep,
  step,
  vec3,
} from 'three/tsl';
import type { WorldUniforms } from './materials';
import { PART } from './carBody';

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

/**
 * One material for a whole car; `part` tells paint from glass and lamps. Per car: `paint` and
 * `lower` colours, and `lights` with brake, indicator (-1, 0, 1) and head lamps.
 */
export function carMaterial(uniforms: WorldUniforms, parked = false): MeshPhysicalNodeMaterial {
  const m = new MeshPhysicalNodeMaterial();
  const night = uniforms.night as unknown as ReturnType<typeof float>;
  const part = attribute<'float'>('part', 'float');
  const paint = attribute<'vec3'>('paint', 'vec3');
  const lower = attribute<'vec3'>('lower', 'vec3');
  const lights = attribute<'vec3'>('lights', 'vec3');
  const is = (value: number) => step(value - 0.5, part).mul(step(part, value + 0.5));
  const body = mix(lower, paint, smoothstep(0.78, 0.8, positionLocal.y));
  const dust = smoothstep(0.75, 0.2, positionLocal.y).mul(0.35);
  const skin = mix(body, vec3(0.17, 0.15, 0.125), dust);
  const glass = is(PART.glass);
  const head = is(PART.head);
  const tail = is(PART.tail);
  m.colorNode = skin
    .mul(is(PART.paint))
    .add(vec3(0.62, 0.62, 0.6).mul(is(PART.tint)))
    .add(vec3(0.013, 0.016, 0.018).mul(glass))
    .add(vec3(0.016).mul(is(PART.trim)))
    .add(vec3(0.55, 0.57, 0.6).mul(head))
    .add(vec3(0.3, 0.012, 0.01).mul(tail))
    .add(vec3(0.42, 0.43, 0.44).mul(is(PART.rim)))
    .add(vec3(0.72, 0.72, 0.68).mul(is(PART.plate)));
  m.roughnessNode = float(0.42)
    .mul(is(PART.paint))
    .add(glass.mul(0.05))
    .add(is(PART.trim).mul(0.78))
    .add(head.add(tail).mul(0.14))
    .add(is(PART.rim).mul(0.32))
    .add(is(PART.plate).add(is(PART.tint)).mul(0.55));
  m.metalnessNode = is(PART.rim).mul(0.85).add(is(PART.paint).mul(0.12));
  m.clearcoatNode = is(PART.paint).mul(dust.mul(-1.6).add(0.9));
  m.clearcoatRoughnessNode = float(0.08);
  if (parked) return m;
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
    .add(amber.mul(head.add(tail)).mul(side).mul(5))
    .mul(facing);
  return m;
}
