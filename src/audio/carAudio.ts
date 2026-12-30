import type { CameraView } from '../camera/rigs';
import { clamp, lerp, type Vec3 } from '../core/math';
import type { ShownVehicle } from '../traffic/simulation';
import type { VehicleSpec } from '../vehicles/spec';
import { voiceOf } from './engineSynth';
import engineWorkletUrl from './engineWorklet?worker&url';
import { Mixer, dropBuffer, noiseBuffer, type Volumes } from './mixer';
import { TrafficVoices } from './trafficVoices';

/** What the ears need to know, once per frame. */
export interface SoundInput {
  rpm: number;
  gear: number;
  throttle: number;
  brake: number;
  speed: number;
  /** Largest tyre slip; 1 is the grip limit. */
  slip: number;
  impact: number;
  wetness: number;
  rain: number;
  inside: boolean;
  /** Below a deck sounds come back from the concrete. */
  covered: boolean;
  /** Metres above the ground, and whether the road is a bridge. */
  altitude: number;
  onDeck: boolean;
  /** Metres along the road, for the joints of the deck; null off the road. */
  station: number | null;
  jointSpacing: number;
  /** 0 by day, 1 at night. */
  night: number;
  hours: number;
  /** 0 parked to 1 fully turned; null without a wiper. */
  wiper: number | null;
  indicator: boolean;
  view: CameraView;
  /** Everybody else on the road. */
  vehicles: Iterable<ShownVehicle>;
}

interface Channel {
  gain: GainNode;
  filter: BiquadFilterNode;
  source: AudioBufferSourceNode;
}

/** How hard the engine works: full on the pedal, almost nothing while a gear is changed or rolling. */
export function engineLoad(throttle: number, shifting: boolean, rpm: number, redline: number): number {
  if (shifting) return 0.03;
  // Close to the limit the injection cuts in and out.
  const limit = rpm > redline * 0.985 ? 0.35 : 1;
  return clamp(0.05 + throttle * 0.95, 0, 1) * limit;
} // prettier-ignore

/** Joints of the deck that both axles pass between two places along the road. */
export function jointsBetween(from: number, to: number, spacing: number): number[] {
  const out: number[] = [];
  const [a, b] = from < to ? [from, to] : [to, from];
  // A jump is no drive.
  if (b - a > 25) return out;
  for (let k = Math.ceil(a / spacing); k * spacing < b; k++) if (k * spacing >= a) out.push(k * spacing); // prettier-ignore
  return out;
}

const HANDLES = 24;

/**
 * Everything the player hears, all of it computed: no recording is used. The engine is worked out
 * cylinder by cylinder (engineSynth.ts), the rest is filtered noise and a few tones.
 */
export class CarAudio {
  readonly mixer: Mixer;
  private readonly context: AudioContext;
  private readonly traffic: TrafficVoices;
  private readonly noise: AudioBuffer;
  private readonly sources: AudioScheduledSourceNode[] = [];
  private engine: AudioWorkletNode | null = null;
  /** Plain tones for browsers without audio worklets. */
  private readonly spare: { osc: OscillatorNode; order: number }[] = [];
  private readonly spareGain: GainNode;
  private readonly engineGain: GainNode;
  private readonly rumble: Channel;
  private readonly roar: Channel;
  private readonly spray: Channel;
  private readonly wind: Channel;
  private readonly gusts: Channel;
  private readonly screech: Channel;
  private readonly pads: Channel;
  private readonly squeal: { osc: OscillatorNode; gain: GainNode };
  private readonly rain: Channel;
  private readonly drops: Channel;
  private readonly city: Channel[];
  private readonly wash: Channel;
  private readonly insects: GainNode;
  private spec: VehicleSpec | null = null;
  private gear = 0;
  private shiftUntil = 0;
  private lastImpact = 0;
  private lastStation: number | null = null;
  private lastWiper = 0;
  private wiping = 0;
  private lastTick = false;
  private lastEye: Vec3 | null = null;
  private lastTime = 0;
  private eyeSpeed: Vec3 = { x: 0, y: 0, z: 0 };
  private nextDistant = 0;
  private handles = 0;
  private closed = false;

  /** Browsers allow sound only after a click or key press, so create this from one. */
  constructor(voices: number, context = new AudioContext()) {
    const c = (this.context = context);
    this.mixer = new Mixer(c);
    const { engine, environment, effects } = this.mixer.inputs;
    this.noise = noiseBuffer(c, 4);
    this.traffic = new TrafficVoices(c, this.noise, this.mixer.inputs.traffic, voices);

    this.engineGain = c.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(engine);
    this.spareGain = c.createGain();
    this.spareGain.gain.value = 0;
    this.spareGain.connect(engine);
    void this.startEngine();

    // Tyres on the road: a rumble through the car and the roar of the tread around 800 Hz.
    this.rumble = this.channel('lowpass', 0.6, engine);
    this.roar = this.channel('bandpass', 0.7, engine);
    this.spray = this.channel('highpass', 0.4, engine);
    this.wind = this.channel('bandpass', 0.45, engine);
    this.screech = this.channel('bandpass', 7, effects);
    this.pads = this.channel('bandpass', 1.4, effects);
    this.squeal = this.tone('sine', effects);
    this.gusts = this.channel('bandpass', 0.8, environment);
    this.rain = this.channel('highpass', 0.3, environment);
    this.drops = this.channel('bandpass', 0.5, effects, dropBuffer(c, 3));
    // Two loops of different length left and right: a roar without a place.
    this.city = [-0.8, 0.8].map((pan, i) => {
      const side = c.createStereoPanner();
      side.pan.value = pan;
      side.connect(environment);
      const ch = this.channel('lowpass', 0.5, side);
      ch.source.playbackRate.value = 0.5 + i * 0.13;
      return ch;
    });
    this.wash = this.channel('bandpass', 0.7, environment);
    this.insects = this.chirping(environment);
  }

  private channel(type: BiquadFilterType, q: number, to: AudioNode, buffer = this.noise): Channel {
    const c = this.context;
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    const gain = c.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(to);
    source.start(0, this.sources.length * 0.31);
    this.sources.push(source);
    return { gain, filter, source };
  }

  private tone(type: OscillatorType, to: AudioNode) {
    const osc = this.context.createOscillator();
    osc.type = type;
    const gain = this.context.createGain();
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(to);
    osc.start();
    this.sources.push(osc);
    return { osc, gain };
  }

  /** Crickets: a high note chopped into chirps. */
  private chirping(to: AudioNode): GainNode {
    const c = this.context;
    const out = c.createGain();
    out.gain.value = 0;
    out.connect(to);
    for (const [pitch, rate, level] of [[4350, 23, 0.5], [3900, 17, 0.3], [5200, 31, 0.2]]) {
      const osc = c.createOscillator();
      osc.frequency.value = pitch;
      const chop = c.createGain();
      chop.gain.value = level / 2;
      const beat = c.createOscillator();
      beat.type = 'square';
      beat.frequency.value = rate;
      const depth = c.createGain();
      depth.gain.value = level / 2;
      beat.connect(depth);
      depth.connect(chop.gain);
      osc.connect(chop);
      chop.connect(out);
      osc.start();
      beat.start();
      this.sources.push(osc, beat);
    }
    return out;
  } // prettier-ignore

  private async startEngine(): Promise<void> {
    const c = this.context;
    try {
      if (!c.audioWorklet) throw new Error('no audio worklet');
      await c.audioWorklet.addModule(engineWorkletUrl);
      if (this.closed) return;
      this.engine = new AudioWorkletNode(c, 'pcm-engine', { numberOfInputs: 0, outputChannelCount: [1] }); // prettier-ignore
      this.engine.connect(this.engineGain);
      if (this.spec) this.engine.port.postMessage({ voice: voiceOf(this.spec) });
    } catch {
      if (this.closed) return;
      for (const [order, type, level] of [[1, 'triangle', 0.5], [2, 'sawtooth', 0.4], [4, 'sawtooth', 0.12]] as const) {
        const { osc, gain } = this.tone(type, this.spareGain);
        gain.gain.value = level;
        this.spare.push({ osc, order });
      }
    }
  } // prettier-ignore

  /** Which way the engine is made: for tests and the developer panel. */
  get engineKind(): 'worklet' | 'tones' | 'loading' {
    return this.engine ? 'worklet' : this.spare.length > 0 ? 'tones' : 'loading';
  }

  get heard(): string[] {
    return this.traffic.active;
  }

  setVolumes(v: Partial<Volumes>): void {
    this.mixer.set(v);
  }

  setRunning(on: boolean): void {
    this.mixer.setRunning(on);
    if (!on) this.traffic.silence();
  }

  update(s: SoundInput, spec: VehicleSpec): void {
    const c = this.context;
    const t = c.currentTime;
    const set = (p: AudioParam, v: number, lag = 0.05) => p.setTargetAtTime(v, t, lag);
    const v = Math.abs(s.speed);
    if (spec !== this.spec) {
      this.spec = spec;
      this.engine?.port.postMessage({ voice: voiceOf(spec) });
    }
    this.mixer.place(s.inside, s.covered ? 1 : 0);

    // --- Engine ----------------------------------------------------------------------------
    if (s.gear !== this.gear) {
      // A gear goes in with a dull knock; the engine is off the wheels for that moment.
      if (this.gear !== 0 && s.gear !== 0 && v > 1) {
        this.shiftUntil = t + spec.drivetrain.shiftSeconds;
        this.knock(0.09, 210, 70, 0.09, this.mixer.inputs.effects);
        if (voiceOf(spec).turbo && s.throttle > 0.4) this.hiss(0.05, 0.28);
      }
      this.gear = s.gear;
    }
    const load = engineLoad(s.throttle, t < this.shiftUntil, s.rpm, spec.engine.redlineRpm);
    const share = clamp(s.rpm / spec.engine.redlineRpm, 0, 1.05);
    this.engine?.port.postMessage({ rpm: s.rpm, load });
    set(this.engineGain.gain, lerp(0.34, 0.62, share) * lerp(0.75, 1, load) * (s.inside ? 0.8 : 1));
    for (const { osc, order } of this.spare) set(osc.frequency, (s.rpm / 60) * order, 0.02);
    set(this.spareGain.gain, lerp(0.05, 0.16, share) * lerp(0.5, 1, load));

    // --- Tyres, wind, brakes ---------------------------------------------------------------
    const roll = clamp(v / 34, 0, 1.3);
    set(this.rumble.gain.gain, roll ** 1.2 * 0.34);
    set(this.rumble.filter.frequency, 90 + v * 3.2);
    set(this.roar.gain.gain, roll ** 1.6 * 0.2 * (1 - s.wetness * 0.35));
    set(this.roar.filter.frequency, 560 + v * 11);
    set(this.spray.gain.gain, s.wetness * clamp(v / 26, 0, 1.2) ** 1.5 * (s.inside ? 0.1 : 0.17));
    set(this.spray.filter.frequency, 1700 + v * 22);
    set(this.wind.gain.gain, clamp(v / 50, 0, 1.2) ** 2.2 * 0.4);
    set(this.wind.filter.frequency, 330 + v * 13);
    const slide = v > 3 ? clamp((s.slip - 1.05) / 1.4, 0, 1) : 0;
    set(this.screech.gain.gain, slide * 0.5 * (1 - s.wetness * 0.75));
    set(this.screech.filter.frequency, 760 + v * 9);
    set(this.pads.gain.gain, s.brake * clamp(v / 14, 0, 1) * 0.045);
    set(this.pads.filter.frequency, 1100 + v * 30);
    // Just before standing still, dry brakes sing a little.
    const singing = s.brake > 0.15 && v > 0.25 && v < 3.2 && s.wetness < 0.4;
    set(this.squeal.osc.frequency, 1950 + v * 60);
    set(this.squeal.gain.gain, singing ? 0.007 * (1 - Math.abs(v - 1.4) / 2) : 0, 0.07);
    this.joints(s, spec, v, t);

    // --- Weather and city ------------------------------------------------------------------
    const roof = s.covered ? 0.12 : 1;
    set(this.rain.gain.gain, s.rain * roof * 0.075);
    set(this.rain.filter.frequency, 2300);
    set(this.drops.gain.gain, s.rain * roof * (s.inside ? 0.5 : 0.1));
    set(this.drops.filter.frequency, s.inside ? 950 : 2400);
    // High up nothing stops the wind; it comes in gusts.
    const high = clamp(s.altitude / 16, 0, 1) * (s.covered ? 0.3 : 1);
    const gust = 0.6 + 0.4 * Math.sin(t * 0.43) * Math.sin(t * 0.17 + 1);
    set(this.gusts.gain.gain, (0.012 + 0.05 * high) * gust * (1 + s.rain), 0.4);
    set(this.gusts.filter.frequency, 240 + 190 * gust, 0.4);
    const awake = 1 - 0.5 * clamp(s.night, 0, 1) * (s.hours < 5 || s.hours > 22 ? 1 : 0.4);
    // From above one hears further.
    for (const ch of this.city) {
      set(ch.gain.gain, 0.12 * awake * (0.7 + 0.3 * high), 0.6);
      set(ch.filter.frequency, 170 + 70 * high, 0.6);
    }
    set(this.wash.gain.gain, (0.011 + 0.012 * high) * awake * (0.85 + 0.15 * Math.sin(t * 0.21)) * (1 + s.wetness), 0.6); // prettier-ignore
    set(this.wash.filter.frequency, 620 + s.wetness * 500, 0.6);
    set(this.insects.gain, s.night * (1 - high) * (1 - s.rain) * 0.006, 1);
    if (t > this.nextDistant) {
      if (this.nextDistant > 0) this.distant(t);
      this.nextDistant = t + 9 + Math.random() * 32;
    }

    // --- Small things in the cabin -----------------------------------------------------------
    if (s.wiper !== null) this.wipe(s.wiper, s.wetness);
    const tick = s.indicator && performance.now() % 700 < 350;
    if (s.indicator && tick !== this.lastTick) this.knock(s.inside ? 0.05 : 0.012, tick ? 2100 : 1500, 900, 0.012, this.mixer.inputs.effects); // prettier-ignore
    this.lastTick = tick;
    if (s.impact > 1 && s.impact > this.lastImpact + 0.5) {
      this.knock(clamp(s.impact / 9, 0.1, 1.2), 1800, 90, 0.45, this.mixer.inputs.effects);
    }
    this.lastImpact = s.impact;

    // --- Everybody else ----------------------------------------------------------------------
    this.listen(s.view, t);
    this.traffic.update(s.vehicles, s.view.position, this.eyeSpeed, s.wetness);
  }

  /** Two knocks for every joint of the deck, one for each axle. */
  private joints(s: SoundInput, spec: VehicleSpec, v: number, t: number): void {
    const before = this.lastStation;
    this.lastStation = s.station;
    if (before === null || s.station === null || !s.onDeck || v < 2) return;
    for (const _ of jointsBetween(before, s.station, s.jointSpacing)) {
      void _;
      const strength = clamp(v / 28, 0.15, 1) * (s.inside ? 0.3 : 0.2);
      this.knock(strength, 190, 55, 0.07, this.mixer.inputs.engine, 0);
      this.knock(strength * 0.85, 170, 50, 0.08, this.mixer.inputs.engine, spec.wheelbase / v);
    }
    void t;
  }

  private wipe(stroke: number, wetness: number): void {
    const moving = Math.abs(stroke - this.lastWiper) > 0.004;
    // The rubber turns over at both ends.
    if (!moving && this.wiping > 2) this.knock(0.035, 320, 120, 0.05, this.mixer.inputs.effects);
    this.wiping = moving ? this.wiping + 1 : 0;
    if (this.wiping === 2) this.hiss(0.012 + 0.012 * (1 - wetness), 0.42, 900);
    this.lastWiper = stroke;
  }

  /** Ears are where the camera is and turn with it. */
  private listen({ position: p, target }: CameraView, t: number): void {
    const l = this.context.listener;
    const [dx, dy, dz] = [target.x - p.x, target.y - p.y, target.z - p.z];
    const n = Math.hypot(dx, dy, dz) || 1;
    if (l.positionX) {
      const at = [l.positionX, l.positionY, l.positionZ, l.forwardX, l.forwardY, l.forwardZ];
      [p.x, p.y, p.z, dx / n, dy / n, dz / n].forEach((v, i) => at[i].setTargetAtTime(v, t, 0.02));
      l.upY.value = 1;
    } else {
      // Firefox knows only the older way.
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(dx / n, dy / n, dz / n, 0, 1, 0);
    }
    const dt = t - this.lastTime;
    if (this.lastEye && dt > 0.001) {
      const e = this.lastEye;
      const k = Math.min(1, dt / 0.15);
      const wish = { x: (p.x - e.x) / dt, y: (p.y - e.y) / dt, z: (p.z - e.z) / dt };
      // A camera that jumps does not fly.
      const real = Math.hypot(wish.x, wish.y, wish.z) < 95;
      for (const a of ['x', 'y', 'z'] as const) this.eyeSpeed[a] += ((real ? wish[a] : 0) - this.eyeSpeed[a]) * k; // prettier-ignore
    }
    if (dt > 0.001 || !this.lastEye) {
      this.lastEye = { ...p };
      this.lastTime = t;
    }
  }

  /** Something far off in the city: a horn, or a motorcycle that pulls away. */
  private distant(t: number): void {
    const c = this.context;
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    const far = c.createBiquadFilter();
    far.type = 'lowpass';
    far.frequency.value = 700 + Math.random() * 300;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, t);
    far.connect(gain);
    gain.connect(pan);
    pan.connect(this.mixer.inputs.environment);
    const horn = Math.random() < 0.45;
    const length = horn ? 0.25 + Math.random() * 0.5 : 5 + Math.random() * 3;
    const level = horn ? 0.014 : 0.018;
    gain.gain.linearRampToValueAtTime(level, t + (horn ? 0.03 : length * 0.4));
    gain.gain.setValueAtTime(level, t + length * (horn ? 0.9 : 0.45));
    gain.gain.linearRampToValueAtTime(0, t + length + 0.1);
    for (const base of horn ? [405, 508] : [62, 124]) {
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base, t);
      if (!horn) {
        // Up through two gears.
        osc.frequency.linearRampToValueAtTime(base * 2.1, t + length * 0.35);
        osc.frequency.linearRampToValueAtTime(base * 1.35, t + length * 0.4);
        osc.frequency.linearRampToValueAtTime(base * 2.2, t + length);
      }
      osc.connect(far);
      osc.start(t);
      osc.stop(t + length + 0.2);
      osc.onended = () => pan.disconnect();
    }
  }

  /** A short burst of filtered noise. Never more than a handful at once. */
  private burst(length: number, shape: (f: BiquadFilterNode, g: GainNode, t: number) => void, to: AudioNode, delay = 0): void {
    if (this.handles >= HANDLES) return;
    const c = this.context;
    const t = c.currentTime + delay;
    const source = c.createBufferSource();
    source.buffer = this.noise;
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    shape(filter, gain, t);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(to);
    this.handles++;
    source.onended = () => {
      this.handles--;
      gain.disconnect();
    };
    source.start(t, Math.random() * 3, length + 0.05);
  } // prettier-ignore

  private knock(level: number, from: number, to: number, length: number, bus: AudioNode, delay = 0): void {
    this.burst(length, (f, g, t) => {
      f.type = 'lowpass';
      f.frequency.setValueAtTime(from, t);
      f.frequency.exponentialRampToValueAtTime(to, t + length);
      g.gain.setValueAtTime(Math.max(level, 0.0011), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + length);
    }, bus, delay);
  } // prettier-ignore

  private hiss(level: number, length: number, pitch = 2600): void {
    this.burst(length, (f, g, t) => {
      f.type = 'bandpass';
      f.frequency.setValueAtTime(pitch, t);
      f.frequency.linearRampToValueAtTime(pitch * 0.6, t + length);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(level, t + length * 0.2);
      g.gain.linearRampToValueAtTime(0.0001, t + length);
    }, this.mixer.inputs.effects);
  } // prettier-ignore

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    this.engine?.port.postMessage({ stop: true });
    this.engine?.disconnect();
    this.traffic.dispose();
    this.sources.forEach((s) => s.stop());
    void this.context.close();
  }
}
