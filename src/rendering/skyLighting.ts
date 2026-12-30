import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import {
  cameraPosition,
  exp,
  float,
  max,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  smoothstep,
  step,
  uniform,
  vec3,
  type vec4,
} from 'three/tsl';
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
  Vector2,
  Vector3,
  type CubeRenderTarget,
  type Layers,
  type PerspectiveCamera,
  type WebGPURenderer,
} from 'three/webgpu';
import { clamp, lerp, type Vec3 } from '../core/math';
import type { WorldUniforms } from './materials';
import { TROPICAL_CITY, lightAt, type LightingProfile } from '../environment/lightingProfiles';

/** Changes smaller than these are not worth a new environment map. */
const REFRESH = { sun: 0.004, cloud: 0.04 };

/** Layer of everything whose shadow matters from afar: decks, buildings, trees. */
export const LARGE_CASTER = 2;
/** Layer of small things that mirrors leave out. */
export const FINE = 3;
/** Layer of simple shapes that stand in for detailed ones when shadows are drawn. */
export const SHADOW_ONLY = 4;

/** Layer of road surfaces and ground, which a wet road cannot show since it lies in them. */
export const FLAT = 5;
/** Layer of signs, which are small but do show in wet roads. */
export const SIGNS = 6;
/** Layer of what only the picture of the surroundings sees. */
export const PROBE = 7;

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
  private readonly dusk = {
    zenith: uniform(new Color()),
    horizon: uniform(new Color()),
    afterglow: uniform(new Color()),
  };
  private readonly sunSide = uniform(new Vector2(1, 0));
  private readonly hazeLight = uniform(new Color());
  private readonly ceiling = uniform(6);
  private readonly warmth = uniform(0);
  private readonly sunHue = uniform(new Color());
  private readonly sunAt = uniform(new Vector3(0, 1, 0));
  private readonly haze: Mesh<SphereGeometry, MeshBasicNodeMaterial>;
  private readonly probeHaze: Mesh;
  private readonly pmrem: PMREMGenerator;
  private environment: CubeRenderTarget | null = null;
  private readonly direction = new Vector3(0, 1, 0);
  private readonly fog = new Fog(0xffffff, 300, 1500);
  private drawn = { x: 9, y: 9, z: 9, cloud: -1 };
  private readonly shadowSize: number;
  private readonly cascades: CSMShadowNode | null;
  /** 0 by day, 1 at night: drives lamps, windows and head lights. */
  darkness = 0;
  /** Share of the sky's light on surfaces, for materials that reflect their surroundings. */
  skyShare = 0.3;
  private changed = false;
  /** Exposure that suits the light outside. */
  exposure = 1;

  constructor(
    private readonly scene: Scene,
    renderer: WebGPURenderer,
    camera: PerspectiveCamera,
    options: { shadowMap: number; shadowReach: number; cascades: number },
    private readonly profile: LightingProfile = TROPICAL_CITY,
  ) {
    this.shadowSize = options.shadowReach;
    this.pmrem = new PMREMGenerator(renderer);
    for (const sky of [this.sky, this.environmentSky]) {
      sky.scale.setScalar(8000);
      sky.rayleigh.value = 1.6;
      sky.mieCoefficient.value = 0.006;
    }
    // The sun itself is thousands of times brighter than all else. Left alone, its bloom would
    // hide half the picture; squeezed evenly, the sky around it keeps its colour.
    const raw = (this.sky.material as MeshBasicNodeMaterial).colorNode as unknown as ReturnType<typeof vec4>; // prettier-ignore
    const bright = max(raw.rgb.dot(vec3(0.3, 0.55, 0.15)), 0.0001);
    const knee = this.ceiling.mul(0.45);
    const span = this.ceiling.sub(knee);
    const tamed = mix(bright, exp(bright.sub(knee).div(span).negate()).oneMinus().mul(span).add(knee), step(knee, bright)); // prettier-ignore
    const disc = step(400, bright).mul(7);
    const near = max(normalize(positionWorld.sub(cameraPosition)).dot(this.sunAt), 0);
    const warm = near.pow(2.6).mul(this.warmth);
    const hue = mix(raw.rgb.div(bright), this.sunHue as unknown as ReturnType<typeof vec3>, warm);
    (this.sky.material as MeshBasicNodeMaterial).colorNode = hue.mul(tamed.add(disc));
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
    const d = normalize(positionLocal);
    const low = exp(max(d.y, 0).mul(-4.5));
    // Brightest where the sun went down, and flat along the horizon.
    const beside = d.xz.normalize().dot(this.sunSide).mul(0.5).add(0.5);
    const tones = this.dusk as unknown as Record<string, ReturnType<typeof vec3>>;
    dome.colorNode = tones.zenith
      .add(tones.horizon.mul(low))
      .add(tones.afterglow.mul(beside.pow(3)).mul(exp(max(d.y, 0).mul(-7))));
    this.glow = new Mesh(new SphereGeometry(7000, 32, 24), dome);
    this.glow.frustumCulled = false;
    // The same light belongs into what surfaces reflect.
    const copy = new Mesh(this.glow.geometry, dome);
    copy.scale.setScalar(0.5);
    copy.renderOrder = 1;
    // Haze takes the blue out of the light from the sky.
    const veil = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, fog: false });
    veil.colorNode = this.hazeLight as unknown as ReturnType<typeof vec3>;
    veil.opacityNode = float(0.42);
    this.haze = new Mesh(new SphereGeometry(3400, 16, 12), veil);
    this.haze.renderOrder = 2;
    this.environmentScene.add(copy, this.haze);
    this.probeHaze = new Mesh(this.haze.geometry, veil);
    this.probeHaze.scale.setScalar(0.2);
    this.probeHaze.renderOrder = 2;
    this.probeHaze.frustumCulled = false;
    this.probeHaze.layers.set(PROBE);
    scene.add(this.probeHaze);
    for (const o of [this.sky, this.glow]) o.layers.enable(LARGE_CASTER);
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
    const light = lightAt(this.profile, (Math.asin(height) * 180) / Math.PI);
    const veil = clamp((cloud - 0.45) / 0.5, 0, 1);
    const day = clamp((height + 0.02) / 0.3, 0, 1);
    this.darkness = light.lamps;
    this.skyShare = light.sky;
    for (const sky of [this.sky, this.environmentSky]) {
      sky.sunPosition.value.copy(this.direction);
      sky.cloudCoverage.value = lerp(0.2, 1, cloud);
      sky.cloudDensity.value = lerp(0.3, 0.95, cloud);
      sky.rayleigh.value = lerp(1.35, 0.7, veil);
      sky.turbidity.value = lerp(5, 3, veil);
    }
    this.sun.color.setRGB(...light.sun);
    this.sun.intensity = light.sunIntensity * (1 - 0.96 * veil);
    this.sun.visible = light.sunIntensity > 0.01;
    // Under closed cloud the light comes from all sides and has no colour of its own.
    const grey = (c: readonly number[], share: number): [number, number, number] => {
      const y = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
      return [lerp(c[0], y, share), lerp(c[1], y, share), lerp(c[2], y, share)];
    };
    this.night.intensity = light.fill * lerp(1, 1.25, veil * day);
    this.night.color.setRGB(...grey(light.above, veil * 0.8));
    this.night.groundColor.setRGB(...grey(light.below, veil * 0.6));
    this.fog.color.setRGB(...grey(light.haze, veil)).multiplyScalar(lerp(1, 0.72, veil * day));
    this.fog.near = visibility * lerp(0.22, 0.04, veil);
    this.fog.far = visibility;
    this.exposure = light.exposure * lerp(1, 0.95, veil * day);
    const clear = 1 - 0.75 * veil;
    this.dusk.zenith.value.setRGB(...light.zenith).multiplyScalar(lerp(1, 1.6, veil * light.lamps));
    this.dusk.horizon.value
      .setRGB(...light.horizon)
      .multiplyScalar(lerp(1, 1.7, veil * light.lamps));
    this.dusk.afterglow.value.setRGB(...light.afterglow).multiplyScalar(clear);
    this.sunAt.value.copy(this.direction);
    // A low sun colours the sky around it; a high one is white.
    const low = 1 - clamp((height - 0.03) / 0.35, 0, 1);
    this.warmth.value = low * 0.95 * clear;
    this.ceiling.value = lerp(6, 1.05, low ** 0.6);
    const [r, g, b] = light.sun;
    const lit = r * 0.3 + g * 0.55 + b * 0.15;
    this.sunHue.value
      .setRGB(...(light.sun as [number, number, number]))
      .multiplyScalar(1 / lit)
      .multiply(new Color(1.12, 0.94, 0.62));
    this.sunSide.value.set(this.direction.x, this.direction.z).normalize();

    const d = this.drawn;
    const turned = Math.hypot(d.x - this.direction.x, d.y - height, d.z - this.direction.z);
    if (turned > REFRESH.sun || Math.abs(d.cloud - cloud) > REFRESH.cloud) {
      this.drawn = { x: this.direction.x, y: height, z: this.direction.z, cloud };
      const bounce = Math.max(0, height) * light.sunIntensity * (1 - 0.75 * veil);
      this.groundLight.value
        .setRGB(...light.sun)
        .multiplyScalar(bounce * 0.075)
        .add(new Color(...light.above).multiplyScalar(light.fill * 0.17))
        .multiply(new Color(0.98, 0.94, 0.87));
      this.hazeLight.value.copy(this.fog.color).multiplyScalar(1.25);
      this.environment = this.pmrem.fromScene(this.environmentScene, 0, 1, 20000, {
        renderTarget: this.environment,
      });
      this.scene.environment = this.environment.texture;
      this.changed = true;
    }
    this.scene.environmentIntensity = light.sky * lerp(1, 1.45, veil);
  }

  /** For the picture of the surroundings, which starts out as the bare sky. */
  get blurrer(): PMREMGenerator {
    return this.pmrem;
  }

  get skyOnly(): Scene {
    return this.environmentScene;
  }

  /** Passes sun and sky on to materials that work out light of their own. */
  describe(u: WorldUniforms): void {
    u.sunWay.value.copy(this.direction);
    u.sunLight.value.copy(this.sun.color).multiplyScalar(this.sun.visible ? this.sun.intensity : 0);
    // Dull surfaces get all of the fill light but only a share of the sky in `surroundings`.
    const fill = this.night.intensity;
    u.skyShare.value = (this.scene.environmentIntensity + fill) / (1 + fill);
  }

  /** Whether the sky looks different since this was last asked. */
  takeChange(): boolean {
    const c = this.changed;
    this.changed = false;
    return c;
  }

  /** Call when the shape of the camera's view has changed. */
  viewChanged(): void {
    this.cascades?.updateFrustums();
  }

  /**
   * Decides which shadow maps the next picture draws anew. Far ones change little between frames
   * and take turns; `all` renews every one, as after a jump.
   */
  liveShadows(frame: number, all: boolean): void {
    const lights = this.cascades?.lights ?? [this.sun];
    lights.forEach((l, i) => (l.shadow!.autoUpdate = all || shadowDue(i, frame)));
  }

  /** Mirrors and reflections reuse the shadows drawn for the main picture. */
  freezeShadows(): void {
    for (const l of this.cascades?.lights ?? [this.sun]) l.shadow!.autoUpdate = false;
  }

  /** Keeps the sky centred and the shadow box around the point of interest (render space). */
  follow(camera: Vector3, focus: Vector3): void {
    this.sky.position.copy(camera);
    this.glow.position.copy(camera);
    this.probeHaze.position.copy(camera);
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
    this.haze.geometry.dispose();
    this.haze.material.dispose();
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

/** The nearest map is drawn in every frame, the next in every other, the last in every fourth. */
export const shadowDue = (index: number, frame: number): boolean =>
  index === 0 || (index === 1 ? frame % 2 === 0 : frame % 4 === 1);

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
