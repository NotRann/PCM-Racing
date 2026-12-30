import { afterEach, describe, expect, it, vi } from 'vitest';
import { CarAudio, engineLoad, jointsBetween, type SoundInput } from '../../src/audio/carAudio';
import { EngineSynth, voiceOf } from '../../src/audio/engineSynth';
import { chooseHeard, doppler, rpmOf } from '../../src/audio/trafficVoices';
import type { ShownVehicle } from '../../src/traffic/simulation';
import { VEHICLE_CATALOG } from '../../src/vehicles/catalog';

const VEHICLES = Object.values(VEHICLE_CATALOG);
const RATE = 24000;
const run = (id: number, rpm: number, load: number, seconds = 1) => {
  const synth = new EngineSynth(RATE, voiceOf(VEHICLES[id]));
  const out = new Float32Array(RATE * seconds);
  synth.process(out, { rpm, load });
  return out.slice(out.length / 2);
};
const loudness = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
/** Strength of one note. */
const note = (a: Float32Array, f: number) => {
  let [re, im] = [0, 0];
  a.forEach((v, i) => {
    re += v * Math.cos((2 * Math.PI * f * i) / RATE);
    im += v * Math.sin((2 * Math.PI * f * i) / RATE);
  });
  return (2 * Math.hypot(re, im)) / a.length;
};

describe('engine sound', () => {
  it('has a voice for every vehicle that follows from its numbers', () => {
    const voices = VEHICLES.map(voiceOf);
    expect(voices.map((v) => v.diesel)).toEqual(VEHICLES.map((v) => v.engine.redlineRpm < 5000));
    expect(new Set(voices.map((v) => JSON.stringify(v))).size).toBe(VEHICLES.length);
  });

  it('beats with the firing order and follows the engine speed', () => {
    VEHICLES.forEach((spec, id) => {
      const { cylinders } = voiceOf(spec);
      for (const share of [0.4, 0.8]) {
        const rpm = spec.engine.redlineRpm * share;
        const fires = (rpm / 60) * (cylinders / 2);
        const sound = run(id, rpm, 1);
        expect(note(sound, fires)).toBeGreaterThan(4 * note(sound, fires * 1.13));
      }
    });
  });

  it('is louder under load, never clips, never breaks', () => {
    VEHICLES.forEach((spec, id) => {
      const rpm = spec.engine.redlineRpm * 0.6;
      const [idle, coast, pull] = [run(id, spec.engine.idleRpm, 0.05), run(id, rpm, 0.05), run(id, rpm, 1)]; // prettier-ignore
      expect(loudness(idle)).toBeGreaterThan(0.004);
      expect(loudness(pull)).toBeGreaterThan(loudness(coast) * 1.4);
      for (const a of [idle, coast, pull]) {
        expect(a.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
      }
    });
  });

  it('lets go of the engine while a gear is changed and at the limiter', () => {
    expect(engineLoad(1, false, 3000, 6500)).toBe(1);
    expect(engineLoad(1, true, 3000, 6500)).toBeLessThan(0.1);
    expect(engineLoad(1, false, 6480, 6500)).toBeLessThan(0.5);
  });
});

describe('joints of the deck', () => {
  it('knocks once for each joint passed, in either direction', () => {
    expect(jointsBetween(39, 41, 20)).toEqual([40]);
    expect(jointsBetween(41, 39, 20)).toEqual([40]);
    expect(jointsBetween(40, 41, 20)).toEqual([40]);
    expect(jointsBetween(39, 40, 20)).toEqual([]);
    expect(jointsBetween(0, 500, 20)).toEqual([]);
  });
});

const car = (id: string, x: number, more: Partial<ShownVehicle> = {}): ShownVehicle =>
  ({ id, kind: 'sedan', position: { x, y: 0, z: 0 }, heading: 0, speed: 15, braking: false, ...more }) as ShownVehicle; // prettier-ignore

describe('traffic sound', () => {
  it('rises in pitch when something comes nearer', () => {
    expect(doppler(-20)).toBeGreaterThan(1.05);
    expect(doppler(20)).toBeLessThan(0.95);
    expect(doppler(0)).toBe(1);
  });

  it('gives motorcycles far higher engine speeds', () => {
    expect(rpmOf('motorcycle', 9)).toBeGreaterThan(rpmOf('truck', 9) * 2);
    expect(rpmOf('sedan', 0)).toBeLessThan(1000);
  });

  it('picks the nearest and keeps to whom it has', () => {
    const list = [car('far', 60), car('near', 8), car('gone', 400), car('mid', 20)];
    const ear = { x: 0, y: 0, z: 0 };
    expect(chooseHeard(list, ear, 2, new Set()).map((v) => v.id)).toEqual(['near', 'mid']);
    const pair = [car('a', 20), car('b', 19)];
    expect(chooseHeard(pair, ear, 1, new Set(['a']))[0].id).toBe('a');
  });
});

/** Just enough of Web Audio to count what is started, stopped and connected. */
function fakeContext() {
  const log = { started: 0, stopped: 0, closed: false, sources: [] as { stopped: boolean }[] };
  const param = () => {
    const p = {
      value: 0,
      setTargetAtTime: (v: number) => void (p.value = v),
      setValueAtTime: (v: number) => void (p.value = v),
      linearRampToValueAtTime: (v: number) => void (p.value = v),
      exponentialRampToValueAtTime: (v: number) => void (p.value = v),
    };
    return p;
  };
  const node = (names: string[], source = false) => {
    const n: Record<string, unknown> = { connect: () => {}, disconnect: () => {} };
    names.forEach((k) => (n[k] = param()));
    if (source) {
      n.stopped = false;
      n.start = () => log.started++;
      n.stop = () => {
        if (!n.stopped) log.stopped++;
        n.stopped = true;
      };
      log.sources.push(n as never);
    }
    return n;
  };
  const context = {
    sampleRate: 8000,
    currentTime: 0,
    destination: {},
    listener: node(['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upY']),
    createBuffer: (channels: number, length: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { getChannelData: (i: number) => data[i] };
    },
    createGain: () => node(['gain']),
    createBiquadFilter: () => node(['frequency', 'Q']),
    createDynamicsCompressor: () => node(['threshold', 'ratio']),
    createAnalyser: () => ({ ...node([]), getFloatTimeDomainData: () => {} }),
    createConvolver: () => node([]),
    createStereoPanner: () => node(['pan']),
    createPanner: () => node(['positionX', 'positionY', 'positionZ']),
    createOscillator: () => node(['frequency'], true),
    createBufferSource: () => node(['playbackRate'], true),
    resume: async () => {},
    close: async () => void (log.closed = true),
  }; // prettier-ignore
  return { context: context as unknown as AudioContext, log };
}

const quiet: SoundInput = {
  rpm: 800, gear: 1, throttle: 0, brake: 0, speed: 0, slip: 0, impact: 0, wetness: 0, rain: 0,
  inside: false, covered: false, altitude: 12, onDeck: true, station: 0, jointSpacing: 20, night: 0,
  hours: 12, wiper: null, indicator: false,
  view: { position: { x: 0, y: 1, z: 0 }, target: { x: 0, y: 1, z: -5 }, fov: 60 } as SoundInput['view'],
  vehicles: [],
}; // prettier-ignore

describe('sound of the game', () => {
  afterEach(() => vi.useRealTimers());

  it('obeys master, groups and mute, and is silent while paused', () => {
    const { context } = fakeContext();
    const audio = new CarAudio(4, context);
    audio.setVolumes({ master: 0.5, engine: 0.2, traffic: 0 });
    expect(audio.mixer.level).toBe(0);
    audio.setRunning(true);
    expect(audio.mixer.level).toBe(0.5);
    expect(audio.mixer.inputs.engine.gain.value).toBe(0.2);
    expect(audio.mixer.inputs.traffic.gain.value).toBe(0);
    audio.setVolumes({ muted: true });
    expect(audio.mixer.level).toBe(0);
    audio.setVolumes({ muted: false });
    expect(audio.mixer.level).toBe(0.5);
    audio.setRunning(false);
    expect(audio.mixer.level).toBe(0);
    audio.dispose();
  });

  it('hands round a fixed number of voices and lets go of what has left', () => {
    const { context, log } = fakeContext();
    const audio = new CarAudio(3, context);
    const fixed = log.sources.length;
    const at = context as unknown as { currentTime: number };
    for (let k = 0; k < 200; k++) {
      at.currentTime += 0.2;
      const vehicles = Array.from({ length: 12 }, (_, i) => car(`${Math.floor(k / 9)}-${i}`, 5 + i * 8)); // prettier-ignore
      audio.update({ ...quiet, vehicles, station: null }, VEHICLES[0]);
      expect(audio.heard.length).toBeLessThanOrEqual(3);
    }
    // Only sounds from far off were added, and those end by themselves.
    expect(log.sources.length - fixed).toBeLessThan(20);
    at.currentTime += 0.2;
    audio.update(quiet, VEHICLES[0]);
    expect(audio.heard).toEqual([]);
    audio.dispose();
  });

  it('stops every source and closes when it is put away', async () => {
    const { context, log } = fakeContext();
    const audio = new CarAudio(6, context);
    await Promise.resolve();
    expect(audio.engineKind).toBe('tones');
    audio.dispose();
    audio.dispose();
    expect(log.closed).toBe(true);
    expect(log.sources.every((s) => s.stopped)).toBe(true);
  });
});
