import type { WeatherKind } from '../environment/weather';

/** One view that is always measured under the same conditions. */
export interface BenchmarkCase {
  id: string;
  title: string;
  camera: 'chase' | 'cockpit' | 'flight';
  mirrors: boolean;
  hours: number;
  weather: WeatherKind;
}

export const BENCHMARK_CASES: readonly BenchmarkCase[] = [
  { id: 'road', title: 'Road, 16:00', camera: 'chase', mirrors: false, hours: 16, weather: 'clear' },
  { id: 'cockpit', title: 'Cockpit without mirrors, 16:00', camera: 'cockpit', mirrors: false, hours: 16, weather: 'clear' },
  { id: 'cockpit-mirrors', title: 'Cockpit with mirrors, 16:00', camera: 'cockpit', mirrors: true, hours: 16, weather: 'clear' },
  { id: 'evening', title: 'Road at sunset, 17:45', camera: 'chase', mirrors: false, hours: 17.75, weather: 'clear' },
  { id: 'night', title: 'Road at night, 20:00', camera: 'chase', mirrors: false, hours: 20, weather: 'clear' },
  { id: 'rain-night', title: 'Cockpit, rain at night, 20:00', camera: 'cockpit', mirrors: true, hours: 20, weather: 'rain' },
  { id: 'flight', title: 'Flight along the road at 216 km/h, loading sectors', camera: 'flight', mirrors: false, hours: 16, weather: 'clear' },
]; // prettier-ignore

/** The sun of this day is used whatever the date is, so that the light is always the same. */
export const BENCHMARK_DAY = Date.UTC(2026, 11, 30);
export const BENCHMARK_SIZE = { width: 1920, height: 1080 };
const WARM_UP_S = 2.5;
const PATIENCE_S = 90;
/** Frames longer than this are felt as a hitch. */
const SPIKE_MS = 50;

export interface FrameSample {
  frameMs: number;
  cpuMs: number;
  gpuMs: number | null;
  drawCalls: number;
  triangles: number;
  gpuBytes: number;
  heapBytes: number | null;
}

export interface CaseResult {
  id: string;
  fps: number;
  /** Frame rate over the slowest hundredth of the frames. */
  low1: number;
  frameMs: number;
  p95Ms: number;
  worstMs: number;
  spikes: number;
  cpuMs: number;
  gpuMs: number | null;
  drawCalls: number;
  triangles: number;
  gpuMB: number;
  heapMB: number | null;
  frames: number;
  /** Seconds until the scene was complete before the measurement. */
  settleS: number;
  sectors?: { loaded: number; loadMs: number };
}

export interface ConfigResult {
  quality: string;
  askedBackend: string;
  backend: string;
  device: string;
  width: number;
  height: number;
  runs: number;
  cases: CaseResult[];
}

const mean = (v: readonly number[]): number =>
  v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;

export function median(v: readonly number[]): number {
  if (v.length === 0) return 0;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function summarise(
  id: string,
  samples: readonly FrameSample[],
  settleS: number,
): CaseResult {
  const times = samples.map((s) => s.frameMs).sort((a, b) => a - b);
  const n = times.length;
  const slow = times.slice(Math.min(n - 1, Math.floor(n * 0.99)));
  const gpu = samples.flatMap((s) => (s.gpuMs === null ? [] : [s.gpuMs]));
  const heap = samples.flatMap((s) => (s.heapBytes === null ? [] : [s.heapBytes]));
  const frameMs = mean(times);
  return {
    id,
    fps: frameMs > 0 ? 1000 / frameMs : 0,
    low1: slow.length && mean(slow) > 0 ? 1000 / mean(slow) : 0,
    frameMs,
    p95Ms: n ? times[Math.min(n - 1, Math.floor(n * 0.95))] : 0,
    worstMs: n ? times[n - 1] : 0,
    spikes: times.filter((t) => t > SPIKE_MS).length,
    cpuMs: mean(samples.map((s) => s.cpuMs)),
    gpuMs: gpu.length ? mean(gpu) : null,
    drawCalls: Math.round(mean(samples.map((s) => s.drawCalls))),
    triangles: Math.round(mean(samples.map((s) => s.triangles))),
    gpuMB: mean(samples.map((s) => s.gpuBytes)) / 1048576,
    heapMB: heap.length ? mean(heap) / 1048576 : null,
    frames: n,
    settleS,
  };
}

/** Median of several runs of the same case, value by value. */
export function medianResult(runs: readonly CaseResult[]): CaseResult {
  const out: CaseResult = { ...runs[0] };
  for (const key of Object.keys(out) as (keyof CaseResult)[]) {
    const values = runs.map((r) => r[key]);
    if (values.every((v) => typeof v === 'number')) {
      (out as unknown as Record<string, number>)[key] = median(values as number[]);
    }
  }
  if (runs[0].sectors) {
    out.sectors = {
      loaded: median(runs.map((r) => r.sectors!.loaded)),
      loadMs: median(runs.map((r) => r.sectors!.loadMs)),
    };
  }
  return out;
}

export const isSoftware = (device: string): boolean =>
  /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(device);

export function benchmarkText(
  results: readonly ConfigResult[],
  about: { build: string; browser: string; threads: number | string; screen: string },
): string {
  const lines = [
    `PCM Racing benchmark, build ${about.build}`,
    `Browser: ${about.browser}`,
    `Processor threads: ${about.threads}; screen: ${about.screen}`,
  ];
  for (const r of results) {
    lines.push(
      '',
      `== ${r.quality}, ${r.backend}, ${r.width} x ${r.height}, median of ${r.runs} ==`,
    );
    lines.push(`Graphics: ${r.device}`);
    if (isSoftware(r.device)) {
      lines.push(
        'SOFTWARE RENDERING: no graphics card was used. Do not compare with real hardware.',
      );
    }
    if (r.askedBackend === 'webgpu' && r.backend !== 'WebGPU') {
      lines.push('WebGPU was asked for but is not available here.');
      continue;
    }
    for (const c of r.cases) {
      const title = BENCHMARK_CASES.find((b) => b.id === c.id)?.title ?? c.id;
      lines.push(
        `${title}: ${c.fps.toFixed(1)} fps, 1% low ${c.low1.toFixed(1)}, frame ${c.frameMs.toFixed(1)} ms (p95 ${c.p95Ms.toFixed(1)}, worst ${c.worstMs.toFixed(0)}), ` +
          `script ${c.cpuMs.toFixed(1)} ms, graphics ${c.gpuMs === null ? 'n/a' : `${c.gpuMs.toFixed(1)} ms`}, ` +
          `${c.drawCalls} calls, ${(c.triangles / 1e6).toFixed(2)} M triangles, ${c.gpuMB.toFixed(0)} MB graphics, ${c.heapMB === null ? 'n/a' : c.heapMB.toFixed(0)} MB heap, ` +
          `${c.spikes} frames over ${SPIKE_MS} ms, ready after ${c.settleS.toFixed(1)} s` +
          (c.sectors
            ? `, ${c.sectors.loaded} sectors loaded, ${c.sectors.loadMs.toFixed(0)} ms each`
            : ''),
      );
    }
  }
  return lines.join('\n');
}

/** Which settings are still to be measured. Kept while the page reloads between them. */
export interface BenchmarkPlan {
  configs: { quality: string; backend: string }[];
  runs: number;
  seconds: number;
  results: ConfigResult[];
}

const LEVELS = ['low', 'medium', 'high'];
const BACKENDS = ['webgl', 'webgpu'];

/** Reads `?benchmark=low,medium&backends=webgl&runs=3&seconds=5`. */
export function planFrom(query: URLSearchParams): BenchmarkPlan | null {
  if (!query.has('benchmark')) return null;
  const list = (name: string, known: string[]) => {
    const asked = (query.get(name) ?? '').split(',').filter((v) => known.includes(v));
    return asked.length ? asked : known;
  };
  const number = (name: string, fallback: number, most: number) => {
    const v = Number(query.get(name) ?? fallback);
    return Number.isFinite(v) && v > 0 ? Math.min(v, most) : fallback;
  };
  return {
    configs: list('backends', BACKENDS).flatMap((backend) =>
      list('benchmark', LEVELS).map((quality) => ({ quality, backend })),
    ),
    runs: Math.round(number('runs', 3, 15)),
    seconds: number('seconds', 5, 120),
    results: [],
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const KEY = 'pcm-racing.benchmark.1';
export const loadPlan = (store: Store): BenchmarkPlan | null => {
  try {
    return JSON.parse(store.getItem(KEY) ?? 'null') as BenchmarkPlan | null;
  } catch {
    return null;
  }
};
export const savePlan = (store: Store, plan: BenchmarkPlan | null): void =>
  plan ? store.setItem(KEY, JSON.stringify(plan)) : store.removeItem(KEY);

/** What the runner needs from the game. */
export interface BenchmarkHost {
  /** Puts vehicle, traffic, camera, clock and weather into the state of the case. */
  prepare(c: BenchmarkCase): void;
  busy(): boolean;
  sample(frameMs: number): FrameSample;
  /** Moves the camera on during the flight. */
  advance(c: BenchmarkCase, seconds: number): void;
  sectors(): { loads: number; lastLoadMs: number };
}

/** Goes through all cases, several times, one frame at a time. */
export class BenchmarkRunner {
  private index = 0;
  private stage: 'prepare' | 'settle' | 'warm' | 'measure' = 'prepare';
  private clock = 0;
  private settle = 0;
  private samples: FrameSample[] = [];
  private loadsBefore = 0;
  private loadMs: number[] = [];
  private readonly runs = new Map<string, CaseResult[]>();

  constructor(
    private readonly host: BenchmarkHost,
    private readonly repeat: number,
    private readonly seconds: number,
    private readonly cases: readonly BenchmarkCase[] = BENCHMARK_CASES,
  ) {}

  /** 0 to 1. */
  get progress(): number {
    return this.index / (this.cases.length * this.repeat);
  }

  get current(): BenchmarkCase {
    return this.cases[this.index % this.cases.length];
  }

  /** Call once per frame. Returns the medians when everything is done. */
  frame(frameMs: number): CaseResult[] | null {
    const c = this.current;
    const s = frameMs / 1000;
    if (this.stage === 'prepare') {
      this.host.prepare(c);
      this.clock = 0;
      this.stage = 'settle';
      return null;
    }
    this.clock += s;
    if (this.stage === 'settle') {
      if (this.host.busy() && this.clock < PATIENCE_S) return null;
      this.settle = this.clock;
      this.clock = 0;
      this.stage = 'warm';
      return null;
    }
    if (this.stage === 'warm') {
      if (this.clock < WARM_UP_S) return null;
      this.clock = 0;
      this.samples = [];
      this.loadMs = [];
      this.loadsBefore = this.host.sectors().loads;
      this.stage = 'measure';
      return null;
    }
    this.samples.push(this.host.sample(frameMs));
    if (c.camera === 'flight') {
      const { loads, lastLoadMs } = this.host.sectors();
      if (loads > this.loadsBefore + this.loadMs.length) this.loadMs.push(lastLoadMs);
      this.host.advance(c, s);
    }
    // The flight needs time to reach new sectors.
    if (this.clock < this.seconds * (c.camera === 'flight' ? 2 : 1)) return null;
    const result = summarise(c.id, this.samples, this.settle);
    if (c.camera === 'flight') {
      const loaded = this.host.sectors().loads - this.loadsBefore;
      result.sectors = { loaded, loadMs: mean(this.loadMs) };
    }
    this.runs.set(c.id, [...(this.runs.get(c.id) ?? []), result]);
    this.index++;
    this.stage = 'prepare';
    if (this.index < this.cases.length * this.repeat) return null;
    return this.cases.map((q) => medianResult(this.runs.get(q.id)!));
  }
}
