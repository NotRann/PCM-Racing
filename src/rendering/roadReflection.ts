import {
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  PerspectiveCamera,
  Plane,
  RenderTarget,
  Vector3,
  Vector4,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import { uniform } from 'three/tsl';

import { SIGNS } from './skyLighting';

/** A matrix that mirrors points in a plane. */
export function mirrorMatrix(plane: Plane): Matrix4 {
  const { normal: n, constant: d } = plane;
  return new Matrix4().set(
    1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, -2 * n.x * d,
    -2 * n.y * n.x, 1 - 2 * n.y * n.y, -2 * n.y * n.z, -2 * n.y * d,
    -2 * n.z * n.x, -2 * n.z * n.y, 1 - 2 * n.z * n.z, -2 * n.z * d,
    0, 0, 0, 1,
  ); // prettier-ignore
}

/**
 * Moves the near plane of a projection onto `plane` (view space, normal towards what is kept), so
 * that nothing behind it is drawn. After E. Lengyel, for all three depth conventions.
 */
export function clipProjection(
  projection: Matrix4,
  plane: Vector4,
  depth: 'reversed' | 'zero-to-one' | 'symmetric',
): void {
  const far = depth === 'reversed' ? 0 : 1;
  const corner = new Vector4(Math.sign(plane.x), Math.sign(plane.y), far, 1).applyMatrix4(
    projection.clone().invert(),
  );
  const e = projection.elements;
  const scale = (depth === 'symmetric' ? 2 : 1) / plane.dot(corner);
  const row = [plane.x, plane.y, plane.z, plane.w].map((v) => v * scale);
  const w = [e[3], e[7], e[11], e[15]];
  const z =
    depth === 'reversed'
      ? row.map((v, i) => w[i] - v)
      : depth === 'symmetric'
        ? row.map((v, i) => v - w[i])
        : row;
  [e[2], e[6], e[10], e[14]] = z;
}

/** Strength of the reflection by water on the road; nothing below a damp surface. */
export const reflectionStrength = (wetness: number): number =>
  Math.min(1, Math.max(0, (wetness - 0.2) / 0.45));

/**
 * What a wet road shows: the scene drawn once more from below the road at the viewer. Roads are
 * nearly flat over the distance at which a reflection can be made out, and the road's material
 * fades it out where the surface leaves that plane.
 */
export class RoadReflection {
  readonly target: RenderTarget;
  /** Values for the road's material. */
  readonly uniforms = {
    strength: uniform(0),
    /** Height of the plane in render space: x·a + z·b + c. */
    plane: uniform(new Vector3()),
    /** Leads from render space to the picture, which may be a frame or two old. */
    lookup: uniform(new Matrix4()),
  };
  private readonly camera = new PerspectiveCamera();
  private readonly size = new Vector4();
  /** Pictures drawn since the start. */
  drawn = 0;

  constructor(private readonly scale: number) {
    this.target = new RenderTarget(16, 16, { type: HalfFloatType });
    this.target.texture.generateMipmaps = true;
    this.target.texture.minFilter = LinearMipmapLinearFilter;
    this.target.texture.magFilter = LinearFilter;
    this.camera.layers.enable(SIGNS);
    this.camera.matrixAutoUpdate = false;
    this.camera.matrixWorldAutoUpdate = false;
  }

  /** `point` lies on the road and `slope` is its rise per metre along x and z, in render space. */
  render(
    renderer: WebGPURenderer,
    scene: Scene,
    view: PerspectiveCamera,
    point: Vector3,
    slope: { x: number; z: number },
    wetness: number,
  ): boolean {
    const strength = reflectionStrength(wetness);
    this.uniforms.strength.value = strength;
    if (strength === 0 || view.position.y < point.y + 0.2) {
      this.uniforms.strength.value = 0;
      return false;
    }
    this.uniforms.plane.value.set(
      slope.x,
      slope.z,
      point.y - slope.x * point.x - slope.z * point.z,
    );
    renderer.getDrawingBufferSize(this.size as never);
    const w = Math.max(64, Math.round(this.size.x * this.scale));
    const h = Math.max(36, Math.round(this.size.y * this.scale));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);

    const normal = new Vector3(-slope.x, 1, -slope.z).normalize();
    const plane = new Plane().setFromNormalAndCoplanarPoint(normal, point);
    const c = this.camera;
    view.updateMatrixWorld();
    // Mirroring twice, in the world and in the picture, keeps triangles facing the right way.
    const flip = new Matrix4().makeScale(-1, 1, 1);
    c.matrixWorld.multiplyMatrices(mirrorMatrix(plane), view.matrixWorld).multiply(flip);
    c.matrix.copy(c.matrixWorld);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.position.setFromMatrixPosition(c.matrixWorld);
    c.near = view.near;
    c.far = 700;
    c.fov = view.fov;
    c.aspect = view.aspect;
    Object.assign(c, { coordinateSystem: view.coordinateSystem });
    const reversed = renderer.reversedDepthBuffer;
    (c as unknown as { _reversedDepth: boolean })._reversedDepth = reversed;
    c.updateProjectionMatrix();
    this.uniforms.lookup.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const kept = plane.clone().applyMatrix4(c.matrixWorldInverse);
    // A little above the road, or the road itself would flicker in its own reflection.
    clipProjection(
      c.projectionMatrix,
      new Vector4(kept.normal.x, kept.normal.y, kept.normal.z, kept.constant - 0.03),
      reversed ? 'reversed' : renderer.coordinateSystem === 2001 ? 'zero-to-one' : 'symmetric',
    );
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const before = renderer.getRenderTarget();
    // The road must not look into the picture that is being drawn.
    this.uniforms.strength.value = 0;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, c);
    renderer.setRenderTarget(before);
    this.uniforms.strength.value = strength;
    this.drawn++;
    return true;
  }

  /** The floating origin has moved by this much. */
  shift(x: number, z: number): void {
    this.uniforms.lookup.value.multiply(new Matrix4().makeTranslation(x, 0, z));
    const p = this.uniforms.plane.value;
    p.z += p.x * x + p.y * z;
  }

  dispose(): void {
    this.target.dispose();
  }
}
