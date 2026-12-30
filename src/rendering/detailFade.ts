import { BufferGeometry, InstancedBufferAttribute, type Node } from 'three/webgpu';
import {
  attribute,
  bool,
  cameraPosition,
  distance,
  float,
  fract,
  positionWorld,
  screenCoordinate,
  smoothstep,
} from 'three/tsl';

/** Metres before and after a change of detail in which both versions are drawn, each in part. */
export const BLEND = 6;

/**
 * Levels of detail to draw at a distance, given the distances where one gives way to the next.
 * Near a change there are two of them.
 */
export function levelsAt(distance: number, edges: readonly number[], slack = 0): number[] {
  const out: number[] = [];
  for (let i = 0; i <= edges.length; i++) {
    const from = i === 0 ? -Infinity : edges[i - 1] - BLEND - slack;
    const to = i === edges.length ? Infinity : edges[i] + BLEND + slack;
    if (distance >= from && distance < to) out.push(i);
  }
  return out;
}

/** Tells a level where it appears and where it goes; 0 for never. */
export function setBand(g: BufferGeometry, count: number, from: number, to: number): void {
  const band = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) band.set([from, to], i * 2);
  g.setAttribute('band', new InstancedBufferAttribute(band, 2));
}

const pattern = () =>
  fract(
    fract(screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715))).mul(
      52.9829189,
    ),
  );

/**
 * Leaves out a share of the pixels, in a fine fixed pattern, while one level gives way to another.
 * Both use the same pattern, so together they cover every pixel once. Nothing is transparent and
 * nothing has to be sorted.
 */
export function bandMask(): Node<'bool'> {
  const band = attribute<'vec2'>('band', 'vec2');
  const noise = pattern();
  const d = distance(positionWorld, cameraPosition);
  const gone = (edge: Node<'float'>) => smoothstep(edge.sub(BLEND), edge.add(BLEND), d);
  const appears = band.x.lessThan(0.5).or(noise.lessThan(gone(band.x as unknown as Node<'float'>)));
  const stays = band.y.lessThan(0.5).or(noise.greaterThanEqual(gone(band.y as unknown as Node<'float'>))); // prettier-ignore
  return appears.and(stays) as unknown as Node<'bool'>;
}

/** The same for things that have no simpler version: they thin out before `edge` metres. */
export const goneAt = (edge: number): Node<'bool'> => pattern().greaterThanEqual(smoothstep(edge - 3 * BLEND, edge, distance(positionWorld, cameraPosition))) as unknown as Node<'bool'>; // prettier-ignore

/** Shadows are drawn from the sun, whose distance says nothing about detail. */
export const always = (): Node<'bool'> => bool(true).and(float(1).greaterThan(0)) as unknown as Node<'bool'>; // prettier-ignore
