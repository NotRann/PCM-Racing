import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, float, mix, mod, select, step, vec3 } from 'three/tsl';
import { PHASE } from '../traffic/network';
import { always, bandMask } from './detailFade';
import type { WorldUniforms } from './materials';

type F = Node<'float'>;

/**
 * Traffic lights. Each instance carries its plan, and the colour follows from the same clock that
 * the traffic obeys (see lightAt), so what is shown is always what vehicles do.
 */
export function signalMaterial(uniforms: WorldUniforms): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.5 });
  const tint = attribute<'vec3'>('color', 'vec3');
  /** 1 red, 2 amber, 3 green, 0 for the housing. */
  const lamp = attribute<'float'>('glow', 'float') as unknown as F;
  const plan = attribute<'vec3'>('paint', 'vec3');
  const clock = uniforms.signalTime as unknown as F;
  const cycle = plan.x.mul(PHASE.total);
  const t = mod(clock.add(plan.z), cycle).sub(plan.y.mul(PHASE.total));
  const on = step(0, t).mul(float(1).sub(step(PHASE.green + PHASE.amber, t)));
  const green = on.mul(float(1).sub(step(PHASE.green, t)));
  const amber = on.sub(green);
  const red = float(1).sub(on);
  const is = (k: number) => step(k - 0.5, lamp).mul(float(1).sub(step(k + 0.5, lamp)));
  const lit = is(1).mul(red).add(is(2).mul(amber)).add(is(3).mul(green));
  const colour = select(
    lamp.lessThan(1.5),
    vec3(1, 0.035, 0.015),
    select(lamp.lessThan(2.5), vec3(1, 0.42, 0.02), vec3(0.03, 1, 0.38)),
  );
  const lens = step(0.5, lamp);
  material.colorNode = mix(tint, colour.mul(0.06), lens);
  material.emissiveNode = colour.mul(lit).mul(5);
  material.maskNode = bandMask();
  material.maskShadowNode = always();
  return material;
}
