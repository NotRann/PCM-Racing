import { clamp, type Vec3 } from '../core/math';
import type { ShownVehicle, TrafficKind } from '../traffic/simulation';

const SOUND_SPEED = 343;
/** Beyond this nobody is picked out of the general roar, metres. */
export const HEARING = 130;
/** Seconds in which a voice falls silent before it is given to somebody else. */
const HANDOVER = 0.14;

/** Firing rhythm and character: turns to notes, how loud the engine is and how loud the tyres are. */
const CHARACTER: Record<TrafficKind, { fires: number; idle: number; top: number; engine: number; tyres: number; bright: number }> = {
  sedan: { fires: 2, idle: 750, top: 2900, engine: 0.3, tyres: 1, bright: 420 },
  hatchback: { fires: 2, idle: 780, top: 3200, engine: 0.3, tyres: 0.9, bright: 460 },
  suv: { fires: 2, idle: 720, top: 2600, engine: 0.36, tyres: 1.15, bright: 380 },
  taxi: { fires: 2, idle: 760, top: 3000, engine: 0.34, tyres: 1, bright: 440 },
  pickup: { fires: 2, idle: 780, top: 2500, engine: 0.62, tyres: 1.2, bright: 620 },
  van: { fires: 2, idle: 780, top: 2600, engine: 0.6, tyres: 1.15, bright: 600 },
  truck: { fires: 3, idle: 600, top: 1900, engine: 1.15, tyres: 1.6, bright: 520 },
  bus: { fires: 3, idle: 600, top: 1800, engine: 1.05, tyres: 1.5, bright: 480 },
  motorcycle: { fires: 0.5, idle: 1500, top: 7200, engine: 0.95, tyres: 0.25, bright: 1500 },
}; // prettier-ignore

/** Pitch of an approaching or leaving source; `away` is the speed at which the distance grows. */
export const doppler = (away: number): number =>
  SOUND_SPEED / (SOUND_SPEED + clamp(away, -100, 100));

/** Engine speed by road speed: up through the gears again and again. */
export function rpmOf(kind: TrafficKind, speed: number): number {
  const { idle, top } = CHARACTER[kind];
  if (speed < 1) return idle;
  let low = 0;
  for (const high of kind === 'motorcycle' ? [5, 10, 16, 40] : [6, 12, 19, 60]) {
    if (speed < high) return idle * 1.5 + (top - idle * 1.5) * ((speed - low * 0.62) / (high - low * 0.62)); // prettier-ignore
    low = high;
  }
  return top;
}

/** Which vehicles are heard: the loudest at the ear, with a bonus for those already heard. */
export function chooseHeard(
  vehicles: Iterable<ShownVehicle>,
  ear: Vec3,
  count: number,
  current: ReadonlySet<string>,
): ShownVehicle[] {
  const rated: { v: ShownVehicle; loud: number }[] = [];
  for (const v of vehicles) {
    const d = Math.hypot(v.position.x - ear.x, v.position.y - ear.y, v.position.z - ear.z);
    if (d > HEARING) continue;
    const c = CHARACTER[v.kind];
    const loud = (c.engine + (c.tyres * v.speed) / 25) / Math.max(d, 4);
    rated.push({ v, loud: loud * (current.has(v.id) ? 1.35 : 1) });
  }
  return rated.sort((a, b) => b.loud - a.loud).slice(0, count).map((r) => r.v); // prettier-ignore
}

class Voice {
  id: string | null = null;
  /** Context time from which it may be given away. */
  free = 0;
  private readonly tyres: AudioBufferSourceNode;
  private readonly band: BiquadFilterNode;
  private readonly tyreGain: GainNode;
  private readonly notes: OscillatorNode[];
  private readonly tone: BiquadFilterNode;
  private readonly engineGain: GainNode;
  private readonly out: GainNode;
  private readonly panner: PannerNode;
  private last = 0;

  constructor(
    c: AudioContext,
    noise: AudioBuffer,
    to: AudioNode,
    binaural: boolean,
    index: number,
  ) {
    this.panner = c.createPanner();
    this.panner.panningModel = binaural ? 'HRTF' : 'equalpower';
    this.panner.distanceModel = 'inverse';
    this.panner.refDistance = 5;
    this.panner.rolloffFactor = 1.15;
    this.panner.maxDistance = 400;
    this.out = c.createGain();
    this.out.gain.value = 0;
    this.out.connect(this.panner);
    this.panner.connect(to);
    this.tyres = c.createBufferSource();
    this.tyres.buffer = noise;
    this.tyres.loop = true;
    this.band = c.createBiquadFilter();
    this.band.type = 'bandpass';
    this.band.Q.value = 0.55;
    this.tyreGain = c.createGain();
    this.tyres.connect(this.band);
    this.band.connect(this.tyreGain);
    this.tyreGain.connect(this.out);
    this.tyres.start(0, index * 0.37);
    this.tone = c.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.engineGain = c.createGain();
    this.tone.connect(this.engineGain);
    this.engineGain.connect(this.out);
    this.notes = (['sawtooth', 'triangle', 'sawtooth'] as const).map((type) => {
      const o = c.createOscillator();
      o.type = type;
      o.connect(this.tone);
      o.start();
      return o;
    });
  }

  silence(t: number): void {
    this.out.gain.setTargetAtTime(0, t, HANDOVER / 3);
    if (this.id !== null) this.free = t + HANDOVER;
    this.id = null;
  }

  follow(v: ShownVehicle, ear: Vec3, earSpeed: Vec3, wet: number, t: number): void {
    const fresh = this.id !== v.id;
    this.id = v.id;
    const { x, y, z } = v.position;
    const [dx, dy, dz] = [x - ear.x, y + 0.6 - ear.y, z - ear.z];
    const d = Math.hypot(dx, dy, dz) || 1;
    const [vx, vz] = [Math.sin(v.heading) * v.speed, -Math.cos(v.heading) * v.speed];
    const away = ((vx - earSpeed.x) * dx - earSpeed.y * dy + (vz - earSpeed.z) * dz) / d;
    const pitch = doppler(away);
    const c = CHARACTER[v.kind];
    const lag = fresh ? 0.005 : 0.05;
    const set = (p: AudioParam, value: number, k = lag) => p.setTargetAtTime(value, t, k);
    set(this.panner.positionX, x);
    set(this.panner.positionY, y + 0.6);
    set(this.panner.positionZ, z);
    const rpm = rpmOf(v.kind, v.speed);
    const work = v.braking ? 0.35 : 1;
    const note = (rpm / 60) * c.fires * pitch;
    [1, 2, v.kind === 'motorcycle' ? 3 : 0.5].forEach((k, i) => set(this.notes[i].frequency, note * k)); // prettier-ignore
    set(this.tone.frequency, c.bright * (0.7 + rpm / c.top) * pitch);
    set(this.engineGain.gain, c.engine * 0.16 * (0.45 + (0.55 * rpm) / c.top) * work);
    const roll = clamp(v.speed / 30, 0, 1.2);
    set(this.tyres.playbackRate, pitch);
    set(this.band.frequency, (520 + v.speed * 17 + wet * 1500) * pitch);
    set(this.tyreGain.gain, c.tyres * roll ** 1.4 * (0.8 + wet * 0.8));
    // Air swallows what is far away, and the edge of hearing is a fade, not a cut.
    set(this.out.gain, clamp((HEARING - d) / 35, 0, 1), fresh ? 0.12 : 0.08);
    this.last = d;
  }

  get distance(): number {
    return this.last;
  }

  dispose(): void {
    this.tyres.stop();
    this.notes.forEach((o) => o.stop());
    this.panner.disconnect();
  }
}

/** The vehicles around, each heard from where it is. A fixed number of voices is handed round. */
export class TrafficVoices {
  private readonly voices: Voice[];

  constructor(
    private readonly c: AudioContext,
    noise: AudioBuffer,
    to: AudioNode,
    count: number,
  ) {
    this.voices = Array.from({ length: count }, (_, i) => new Voice(c, noise, to, count > 6, i));
  }

  update(vehicles: Iterable<ShownVehicle>, ear: Vec3, earSpeed: Vec3, wet: number): void {
    const t = this.c.currentTime;
    const current = new Set(this.voices.flatMap((v) => (v.id === null ? [] : [v.id])));
    const heard = chooseHeard(vehicles, ear, this.voices.length, current);
    const wanted = new Map(heard.map((v) => [v.id, v]));
    for (const voice of this.voices) {
      const v = voice.id === null ? undefined : wanted.get(voice.id);
      if (v) {
        voice.follow(v, ear, earSpeed, wet, t);
        wanted.delete(v.id);
      } else if (voice.id !== null) voice.silence(t);
    }
    for (const v of wanted.values()) {
      const voice = this.voices.find((q) => q.id === null && q.free <= t);
      if (!voice) break;
      voice.follow(v, ear, earSpeed, wet, t);
    }
  }

  get active(): string[] {
    return this.voices.flatMap((v) => (v.id === null ? [] : [v.id]));
  }

  silence(): void {
    this.voices.forEach((v) => v.silence(this.c.currentTime));
  }

  dispose(): void {
    this.voices.forEach((v) => v.dispose());
  }
}
