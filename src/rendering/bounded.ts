import { output, vec4 } from 'three/tsl';
import type { NodeMaterial } from 'three/webgpu';

/** Brighter than anything that is looked at; far below 65504, the largest half-precision number. */
const BRIGHTEST = 60;

/**
 * Keeps a low sun in smooth glass from overflowing. One infinite pixel in the picture of the
 * surroundings spreads over all of it when it is blurred, and everything shiny turns black.
 */
export function bounded<T extends NodeMaterial>(m: T): T {
  m.outputNode = vec4(output.rgb.clamp(0, BRIGHTEST), output.a);
  return m;
}
