import {
  BufferAttribute,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Matrix4,
  PlaneGeometry,
  type Euler,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Rgb = readonly [number, number, number];

/** Gives every vertex one colour and one glow value (0 none, 1 lamp, 2 always). */
export function tinted(g: BufferGeometry, color: Rgb, glow = 0): BufferGeometry {
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  const glows = new Float32Array(n).fill(glow);
  for (let i = 0; i < n; i++) colors.set(color, i * 3);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.setAttribute('glow', new BufferAttribute(glows, 1));
  return g.index ? g.toNonIndexed() : g;
}

export function box(
  size: Rgb,
  at: Rgb,
  color: Rgb,
  options: { rotation?: Euler; glow?: number } = {},
): BufferGeometry {
  const g = new BoxGeometry(...size);
  if (options.rotation) g.applyMatrix4(new Matrix4().makeRotationFromEuler(options.rotation));
  g.translate(...at);
  return tinted(g, color, options.glow);
}

/** Upright cylinder standing on `at`. */
export function post(
  radius: number,
  height: number,
  at: Rgb,
  color: Rgb,
  top = radius,
  sides = 8,
): BufferGeometry {
  const g = new CylinderGeometry(top, radius, height, sides, 1);
  g.translate(at[0], at[1] + height / 2, at[2]);
  return tinted(g, color);
}

export function plane(width: number, height: number, matrix: Matrix4, color: Rgb, glow = 0) {
  const g = new PlaneGeometry(width, height);
  g.applyMatrix4(matrix);
  return tinted(g, color, glow);
}

export function merged(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts, false);
  if (!g) throw new Error('Parts have different attributes');
  parts.forEach((p) => p.dispose());
  g.computeBoundingSphere();
  return g;
}
