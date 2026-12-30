import { Matrix4, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { smoothstep, uv, vec3 } from 'three/tsl';

/** The dark patch under a vehicle, where neither sky nor sun gets in. One metre square. */
export function createContact(): { geometry: PlaneGeometry; material: MeshBasicNodeMaterial } {
  const material = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }); // prettier-ignore
  const p = uv().sub(0.5).abs();
  material.colorNode = vec3(0.004, 0.004, 0.005);
  material.opacityNode = smoothstep(0.5, 0.3, p.x)
    .mul(smoothstep(0.5, 0.4, p.y))
    .mul(0.78);
  const geometry = new PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  return { geometry, material };
}

const scale = new Matrix4();
/** Fits the patch to a vehicle that stands at `m`. */
export function contactMatrix(m: Matrix4, size: { width: number; length: number }): Matrix4 {
  scale.makeScale(size.width * 1.16, 1, size.length * 1.05).setPosition(0, 0.025, 0);
  return new Matrix4().multiplyMatrices(m, scale);
}
