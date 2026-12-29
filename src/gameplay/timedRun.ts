/** A drive against the clock along one road. The course belongs to the region's data. */
export interface TimedCourse {
  id: string;
  title: string;
  /** Said wherever the course is offered. */
  notice: string;
  roadId: string;
  /** Lane in which the vehicle is placed. */
  laneId: string;
  /** Stations along the road, metres, in driving order. */
  start: number;
  checkpoints: number[];
  finish: number;
}

export type RunPhase = 'countdown' | 'running' | 'finished';

export interface RunEvent {
  kind: 'go' | 'checkpoint' | 'finish';
  /** Seconds since the start. */
  time: number;
  /** Number of the checkpoint, from 1. */
  index: number;
  /** Seconds compared with the best run; null when there is none. */
  delta: number | null;
  best: boolean;
}

export interface BestRun {
  time: number;
  splits: number[];
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = 'pcm-racing.runs.1';
const COUNTDOWN = 3;

export function validateCourse(c: TimedCourse): string[] {
  const line = [c.start, ...c.checkpoints, c.finish];
  const problems: string[] = [];
  if (line.some((s, i) => i > 0 && s <= line[i - 1])) problems.push(`${c.id}: stations must rise`);
  if (!c.notice) problems.push(`${c.id}: needs a notice`);
  return problems;
}

export function formatTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const rest = String(((ms % 60000) / 1000).toFixed(3)).padStart(6, '0');
  return `${Math.floor(ms / 60000)}:${rest}`;
}

const readAll = (store: Store | null): Record<string, BestRun> => {
  try {
    const all: unknown = JSON.parse(store?.getItem(KEY) ?? '{}');
    return all && typeof all === 'object' ? (all as Record<string, BestRun>) : {};
  } catch {
    return {};
  }
};

export function bestRun(course: string, vehicle: string, store: Store | null): BestRun | null {
  const r = readAll(store)[`${course}/${vehicle}`];
  return r && Number.isFinite(r.time) && Array.isArray(r.splits) ? r : null;
}

/** Follows one attempt: countdown, checkpoints in order, finish. */
export class TimedRun {
  phase: RunPhase = 'countdown';
  time = 0;
  /** Checkpoints passed so far. */
  passed = 0;
  readonly splits: number[] = [];
  readonly best: BestRun | null;
  private wait = COUNTDOWN;
  private last: number | null = null;

  constructor(
    readonly course: TimedCourse,
    private readonly vehicle: string,
    private readonly store: Store | null,
  ) {
    this.best = bestRun(course.id, vehicle, store);
  }

  /** Whole seconds left before the start. */
  get countdown(): number {
    return this.phase === 'countdown' ? Math.ceil(this.wait) : 0;
  }

  /** Station of the next gate, or null after the finish. */
  get next(): number | null {
    if (this.phase === 'finished') return null;
    return this.course.checkpoints[this.passed] ?? this.course.finish;
  }

  /** `station` is null while the vehicle is on another road; the clock runs on. */
  update(dt: number, station: number | null): RunEvent | null {
    if (this.phase === 'finished') return null;
    if (this.phase === 'countdown') {
      this.wait -= dt;
      if (this.wait > 0) return null;
      this.phase = 'running';
      this.time = -this.wait;
      return { kind: 'go', time: 0, index: 0, delta: null, best: false };
    }
    const before = this.time;
    this.time += dt;
    const from = this.last;
    this.last = station;
    const gate = this.next!;
    // A jump of more than 50 m within a frame is a reset, not driving.
    if (
      station === null ||
      from === null ||
      station < gate ||
      from >= gate ||
      station - from > 50
    ) {
      return null;
    }
    // The exact moment lies between two frames.
    const time = before + (dt * (gate - from)) / (station - from);
    const index = this.passed + 1;
    const old = this.best ? (this.best.splits[this.passed] ?? this.best.time) : null;
    const delta = old === null ? null : time - old;
    if (this.passed < this.course.checkpoints.length) {
      this.passed++;
      this.splits.push(time);
      return { kind: 'checkpoint', time, index, delta, best: false };
    }
    this.phase = 'finished';
    this.time = time;
    const best = !this.best || time < this.best.time;
    if (best) this.save();
    return { kind: 'finish', time, index, delta, best };
  }

  private save(): void {
    try {
      const all = readAll(this.store);
      all[`${this.course.id}/${this.vehicle}`] = { time: this.time, splits: this.splits };
      this.store?.setItem(KEY, JSON.stringify(all));
    } catch {
      // A full or blocked store must not stop the game.
    }
  }
}
