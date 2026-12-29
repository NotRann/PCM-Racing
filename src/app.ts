import {
  ChaseCamera,
  FreeCamera,
  cockpitView,
  type CameraMode,
  type CameraView,
} from './camera/rigs';
import { FixedStepClock } from './core/fixedStepClock';
import type { Vec3 } from './core/math';
import { FrameProfiler } from './core/performance';
import { sunDirection, sunPosition } from './environment/sun';
import { DriverControls } from './gameplay/driverControls';
import { Keyboard } from './gameplay/keyboard';
import type { GeoPoint } from './geography/transverseMercator';
import { WorldProjection } from './geography/worldProjection';
import { PreliminaryPhysics } from './physics/preliminaryPhysics';
import type { PhysicsSystem, VehiclePose, VehicleState } from './physics/types';
import { RenderEngine, type RenderEngineOptions, type RenderStats } from './rendering/engine';
import { RoadSurfaceIndex } from './roads/roadSurfaceIndex';
import { DebugPanel } from './ui/debugPanel';
import { COMPACT_SEDAN, VEHICLE_CATALOG } from './vehicles/catalog';
import type { VehicleSpec } from './vehicles/spec';
import type { SectorCoord } from './world/sectorGrid';
import { HttpSectorSource } from './world/sectorSource';
import {
  SectorStreamer,
  type SectorState,
  type StreamingFocus,
  type StreamingStats,
} from './world/sectorStreamer';

export interface AppOptions extends RenderEngineOptions {
  worldUrl: string;
  vehicleId: string | null;
}

export interface AppSnapshot {
  performance: {
    fps: number;
    frameP95Ms: number;
    cpuMs: number;
    physicsMs: number;
    streamingMs: number;
    renderMs: number;
    /** Chromium only. */
    jsHeapBytes: number | null;
  };
  render: RenderStats;
  streaming: StreamingStats;
  streamingRadii: { load: number; unload: number };
  sectors: { coord: SectorCoord; state: SectorState }[];
  vehicle: VehicleState;
  physicsModel: string;
  camera: CameraMode;
  focus: { position: Vec3; geo: GeoPoint; heading: number };
  droppedPhysicsSeconds: number;
}

const PLAYER = 'player';
const PHYSICS_HZ = 120;
const MAX_STEPS_PER_FRAME = 12;
const PANEL_INTERVAL_MS = 200;
const CAMERA_ORDER: CameraMode[] = ['chase', 'cockpit', 'free'];
const BANGKOK_UTC_OFFSET_HOURS = 7;
const INITIAL_HOURS = 16;

/** Composition root: wires the independent systems together and runs the frame loop. */
export class App {
  private readonly clock = new FixedStepClock(1 / PHYSICS_HZ, MAX_STEPS_PER_FRAME);
  private readonly profiler: FrameProfiler;
  private readonly projection = new WorldProjection();
  private readonly controls = new DriverControls();
  private readonly freeCamera = new FreeCamera();
  private readonly chaseCamera: ChaseCamera;
  private readonly keyboard: Keyboard;
  private readonly panel: DebugPanel;
  private readonly cleanup = new AbortController();
  private spec: VehicleSpec;
  private spawn: VehiclePose;
  private cameraMode: CameraMode = 'chase';
  private view: CameraView | null = null;
  private vehicle: VehicleState;
  private focus: StreamingFocus & { y: number; heading: number };
  private lastFrame = 0;
  private lastPanel = 0;
  private frameHandle = 0;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    ui: HTMLElement,
    private readonly source: HttpSectorSource,
    private readonly engine: RenderEngine,
    private readonly streamer: SectorStreamer,
    surface: RoadSurfaceIndex,
    private readonly physics: PhysicsSystem,
    options: AppOptions,
  ) {
    this.profiler = new FrameProfiler(options.gpuTiming);
    this.chaseCamera = new ChaseCamera(surface);
    this.spec = VEHICLE_CATALOG[options.vehicleId ?? ''] ?? COMPACT_SEDAN;
    this.spawn = this.spawnPose(source.manifest.spawns[0].name);
    this.physics.addVehicle(PLAYER, this.spec, this.spawn);
    this.engine.addVehicle(PLAYER, this.spec);
    this.vehicle = this.physics.interpolatedState(PLAYER, 1);
    this.focus = this.vehicleFocus();
    this.setTime(INITIAL_HOURS);

    this.panel = new DebugPanel(
      ui,
      source.manifest,
      Object.values(VEHICLE_CATALOG),
      {
        spawn: (name) => this.teleport(this.spawnPose(name)),
        vehicle: (id) => this.changeVehicle(id),
        camera: (mode) => this.setCamera(mode),
        time: (hours) => this.setTime(hours),
      },
      { vehicle: this.spec.id, hours: INITIAL_HOURS },
    );
    this.keyboard = new Keyboard(window, (code) => this.onKey(code));
    this.listen();
  }

  static async create(canvas: HTMLCanvasElement, ui: HTMLElement, options: AppOptions) {
    const [source, engine] = await Promise.all([
      HttpSectorSource.open(options.worldUrl),
      RenderEngine.create(canvas, options),
    ]);
    const surface = new RoadSurfaceIndex();
    // Physics first: a sector must be drivable by the time it is visible.
    const streamer = new SectorStreamer(source, [surface, engine.sectors]);
    const physics = new PreliminaryPhysics(surface);
    return new App(canvas, ui, source, engine, streamer, surface, physics, options);
  }

  start(): void {
    this.lastFrame = performance.now();
    const loop = (now: number) => {
      this.frameHandle = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.frameHandle = requestAnimationFrame(loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.frameHandle);
    this.cleanup.abort();
    this.keyboard.dispose();
    this.streamer.dispose();
    this.engine.dispose();
  }

  teleport(pose: VehiclePose): void {
    this.spawn = pose;
    this.physics.resetVehicle(PLAYER, pose);
    this.controls.reset();
    this.chaseCamera.reset();
    if (this.cameraMode === 'free') this.setCamera('chase');
    this.refreshVehicle();
  }

  setCamera(mode: CameraMode): void {
    if (mode === 'free' && this.view) this.freeCamera.copyFrom(this.view);
    if (mode === 'chase') this.chaseCamera.reset();
    this.cameraMode = mode;
  }

  changeVehicle(id: string): void {
    const spec = VEHICLE_CATALOG[id];
    if (!spec) throw new Error(`Unknown vehicle "${id}"`);
    const { position, heading } = this.vehicle;
    this.physics.removeVehicle(PLAYER);
    this.engine.removeVehicle(PLAYER);
    this.spec = spec;
    this.physics.addVehicle(PLAYER, spec, { position, heading });
    this.engine.addVehicle(PLAYER, spec);
    this.refreshVehicle();
  }

  /** Uses today's date, the given Bangkok clock time and the current map position. */
  setTime(hours: number): void {
    const date = new Date();
    date.setUTCHours(0, Math.round((hours - BANGKOK_UTC_OFFSET_HOURS) * 60), 0, 0);
    this.engine.setSun(sunDirection(sunPosition(date, this.projection.toGeo(this.focus))));
  }

  spawnPose(name: string): VehiclePose {
    const spawn = this.source.manifest.spawns.find((s) => s.name === name);
    if (!spawn) throw new Error(`Unknown spawn "${name}"`);
    const [x, y, z] = spawn.position;
    return { position: { x, y, z }, heading: spawn.heading };
  }

  /** See RenderEngine.capture. */
  capture(width: number, height: number): Promise<Uint8Array> {
    return this.engine.capture(width, height);
  }

  snapshot(): AppSnapshot {
    const { frame, cpu, phases } = this.profiler;
    const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory;
    const { x, y, z, heading } = this.focus;
    return {
      performance: {
        fps: frame.mean > 0 ? 1000 / frame.mean : 0,
        frameP95Ms: frame.percentile(0.95),
        cpuMs: cpu.mean,
        physicsMs: phases.physics.mean,
        streamingMs: phases.streaming.mean,
        renderMs: phases.render.mean,
        jsHeapBytes: heap?.usedJSHeapSize ?? null,
      },
      render: this.engine.stats(),
      streaming: this.streamer.stats(),
      streamingRadii: {
        load: this.streamer.config.loadRadius,
        unload: this.streamer.config.unloadRadius,
      },
      sectors: this.streamer.states(),
      vehicle: this.vehicle,
      physicsModel: this.physics.modelName,
      camera: this.cameraMode,
      focus: { position: { x, y, z }, geo: this.projection.toGeo({ x, z }), heading },
      droppedPhysicsSeconds: this.clock.droppedSeconds,
    };
  }

  /** Replaces state cached from the last frame, which describes the vehicle before a reset. */
  private refreshVehicle(): void {
    this.vehicle = this.physics.interpolatedState(PLAYER, 1);
    if (this.cameraMode !== 'free') this.focus = this.vehicleFocus();
  }

  private frame(now: number): void {
    const frameMs = now - this.lastFrame;
    this.lastFrame = now;
    const dt = Math.min(0.25, Math.max(0, frameMs / 1000));

    this.profiler.measure('physics', () => {
      const free = this.cameraMode === 'free';
      const key = (...codes: string[]) => !free && this.keyboard.isDown(...codes);
      const controls = this.controls.update(
        {
          forward: key('KeyW', 'ArrowUp'),
          back: key('KeyS', 'ArrowDown'),
          left: key('KeyA', 'ArrowLeft'),
          right: key('KeyD', 'ArrowRight'),
          handbrake: key('Space'),
        },
        this.vehicle.speed,
        dt,
      );
      this.physics.setControls(PLAYER, controls);
      const { alpha } = this.clock.advance(dt, (step) => this.physics.stepAll(step));
      this.vehicle = this.physics.interpolatedState(PLAYER, alpha);
    });

    const view = this.updateCamera(dt);
    this.view = view;
    this.profiler.measure('streaming', () => this.streamer.update(this.focus));
    this.profiler.measure('render', () =>
      this.engine.render(
        view,
        new Map([[PLAYER, this.vehicle]]),
        this.cameraMode === 'cockpit' ? PLAYER : null,
      ),
    );
    this.profiler.endFrame(frameMs);

    if (now - this.lastPanel >= PANEL_INTERVAL_MS) {
      this.lastPanel = now;
      this.panel.update(this.snapshot());
    }
  }

  private updateCamera(dt: number): CameraView {
    if (this.cameraMode === 'free') {
      const k = this.keyboard;
      const view = this.freeCamera.update(
        {
          forward: k.axis('KeyS', 'KeyW'),
          right: k.axis('KeyA', 'KeyD'),
          up: k.axis('KeyQ', 'KeyE'),
          fast: k.isDown('ShiftLeft', 'ShiftRight'),
        },
        dt,
      );
      const { position: p, velocity: v, heading } = this.freeCamera;
      this.focus = { x: p.x, y: p.y, z: p.z, vx: v.x, vz: v.z, heading };
      return view;
    }
    this.focus = this.vehicleFocus();
    return this.cameraMode === 'cockpit'
      ? cockpitView(this.vehicle, this.spec)
      : this.chaseCamera.update(this.vehicle, this.spec, dt);
  }

  private vehicleFocus() {
    const { position: p, heading, speed } = this.vehicle;
    return {
      ...p,
      vx: Math.sin(heading) * speed,
      vz: -Math.cos(heading) * speed,
      heading,
    };
  }

  private onKey(code: string): void {
    if (code === 'KeyC') {
      const next = (CAMERA_ORDER.indexOf(this.cameraMode) + 1) % CAMERA_ORDER.length;
      this.setCamera(CAMERA_ORDER[next]);
    } else if (code === 'KeyR') this.teleport(this.spawn);
    else if (code === 'KeyH') this.panel.toggle();
    else if (code === 'KeyB') {
      this.engine.sectors.showBoundaries = !this.engine.sectors.showBoundaries;
    } else if (code === 'BracketLeft') this.chaseCamera.distance -= 1;
    else if (code === 'BracketRight') this.chaseCamera.distance += 1;
  }

  private listen(): void {
    const { signal } = this.cleanup;
    const resize = () =>
      this.engine.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    resize();
    window.addEventListener('resize', resize, { signal });
    this.canvas.addEventListener(
      'pointermove',
      (e) => {
        if (this.cameraMode === 'free' && e.buttons & 1) {
          this.freeCamera.look(e.movementX * 0.003, -e.movementY * 0.003);
        }
      },
      { signal },
    );
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.cameraMode === 'chase') this.chaseCamera.distance += Math.sign(e.deltaY) * 0.8;
      },
      { signal, passive: true },
    );
  }
}
