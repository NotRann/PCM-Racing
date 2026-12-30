import { clamp } from '../core/math';

/** Groups of sounds with a volume of their own. */
export const BUSES = ['engine', 'environment', 'traffic', 'effects'] as const;
export type Bus = (typeof BUSES)[number];

export interface Volumes extends Record<Bus, number> {
  master: number;
  muted: boolean;
}

/** Loops of random numbers from which wind, rain and tyres are filtered. */
export function noiseBuffer(c: BaseAudioContext, seconds: number, seed = 12345): AudioBuffer {
  const buffer = c.createBuffer(1, Math.round(c.sampleRate * seconds), c.sampleRate);
  const data = buffer.getChannelData(0);
  let state = seed;
  for (let i = 0; i < data.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    data[i] = state / 2 ** 31 - 1;
  }
  return buffer;
}

/** Single drops on sheet metal, as many as fall in heavy rain. */
export function dropBuffer(c: BaseAudioContext, seconds: number): AudioBuffer {
  const { sampleRate } = c;
  const buffer = c.createBuffer(1, Math.round(sampleRate * seconds), sampleRate);
  const data = buffer.getChannelData(0);
  let state = 777;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  for (let k = 0; k < seconds * 260; k++) {
    const from = Math.floor(next() * data.length);
    const size = next() ** 3;
    const pitch = 700 + next() * 2600;
    const length = sampleRate * (0.004 + size * 0.012);
    for (let i = 0; i < length * 4; i++) {
      const at = (from + i) % data.length;
      data[at] += (0.12 + size * 0.6) * Math.exp(-i / length) * Math.sin((2 * Math.PI * pitch * i) / sampleRate); // prettier-ignore
    }
  }
  return buffer;
}

/** How a place below a concrete deck answers: early echoes from floor and beams, then a short tail. */
export function deckImpulse(c: BaseAudioContext): AudioBuffer {
  const { sampleRate } = c;
  const buffer = c.createBuffer(2, Math.round(sampleRate * 1.1), sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let state = 91 + side * 57;
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const t = i / sampleRate;
      low += (state / 2 ** 31 - 1 - low) * (0.5 * Math.exp(-t * 2.5) + 0.08);
      data[i] = low * Math.exp(-t * 5.2) * 0.5 * Math.min(1, t / 0.012);
    }
    for (const [ms, level] of [[11, 0.5], [23, 0.36], [37, 0.28], [52, 0.2], [81, 0.13]]) {
      data[Math.round(((ms + side * 2.3) / 1000) * sampleRate)] += level;
    }
  }
  return buffer;
} // prettier-ignore

/** Volumes, muting, the closed cabin and the echo below decks. */
export class Mixer {
  readonly inputs: Record<Bus, GainNode>;
  private readonly master: GainNode;
  private readonly cabin: BiquadFilterNode;
  private readonly bonnet: BiquadFilterNode;
  private readonly echo: GainNode;
  private volumes: Volumes = { master: 0.7, engine: 1, environment: 1, traffic: 1, effects: 1, muted: false }; // prettier-ignore
  private running = false;
  private readonly meter: AnalyserNode;
  private readonly wave = new Float32Array(1024);

  constructor(readonly context: AudioContext) {
    const c = context;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(limiter);
    limiter.connect(c.destination);
    this.meter = c.createAnalyser();
    this.meter.fftSize = this.wave.length;
    limiter.connect(this.meter);
    // Glass and steel take the high notes from everything outside; the engine comes through the floor.
    this.cabin = c.createBiquadFilter();
    this.cabin.type = 'lowpass';
    this.bonnet = c.createBiquadFilter();
    this.bonnet.type = 'lowpass';
    this.cabin.connect(this.master);
    this.bonnet.connect(this.master);
    this.echo = c.createGain();
    this.echo.gain.value = 0;
    const room = c.createConvolver();
    room.buffer = deckImpulse(c);
    this.echo.connect(room);
    room.connect(this.cabin);
    const make = (to: AudioNode, echoes: boolean) => {
      const g = c.createGain();
      g.connect(to);
      if (echoes) g.connect(this.echo);
      return g;
    };
    this.inputs = {
      engine: make(this.bonnet, true),
      environment: make(this.cabin, false),
      traffic: make(this.cabin, true),
      effects: make(this.master, false),
    };
  }

  set(volumes: Partial<Volumes>): void {
    this.volumes = { ...this.volumes, ...volumes };
    const t = this.context.currentTime;
    for (const b of BUSES) this.inputs[b].gain.setTargetAtTime(clamp(this.volumes[b], 0, 1), t, 0.08); // prettier-ignore
    this.fade();
  }

  /** Off while the game is paused or in the menu. */
  setRunning(on: boolean): void {
    this.running = on;
    if (on) void this.context.resume();
    this.fade();
  }

  /** What comes out in the end, 0 to 1. */
  get level(): number {
    const { muted, master } = this.volumes;
    return this.running && !muted ? clamp(master, 0, 1) : 0;
  }

  /** Loudness of what is played at this moment, for tests and the developer panel. */
  loudness(): number {
    this.meter.getFloatTimeDomainData(this.wave);
    return Math.sqrt(this.wave.reduce((sum, v) => sum + v * v, 0) / this.wave.length);
  }

  private fade(): void {
    this.master.gain.setTargetAtTime(this.level * 0.75, this.context.currentTime, 0.1);
  }

  /** `covered`: 0 in the open, 1 below a deck or in an underpass. */
  place(inside: boolean, covered: number): void {
    const t = this.context.currentTime;
    this.cabin.frequency.setTargetAtTime(inside ? 1500 : 16000, t, 0.12);
    this.bonnet.frequency.setTargetAtTime(inside ? 1900 : 12000, t, 0.12);
    this.echo.gain.setTargetAtTime(covered * (inside ? 0.28 : 0.6), t, 0.25);
  }
}
