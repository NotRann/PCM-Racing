import {
  AgXToneMapping,
  GPUTimer,
  PCFShadowMap,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { CameraView } from '../camera/rigs';
import type { Vec3 } from '../core/math';
import type { VehicleState } from '../physics/types';
import type { VehicleSpec } from '../vehicles/spec';
import { FloatingOrigin } from './floatingOrigin';
import { createWorldMaterials, type WorldMaterials } from './materials';
import { SectorRenderer } from './sectorRenderer';
import { SkyLighting } from './skyLighting';
import { VehicleProxy } from './vehicleProxy';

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
}

export interface RenderEngineOptions {
  /** Skip WebGPU even when available. */
  forceWebGL: boolean;
  gpuTiming: boolean;
  /** Called when the GPU device or context is lost and rendering cannot continue. */
  onDeviceLost?: (reason: string) => void;
}

/** Owns every three.js object. The rest of the game talks to it in world coordinates. */
export class RenderEngine {
  readonly sectors: SectorRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.2, 12000);
  private readonly origin = new FloatingOrigin();
  private readonly materials: WorldMaterials;
  private readonly lighting: SkyLighting;
  private readonly vehicles = new Map<string, VehicleProxy>();
  private readonly timer: GPUTimer | null;
  private timerBusy = false;
  private gpuFrameMs: number | null = null;
  private readonly focus = new Vector3();

  private constructor(
    private readonly renderer: WebGPURenderer,
    gpuTiming: boolean,
  ) {
    this.materials = createWorldMaterials(Math.min(8, renderer.getMaxAnisotropy()));
    this.sectors = new SectorRenderer(this.scene, this.materials, this.origin);
    this.lighting = new SkyLighting(this.scene, renderer);
    this.timer = gpuTiming ? new GPUTimer(renderer) : null;
  }

  /** Rejects when neither WebGPU nor WebGL 2 can be initialised. */
  static async create(canvas: HTMLCanvasElement, options: RenderEngineOptions) {
    const renderer = new WebGPURenderer({
      canvas,
      antialias: true,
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
    renderer.toneMapping = AgXToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    return new RenderEngine(renderer, options.gpuTiming);
  }

  setSun(direction: Vec3): void {
    this.lighting.setSun(direction);
  }

  addVehicle(id: string, spec: VehicleSpec): void {
    const proxy = new VehicleProxy(spec);
    this.vehicles.set(id, proxy);
    this.scene.add(proxy.root);
  }

  removeVehicle(id: string): void {
    this.vehicles.get(id)?.dispose();
    this.vehicles.delete(id);
  }

  resize(width: number, height: number, pixelRatio: number): void {
    if (width === 0 || height === 0) return;
    this.renderer.setPixelRatio(Math.min(pixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** `hiddenVehicle` is the one the camera sits inside, if any. */
  render(
    view: CameraView,
    vehicleStates: ReadonlyMap<string, VehicleState>,
    hiddenVehicle: string | null,
  ): void {
    if (this.origin.follow(view.position)) this.sectors.reposition();
    for (const [id, state] of vehicleStates) {
      const proxy = this.vehicles.get(id);
      if (!proxy) continue;
      proxy.update(state, this.origin);
      proxy.root.visible = id !== hiddenVehicle;
    }
    this.camera.position.set(...this.origin.toRender(view.position));
    this.focus.set(...this.origin.toRender(view.target));
    this.camera.lookAt(this.focus);
    if (this.camera.fov !== view.fov) {
      this.camera.fov = view.fov;
      this.camera.updateProjectionMatrix();
    }
    this.lighting.follow(this.camera.position, this.focus);

    const timing = this.timer !== null && !this.timerBusy;
    if (timing) this.timer.begin();
    this.renderer.render(this.scene, this.camera);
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
    };
  }

  dispose(): void {
    [...this.vehicles.keys()].forEach((id) => this.removeVehicle(id));
    this.sectors.dispose();
    this.lighting.dispose();
    this.materials.dispose();
    this.renderer.dispose();
  }
}
