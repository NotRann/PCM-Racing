import {
  CubeCamera,
  CubeRenderTarget,
  HalfFloatType,
  LinearFilter,
  Vector3,
  type Camera,
  type CubeTexture,
  type PMREMGenerator,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import { LARGE_CASTER, PROBE } from './skyLighting';

const SIZE = 128;
/** Metres the viewer moves before the picture is taken again. */
const MOVED = 35;

/**
 * The buildings, decks and sky around the viewer, as one blurred cube picture for glass and paint.
 * One face is drawn per frame, so an update takes seven frames and never holds up the game.
 */
export class Surroundings {
  private readonly cube = new CubeRenderTarget(SIZE, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });
  private readonly cameras: CubeCamera;
  private readonly blurred: CubeRenderTarget;
  private readonly at = new Vector3(1e9, 0, 0);
  private night = -1;
  private step = -1;
  /** Finished pictures since the start. */
  taken = 0;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
    private readonly pmrem: PMREMGenerator,
    first: Scene,
  ) {
    this.cameras = new CubeCamera(0.5, 900, this.cube);
    for (const c of this.cameras.children) {
      c.layers.set(LARGE_CASTER);
      c.layers.enable(PROBE);
    }
    // Until the first picture is complete, the sky alone stands in.
    this.blurred = pmrem.fromScene(first, 0, 1, 20000, { size: SIZE });
  }

  /** Blurred picture that materials use as their `envMap`. It always is the same texture. */
  get texture(): CubeTexture {
    return this.blurred.texture as CubeTexture;
  }

  /** A new picture is being put together. */
  get busy(): boolean {
    return this.step >= 0;
  }

  /** Render-space position of the viewer; `changed` when light or weather is different. */
  update(eye: Vector3, night: number, changed: boolean): void {
    if (this.step < 0) {
      const due = changed || this.at.distanceTo(eye) > MOVED || Math.abs(this.night - night) > 0.08;
      if (!due) return;
      this.at.copy(eye);
      this.night = night;
      this.step = 0;
      this.cameras.position.copy(eye);
      this.cameras.position.y += 1.2;
      this.cameras.coordinateSystem = this.renderer.coordinateSystem;
      this.cameras.updateCoordinateSystem();
      this.cameras.updateMatrixWorld(true);
    }
    if (this.step < 6) {
      const before = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.cube, this.step);
      this.renderer.render(this.scene, this.cameras.children[this.step] as Camera);
      this.renderer.setRenderTarget(before);
      this.step++;
      return;
    }
    this.pmrem.fromCubemap(this.cube.texture, this.blurred);
    this.step = -1;
    this.taken++;
  }

  /** The floating origin has moved: the last position no longer means anything. */
  shift(x: number, z: number): void {
    this.at.x -= x;
    this.at.z -= z;
    if (this.step >= 0) this.step = -1;
  }

  dispose(): void {
    this.cube.dispose();
    this.blurred.dispose();
  }
}
