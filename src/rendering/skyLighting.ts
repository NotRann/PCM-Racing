import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PMREMGenerator,
  Scene,
  Vector3,
  type CubeRenderTarget,
  type WebGPURenderer,
} from 'three/webgpu';
import { clamp, lerp, type Vec3 } from '../core/math';

const SHADOW_HALF_SIZE = 90;
const SHADOW_MAP_SIZE = 2048;
/** Just inside the streaming load radius, so sectors appear and vanish unseen. */
const FAR = 1500;

/** Sun, sky, image-based lighting and distance haze, all driven by one sun direction. */
export class SkyLighting {
  private readonly sky = new SkyMesh();
  private readonly environmentScene = new Scene();
  private readonly environmentSky = new SkyMesh();
  private readonly sun = new DirectionalLight(0xffffff, 1);
  /** Stands in for moonlight and city glow until street and vehicle lights exist. */
  private readonly night = new HemisphereLight(0x8fa3c7, 0x3a342c, 0);
  private readonly pmrem: PMREMGenerator;
  private environment: CubeRenderTarget | null = null;
  private readonly direction = new Vector3(0, 1, 0);
  private readonly fog = new Fog(0xffffff, 400, FAR);

  constructor(
    private readonly scene: Scene,
    renderer: WebGPURenderer,
  ) {
    this.pmrem = new PMREMGenerator(renderer);
    for (const sky of [this.sky, this.environmentSky]) {
      sky.scale.setScalar(8000);
      sky.rayleigh.value = 1.6;
      sky.mieCoefficient.value = 0.006;
      sky.cloudCoverage.value = 0.35;
    }
    // The visible disc is drawn by the sky; in the environment map it would double the sunlight.
    this.environmentSky.showSunDisc.value = 0;
    this.environmentScene.add(this.environmentSky);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    const camera = this.sun.shadow.camera;
    camera.left = camera.bottom = -SHADOW_HALF_SIZE;
    camera.right = camera.top = SHADOW_HALF_SIZE;
    camera.near = 1;
    camera.far = 600;
    this.sun.shadow.normalBias = 0.05;
    scene.fog = this.fog;
    scene.add(this.sky, this.sun, this.sun.target, this.night);
  }

  /** Expensive (re-renders the environment map): call when the time of day changes. */
  setSun(direction: Vec3): void {
    this.direction.set(direction.x, direction.y, direction.z).normalize();
    const height = this.direction.y;
    for (const sky of [this.sky, this.environmentSky]) {
      sky.sunPosition.value.copy(this.direction);
    }
    const day = clamp((height + 0.05) / 0.3, 0, 1);
    // Sunlight reddens and weakens as it passes through more air near the horizon.
    this.sun.color.setRGB(1, lerp(0.52, 0.95, day), lerp(0.22, 0.87, day));
    this.sun.intensity = 5 * clamp((height + 0.01) / 0.25, 0, 1);
    this.sun.visible = height > -0.01;
    this.night.intensity = lerp(0.9, 0, day);
    this.fog.color.lerpColors(new Color(0.02, 0.025, 0.04), new Color(0.62, 0.7, 0.78), day);

    this.environment = this.pmrem.fromScene(this.environmentScene, 0, 1, 20000, {
      renderTarget: this.environment,
    });
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = lerp(0.12, 0.22, day);
  }

  /** Keeps the sky centred and the shadow box around the point of interest (render space). */
  follow(camera: Vector3, focus: Vector3): void {
    this.sky.position.copy(camera);
    // Moving in whole shadow texels stops shadow edges from shimmering while driving.
    const texel = (2 * SHADOW_HALF_SIZE) / SHADOW_MAP_SIZE;
    const right = new Vector3(0, 1, 0).cross(this.direction);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    const up = new Vector3().crossVectors(this.direction, right);
    const a = Math.round(focus.dot(right) / texel) * texel;
    const b = Math.round(focus.dot(up) / texel) * texel;
    const c = focus.dot(this.direction);
    this.sun.target.position
      .set(0, 0, 0)
      .addScaledVector(right, a)
      .addScaledVector(up, b)
      .addScaledVector(this.direction, c);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction, 300);
  }

  dispose(): void {
    this.environment?.dispose();
    this.pmrem.dispose();
    this.sun.dispose();
    for (const sky of [this.sky, this.environmentSky]) {
      sky.geometry.dispose();
      sky.material.dispose();
    }
  }
}
