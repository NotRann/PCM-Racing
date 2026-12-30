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
  type Texture,
} from 'three/webgpu';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { float, mix, pass, vec4 } from 'three/tsl';
import type { CameraView } from '../camera/rigs';
import type { Vec3 } from '../core/math';
import { RollingStat } from '../core/performance';
import type { VehicleState } from '../physics/types';
import type { Person } from '../life/streetLife';
import { TRAFFIC_CLASSES, type ShownVehicle } from '../traffic/simulation';
import type { VehicleSpec } from '../vehicles/spec';
import type { WorldManifest } from '../world/worldFormat';
import { assumption } from '../world/data/assumptions/assumption-registry';
import { FloatingOrigin } from './floatingOrigin';
import { Horizon } from './horizon';
import { createWorldMaterials, type WorldMaterials } from './materials';
import { SectorRenderer } from './sectorRenderer';
import { PropLibrary } from './props';
import { QUALITY, type QualityLevel, type QualitySettings } from './quality';
import { Rain } from './rain';
import { FINE, FLAT, SkyLighting } from './skyLighting';
import { PeopleRenderer, loadPeople, type PeopleModels } from './people';
import { loadPlants, type Plants } from './plants';
import { RoadReflection, reflectionStrength } from './roadReflection';
import { RouteMarkers, type RouteGate } from './routeMarkers';
import { Spray, type SprayingVehicle } from './spray';
import { StreetLights } from './streetLights';
import { Surroundings } from './surroundings';
import { TrafficRenderer, loadTrafficModels, type TrafficModels } from './trafficRenderer';
import { loadSurfaceMaps, type SurfaceMaps } from './textures';
import { loadVehicleModel, type VehicleModel } from './vehicleModels';
import { createVehicleVisual, type VehicleSignals, type VehicleVisual } from './vehicleVisual';

export interface RenderStats {
  backend: 'WebGPU' | 'WebGL 2';
  reversedDepth: boolean;
  /** Mean of the last frames, since shadows, mirrors and reflections take turns. */
  drawCalls: number;
  drawCallsMost: number;
  /** The last picture alone. */
  last: { drawCalls: number; triangles: number };
  triangles: number;
  geometries: number;
  textures: number;
  gpuMemoryBytes: number;
  /** Null when the device has no timer queries or timing is off. */
  gpuFrameMs: number | null;
  originShifts: number;
  /** Parts of the city that are loaded but not drawn yet. */
  pendingBuilds: number;
  details: {
    /** Pictures drawn for the mirrors since the start. */
    mirrorPictures: number;
    /** 0 parked, 1 fully turned; null without a windscreen to wipe. */
    wiper: number | null;
    waterOnGlass: number;
    sprayClouds: number;
    /** Traffic drawn with the fine, middle and distant model. */
    trafficLevels: number[];
    /** People drawn with the fine, middle and distant figure, riders and drivers included. */
    peopleLevels: number[];
    wind: { force: number; time: number };
    seated: number;
    shadowMaps: number;
    /** Sector meshes are computed on a second thread. */
    threaded: boolean;
    /** Pictures of the surroundings, and of the wet road's reflection, since the start. */
    surroundings: number;
    reflections: number;
  };
}

/** Time per frame for turning loaded sectors into meshes. */
const BUILD_BUDGET_MS = 5;

export interface RenderEngineOptions {
  /** Skip WebGPU even when available. */
  forceWebGL: boolean;
  gpuTiming: boolean;
  quality: QualityLevel;
  /** Blocks on the horizon, from the region's data. */
  backdrop?: readonly number[];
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
  traffic: Iterable<ShownVehicle>;
  /** People on foot near the camera. */
  people: readonly Person[];
  sun: Vec3;
  cloud: number;
  rain: number;
  wetness: number;
  visibility: number;
  /** True below a deck, where the eye opens up. */
  covered: boolean;
  /** Clock of the traffic lights, seconds. */
  signalTime: number;
  dt: number;
}

/** Owns every three.js object. The rest of the game talks to it in world coordinates. */
export class RenderEngine {
  readonly sectors: SectorRenderer;
  readonly level: QualityLevel;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.06, 12000);
  private readonly origin = new FloatingOrigin();
  private readonly materials: WorldMaterials;
  private readonly lighting: SkyLighting;
  private readonly library: PropLibrary;
  private readonly traffic: TrafficRenderer;
  private readonly horizon: Horizon;
  private readonly people: PeopleRenderer;
  private readonly rain: Rain;
  private readonly spray: Spray;
  private readonly markers: RouteMarkers;
  private readonly streetLights: StreetLights;
  private readonly reflection: RoadReflection | null;
  private readonly surroundings: Surroundings | null;
  /** The view has moved further than between two ordinary frames. */
  private jumped = true;
  private readonly lastEye = new Vector3();
  private readonly lastAhead = new Vector3();
  private readonly load = { calls: new RollingStat(16), triangles: new RollingStat(16) };
  private nextGate = 0;
  private wheelbase = 2.8;
  private carWidth = 1.8;
  private readonly pipeline: RenderPipeline | null;
  private readonly quality: QualitySettings;
  private readonly baseUrl: string;
  private readonly cabin: { grain: Texture; weave: Texture };
  private vehicle: VehicleVisual | null = null;
  private vehicleRequest = 0;
  private exposure = 1;
  private timer: GPUTimer | null;
  private timerBusy = false;
  private gpuFrameMs: number | null = null;
  private readonly focus = new Vector3();
  private readonly eye = new Vector3();
  private readonly ahead = new Vector3();
  private frames = 0;
  private mirrorPictures = 0;
  /** Off only in benchmarks, to find out what the mirrors cost. */
  mirrorsOn = true;

  private constructor(
    private readonly renderer: WebGPURenderer,
    options: RenderEngineOptions,
    manifest: WorldManifest,
    traffic: TrafficModels,
    motorcycle: VehicleModel,
    maps: SurfaceMaps,
    plants: Plants,
    people: PeopleModels,
  ) {
    this.quality = QUALITY[options.quality];
    this.level = options.quality;
    this.baseUrl = options.baseUrl;
    this.cabin = maps;
    this.reflection = this.quality.roadReflection > 0 ? new RoadReflection(this.quality.roadReflection) : null; // prettier-ignore
    this.materials = createWorldMaterials({
      reflection: this.reflection,
      anisotropy: Math.min(this.quality.anisotropy, renderer.getMaxAnisotropy()),
      testGround: manifest.geographicStatus === 'synthetic',
      wallTextureSize: this.quality.wallTexture,
      reliefSteps: this.quality.reliefSteps,
      reliefRange: this.quality.reliefRange,
      lampSpacing: assumption('ASM-024').value,
      jointSpacing: assumption('ASM-014').value,
      drainSpacing: assumption('ASM-035').value,
      maps,
    });
    const { uniforms } = this.materials;
    this.camera.layers.enable(FINE);
    this.camera.layers.enable(FLAT);
    this.lighting = new SkyLighting(this.scene, renderer, this.camera, this.quality);
    this.surroundings = this.quality.surroundings
      ? new Surroundings(renderer, this.scene, this.lighting.blurrer, this.lighting.skyOnly)
      : null;
    const around = this.surroundings?.texture;
    if (around) {
      const { facade, fittings, wall, relief } = this.materials;
      for (const m of [facade, fittings, wall, relief]) m.envMap = around;
    }
    this.library = new PropLibrary(
      this.scene, uniforms, manifest.signs ?? [], { car: traffic.get('hatchback')!, motorcycle },
      plants, maps.concrete, around,
      this.quality.detail, this.quality.wind,
    ); // prettier-ignore
    this.sectors = new SectorRenderer(
      this.scene, this.materials, this.origin, this.library, this.quality.detail, this.quality.reliefRange,
    ); // prettier-ignore
    this.traffic = new TrafficRenderer(
      this.scene,
      uniforms,
      traffic,
      this.quality.detail,
      around,
      this.quality.occupants,
    );
    this.people = new PeopleRenderer(
      this.scene,
      uniforms,
      people,
      Math.max(0.6, this.quality.detail),
    );
    this.spray = new Spray(this.scene, this.quality.spray);
    this.markers = new RouteMarkers(this.scene);
    this.streetLights = new StreetLights(this.scene, this.quality.streetLights);
    this.rain = new Rain(this.scene);
    this.horizon = new Horizon(this.scene, this.materials, options.backdrop ?? []);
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
    const [traffic, motorcycle, maps, plants, people] = await Promise.all([
      loadTrafficModels(options.baseUrl),
      loadVehicleModel(options.baseUrl, 'motorcycle'),
      loadSurfaceMaps(options.baseUrl),
      loadPlants(options.baseUrl),
      loadPeople(options.baseUrl),
    ]);
    return new RenderEngine(renderer, options, manifest, traffic, motorcycle, maps, plants, people);
  }

  private createPipeline(): RenderPipeline {
    const scene = pass(this.scene, this.camera, { samples: this.quality.antialias ? 4 : 0 });
    const colour = scene.getTextureNode('output');
    const glow = bloom(colour, 0.12, 0.4, 2.6);
    if (!this.quality.ambientOcclusion) return new RenderPipeline(this.renderer, colour.add(glow));
    // Without a picture of the normals the effect works them out from the depth.
    const corners = ao(scene.getTextureNode('depth'), null as never, this.camera);
    corners.resolutionScale = 0.5;
    corners.radius.value = 1.1;
    corners.samples.value = 8;
    // Nearly full strength in the shade, less on what the sun lights directly.
    const bright = colour.rgb.dot(colour.rgb).sqrt();
    const strength = mix(float(0.85), float(0.35), bright.mul(1.2).clamp(0, 1));
    const shade = mix(float(1), corners.getTextureNode().r, strength);
    return new RenderPipeline(this.renderer, vec4(colour.rgb.mul(shade), 1).add(glow));
  }

  /** Loads and shows the player's vehicle; the old one stays until the new one is ready. */
  async setVehicle(spec: VehicleSpec): Promise<void> {
    const request = ++this.vehicleRequest;
    const visual = await createVehicleVisual(spec, this.materials.uniforms, this.baseUrl, {
      mirrorHeight: this.quality.mirrorHeight,
      refraction: this.quality.refraction,
      surroundings: this.surroundings?.texture,
      cabin: this.cabin,
    });
    if (request !== this.vehicleRequest) {
      visual.dispose();
      return;
    }
    this.vehicle?.dispose();
    this.vehicle = visual;
    this.wheelbase = spec.wheelbase;
    this.carWidth = spec.dimensions.width;
    this.scene.add(visual.root);
  }

  /** Shows the gates of a timed run; an empty list removes them. */
  setGates(gates: readonly RouteGate[]): void {
    this.markers.show(gates);
    this.nextGate = 0;
  }

  set gate(next: number) {
    this.nextGate = next;
  }

  /** Begins to measure the graphics card's time, where the device can. */
  startTiming(): void {
    this.timer ??= new GPUTimer(this.renderer);
  }

  /** Name of the graphics card, as far as the browser tells. */
  get device(): string {
    const backend = this.renderer.backend as unknown as {
      device?: { adapterInfo?: { vendor?: string; architecture?: string; description?: string } };
      gl?: WebGL2RenderingContext;
    };
    const info = backend.device?.adapterInfo;
    if (info) {
      const parts = [info.vendor, info.architecture, info.description].filter(Boolean);
      return parts.join(' ') || 'not reported';
    }
    const { gl } = backend;
    if (!gl) return 'not reported';
    const names = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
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
    this.lighting.viewChanged();
  }

  render(input: FrameInput): void {
    const { view, vehicle } = input;
    const { x: ox, z: oz } = this.origin;
    if (this.origin.follow(view.position)) {
      this.sectors.reposition();
      this.surroundings?.shift(this.origin.x - ox, this.origin.z - oz);
      this.reflection?.shift(this.origin.x - ox, this.origin.z - oz);
      this.jumped = true;
    }
    this.horizon.follow(this.origin);
    this.lighting.setSky(input.sun, input.cloud, input.visibility);
    const { uniforms } = this.materials;
    const dark = Math.max(this.lighting.darkness, input.rain > 0.3 ? 0.25 : 0);
    uniforms.night.value = dark;
    uniforms.wetness.value = input.wetness;
    this.lighting.describe(uniforms);
    if (!this.surroundings) uniforms.skyShare.value = 1;
    // A light breeze on clear days, more under clouds, squalls with the rain.
    const breeze = 0.32 + input.cloud * 0.22 + input.rain * 0.75;
    uniforms.wind.value += (breeze - uniforms.wind.value) * (1 - Math.exp(-input.dt / 4));
    uniforms.signalTime.value = input.signalTime;
    uniforms.windTime.value = (uniforms.windTime.value + input.dt * (0.8 + uniforms.wind.value * 0.5)) % 3600; // prettier-ignore
    uniforms.originX.value = this.origin.x;
    uniforms.originZ.value = this.origin.z;
    this.sectors.buildSome(view.position.x, view.position.z, BUILD_BUDGET_MS);
    this.sectors.updateDetail(view.position.x, view.position.z);
    if (this.vehicle) {
      this.vehicle.root.visible = vehicle !== null;
      if (vehicle) {
        // Without an interior the body would only be in the way of the driver's view.
        if (vehicle.inside && !this.vehicle.hasInterior) this.vehicle.root.visible = false;
        const signals = {
          ...vehicle.signals,
          rain: input.covered ? 0 : input.rain,
          light: 1 - this.lighting.darkness * 0.85,
          dt: input.dt,
        };
        this.vehicle.update(vehicle.state, signals, this.origin, vehicle.inside);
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
      this.lighting.viewChanged();
    }
    this.lighting.follow(this.camera.position, this.focus);
    const inside = vehicle?.inside ?? false;
    const mirrors = inside ? this.vehicle?.mirrors : null;
    const ahead = this.camera.getWorldDirection(this.ahead);
    this.traffic.update(input.traffic, this.origin, dark > 0.15, this.eye.set(view.position.x, view.position.y, view.position.z), ahead, !!mirrors); // prettier-ignore
    this.seat(vehicle);
    this.people.update(input.people, input.traffic, this.traffic.seated, this.origin, view.position, ahead, !!mirrors, this.quality.lifeRange); // prettier-ignore
    this.markers.update(this.nextGate, this.origin);
    if (this.streetLights.count > 0) {
      const p = view.position;
      const lamps = dark > 0.02
        ? this.library.field.lamps(p.x + ahead.x * 22, p.y, p.z + ahead.z * 22, this.streetLights.count + 1)
        : []; // prettier-ignore
      this.streetLights.update(lamps, dark, this.origin);
    }
    this.library.field.update(this.eye, ahead, !!mirrors, this.origin);
    this.rain.update(input.covered ? 0 : input.rain, inside);
    this.spray.update(
      input.dt, input.wetness, 1 - this.lighting.darkness * 0.9, this.spraying(input), view.position,
      this.camera, this.origin,
    ); // prettier-ignore

    this.renderer.info.reset();
    const timer = this.timerBusy ? null : this.timer;
    timer?.begin();
    const moved = this.lastEye.distanceTo(this.eye) > 6 || this.lastAhead.dot(ahead) < 0.996;
    this.jumped ||= moved || this.frames < 4;
    this.lastEye.copy(this.eye);
    this.lastAhead.copy(ahead);
    // From the second frame on, when the shadows for the main view exist.
    if (this.frames > 1) {
      this.lighting.freezeShadows();
      this.rain.hidden = true;
      const strength = this.reflection?.uniforms.strength;
      const shine = strength?.value ?? 0;
      if (strength) strength.value = 0;
      // Besides the main picture there is one more per frame, so that no frame has to wait for all.
      const wet = !!this.reflection && !!vehicle && reflectionStrength(input.wetness) > 0;
      const turn = this.frames % 2 === 0;
      if (this.surroundings && this.sectors.pending === 0 && (!wet || turn)) {
        this.surroundings.update(this.camera.position, dark, this.lighting.takeChange());
      }
      if (mirrors && this.mirrorsOn && !this.surroundings?.busy && (!wet || turn)) {
        this.mirrorPictures++;
        mirrors.render(this.renderer, this.scene, this.vehicle!.root);
      }
      if (this.reflection && vehicle && (!turn || this.jumped || !wet)) {
        const { position, pitch, heading } = vehicle.state;
        const rise = Math.tan(pitch);
        this.focus.set(...this.origin.toRender(position));
        const slope = { x: Math.sin(heading) * rise, z: -Math.cos(heading) * rise };
        this.reflection.render(this.renderer, this.scene, this.camera, this.focus, slope, input.wetness); // prettier-ignore
      } else if (strength) {
        strength.value = wet ? shine : 0;
      }
      this.rain.hidden = false;
    }
    this.lighting.liveShadows(this.frames, this.jumped);
    this.jumped = false;
    this.frames++;
    // Only the first picture tells the camera how this device stores depth.
    if (this.frames === 2) this.lighting.viewChanged();
    if (this.pipeline) this.pipeline.render();
    else this.renderer.render(this.scene, this.camera);
    this.load.calls.push(this.renderer.info.render.drawCalls);
    this.load.triangles.push(this.renderer.info.render.triangles);
    if (timer) {
      this.timerBusy = true;
      timer
        .end()
        .then((r) => (this.gpuFrameMs = r?.delta ?? null))
        .catch(() => (this.gpuFrameMs = null))
        .finally(() => (this.timerBusy = false));
    }
  }

  /** Puts the player's figure behind the wheel when the car is seen from outside. */
  private seat(vehicle: FrameInput['vehicle']): void {
    const seat = this.vehicle?.seat;
    if (!seat || !vehicle || vehicle.inside || this.quality.occupants === 0) return;
    const at = seat.getWorldPosition(new Vector3());
    const { heading, pitch } = vehicle.state;
    this.traffic.seated.push({
      x: at.x + this.origin.x, y: at.y, z: at.z + this.origin.z, heading, pitch, look: 0.21, passenger: false,
    }); // prettier-ignore
  }

  /** How much of the street life this setting shows. */
  get life(): { share: number; range: number } {
    return { share: this.quality.life, range: this.quality.lifeRange };
  }

  /** How many vehicles can be heard at once. */
  /** Where the wipers stand, 0 to 1; null without any. */
  get wiper(): number | null {
    return this.vehicle?.windscreen?.stroke ?? null;
  }

  get voices(): number {
    return this.quality.voices;
  }

  /** Everything on wheels that may throw up water. */
  private *spraying(input: FrameInput): Generator<SprayingVehicle> {
    const s = input.vehicle?.state;
    if (s) {
      const { position, heading, speed } = s;
      yield { position, heading, speed, rear: this.wheelbase / 2, width: this.carWidth };
    }
    for (const v of input.traffic) {
      const c = TRAFFIC_CLASSES[v.kind];
      yield { position: v.position, heading: v.heading, speed: v.speed, rear: c.length * 0.3, width: c.width }; // prettier-ignore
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
    const { memory } = this.renderer.info;
    const backend = this.renderer.backend as { isWebGPUBackend?: boolean };
    return {
      backend: backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2',
      reversedDepth: this.renderer.reversedDepthBuffer,
      drawCalls: Math.round(this.load.calls.mean),
      drawCallsMost: this.load.calls.percentile(1),
      last: { drawCalls: this.load.calls.last, triangles: this.load.triangles.last },
      triangles: Math.round(this.load.triangles.mean),
      geometries: memory.geometries,
      textures: memory.textures,
      gpuMemoryBytes: memory.total,
      gpuFrameMs: this.gpuFrameMs,
      originShifts: this.origin.shifts,
      pendingBuilds: this.sectors.pending,
      details: {
        mirrorPictures: this.mirrorPictures,
        wiper: this.vehicle?.windscreen?.stroke ?? null,
        waterOnGlass: this.vehicle?.windscreen?.wetness ?? 0,
        sprayClouds: this.spray.count,
        trafficLevels: this.traffic.levels,
        peopleLevels: this.people.levels,
        wind: { force: this.materials.uniforms.wind.value, time: this.materials.uniforms.windTime.value }, // prettier-ignore
        seated: this.traffic.seated.length,
        shadowMaps: this.quality.cascades,
        threaded: this.sectors.threaded,
        surroundings: this.surroundings?.taken ?? 0,
        reflections: this.reflection?.drawn ?? 0,
      },
    };
  }

  dispose(): void {
    this.vehicleRequest++;
    this.vehicle?.dispose();
    this.pipeline?.dispose();
    this.traffic.dispose();
    this.people.dispose();
    this.rain.dispose();
    this.horizon.dispose();
    this.spray.dispose();
    this.markers.dispose();
    this.streetLights.dispose();
    this.reflection?.dispose();
    this.surroundings?.dispose();
    this.sectors.dispose();
    this.library.dispose();
    this.lighting.dispose();
    this.materials.dispose();
    this.renderer.dispose();
  }
}
