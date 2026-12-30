import { CarAudio } from './audio/carAudio';
import type { Volumes } from './audio/mixer';
import {
  CameraBlend,
  ChaseCamera,
  FreeCamera,
  cockpitView,
  hoodView,
  type CameraMode,
  type CameraView,
  type Look,
} from './camera/rigs';
import { FixedStepClock } from './core/fixedStepClock';
import { clamp, smoothing, type Vec3 } from './core/math';
import { FrameProfiler } from './core/performance';
import { sunDirection, sunPosition } from './environment/sun';
import { Weather, type WeatherKind } from './environment/weather';
import { DriverControls } from './gameplay/driverControls';
import { Gamepads } from './gameplay/gamepad';
import { Keyboard } from './gameplay/keyboard';
import { TRAFFIC_SHARE, loadSettings, saveSettings, type GameSettings } from './gameplay/settings';
import type { GeoPoint } from './geography/transverseMercator';
import { WorldProjection } from './geography/worldProjection';
import type { CollisionQuery, PhysicsSystem, VehiclePose, VehicleState } from './physics/types';
import { WallIndex } from './physics/wallIndex';
import {
  BENCHMARK_DAY,
  BENCHMARK_SIZE,
  BenchmarkRunner,
  type BenchmarkCase,
  type CaseResult,
} from './gameplay/benchmark';
import { SpeedTest } from './gameplay/speedTest';
import { TimedRun, formatTime, type TimedCourse } from './gameplay/timedRun';
import { WheelPhysics } from './physics/wheelPhysics';
import { RenderEngine, type RenderEngineOptions, type RenderStats } from './rendering/engine';
import { RoadSurfaceIndex } from './roads/roadSurfaceIndex';
import { NO_LIFE, type LifeData } from './life/lifeData';
import { StreetLife, busyness, type Person } from './life/streetLife';
import { StreetTraffic } from './life/streetTraffic';
import type { TrafficNetwork } from './traffic/network';
import { DEFAULT_TRAFFIC, TrafficSimulation, type LaneTrack } from './traffic/simulation';
import { RoadGuide } from './navigation/roadGuide';
import type { Place } from './navigation/roadMap';
import { DebugPanel, type EvidenceHere } from './ui/debugPanel';
import { GameUi } from './ui/gameUi';
import { Hud } from './ui/hud';
import { RoadMapView } from './ui/roadMapView';
import { TouchControls } from './ui/touchControls';
import { DOUBLE_CAB_PICKUP, VEHICLE_CATALOG } from './vehicles/catalog';
import type { VehicleSpec } from './vehicles/spec';
import { assumption } from './world/data/assumptions/assumption-registry';
import { stretchAt, type WorldEvidence } from './world/data/assumptions/world-evidence';
import type { SectorCoord } from './world/sectorGrid';
import { HttpSectorSource } from './world/sectorSource';
import {
  SectorStreamer,
  type SectorConsumer,
  type SectorState,
  type StreamingFocus,
  type StreamingStats,
} from './world/sectorStreamer';

export interface AppOptions extends RenderEngineOptions {
  worldUrl: string;
  vehicleId: string | null;
  /** Skip the menu and start driving at once, for tests and the engineering world. */
  autostart: boolean;
}

export type GamePhase = 'menu' | 'driving' | 'paused';

export interface AppSnapshot {
  phase: GamePhase;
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
  traffic: number;
  /** People, and vehicles on city streets, around the camera. */
  life: { people: number; vehicles: number };
  /** Null until the first click, or without a sound device. */
  sound: { engine: string; level: number; loudness: number; heard: number } | null;
  weather: WeatherKind;
  hours: number;
  evidence: EvidenceHere | null;
  run: { phase: string; time: number; passed: number } | null;
}

const PLAYER = 'player';
const PHYSICS_HZ = 120;
const MAX_STEPS_PER_FRAME = 12;
const PANEL_INTERVAL_MS = 200;
/** Metres above the ground from which a road counts as a deck with joints. */
const DECK_FROM = 2.5;

const volumesOf = (s: GameSettings): Volumes => ({
  master: s.volume,
  engine: s.volumeEngine,
  environment: s.volumeEnvironment,
  traffic: s.volumeTraffic,
  effects: s.volumeEffects,
  muted: s.muted,
});
const DRIVING_CAMERAS: CameraMode[] = ['chase', 'cockpit', 'hood'];
const DEBUG_CAMERAS: CameraMode[] = ['chase', 'cockpit', 'hood', 'free'];
const BANGKOK_UTC_OFFSET_HOURS = 7;
/** Turns of the steering wheel for each turn of the road wheels. */
const STEERING_RATIO = 13;
/** Where "change direction" leads. The road does not connect there: it is a jump in the game. */
const TURN_AROUND: Record<string, string> = {
  '0001': 'Phetchaburi, northbound',
  '0002': 'Din Daeng, southbound',
  '0005': 'Si Rat, westbound',
  '0006': 'Si Rat, eastbound',
};

const runStore = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    // Blocked in some privacy modes; best times are then forgotten.
    return null;
  }
};

const fetchJson = async <T>(url: string): Promise<T> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return (await response.json()) as T;
};

/** Composition root: wires the independent systems together and runs the frame loop. */
export class App {
  private readonly clock = new FixedStepClock(1 / PHYSICS_HZ, MAX_STEPS_PER_FRAME);
  private readonly profiler: FrameProfiler;
  private readonly projection = new WorldProjection();
  private readonly controls = new DriverControls();
  private readonly freeCamera = new FreeCamera();
  private readonly blend = new CameraBlend();
  private readonly chaseCamera: ChaseCamera;
  private readonly keyboard: Keyboard;
  private readonly gamepads: Gamepads;
  private readonly panel: DebugPanel;
  private readonly ui: GameUi;
  private readonly hud: Hud;
  private readonly roadMap: RoadMapView;
  private readonly weather: Weather;
  private readonly cleanup = new AbortController();
  private readonly streets: StreetTraffic;
  /** Seconds that people and streets have been going on. */
  private lifeTime = 1000;
  private walkers: Person[] = [];
  private audio: CarAudio | null = null;
  private phase: GamePhase = 'menu';
  private settings: GameSettings;
  private spec: VehicleSpec;
  private spawn: VehiclePose;
  private cameraMode: CameraMode = 'chase';
  private view: CameraView | null = null;
  private vehicle: VehicleState;
  private focus: StreamingFocus & { y: number; heading: number };
  private look: Look = { yaw: 0, pitch: 0 };
  private lookIdle = 10;
  private hours: number;
  private sun: Vec3 = { x: 0, y: 1, z: 0 };
  private headlights: 'auto' | 'on' | 'off' = 'auto';
  private indicator = 0;
  private shift: -1 | 0 | 1 = 0;
  private brake = 0;
  private throttle = 0;
  private covered = false;
  private menuTurn = 0.6;
  /** `sense`: 1 when driving with the stations, -1 against them. */
  private station: { road: string; s: number; sense: number } | null = null;
  private located = 0;
  private run: TimedRun | null = null;
  private speedTest: SpeedTest | null = null;
  private benchmark: { runner: BenchmarkRunner; done: (r: CaseResult[]) => void } | null = null;
  private flight = 0;
  private readonly touch: TouchControls;
  private lastFrame = 0;
  private lastPanel = 0;
  private frameHandle = 0;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    ui: HTMLElement,
    private readonly source: HttpSectorSource,
    private readonly engine: RenderEngine,
    private readonly streamer: SectorStreamer,
    private readonly surface: RoadSurfaceIndex,
    private readonly physics: PhysicsSystem,
    private readonly traffic: TrafficSimulation,
    private readonly people: StreetLife,
    private readonly guide: RoadGuide,
    private readonly evidence: WorldEvidence | null,
    life: LifeData,
    settings: GameSettings,
    options: AppOptions,
  ) {
    this.settings = settings;
    this.profiler = new FrameProfiler(options.gpuTiming);
    const { share, range } = engine.life;
    this.streets = new StreetTraffic(life, share * assumption('ASM-040').value, range + 60);
    this.chaseCamera = new ChaseCamera(surface);
    this.weather = new Weather(settings.weather);
    this.hours = settings.hours;
    this.spec = VEHICLE_CATALOG[options.vehicleId ?? settings.vehicle] ?? DOUBLE_CAB_PICKUP;
    const { spawns } = source.manifest;
    this.spawn = this.spawnPose((spawns.find((s) => s.name === settings.start) ?? spawns[0]).name);
    this.physics.addVehicle(PLAYER, this.spec, this.spawn);
    this.vehicle = this.physics.interpolatedState(PLAYER, 1);
    this.focus = this.vehicleFocus();
    this.updateSun();

    this.hud = new Hud(ui);
    this.hud.setVehicle(this.spec);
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
      { vehicle: this.spec.id, hours: this.hours },
    );
    this.panel.visible = settings.developer;
    this.ui = new GameUi(
      ui,
      source.manifest,
      evidence,
      Object.values(VEHICLE_CATALOG),
      { ...settings, vehicle: this.spec.id },
      {
        start: () => this.startDriving(),
        run: (id) => this.startRun(id),
        speedTest: () => this.startSpeedTest(),
        benchmark: () => {
          location.search = '?benchmark=low,medium,high&backends=webgl,webgpu';
        },
        freeRoam: () => {
          this.endRun();
          this.setPhase('driving');
        },
        resume: () => this.setPhase('driving'),
        menu: () => {
          this.endRun();
          this.setPhase('menu');
        },
        change: (change) => this.applySettings(change),
        reload: () => location.reload(),
      },
    );
    this.roadMap = new RoadMapView(ui, {
      goal: (place) => this.setGoal(place),
      close: () => this.closeMap(),
    });
    this.touch = new TouchControls(ui, (action) => {
      if (action === 'camera') this.nextCamera();
      else if (action === 'reset') this.backOntoRoad();
      else this.togglePause();
    });
    this.keyboard = new Keyboard(window, (code) => this.onKey(code));
    this.gamepads = new Gamepads((action) => {
      if (action === 'camera') this.nextCamera();
      else if (action === 'reset') this.backOntoRoad();
      else if (action === 'pause') this.togglePause();
      else this.shift = action === 'up' ? 1 : -1;
    });
    this.listen();
    this.setPhase(options.autostart ? 'driving' : 'menu');
  }

  static async create(canvas: HTMLCanvasElement, ui: HTMLElement, options: AppOptions) {
    const settings = loadSettings();
    const source = await HttpSectorSource.open(options.worldUrl);
    const { manifest } = source;
    const extra = <T>(name: string | undefined, fallback: T): Promise<T> =>
      name ? fetchJson<T>(`${options.worldUrl}/${name}`) : Promise.resolve(fallback);
    const backdrop = extra<number[]>(manifest.backdrop, []);
    const [engine, network, evidence, life] = await Promise.all([
      backdrop.then((b) => RenderEngine.create(canvas, { ...options, backdrop: b }, manifest)),
      extra<TrafficNetwork>(manifest.traffic, { worldId: manifest.worldId, lanes: [] }),
      extra<WorldEvidence | null>(manifest.evidence, null),
      extra<LifeData>(manifest.life, NO_LIFE),
    ]);
    const surface = new RoadSurfaceIndex();
    const walls = new WallIndex();
    const traffic = new TrafficSimulation(network, {
      ...DEFAULT_TRAFFIC,
      density: assumption('ASM-030').value * TRAFFIC_SHARE[settings.traffic],
    });
    const collisions: CollisionQuery = {
      walls: (x, z, y, reach) => walls.near(x, z, y, reach),
      obstacles: (x, z, y, reach) => traffic.obstacles(x, z, y, reach),
      push: (id, x, z) => traffic.push(id, x, z),
    };
    const { share, range } = engine.life;
    const people = new StreetLife(life, share * assumption('ASM-039').value, range);
    const guide = new RoadGuide(
      manifest.map ? () => fetchJson(`${options.worldUrl}/${manifest.map}`) : null,
    );
    /** Traffic, people and road names come and go with their sector. */
    const living: SectorConsumer = {
      activateSector(tile) {
        if (tile.lanes) traffic.addLanes(tile.id, tile.lanes);
        if (tile.life) people.add(tile.id, tile.life);
        if (tile.about) guide.add(tile.id, tile.about);
      },
      deactivateSector(id) {
        traffic.removeLanes(id);
        people.remove(id);
        guide.remove(id);
      },
    };
    // Physics first: a sector must be drivable by the time it is visible.
    const streamer = new SectorStreamer(source, [surface, walls, living, engine.sectors]);
    const physics = new WheelPhysics(surface, collisions);
    const app = new App(
      canvas, ui, source, engine, streamer, surface, physics, traffic, people, guide, evidence, life, settings, options,
    ); // prettier-ignore
    await engine.setVehicle(app.spec);
    return app;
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
    this.touch.dispose();
    this.audio?.dispose();
    this.streamer.dispose();
    this.engine.dispose();
  }

  /** Places the vehicle on the course and begins the countdown. Also restarts a run. */
  startRun(id: string): void {
    const course = this.source.manifest.courses?.find((c) => c.id === id);
    const lane = course && this.traffic.lane(course.laneId);
    if (!course || !lane) throw new Error(`Unknown course "${id}"`);
    const p = lane.place(lane.fromStation(course.start) ?? 0);
    this.teleport({ position: { x: p.x, y: p.y + 0.02, z: p.z }, heading: p.heading });
    this.run = new TimedRun(course, this.spec.id, runStore());
    this.engine.setGates(this.gatesOf(course));
    this.ui.course = id;
    this.setPhase('driving');
  }

  /** Runs every case of the benchmark and hands back the medians. */
  runBenchmark(runs: number, seconds: number): Promise<CaseResult[]> {
    this.engine.startTiming();
    this.settings = { ...this.settings, traffic: 'normal', dayMinutes: 0 };
    if (this.spec.id !== DOUBLE_CAB_PICKUP.id) this.changeVehicle(DOUBLE_CAB_PICKUP.id);
    this.headlights = 'auto';
    this.engine.resize(BENCHMARK_SIZE.width, BENCHMARK_SIZE.height, 1);
    const place = (c: BenchmarkCase) => this.benchmarkPlace(c);
    const runner = new BenchmarkRunner(
      {
        prepare: (c) => {
          const lane = place(c);
          this.setPhase('driving');
          this.hud.root.classList.add('hud-off');
          this.engine.mirrorsOn = c.mirrors;
          this.traffic.restart();
          this.streets.clear();
          this.lifeTime = 1000;
          this.weather.set(c.weather, true);
          this.setTime(c.hours);
          this.setCamera(c.camera === 'flight' ? 'free' : c.camera);
          this.flight = 0;
          if (c.camera === 'flight') this.fly(lane);
        },
        busy: () => {
          const s = this.streamer.stats();
          return s.loading + s.waiting + this.engine.sectors.pending > 0;
        },
        sample: (frameMs) => {
          const e = this.engine.stats();
          const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory;
          return {
            frameMs, cpuMs: this.profiler.cpu.last, gpuMs: e.gpuFrameMs, drawCalls: e.last.drawCalls,
            triangles: e.last.triangles, gpuBytes: e.gpuMemoryBytes, heapBytes: heap?.usedJSHeapSize ?? null,
          }; // prettier-ignore
        },
        advance: (c, s) => {
          this.flight += s * 60;
          this.fly(this.benchmarkLane(c));
        },
        sectors: () => {
          const s = this.streamer.stats();
          return { loads: s.totalLoads, lastLoadMs: s.lastLoadMs };
        },
      },
      runs,
      seconds,
    );
    return new Promise((done) => (this.benchmark = { runner, done }));
  }

  private benchmarkLane(c: BenchmarkCase): { lane: LaneTrack; from: number } {
    const course = this.source.manifest.courses?.[0];
    const lane = this.traffic.lane(course?.laneId ?? '') ?? this.traffic.lanesNear(this.focus.x, this.focus.z, 500)[0]; // prettier-ignore
    const from = c.camera === 'flight' ? 0 : (course?.checkpoints[2] ?? 0);
    return { lane, from: lane.fromStation(from) ?? 5 };
  }

  private benchmarkPlace(c: BenchmarkCase): { lane: LaneTrack; from: number } {
    const spot = this.benchmarkLane(c);
    const p = spot.lane.place(spot.from);
    this.teleport({ position: { x: p.x, y: p.y + 0.02, z: p.z }, heading: p.heading });
    return spot;
  }

  private fly({ lane, from }: { lane: LaneTrack; from: number }): void {
    const p = lane.place(Math.min(lane.length - 5, from + this.flight));
    Object.assign(this.freeCamera, {
      position: { x: p.x, y: p.y + 3, z: p.z }, heading: p.heading, pitch: -0.03,
    }); // prettier-ignore
  }

  private followBenchmark(frameMs: number): void {
    const b = this.benchmark;
    if (!b) return;
    const results = b.runner.frame(frameMs);
    if (!results) return;
    this.benchmark = null;
    this.engine.mirrorsOn = true;
    this.hud.root.classList.remove('hud-off');
    b.done(results);
  }

  get benchmarkProgress(): { share: number; title: string } | null {
    const r = this.benchmark?.runner;
    return r ? { share: r.progress, title: r.current.title } : null;
  }

  get graphics(): { backend: string; device: string; width: number; height: number } {
    return {
      backend: this.engine.stats().backend, device: this.engine.device,
      width: this.canvas.width, height: this.canvas.height,
    }; // prettier-ignore
  }

  /** Shows a finished measurement in the menu. */
  showReport(text: string, data?: unknown): void {
    this.ui.report = text;
    this.ui.reportData = data ?? null;
    this.setPhase('menu');
    this.ui.show('report');
  }

  /** Stands in the finished stretch, by day, and measures. */
  private startSpeedTest(): void {
    const course = this.source.manifest.courses?.[0];
    const lane = course && this.traffic.lane(course.laneId);
    this.endRun();
    if (lane) {
      const p = lane.place(lane.fromStation(course.checkpoints[1] ?? course.start) ?? 0);
      this.teleport({ position: { x: p.x, y: p.y + 0.02, z: p.z }, heading: p.heading });
    }
    this.engine.startTiming();
    this.speedTest = new SpeedTest();
    this.setPhase('driving');
  }

  private followSpeedTest(frameMs: number): void {
    const test = this.speedTest;
    if (!test) return;
    if (this.phase !== 'driving') {
      this.speedTest = null;
      return;
    }
    const s = this.streamer.stats();
    const busy = s.loading + s.waiting + this.engine.sectors.pending > 0;
    if (!test.add(frameMs, busy)) {
      const share = Math.round(test.progress * 100);
      this.hud.say(share > 0 ? `Measuring: ${share} %` : 'Speed test: loading the city', 1);
      return;
    }
    this.speedTest = null;
    const r = test.result;
    const e = this.engine.stats();
    const { cpu, phases } = this.profiler;
    this.ui.reportData = null;
    this.ui.report = [
      `PCM Racing speed test, build ${__BUILD__}`,
      `${r.fps.toFixed(1)} frames a second (${r.meanMs.toFixed(1)} ms mean, ${r.p95Ms.toFixed(1)} ms p95, ${r.worstMs.toFixed(1)} ms worst, ${r.frames} frames)`,
      `Quality ${this.engine.level}, ${e.backend}, ${this.canvas.width} x ${this.canvas.height} pixels, ${this.cameraMode} camera, ${this.spec.id}`,
      `Script ${cpu.mean.toFixed(1)} ms, of it physics ${phases.physics.mean.toFixed(1)}, drawing ${phases.render.mean.toFixed(1)}; graphics ${e.gpuFrameMs === null ? 'not reported' : `${e.gpuFrameMs.toFixed(1)} ms`}`,
      `${e.drawCalls} draw calls, ${(e.triangles / 1e6).toFixed(2)} million triangles, ${(e.gpuMemoryBytes / 1048576).toFixed(0)} MB graphics memory`,
      `Graphics: ${this.engine.device}`,
      `Processor threads ${navigator.hardwareConcurrency ?? 'unknown'}; ${navigator.userAgent}`,
    ].join('\n');
    this.showReport(this.ui.report);
  }

  private endRun(): void {
    this.run = null;
    this.ui.course = null;
    this.engine.setGates([]);
    this.hud.showRun(null);
  }

  /** Gates reach over all lanes that exist at their station. */
  private gatesOf(course: TimedCourse) {
    return [...course.checkpoints, course.finish].map((s) => {
      const here = this.traffic
        .lanesOf(course.roadId)
        .filter((l) => l.fromStation(s) !== null)
        .map((l) => l.place(l.fromStation(s)!));
      const main = this.traffic.lane(course.laneId)!;
      const p = main.place(main.fromStation(s) ?? 0);
      const across = here.map(
        (q) => (q.x - p.x) * Math.cos(p.heading) + (q.z - p.z) * Math.sin(p.heading),
      );
      return {
        position: { x: p.x, y: p.y, z: p.z },
        heading: p.heading,
        left: Math.min(...across) - 2.1,
        right: Math.max(...across) + 2.1,
        finish: s === course.finish,
      };
    });
  }

  private followRun(dt: number): void {
    const { run } = this;
    if (!run || this.phase !== 'driving') return;
    this.locate();
    const s = this.station?.road === run.course.roadId ? this.station.s : null;
    const event = run.update(dt, s);
    this.engine.gate = run.phase === 'finished' ? Infinity : run.passed;
    const total = run.course.checkpoints.length;
    const delta = (d: number) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)} s`;
    if (event?.kind === 'go') this.hud.say('Go!', 1.5);
    else if (event?.kind === 'checkpoint') {
      const text = `Checkpoint ${event.index} of ${total}  ${formatTime(event.time)}`;
      this.hud.say(event.delta === null ? text : `${text}  ${delta(event.delta)}`, 2.5);
    } else if (event?.kind === 'finish') {
      const how = event.best ? 'Your best so far.' : `${delta(event.delta ?? 0)} on your best.`;
      this.hud.say(`Finish: ${formatTime(event.time)}. ${how} Enter: again, F: drive freely`, 30);
    }
    this.hud.showRun({
      time: formatTime(run.time),
      info: run.phase === 'finished' ? 'Finished' : `Checkpoint ${run.passed} of ${total}`,
      count: run.countdown > 0 ? String(run.countdown) : '',
    });
  }

  private startDriving(): void {
    this.endRun();
    const { spawns } = this.source.manifest;
    const start = spawns.find((s) => s.name === this.settings.start) ?? spawns[0];
    this.teleport(this.spawnPose(start.name));
    this.setPhase('driving');
    this.hud.say('W to drive, C for the camera, Esc to pause', 6);
  }

  setPhase(phase: GamePhase): void {
    this.phase = phase;
    const driving = phase === 'driving';
    this.ui.sync({ ...this.settings, vehicle: this.spec.id, hours: this.hours });
    this.ui.show(driving ? null : phase === 'menu' ? 'main' : 'pause');
    this.hud.root.hidden = !driving;
    this.touch.active = driving;
    if (driving) {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      this.startAudio();
    }
    this.audio?.setRunning(driving);
  }

  private mapState() {
    const { x, z } = this.vehicle.position;
    return { x, z, heading: this.vehicle.heading, goal: this.guide.goal, route: this.guide.route };
  }

  /** Stops the game behind the map, as the pause menu does. */
  openMap(): void {
    if (!this.guide.available || this.phase === 'menu') return;
    this.guide
      .open()
      .then((nav) => {
        this.setPhase('paused');
        this.ui.show(null);
        this.roadMap.show(nav, this.mapState());
      })
      .catch((error: unknown) => {
        console.error(error);
        this.hud.say('The map could not be loaded');
      });
  }

  private closeMap(): void {
    this.roadMap.hide();
    this.setPhase('driving');
  }

  setGoal(place: Place | null): void {
    this.guide.clear();
    if (place) {
      this.guide.goal = place;
      const { position: p, heading } = this.vehicle;
      this.guide.plan(p.x, p.z, heading);
    }
    if (this.roadMap.open) this.roadMap.update(this.mapState());
  }

  /** Little map, next change of road, and a new way after a wrong turn. */
  private followRoute(): void {
    const { navigator: nav } = this.guide;
    if (!nav) {
      if (this.guide.available && this.phase === 'driving' && !this.benchmark) void this.guide.open().catch(() => undefined); // prettier-ignore
      return;
    }
    if (this.phase !== 'driving') return;
    const { x, z } = this.vehicle.position;
    this.hud.miniMap.draw(nav, this.mapState());
    const next = this.guide.follow(x, z, this.vehicle.heading);
    this.hud.showGuide(next);
    if (next === 'You have arrived') this.guide.clear();
  }

  private togglePause(): void {
    if (this.phase === 'driving') this.setPhase('paused');
    else if (this.phase === 'paused' && this.ui.open === 'pause') this.setPhase('driving');
  }

  private startAudio(): void {
    if (this.audio || typeof AudioContext === 'undefined') return;
    try {
      this.audio = new CarAudio(this.engine.voices);
      this.audio.setVolumes(volumesOf(this.settings));
    } catch (error) {
      // Machines without a sound device can still drive.
      console.warn('Sound is not available', error);
    }
  }

  private applySettings(change: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...change };
    saveSettings(this.settings);
    this.audio?.setVolumes(volumesOf(this.settings));
    if (change.traffic !== undefined) {
      this.traffic.options = {
        ...this.traffic.options,
        density: assumption('ASM-030').value * TRAFFIC_SHARE[change.traffic],
      };
      this.traffic.clear();
    }
    if (change.weather !== undefined) this.weather.set(change.weather, this.phase === 'menu');
    if (change.hours !== undefined) this.setTime(change.hours);
    if (change.vehicle !== undefined) this.changeVehicle(change.vehicle);
    if (change.developer !== undefined) this.panel.visible = change.developer;
    if (change.start !== undefined && this.phase === 'menu') {
      this.teleport(this.spawnPose(change.start));
    }
  }

  teleport(pose: VehiclePose): void {
    this.spawn = pose;
    this.physics.resetVehicle(PLAYER, pose);
    this.controls.reset();
    this.chaseCamera.reset();
    this.look = { yaw: 0, pitch: 0 };
    this.indicator = 0;
    this.traffic.clear();
    if (this.cameraMode === 'free') this.setCamera('chase');
    this.refreshVehicle();
  }

  /** Puts the car in the middle of the nearest lane, facing along it. */
  backOntoRoad(): void {
    const { x, y, z } = this.vehicle.position;
    let best: { d: number; pose: VehiclePose } | null = null;
    for (const lane of this.traffic.lanesNear(x, z, 40)) {
      const spot = lane.length > 14 && lane.locate(x, y, z);
      if (!spot) continue;
      const p = lane.place(clamp(spot.s, 5, Math.max(5, lane.length - 12)));
      const d = Math.hypot(p.x - x, p.z - z) + Math.abs(p.y - y) * 3;
      if (!best || d < best.d) {
        best = { d, pose: { position: { x: p.x, y: p.y + 0.02, z: p.z }, heading: p.heading } };
      }
    }
    const pose = best?.pose ?? this.spawn;
    this.physics.resetVehicle(PLAYER, pose);
    this.controls.reset();
    this.chaseCamera.reset();
    // Somebody may be driving where the car is about to stand.
    for (const v of [...this.traffic.vehicles.values()]) {
      const d = Math.hypot(v.position.x - pose.position.x, v.position.z - pose.position.z);
      if (d < 14 && Math.abs(v.position.y - pose.position.y) < 3) this.traffic.remove(v);
    }
    this.refreshVehicle();
  }

  private turnAround(): void {
    const { position: p, heading } = this.vehicle;
    // The nearest lane that leads the other way, on this road or on the one beside it.
    let best: { d: number; pose: VehiclePose } | null = null;
    for (const lane of this.traffic.lanesNear(p.x, p.z, 90)) {
      const spot = lane.length > 40 && lane.locate(p.x, p.y, p.z);
      if (!spot || Math.abs(spot.dy) > 3) continue;
      const q = lane.place(clamp(spot.s, 8, lane.length - 20));
      if (Math.cos(q.heading - heading) > -0.7) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (!best || d < best.d) best = { d, pose: { position: { x: q.x, y: q.y + 0.02, z: q.z }, heading: q.heading } }; // prettier-ignore
    }
    if (best) {
      this.teleport(best.pose);
      this.hud.say('Turned round. A jump in the game, not a turn that the road allows', 5);
      return;
    }
    const name = TURN_AROUND[this.vehicle.roadId?.slice(-4) ?? ''];
    if (!name || !this.source.manifest.spawns.some((s) => s.name === name)) {
      this.hud.say('No lane leads the other way near here');
      return;
    }
    this.teleport(this.spawnPose(name));
    this.hud.say(`${name}. A jump in the game: the real roads do not meet here`, 6);
  }

  setCamera(mode: CameraMode): void {
    if (mode === this.cameraMode) return;
    if (mode === 'free' && this.view) this.freeCamera.copyFrom(this.view);
    if (this.view && mode !== 'free' && this.cameraMode !== 'free') {
      this.blend.start(this.view, this.vehicle.position);
    }
    if (mode === 'chase') this.chaseCamera.reset();
    this.cameraMode = mode;
  }

  private nextCamera(): void {
    const order = this.panel.visible ? DEBUG_CAMERAS : DRIVING_CAMERAS;
    this.setCamera(order[(order.indexOf(this.cameraMode) + 1) % order.length]);
  }

  changeVehicle(id: string): void {
    const spec = VEHICLE_CATALOG[id];
    if (!spec) throw new Error(`Unknown vehicle "${id}"`);
    const { position, heading } = this.vehicle;
    this.physics.removeVehicle(PLAYER);
    this.spec = spec;
    this.physics.addVehicle(PLAYER, spec, { position, heading });
    this.hud.setVehicle(spec);
    this.engine.setVehicle(spec).catch((error: unknown) => {
      console.error(error);
      this.hud.say('The vehicle model could not be loaded');
    });
    this.refreshVehicle();
  }

  /** Bangkok clock time in hours after midnight. */
  setTime(hours: number): void {
    this.hours = ((hours % 24) + 24) % 24;
    this.updateSun();
  }

  setWeather(kind: WeatherKind, atOnce = false): void {
    this.weather.set(kind, atOnce);
  }

  private updateSun(): void {
    const date = this.benchmark ? new Date(BENCHMARK_DAY) : new Date();
    date.setUTCHours(0, Math.round((this.hours - BANGKOK_UTC_OFFSET_HOURS) * 60), 0, 0);
    this.sun = sunDirection(sunPosition(date, this.projection.toGeo(this.focus)));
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
      phase: this.phase,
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
      traffic: this.traffic.vehicles.size,
      life: {
        people: this.walkers.length,
        vehicles:
          this.streets.vehicles.length +
          [...this.traffic.vehicles.values()].filter((v) => v.lane.data.street).length,
      },
      sound: this.audio && {
        engine: this.audio.engineKind,
        level: this.audio.mixer.level,
        loudness: this.audio.mixer.loudness(),
        heard: this.audio.heard.length,
      },
      weather: this.weather.kind,
      hours: this.hours,
      evidence: this.evidenceHere(),
      run: this.run && { phase: this.run.phase, time: this.run.time, passed: this.run.passed },
    };
  }

  /** Station of the car on its road, from the lane it is nearest to. */
  private locate(): void {
    const { position: p, roadId } = this.vehicle;
    this.station = null;
    this.located = performance.now();
    let best = Infinity;
    const lanes = [...this.traffic.lanesOf(roadId ?? ''), ...this.traffic.lanesOf(`${roadId}<`)];
    for (const lane of lanes) {
      if (lane.away(p.x, p.z) > 20) continue;
      const spot = lane.locate(p.x, p.y, p.z);
      if (!spot || Math.abs(spot.offset) >= best) continue;
      best = Math.abs(spot.offset);
      const s = lane.stationAt(spot.s);
      const turned = Math.cos(this.vehicle.heading - lane.place(spot.s).heading) < 0;
      const rising = lane.stationAt(spot.s + 2) >= lane.stationAt(spot.s - 2);
      this.station = { road: roadId!, s: Math.abs(s), sense: turned === rising ? -1 : 1 };
    }
  }

  private evidenceHere(): EvidenceHere | null {
    const road = this.evidence?.roads.find((r) => r.id === this.vehicle.roadId);
    if (!this.evidence) return null;
    const note = this.guide.about(this.vehicle.roadId);
    if (note) {
      return {
        road: `${note.name} (${this.vehicle.roadId})`,
        station: this.station ? `${this.station.s.toFixed(0)} m` : 'unknown',
        lanes: `${note.lanes}, ${note.lanesTagged ? 'ESTIMATED' : 'PLACEHOLDER'}`,
        height: 'ASSUMED',
        line: `ESTIMATED, moved up to ${note.moved} m, from way ${note.ways.slice(0, 3).join(', ')}`,
        assumptions: 'ASM-042 to ASM-049',
      };
    }
    if (!road) {
      const none = 'none';
      return {
        road: none,
        station: none,
        lanes: none,
        height: none,
        line: none,
        assumptions: none,
      };
    }
    const s = this.station?.s ?? null;
    const stretch = s === null ? null : stretchAt(road, s);
    const used = [road.line, road.height, ...(stretch ? [stretch.lanes] : [])]
      .flatMap((e) => e.sources)
      .filter((x) => x.startsWith('ASM-'));
    return {
      road: `${road.name} (${road.id.slice(-4)})`,
      station: s === null ? 'unknown' : `${s.toFixed(0)} m`,
      lanes: stretch ? `${stretch.lanes.value}, ${stretch.lanes.status}` : 'UNKNOWN',
      height: road.height.status,
      line: `${road.line.status}, moved up to ${road.moved} m`,
      assumptions: [...new Set(used)].join(', ') || 'none',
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
    const pad = this.gamepads.read();

    this.profiler.measure('physics', () => this.simulate(dt, pad));
    this.updateLook(dt, pad);
    if (this.phase !== 'paused' && this.settings.dayMinutes > 0) {
      this.setTime(this.hours + (dt / (this.settings.dayMinutes * 60)) * 24);
    }
    const weather = this.phase === 'paused' ? this.weather.state : this.weather.update(dt);
    this.physics.environment.wetness = weather.wetness;

    const view = this.updateCamera(dt);
    this.view = view;
    if (this.phase !== 'paused') {
      this.lifeTime += dt;
      this.streets.step(Math.min(dt, 0.1), view.position);
    }
    const dark = this.sun.y < 0.05 || weather.rain > 0.3;
    const lights = this.headlights === 'auto' ? dark : this.headlights === 'on';
    const inside = this.cameraMode === 'cockpit' && this.phase !== 'menu' && !this.blend.active;
    this.profiler.measure('streaming', () => this.streamer.update(this.focus));
    const others = [...this.traffic.vehicles.values(), ...this.streets.vehicles];
    this.walkers = this.people.around(view.position, this.lifeTime, busyness(this.hours, weather.rain), 220); // prettier-ignore
    this.profiler.measure('render', () =>
      this.engine.render({
        view,
        vehicle: {
          state: this.vehicle,
          signals: {
            brake: this.brake,
            headlights: lights,
            indicator: this.indicator,
            steeringRatio: STEERING_RATIO,
            paint: this.settings.paint,
            hours: this.hours,
          },
          inside,
        },
        traffic: others,
        people: this.walkers,
        sun: this.sun,
        cloud: weather.cloud,
        rain: weather.rain,
        wetness: weather.wetness,
        visibility: weather.visibility,
        covered: this.covered,
        signalTime: this.traffic.time,
        dt,
      }),
    );
    this.profiler.endFrame(frameMs);
    this.followRun(dt);
    this.followSpeedTest(frameMs);
    this.followBenchmark(frameMs);

    const v = this.vehicle;
    this.audio?.update(
      {
        rpm: v.engineRpm,
        gear: v.gear,
        throttle: this.throttle,
        brake: Number(this.brake),
        speed: v.speed,
        slip: Math.max(0, ...(v.wheels ?? []).map((w) => w.slip)),
        impact: v.impact ?? 0,
        wetness: weather.wetness,
        rain: weather.rain,
        inside: this.cameraMode === 'cockpit',
        covered: this.covered,
        altitude: Math.max(0, v.position.y),
        onDeck: v.position.y > DECK_FROM,
        station: this.station && this.station.s + this.station.sense * v.speed * ((now - this.located) / 1000), // prettier-ignore
        jointSpacing: assumption('ASM-014').value,
        night: this.sun.y < 0 ? Math.min(1, -this.sun.y * 8) : 0,
        hours: this.hours,
        wiper: this.engine.wiper,
        indicator: this.indicator !== 0,
        view,
        vehicles: others,
      },
      this.spec,
    );
    if (this.phase === 'driving') {
      this.hud.update(v, {
        road: this.roadName(),
        indicator: this.indicator,
        manual: this.settings.gearbox === 'manual',
        camera: this.cameraMode,
        instruments: this.engine.vehicleHasInterior,
      });
    }
    if (now - this.lastPanel >= PANEL_INTERVAL_MS) {
      this.lastPanel = now;
      this.locate();
      this.covered = this.isCovered();
      this.warnAtEnd();
      this.followRoute();
      if (this.panel.visible) this.panel.update(this.snapshot());
    }
  }

  private roadName(): string {
    const note = this.guide.about(this.vehicle.roadId);
    if (note) return note.name;
    const road = this.evidence?.roads.find((r) => r.id === this.vehicle.roadId);
    if (!road) return '';
    return road.name === 'Ramp' ? 'Expressway ramp' : road.name;
  }

  private isCovered(): boolean {
    const { x, y, z } = this.vehicle.position;
    const over = this.surface.sample(x, z, y + 25);
    return over !== null && over.height > y + 3;
  }

  private warnAtEnd(): void {
    if (this.phase !== 'driving' || !this.station) return;
    const last = this.traffic
      .lanesOf(this.station.road)
      .filter((l) => l.data.leavesArea)
      .reduce((m, l) => Math.max(m, l.data.stations[l.data.stations.length - 1]), 0);
    if (last > 0 && this.station.sense > 0 && Math.abs(last - this.station.s) < 130) {
      this.hud.say('End of the map. T: turn round, Esc: menu', 1);
    }
  }

  private simulate(dt: number, pad: ReturnType<Gamepads['read']>): void {
    if (this.phase === 'paused') return;
    const free = this.cameraMode === 'free' || this.phase === 'menu';
    const key = (...codes: string[]) => !free && this.keyboard.isDown(...codes);
    const touch = this.touch.state;
    const controls = this.controls.update(
      {
        forward: key('KeyW', 'ArrowUp') || (!free && touch.gas),
        back: key('KeyS', 'ArrowDown') || (!free && touch.brake),
        left: key('KeyA', 'ArrowLeft') || (!free && touch.left),
        right: key('KeyD', 'ArrowRight') || (!free && touch.right),
        handbrake:
          key('Space') ||
          this.phase === 'menu' ||
          this.run?.phase === 'countdown' ||
          (!free && !!pad?.intent.handbrake),
        steer: free ? 0 : (pad?.intent.steer ?? 0),
        gas: free ? 0 : (pad?.intent.gas ?? 0),
        brakePedal: free ? 0 : (pad?.intent.brakePedal ?? 0),
      },
      this.vehicle.speed,
      dt,
    );
    this.brake = controls.brake;
    this.throttle = controls.throttle;
    this.physics.setControls(PLAYER, {
      ...controls,
      manual: this.settings.gearbox === 'manual',
      shift: this.shift,
    });
    this.shift = 0;
    const { alpha } = this.clock.advance(dt, (step) => {
      this.physics.stepAll(step);
      const s = this.physics.interpolatedState(PLAYER, 1);
      this.traffic.step(step, {
        position: s.position,
        heading: s.heading,
        speed: s.speed,
        length: this.spec.dimensions.length,
      });
    });
    this.vehicle = this.physics.interpolatedState(PLAYER, alpha);
  }

  private updateLook(dt: number, pad: ReturnType<Gamepads['read']>): void {
    this.lookIdle += dt;
    if (pad && (pad.lookX || pad.lookY)) {
      this.turnHead(pad.lookX * dt * 2.6, -pad.lookY * dt * 1.6);
    }
    // Eyes return to the road after a moment.
    if (this.lookIdle > 1.4 && this.phase === 'driving') {
      const k = smoothing(dt, 0.35);
      this.look = { yaw: this.look.yaw * (1 - k), pitch: this.look.pitch * (1 - k) };
    }
  }

  private turnHead(yaw: number, pitch: number): void {
    this.lookIdle = 0;
    const most = this.cameraMode === 'chase' ? Math.PI : 2.2;
    this.look = {
      yaw: clamp(this.look.yaw + yaw * this.settings.look, -most, most),
      pitch: clamp(this.look.pitch + pitch * this.settings.look, -0.7, 0.5),
    };
  }

  private updateCamera(dt: number): CameraView {
    if (this.phase === 'menu') return this.menuView(dt);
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
    const { vehicle, spec, look } = this;
    const view =
      this.cameraMode === 'cockpit'
        ? cockpitView(vehicle, spec, look)
        : this.cameraMode === 'hood'
          ? hoodView(vehicle, spec, look)
          : this.chaseCamera.update(vehicle, spec, dt, look);
    return this.blend.apply(view, vehicle.position, dt);
  }

  /** Slow turn around the parked car behind the menu. */
  private menuView(dt: number): CameraView {
    this.focus = this.vehicleFocus();
    this.menuTurn += dt * 0.045;
    const { position: p, heading } = this.vehicle;
    const a = heading + Math.PI + Math.sin(this.menuTurn) * 0.85;
    const position = { x: p.x - Math.sin(a) * 6.4, y: p.y + 1.35, z: p.z + Math.cos(a) * 6.4 };
    // The menu covers the left third, so the car stands to the right of the middle.
    const side = 1.9;
    return {
      position,
      target: { x: p.x - Math.cos(a) * side, y: p.y + 1.0, z: p.z - Math.sin(a) * side },
      fov: 46,
    };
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
    if (this.roadMap.open) {
      if (code === 'Escape' || code === 'KeyN') this.closeMap();
      return;
    }
    if (code === 'Escape' && this.phase !== 'driving') {
      if (this.ui.open === 'pause') this.setPhase('driving');
      else if (this.ui.open !== 'main') this.ui.show(this.phase === 'menu' ? 'main' : 'pause');
      return;
    }
    if (this.phase !== 'driving') return;
    if (code === 'Escape' || code === 'KeyP') this.togglePause();
    else if (code === 'Enter' && this.run) this.startRun(this.run.course.id);
    else if (code === 'KeyF' && this.run) {
      this.endRun();
      this.hud.say('Driving freely', 2);
    } else if (code === 'KeyC') this.nextCamera();
    else if (code === 'KeyM') {
      this.applySettings({ muted: !this.settings.muted });
      this.hud.say(this.settings.muted ? 'Sound off' : 'Sound on', 2);
    } else if (code === 'KeyN') this.openMap();
    else if (code === 'KeyR') this.backOntoRoad();
    else if (code === 'KeyT') this.turnAround();
    else if (code === 'KeyH') {
      this.applySettings({ developer: !this.panel.visible });
    } else if (code === 'KeyL') {
      this.headlights = { auto: 'on', on: 'off', off: 'auto' }[this.headlights] as 'auto';
      this.hud.say(`Headlights: ${this.headlights}`, 2);
    } else if (code === 'KeyZ') this.shift = -1;
    else if (code === 'KeyX') this.shift = 1;
    else if (code === 'KeyQ' && this.cameraMode !== 'free') {
      this.indicator = this.indicator === -1 ? 0 : -1;
    } else if (code === 'KeyE' && this.cameraMode !== 'free') {
      this.indicator = this.indicator === 1 ? 0 : 1;
    } else if (code === 'KeyB' && this.panel.visible) {
      this.engine.sectors.showBoundaries = !this.engine.sectors.showBoundaries;
    } else if (code === 'BracketLeft') this.chaseCamera.distance -= 1;
    else if (code === 'BracketRight') this.chaseCamera.distance += 1;
  }

  private listen(): void {
    const { signal } = this.cleanup;
    window.addEventListener('resize', () => this.roadMap.open && (this.roadMap.resize(), this.roadMap.update(this.mapState())), { signal }); // prettier-ignore
    const resize = () =>
      !this.benchmark &&
      this.engine.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    resize();
    window.addEventListener('resize', resize, { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden && this.phase === 'driving') this.setPhase('paused');
      },
      { signal },
    );
    this.canvas.addEventListener(
      'pointermove',
      (e) => {
        if (!(e.buttons & 1)) return;
        if (this.cameraMode === 'free') {
          this.freeCamera.look(e.movementX * 0.003, -e.movementY * 0.003);
        } else if (this.phase === 'driving')
          this.turnHead(e.movementX * 0.004, -e.movementY * 0.003);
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
