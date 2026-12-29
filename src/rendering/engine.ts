import {
  ACESFilmicToneMapping,
  GPUTimer,
  PCFShadowMap,
  PerspectiveCamera,
  RenderPipeline,
  RenderTarget,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { pass } from 'three/tsl';
import type { CameraView } from '../camera/rigs';
import type { Vec3 } from '../core/math';
import type { VehicleState } from '../physics/types';
import type { TrafficVehicle } from '../traffic/simulation';
import type { VehicleSpec } from '../vehicles/spec';
import type { WorldManifest } from '../world/worldFormat';
import { assumption } from '../world/data/assumptions/assumption-registry';
import { FloatingOrigin } from './floatingOrigin';
import { createWorldMaterials, type WorldMaterials } from './materials';
import { SectorRenderer } from './sectorRenderer';
import { PropLibrary } from './props';
import { QUALITY, type QualityLevel, type QualitySettings } from './quality';
import { Rain } from './rain';
import { SkyLighting } from './skyLighting';
import { TrafficRenderer } from './trafficRenderer';
import { createVehicleVisual, type VehicleSignals, type VehicleVisual } from './vehicleVisual';

export interface RenderStats {
  backend: 'WebGPU' | 'WebGL 2';
  reversedDepth: boolean;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  gpuMemoryBytes: number;
  /** Null when the device has no timer queries or timing is off. */
  gpuFrameMs: number | null;
  originShifts: number;
  /** Parts of the city that are loaded but not drawn yet. */
  pendingBuilds: number;
}

/** Time per frame for turning loaded sectors into meshes. */
const BUILD_BUDGET_MS = 5;

export interface RenderEngineOptions {
  /** Skip WebGPU even when available. */
  forceWebGL: boolean;
  gpuTiming: boolean;
  quality: QualityLevel;
  /** Folder of the vehicle models, ending in a slash. */
  baseUrl: string;
  /** Called when the GPU device or context is lost and rendering cannot continue. */
  onDeviceLost?: (reason: string) => void;
}

/** One frame as the game wants it shown. */
export interface FrameInput {
  view: CameraView;
  /** The player's vehicle, or null before one is chosen. */
  vehicle: { state: VehicleState; signals: VehicleSignals; inside: boolean } | null;
  traffic: Iterable<TrafficVehicle>;
  sun: Vec3;
  cloud: number;
  rain: number;
  wetness: number;
  visibility: number;
  /** True below a deck, where the eye opens up. */
  covered: boolean;
  dt: number;
}

/** Owns every three.js object. The rest of the game talks to it in world coordinates. */
export class RenderEngine {
  readonly sectors: SectorRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.06, 12000);
  private readonly origin = new FloatingOrigin();
  private readonly materials: WorldMaterials;
  private readonly lighting: SkyLighting;
  private readonly library: PropLibrary;
  private readonly traffic: TrafficRenderer;
  private readonly rain: Rain;
  private readonly pipeline: RenderPipeline | null;
  private readonly quality: QualitySettings;
  private readonly baseUrl: string;
  private vehicle: VehicleVisual | null = null;
  private vehicleRequest = 0;
  private exposure = 1;
  private readonly timer: GPUTimer | null;
  private timerBusy = false;
  private gpuFrameMs: number | null = null;
  private readonly focus = new Vector3();

  private constructor(
    private readonly renderer: WebGPURenderer,
    options: RenderEngineOptions,
    manifest: WorldManifest,
  ) {
    this.quality = QUALITY[options.quality];
    this.baseUrl = options.baseUrl;
    this.materials = createWorldMaterials({
      anisotropy: Math.min(this.quality.anisotropy, renderer.getMaxAnisotropy()),
      testGround: manifest.geographicStatus === 'synthetic',
      wallTextureSize: this.quality.wallTexture,
      lampSpacing: assumption('ASM-024').value,
      jointSpacing: assumption('ASM-014').value,
    });
    const { uniforms } = this.materials;
    this.library = new PropLibrary(uniforms, manifest.signs ?? []);
    this.sectors = new SectorRenderer(
      this.scene, this.materials, this.origin, this.library, this.quality.detail,
    ); // prettier-ignore
    this.lighting = new SkyLighting(this.scene, renderer, this.quality);
    this.traffic = new TrafficRenderer(this.scene, uniforms);
    this.rain = new Rain(this.scene);
    this.timer = options.gpuTiming ? new GPUTimer(renderer) : null;
    this.pipeline = this.quality.bloom ? this.createPipeline() : null;
  }

  /** Rejects when neither WebGPU nor WebGL 2 can be initialised. */
  static async create(
    canvas: HTMLCanvasElement,
    options: RenderEngineOptions,
    manifest: WorldManifest,
  ) {
    const renderer = new WebGPURenderer({
      canvas,
      antialias: QUALITY[options.quality].antialias,
      forceWebGL: options.forceWebGL,
      // Spreads depth precision evenly; needed to see both a dashboard and a distant skyline.
      reversedDepthBuffer: true,
      powerPreference: 'high-performance',
    });
    await renderer.init();
    if (options.onDeviceLost) {
      const report = options.onDeviceLost;
      const log = renderer.onDeviceLost;
      renderer.onDeviceLost = (info) => {
        log.call(renderer, info);
        // Disposing of the renderer on purpose also ends here.
        if (info.reason !== 'destroyed') report(info.message || 'The graphics device was lost');
      };
    }
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    // Counted over the whole frame: shadows, scene and effects.
    renderer.info.autoReset = false;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    return new RenderEngine(renderer, options, manifest);
  }

  private createPipeline(): RenderPipeline {
    const scene = pass(this.scene, this.camera, { samples: this.quality.antialias ? 4 : 0 });
    const colour = scene.getTextureNode('output');
    const glow = bloom(colour, 0.14, 0.4, 2.4);
    return new RenderPipeline(this.renderer, colour.add(glow));
  }

  /** Loads and shows the player's vehicle; the old one stays until the new one is ready. */
  async setVehicle(spec: VehicleSpec): Promise<void> {
    const request = ++this.vehicleRequest;
    const visual = await createVehicleVisual(spec, this.materials.uniforms, this.baseUrl);
    if (request !== this.vehicleRequest) {
      visual.dispose();
      return;
    }
    this.vehicle?.dispose();
    this.vehicle = visual;
    this.scene.add(visual.root);
  }

  get vehicleHasInterior(): boolean {
    return this.vehicle?.hasInterior ?? false;
  }

  resize(width: number, height: number, pixelRatio: number): void {
    if (width === 0 || height === 0) return;
    this.renderer.setPixelRatio(Math.min(pixelRatio, this.quality.pixelRatio));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render(input: FrameInput): void {
    const { view, vehicle } = input;
    if (this.origin.follow(view.position)) this.sectors.reposition();
    this.lighting.setSky(input.sun, input.cloud, input.visibility);
    const { uniforms } = this.materials;
    const dark = Math.max(this.lighting.darkness, input.rain > 0.3 ? 0.25 : 0);
    uniforms.night.value = dark;
    uniforms.wetness.value = input.wetness;
    uniforms.originX.value = this.origin.x;
    uniforms.originZ.value = this.origin.z;
    this.sectors.buildSome(view.position.x, view.position.z, BUILD_BUDGET_MS);
    this.sectors.updateDetail(view.position.x, view.position.z);
    this.traffic.update(input.traffic, this.origin, dark > 0.15);
    this.rain.update(input.covered ? 0 : input.rain);
    if (this.vehicle) {
      this.vehicle.root.visible = vehicle !== null;
      if (vehicle) {
        // Without an interior the body would only be in the way of the driver's view.
        if (vehicle.inside && !this.vehicle.hasInterior) this.vehicle.root.visible = false;
        this.vehicle.update(vehicle.state, vehicle.signals, this.origin, vehicle.inside);
      }
    }
    // The eye adapts within a second or two.
    const wanted = this.lighting.exposure * (input.covered ? 1.3 : 1);
    this.exposure += (wanted - this.exposure) * (1 - Math.exp(-input.dt / 0.9));
    this.renderer.toneMappingExposure = this.exposure;
    this.camera.position.set(...this.origin.toRender(view.position));
    this.focus.set(...this.origin.toRender(view.target));
    this.camera.lookAt(this.focus);
    if (view.roll) this.camera.rotateZ(-view.roll);
    if (this.camera.fov !== view.fov) {
      this.camera.fov = view.fov;
      this.camera.updateProjectionMatrix();
    }
    this.lighting.follow(this.camera.position, this.focus);

    this.renderer.info.reset();
    const timing = this.timer !== null && !this.timerBusy;
    if (timing) this.timer.begin();
    if (this.pipeline) this.pipeline.render();
    else this.renderer.render(this.scene, this.camera);
    if (timing) {
      this.timerBusy = true;
      this.timer
        .end()
        .then((r) => (this.gpuFrameMs = r?.delta ?? null))
        .catch(() => (this.gpuFrameMs = null))
        .finally(() => (this.timerBusy = false));
    }
  }

  /**
   * Renders the last view off screen and returns RGBA bytes. Lets tests check real GPU output
   * where a headless browser cannot present a WebGPU canvas.
   */
  async capture(width: number, height: number): Promise<Uint8Array> {
    const target = new RenderTarget(width, height);
    const aspect = this.camera.aspect;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    try {
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      const pixels = await this.renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
      return new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
    } finally {
      this.renderer.setRenderTarget(null);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      target.dispose();
    }
  }

  stats(): RenderStats {
    const { render, memory } = this.renderer.info;
    const backend = this.renderer.backend as { isWebGPUBackend?: boolean };
    return {
      backend: backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2',
      reversedDepth: this.renderer.reversedDepthBuffer,
      drawCalls: render.drawCalls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
      gpuMemoryBytes: memory.total,
      gpuFrameMs: this.gpuFrameMs,
      originShifts: this.origin.shifts,
      pendingBuilds: this.sectors.pending,
    };
  }

  dispose(): void {
    this.vehicleRequest++;
    this.vehicle?.dispose();
    this.pipeline?.dispose();
    this.traffic.dispose();
    this.rain.dispose();
    this.sectors.dispose();
    this.library.dispose();
    this.lighting.dispose();
    this.materials.dispose();
    this.renderer.dispose();
  }
}
