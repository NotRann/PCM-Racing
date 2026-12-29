import { clamp, lerp } from '../core/math';
import type { VehicleSpec } from '../vehicles/spec';

/** What the ears need to know, once per frame. */
export interface SoundInput {
  rpm: number;
  throttle: number;
  speed: number;
  /** Largest tyre slip; 1 is the grip limit. */
  slip: number;
  impact: number;
  wetness: number;
  rain: number;
  inside: boolean;
  /** Below a deck sounds come back from the concrete. */
  covered: boolean;
}

/**
 * Engine, tyres, wind, rain and knocks, all synthesised: no recording is used. The engine is a set
 * of harmonics of its firing frequency, shaped by load, plus noise for intake and exhaust.
 */
export class CarAudio {
  private readonly context: AudioContext;
  private readonly master: GainNode;
  private readonly cabin: BiquadFilterNode;
  private readonly engine: { osc: OscillatorNode; gain: GainNode; order: number; level: number }[];
  private readonly engineGain: GainNode;
  private readonly engineTone: BiquadFilterNode;
  private readonly breath: { gain: GainNode; filter: BiquadFilterNode };
  private readonly road: { gain: GainNode; filter: BiquadFilterNode };
  private readonly wind: { gain: GainNode; filter: BiquadFilterNode };
  private readonly screech: { gain: GainNode; filter: BiquadFilterNode };
  private readonly rain: { gain: GainNode; filter: BiquadFilterNode };
  private readonly echo: GainNode;
  private readonly noise: AudioBuffer;
  private lastImpact = 0;
  private volumeValue = 0.7;
  private running = false;

  /** Browsers allow sound only after a click or key press, so create this from one. */
  constructor() {
    const c = (this.context = new AudioContext());
    this.master = c.createGain();
    this.master.gain.value = 0;
    const limiter = c.createDynamicsCompressor();
    this.master.connect(limiter).connect(c.destination);
    this.cabin = c.createBiquadFilter();
    this.cabin.type = 'lowpass';
    this.cabin.connect(this.master);
    const delay = c.createDelay(0.2);
    delay.delayTime.value = 0.055;
    this.echo = c.createGain();
    this.echo.gain.value = 0;
    this.cabin.connect(delay).connect(this.echo).connect(this.master);

    const seconds = 3;
    this.noise = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
    const data = this.noise.getChannelData(0);
    let state = 12345;
    for (let i = 0; i < data.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      data[i] = state / 2 ** 31 - 1;
    }

    this.engineGain = c.createGain();
    this.engineTone = c.createBiquadFilter();
    this.engineTone.type = 'lowpass';
    this.engineTone.Q.value = 0.8;
    const shaper = c.createWaveShaper();
    shaper.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.2));
    this.engineGain.connect(shaper).connect(this.engineTone).connect(this.cabin);
    // Orders of crankshaft speed; the second is the firing order of four cylinders.
    this.engine = [
      [0.5, 0.2, 'triangle'],
      [1, 0.34, 'triangle'],
      [2, 0.5, 'sawtooth'],
      [3, 0.16, 'triangle'],
      [4, 0.22, 'sawtooth'],
      [6, 0.1, 'triangle'],
    ].map(([order, level, type]) => {
      const osc = c.createOscillator();
      osc.type = type as OscillatorType;
      osc.detune.value = (order as number) * 3;
      const gain = c.createGain();
      gain.gain.value = level as number;
      osc.connect(gain).connect(this.engineGain);
      osc.start();
      return { osc, gain, order: order as number, level: level as number };
    });
    this.breath = this.noiseChannel('bandpass', 1.1);
    this.road = this.noiseChannel('lowpass', 0.5);
    this.wind = this.noiseChannel('bandpass', 0.4);
    this.screech = this.noiseChannel('bandpass', 7);
    this.rain = this.noiseChannel('highpass', 0.3);
  }

  private noiseChannel(type: BiquadFilterType, q: number) {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    const gain = this.context.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.cabin);
    source.start();
    return { gain, filter };
  }

  set volume(v: number) {
    this.volumeValue = clamp(v, 0, 1);
    this.fade();
  }

  setRunning(on: boolean): void {
    this.running = on;
    if (on) void this.context.resume();
    this.fade();
  }

  private fade(): void {
    this.master.gain.setTargetAtTime(
      this.running ? this.volumeValue * 0.5 : 0,
      this.context.currentTime,
      0.12,
    );
  }

  update(s: SoundInput, spec: VehicleSpec): void {
    const t = this.context.currentTime;
    const set = (p: AudioParam, v: number, lag = 0.04) => p.setTargetAtTime(v, t, lag);
    const share = clamp(s.rpm / spec.engine.redlineRpm, 0, 1.05);
    for (const e of this.engine) {
      set(e.osc.frequency, (s.rpm / 60) * e.order, 0.02);
      set(e.gain.gain, e.level * lerp(0.6, 1, s.throttle) * (e.order > 2 ? 0.35 + share : 1));
    }
    set(this.engineGain.gain, lerp(0.15, 0.42, share) * lerp(0.55, 1, s.throttle));
    set(this.engineTone.frequency, lerp(260, 3400, share) * lerp(0.55, 1, s.throttle));
    set(this.breath.gain.gain, 0.09 * s.throttle * share);
    set(this.breath.filter.frequency, 300 + 1500 * share);
    const v = Math.abs(s.speed);
    set(this.road.gain.gain, clamp(v / 40, 0, 1) * 0.3 * (1 + s.wetness * 0.6));
    set(this.road.filter.frequency, 170 + v * 14 + s.wetness * 1500);
    set(this.wind.gain.gain, clamp(v / 55, 0, 1) ** 2 * 0.32);
    set(this.wind.filter.frequency, 380 + v * 17);
    const slide = v > 3 ? clamp((s.slip - 1.05) / 1.4, 0, 1) : 0;
    set(this.screech.gain.gain, slide * 0.55 * (1 - s.wetness * 0.75));
    set(this.screech.filter.frequency, 760 + v * 9);
    set(this.rain.gain.gain, s.rain * (s.covered ? 0.015 : 0.07));
    set(this.rain.filter.frequency, 2600);
    set(this.cabin.frequency, s.inside ? 2300 : 14000, 0.15);
    set(this.echo.gain, s.covered ? 0.32 : 0, 0.3);
    if (s.impact > 1 && s.impact > this.lastImpact + 0.5) this.knock(s.impact);
    this.lastImpact = s.impact;
  }

  private knock(speed: number): void {
    const c = this.context;
    const t = c.currentTime;
    const source = c.createBufferSource();
    source.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + 0.35);
    const gain = c.createGain();
    gain.gain.setValueAtTime(clamp(speed / 9, 0.1, 1.2), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    source.connect(filter).connect(gain).connect(this.cabin);
    source.start(t, Math.random() * 2, 0.5);
  }

  dispose(): void {
    void this.context.close();
  }
}
