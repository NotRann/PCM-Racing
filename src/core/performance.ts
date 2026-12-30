/**
 * Performance budgets for v0.1, chosen for a 60 fps target on a mid-range desktop GPU.
 * They are targets to measure against, not results. See docs/RENDERING.md.
 */
export const PERFORMANCE_BUDGETS = {
  /** One 60 Hz refresh (16.7 ms) plus scheduling jitter. */
  frameMs: 18,
  cpuFrameMs: 8,
  gpuFrameMs: 12,
  drawCalls: 500,
  triangles: 1_500_000,
  gpuMemoryBytes: 512 * 1024 * 1024,
  jsHeapBytes: 300 * 1024 * 1024,
  sectorDataBytes: 64 * 1024 * 1024,
  sectorLoadMs: 500,
} as const;

export type BudgetKey = keyof typeof PERFORMANCE_BUDGETS;

export const isOverBudget = (key: BudgetKey, value: number | null): boolean =>
  value !== null && value > PERFORMANCE_BUDGETS[key];

/** Fixed-size ring of samples; no allocation while recording. */
export class RollingStat {
  private readonly samples: Float64Array;
  private count = 0;
  private next = 0;

  constructor(size = 240) {
    this.samples = new Float64Array(size);
  }

  push(value: number): void {
    this.samples[this.next] = value;
    this.next = (this.next + 1) % this.samples.length;
    this.count = Math.min(this.count + 1, this.samples.length);
  }

  get last(): number {
    return this.samples[(this.next + this.samples.length - 1) % this.samples.length];
  }

  get mean(): number {
    let sum = 0;
    for (let i = 0; i < this.count; i++) sum += this.samples[i];
    return this.count === 0 ? 0 : sum / this.count;
  }

  percentile(p: number): number {
    if (this.count === 0) return 0;
    const sorted = this.samples.slice(0, this.count).sort();
    return sorted[Math.min(this.count - 1, Math.floor(p * this.count))];
  }
}

export type FramePhase = 'physics' | 'streaming' | 'render';

/** CPU time per phase. Phases also appear in the browser's Performance panel as measures. */
export class FrameProfiler {
  readonly frame = new RollingStat();
  readonly cpu = new RollingStat();
  readonly phases: Record<FramePhase, RollingStat> = {
    physics: new RollingStat(),
    streaming: new RollingStat(),
    render: new RollingStat(),
  };
  private cpuTotal = 0;

  /** When true, emits User Timing measures (visible in DevTools; adds a little overhead). */
  constructor(private readonly userTiming = false) {}

  measure<T>(phase: FramePhase, fn: () => T): T {
    const start = performance.now();
    const result = fn();
    const elapsed = performance.now() - start;
    this.phases[phase].push(elapsed);
    this.cpuTotal += elapsed;
    if (this.userTiming) {
      performance.measure(`pcm:${phase}`, { start, duration: elapsed });
      performance.clearMeasures(`pcm:${phase}`);
    }
    return result;
  }

  endFrame(frameMs: number): void {
    this.frame.push(frameMs);
    this.cpu.push(this.cpuTotal);
    this.cpuTotal = 0;
  }
}
