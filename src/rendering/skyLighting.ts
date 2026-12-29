import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { exp, max, mix, normalize, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl';
import {
  AdditiveBlending,
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshBasicNodeMaterial,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  Vector3,
  type CubeRenderTarget,
  type Layers,
  type PerspectiveCamera,
  type WebGPURenderer,
} from 'three/webgpu';
import { clamp, lerp, type Vec3 } from '../core/math';

/** Changes smaller than these are not worth a new environment map. */
const REFRESH = { sun: 0.004, cloud: 0.04 };

/** Layer of everything whose shadow matters from afar: decks, buildings, trees. */
export const LARGE_CASTER = 2;
/** Layer of small things that mirrors leave out. */
export const FINE = 3;
/** Layer of simple shapes that stand in for detailed ones when shadows are drawn. */
export const SHADOW_ONLY = 4;

/** Sun, sky, image-based lighting and distance haze, all driven by one sun direction. */
export class SkyLighting {
  private readonly sky = new SkyMesh();
  private readonly environmentScene = new Scene();
  private readonly environmentSky = new SkyMesh();
  private readonly sun = new DirectionalLight(0xffffff, 1);
  /** Stands in for moonlight and city glow until street and vehicle lights exist. */
  private readonly night = new HemisphereLight(0x8fa3c7, 0x3a342c, 0);
  /** City light on the haze above the horizon, which hides the stars. */
  private readonly glow: Mesh<SphereGeometry, MeshBasicNodeMaterial>;
  private readonly horizon: Mesh<SphereGeometry, MeshBasicNodeMaterial>;
  private readonly groundLight = uniform(new Color());
  private readonly glowLevel = uniform(0);
  private readonly pmrem: PMREMGenerator;
  private environment: CubeRenderTarget | null = null;
  private readonly direction = new Vector3(0, 1, 0);
  private readonly fog = new Fog(0xffffff, 300, 1500);
  private drawn = { x: 9, y: 9, z: 9, cloud: -1 };
  private readonly shadowSize: number;
  private readonly cascades: CSMShadowNode | null;
  /** 0 by day, 1 at night: drives lamps, windows and head lights. */
  darkness = 0;
  /** Exposure that suits the light outside. */
  exposure = 1;

  constructor(
    private readonly scene: Scene,
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    options: { shadowMap: number; shadowReach: number; cascades: number },
  ) {
    this.shadowSize = options.shadowReach;
    this.pmrem = new PMREMGenerator(renderer);
    for (const sky of [this.sky, this.environmentSky]) {
      sky.scale.setScalar(8000);
      sky.rayleigh.value = 1.6;
      sky.mieCoefficient.value = 0.006;
    }
    // The visible disc is drawn by the sky; in the environment map it would double the sunlight.
    this.environmentSky.showSunDisc.value = 0;
    // The city around takes the place of the lowest sky, and the ground that of everything below.
    const around = new MeshBasicNodeMaterial({ side: BackSide, fog: false });
    around.colorNode = mix(
      this.groundLight,
      this.groundLight.mul(1.5),
      smoothstep(-0.05, 0.03, normalize(positionLocal).y),
    );
    this.horizon = new Mesh(
      new SphereGeometry(3000, 24, 12, 0, Math.PI * 2, 1.47, Math.PI - 1.47),
      around,
    );
    this.horizon.frustumCulled = false;
    this.environmentScene.add(this.environmentSky, this.horizon);

    const dome = new MeshBasicNodeMaterial({
      side: BackSide,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const up = normalize(positionLocal).y;
    dome.colorNode = vec3(0.075, 0.052, 0.045)
      .mul(exp(max(up, 0).mul(-5)))
      .add(vec3(0.008, 0.0085, 0.012))
      .mul(this.glowLevel);
    this.glow = new Mesh(new SphereGeometry(7000, 24, 16), dome);
    this.glow.frustumCulled = false;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(options.shadowMap, options.shadowMap);
    const box = this.sun.shadow.camera;
    box.left = box.bottom = -this.shadowSize;
    box.right = box.top = this.shadowSize;
    castingLayers(box);
    box.near = 1;
    box.far = 600;
    this.sun.shadow.normalBias = options.cascades > 1 ? 0.05 : 0.16;
    this.cascades = options.cascades > 1 ? nested(this.sun, camera, renderer, options) : null;
    scene.fog = this.fog;
    scene.add(this.sky, this.glow, this.sun, this.sun.target, this.night);
  }

  /**
   * Call when the sun or the weather has changed. The environment map, which is expensive, is only
   * drawn again when the difference would be visible.
   */
  setSky(direction: Vec3, cloud: number, visibility: number): void {
    this.direction.set(direction.x, direction.y, direction.z).normalize();
    const height = this.direction.y;
    const day = clamp((height + 0.05) / 0.3, 0, 1);
    this.darkness = 1 - clamp((height + 0.09) / 0.16, 0, 1);
    this.glowLevel.value = this.darkness * lerp(1, 1.8, cloud);
    const veil = clamp((cloud - 0.45) / 0.5, 0, 1);
    for (const sky of [this.sky, this.environmentSky]) {
      sky.sunPosition.value.copy(this.direction);
      sky.cloudCoverage.value = lerp(0.2, 1, cloud);
      sky.cloudDensity.value = lerp(0.3, 0.95, cloud);
      sky.rayleigh.value = lerp(1.6, 0.7, veil);
    }
    // Sunlight reddens and weakens as it passes through more air near the horizon.
    this.sun.color.setRGB(1, lerp(0.52, 0.95, day), lerp(0.22, 0.87, day));
    this.sun.intensity = 5.8 * clamp((height + 0.01) / 0.25, 0, 1) * (1 - 0.96 * veil);
    this.sun.visible = height > -0.01;
    // The glow of the city keeps the night from going black.
    this.night.intensity = lerp(0.55, 0, clamp((height + 0.06) / 0.2, 0, 1)) + veil * 0.4 * day;
    this.night.color.setRGB(lerp(0.62, 0.8, day), lerp(0.55, 0.86, day), lerp(0.56, 0.95, day));
    const bright = new Color(0.6, 0.68, 0.76).lerp(new Color(0.4, 0.42, 0.45), veil);
    const dusk = new Color(0.5, 0.31, 0.2).lerp(new Color(0.2, 0.2, 0.22), veil);
    const dark = new Color(0.05, 0.038, 0.036);
    const low = clamp(1 - Math.abs(height - 0.04) / 0.14, 0, 1);
    this.fog.color
      .copy(dark)
      .lerp(bright, day)
      .lerp(dusk, low * 0.7);
    this.fog.near = visibility * lerp(0.3, 0.04, veil);
    this.fog.far = visibility;
    this.exposure =
      lerp(1.15, 0.62, clamp((height + 0.06) / 0.35, 0, 1)) *
      lerp(1, 0.86, veil * day) *
      (1 + low * 0.6);

    const d = this.drawn;
    const turned = Math.hypot(d.x - this.direction.x, d.y - height, d.z - this.direction.z);
    if (turned > REFRESH.sun || Math.abs(d.cloud - cloud) > REFRESH.cloud) {
      this.drawn = { x: this.direction.x, y: height, z: this.direction.z, cloud };
      const lit = clamp(height * 1.4, 0, 1) * (1 - 0.75 * veil);
      this.groundLight.value.setRGB(0.2, 0.19, 0.175).multiplyScalar(lit * 5.5 + day * 1.6 + 0.02);
      this.environment = this.pmrem.fromScene(this.environmentScene, 0, 1, 20000, {
        renderTarget: this.environment,
      });
      this.scene.environment = this.environment.texture;
    }
    this.scene.environmentIntensity = (lerp(0.1, 0.23, day) + low * 0.34) * lerp(1, 1.45, veil);
  }

  /** Call when the shape of the camera's view has changed. */
  viewChanged(): void {
    this.cascades?.updateFrustums();
  }

  /** While off, mirrors reuse the shadows drawn for the main picture. */
  set shadowsLive(live: boolean) {
    for (const l of this.cascades?.lights ?? [this.sun]) l.shadow!.autoUpdate = live;
  }

  /** Keeps the sky centred and the shadow box around the point of interest (render space). */
  follow(camera: Vector3, focus: Vector3): void {
    this.sky.position.copy(camera);
    this.glow.position.copy(camera);
    // Moving in whole shadow texels stops shadow edges from shimmering while driving.
    const texel = (2 * this.shadowSize) / this.sun.shadow.mapSize.x;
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
    this.horizon.geometry.dispose();
    this.horizon.material.dispose();
    this.glow.geometry.dispose();
    this.glow.material.dispose();
    this.pmrem.dispose();
    this.cascades?.dispose();
    this.sun.dispose();
    for (const sky of [this.sky, this.environmentSky]) {
      sky.geometry.dispose();
      sky.material.dispose();
    }
  }
}

/** How far each nested shadow map reaches, as shares of the whole. */
export function cascadeBreaks(count: number, reach: number): number[] {
  // The first one covers the vehicle itself, so the edges near the driver are sharp.
  const first = 22;
  return Array.from({ length: count }, (_, i) =>
    i === count - 1 ? 1 : (first * (reach / first) ** (i / (count - 1))) / reach,
  );
}

function nested(
  sun: DirectionalLight,
  camera: PerspectiveCamera,
  renderer: WebGPURenderer,
  options: { cascades: number; shadowReach: number },
): CSMShadowNode {
  const node = new CSMShadowNode(sun, {
    cascades: options.cascades,
    maxFar: options.shadowReach,
    mode: 'custom',
    lightMargin: 220,
    customSplitsCallback: (count: number, _near: number, far: number, out: number[]) => {
      out.push(...cascadeBreaks(count, far));
    },
  });
  node.fade = true;
  // Otherwise the first picture drawn decides whose view is split, and that may be a mirror's.
  (node as unknown as { _init(o: object): void })._init({ camera, renderer });
  // Far off, the shadows of cars and posts are smaller than a pixel of the map.
  node.lights.forEach((l) => castingLayers(l.shadow!.camera));
  node.lights[options.cascades - 1].shadow!.camera.layers.set(LARGE_CASTER);
  (sun.shadow as unknown as { shadowNode: CSMShadowNode }).shadowNode = node;
  return node;
}

function castingLayers(camera: { layers: Layers }): void {
  camera.layers.enableAll();
}
