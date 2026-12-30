import {
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  RenderTarget,
  Vector3,
  type BufferGeometry,
  type Object3D,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import { positionLocal, texture, uniform, vec2, vec4 } from 'three/tsl';

import { FLAT } from './skyLighting';

/** One mirror as the driver has set it. All values are in the vehicle's own frame. */
export interface MirrorAim {
  geometry: BufferGeometry;
  /** Where the middle of the mirror should point the driver's eye. */
  towards: [number, number, number];
  /** Below 1 the glass is curved and shows more, as passenger-side mirrors do. */
  flatness: number;
}

interface Glass {
  mesh: Mesh;
  target: RenderTarget;
  camera: PerspectiveCamera;
  material: MeshBasicNodeMaterial;
  /** Places the camera in the vehicle's frame. */
  local: Matrix4;
}

/**
 * The eye seen in a mirror stands as far behind the glass as the driver's eye is in front of it.
 * The glass is turned just enough to show the direction asked for.
 */
export function mirroredEye(
  eye: Vector3,
  centre: Vector3,
  towards: Vector3,
  flatness: number,
): Vector3 {
  const back = towards.clone().normalize();
  return centre.clone().addScaledVector(back, -eye.distanceTo(centre) * flatness);
}

/** Smallest vertical angle, in degrees, that covers all corners for a camera of this shape. */
export function coveringAngle(local: Matrix4, geometry: BufferGeometry, aspect: number): number {
  const inverse = local.clone().invert();
  const at = geometry.getAttribute('position');
  const p = new Vector3();
  let tan = 0;
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).applyMatrix4(inverse);
    tan = Math.max(tan, Math.abs(p.y / p.z), Math.abs(p.x / p.z) / aspect);
  }
  return (2 * Math.atan(tan * 1.02) * 180) / Math.PI;
}

/** Working mirrors: the world is drawn again from behind each glass, one mirror per frame. */
export class Mirrors {
  private readonly glasses: Glass[];
  private next = 0;

  constructor(parent: Object3D, aims: readonly MirrorAim[], eye: Vector3, height: number) {
    this.glasses = aims.map(({ geometry, towards, flatness }) => {
      geometry.computeBoundingBox();
      const size = geometry.boundingBox!.getSize(new Vector3());
      const centre = geometry.boundingBox!.getCenter(new Vector3());
      const aspect = Math.hypot(size.x, size.z) / size.y;
      const direction = new Vector3(...towards).normalize();
      const from = mirroredEye(eye, centre, direction, flatness);
      const local = new Matrix4()
        .lookAt(from, from.clone().add(direction), new Vector3(0, 1, 0))
        .setPosition(from);
      const near = from.distanceTo(centre) + 0.06;
      const camera = new PerspectiveCamera(
        coveringAngle(local, geometry, aspect),
        aspect,
        near,
        260,
      );
      camera.layers.enable(FLAT);
      camera.matrixAutoUpdate = false;
      const target = new RenderTarget(Math.round(height * Math.min(aspect, 3.4)), height, {
        type: HalfFloatType,
        minFilter: LinearFilter,
        magFilter: LinearFilter,
      });
      // Where a point of the glass lies in that picture.
      const toPicture = uniform(new Matrix4());
      camera.updateProjectionMatrix();
      toPicture.value.multiplyMatrices(camera.projectionMatrix, local.clone().invert());
      const clip = toPicture.mul(vec4(positionLocal, 1));
      const ndc = clip.xy.div(clip.w);
      const material = new MeshBasicNodeMaterial({ fog: false });
      material.colorNode = texture(target.texture, vec2(ndc.x.mul(0.5).add(0.5), ndc.y.mul(-0.5).add(0.5))).rgb.mul(0.82); // prettier-ignore
      const mesh = new Mesh(geometry, material);
      parent.add(mesh);
      return { mesh, target, camera, material, local };
    });
  }

  /** Draws the mirror whose turn it is. `body` is the vehicle's place in render space. */
  render(renderer: WebGPURenderer, scene: Scene, body: Object3D): void {
    const g = this.glasses[this.next];
    this.next = (this.next + 1) % this.glasses.length;
    body.updateWorldMatrix(true, false);
    g.camera.matrix.multiplyMatrices(body.matrixWorld, g.local);
    g.camera.matrixWorld.copy(g.camera.matrix);
    g.camera.matrixWorldInverse.copy(g.camera.matrixWorld).invert();
    g.camera.matrixWorldAutoUpdate = false;
    this.show(false);
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(g.target);
    renderer.render(scene, g.camera);
    renderer.setRenderTarget(before);
    this.show(true);
  }

  private show(visible: boolean): void {
    for (const { mesh } of this.glasses) mesh.visible = visible;
  }

  dispose(): void {
    for (const g of this.glasses) {
      g.mesh.removeFromParent();
      g.target.dispose();
      g.material.dispose();
    }
  }
}
