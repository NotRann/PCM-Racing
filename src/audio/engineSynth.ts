import type { VehicleSpec } from '../vehicles/spec';

/** What makes one engine sound unlike another. */
export interface EngineVoice {
  cylinders: number;
  diesel: boolean;
  turbo: boolean;
  /** Length of the exhaust pipe, m: longer is deeper. */
  pipe: number;
  /** 0 a well silenced family car, 1 a sports exhaust. */
  open: number;
  idle: number;
  redline: number;
}

/** Follows from the numbers of the vehicle; no engine has a recording of its own. */
export function voiceOf(spec: VehicleSpec): EngineVoice {
  const { idleRpm: idle, redlineRpm: redline, torqueCurve } = spec.engine;
  const most = Math.max(...torqueCurve.map((p) => p[1]));
  const diesel = redline < 5000;
  const sporty = !diesel && most > 250;
  return {
    cylinders: sporty ? 6 : 4,
    diesel,
    turbo: diesel || most > 300,
    pipe: diesel ? 3.1 : sporty ? 1.9 : 2.5,
    open: diesel ? 0.35 : sporty ? 0.85 : 0.2,
    idle,
    redline,
  };
}

export interface EngineState {
  rpm: number;
  /** 0 to 1: how hard the engine works, not where the pedal is. */
  load: number;
}

/**
 * An engine worked out sample by sample: every cylinder fires in its turn, the pulses run through
 * a pipe and a silencer, and intake, injection and turbocharger add their noise. Pure arithmetic,
 * so it runs in an audio worklet and in tests alike.
 */
export class EngineSynth {
  private phase = 0;
  private rpm: number;
  private load = 0;
  private boost = 0;
  private readonly since: Float64Array;
  private readonly strength: Float64Array;
  private readonly trait: Float64Array;
  private readonly pipe: Float32Array;
  private readonly second: Float32Array;
  private at = 0;
  private echo = 0;
  private echo2 = 0;
  private low1 = 0;
  private low2 = 0;
  private dc = 0;
  private dcIn = 0;
  private breathA = 0;
  private breathB = 0;
  private knockA = 0;
  private knockB = 0;
  private click = 0;
  private whistle = 0;
  private seed = 22222;
  private readonly smooth: number;

  constructor(
    private readonly rate: number,
    readonly voice: EngineVoice,
  ) {
    const n = voice.cylinders;
    this.rpm = voice.idle;
    this.since = new Float64Array(n).fill(9);
    this.strength = new Float64Array(n).fill(1);
    // No two cylinders burn quite alike: that gives the beat of an idling engine.
    this.trait = Float64Array.from({ length: n }, (_, i) => 1 + 0.16 * Math.sin(i * 2.4 + 0.7));
    this.pipe = new Float32Array(Math.max(8, Math.round((rate * 2 * voice.pipe) / 420)));
    this.second = new Float32Array(Math.max(8, Math.round((rate * 0.9 * voice.pipe) / 420)));
    this.smooth = 1 - Math.exp(-1 / (rate * 0.018));
  }

  private random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 2 ** 31 - 1;
  }

  process(out: Float32Array, target: EngineState): void {
    const { cylinders: n, diesel, turbo, open, idle, redline } = this.voice;
    const { rate } = this;
    for (let i = 0; i < out.length; i++) {
      this.rpm += (Math.max(target.rpm, idle * 0.4) - this.rpm) * this.smooth;
      this.load += (target.load - this.load) * this.smooth;
      const share = Math.min(1.1, this.rpm / redline);
      const step = this.rpm / 60 / rate;
      const before = this.phase;
      this.phase += step;
      if (this.phase >= 2) this.phase -= 2;
      let pulse = 0;
      let fired = 0;
      for (let c = 0; c < n; c++) {
        // Two turns of the crankshaft bring every cylinder to its turn once.
        const due = (c * 2) / n;
        const passed = before <= this.phase ? before < due + 1e-12 && this.phase >= due && before !== this.phase : before < due || this.phase >= due; // prettier-ignore
        if (passed && this.since[c] > 0.5) {
          this.since[c] = 0;
          // At idle the mixture burns less evenly.
          const uneven = 0.05 + 0.13 * Math.max(0, 1 - (this.rpm - idle) / 900);
          this.strength[c] = this.trait[c] * (1 + this.random() * uneven);
          fired = this.strength[c];
        } else this.since[c] += step;
        const s = this.since[c];
        if (s < 0.9) {
          // The valve opens fast; under load the pressure behind it is higher and sharper.
          const sharp = 26 + 60 * this.load + (diesel ? 22 : 0);
          pulse += this.strength[c] * (1 - Math.exp(-s * sharp)) * Math.exp(-s * (9 - 3.4 * this.load)); // prettier-ignore
        }
      }
      const push = 0.2 + 0.8 * this.load;
      // Pipe: the pulse comes back upside down from the open end, twice as fast from the first box.
      const a = this.at % this.pipe.length;
      const b = this.at % this.second.length;
      this.echo += (this.pipe[a] - this.echo) * 0.42;
      this.echo2 += (this.second[b] - this.echo2) * 0.55;
      const pressure = pulse * push - this.echo * (0.52 + 0.14 * open) - this.echo2 * 0.24;
      this.pipe[a] = pressure;
      this.second[b] = pressure;
      this.at = (this.at + 1) % (this.pipe.length * this.second.length);
      // The constant part of the pressure is not a sound.
      this.dc = pressure - this.dcIn + 0.9965 * this.dc;
      this.dcIn = pressure;
      // Silencer: opens with speed and load.
      const cut = 190 + open * 900 + (900 + 2600 * open) * share * (0.45 + 0.55 * this.load) + 420 * this.load; // prettier-ignore
      const k = 1 - Math.exp((-2 * Math.PI * cut) / rate);
      this.low1 += (this.dc - this.low1) * k;
      this.low2 += (this.low1 - this.low2) * k;
      let sound = this.low2 * 1.25 + this.low1 * 0.3 * open;

      // Air drawn in, in the rhythm of the cylinders.
      const hiss = this.random();
      const tone = 2 * Math.sin((Math.PI * (260 + 720 * share)) / rate);
      this.breathA += tone * this.breathB;
      this.breathB += tone * (hiss * (0.25 + pulse * 0.5) - this.breathA - 0.9 * this.breathB);
      sound += this.breathB * this.load * share * 0.34;

      if (diesel) {
        // Injection knocks: loud when cold and slow, covered by the exhaust at speed.
        if (fired) this.click = fired * (0.55 + 0.45 * this.load) * (1.15 - 0.75 * share);
        this.click *= 1 - 900 / rate;
        const ring = 2 * Math.sin((Math.PI * 1750) / rate);
        this.knockA += ring * this.knockB;
        this.knockB += ring * (this.random() * this.click - this.knockA - 0.35 * this.knockB);
        sound += this.knockB * 0.26 + this.click * this.random() * 0.05;
      } else {
        // Valve gear ticks along.
        if (fired) this.click = 0.4 + 0.6 * share;
        this.click *= 1 - 1500 / rate;
        sound += this.click * hiss * 0.022;
      }
      if (turbo) {
        // It takes a moment to spin up and longer to run down.
        const wish = this.load * Math.min(1, share * 1.7);
        this.boost += ((wish - this.boost) * (wish > this.boost ? 1.6 : 0.8)) / rate;
        this.whistle = (this.whistle + (2600 + 5200 * this.boost) / rate) % 1;
        sound += Math.sin(2 * Math.PI * this.whistle) * this.boost * this.boost * 0.011;
        sound += hiss * this.boost * share * 0.012;
      }
      out[i] = Math.tanh(sound * (0.85 + 0.5 * share));
    }
  }
}
