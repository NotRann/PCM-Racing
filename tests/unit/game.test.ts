import { describe, expect, it } from 'vitest';
import { CameraBlend, ChaseCamera, hoodView } from '../../src/camera/rigs';
import { Weather } from '../../src/environment/weather';
import { DriverControls } from '../../src/gameplay/driverControls';
import { Gamepads } from '../../src/gameplay/gamepad';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  parseSettings,
  saveSettings,
} from '../../src/gameplay/settings';
import type { SurfaceQuery, VehicleState } from '../../src/physics/types';
import { COMPACT_SEDAN } from '../../src/vehicles/catalog';

const state = { position: { x: 0, y: 0, z: 0 }, heading: 0, pitch: 0, roll: 0, speed: 0, lateralAcceleration: 0, longitudinalAcceleration: 0 } as VehicleState; // prettier-ignore

describe('settings', () => {
  it('keep good values and drop bad ones', () => {
    const s = parseSettings({ volume: 0.2, hours: 99, traffic: 'jam', paint: 'red', quality: 'low', junk: 1 }); // prettier-ignore
    expect(s).toEqual({ ...DEFAULT_SETTINGS, volume: 0.2, quality: 'low' });
    expect(parseSettings('nonsense')).toEqual(DEFAULT_SETTINGS);
  });

  it('survive storage that is missing, broken or full', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    saveSettings({ ...DEFAULT_SETTINGS, hours: 7 }, store);
    expect(loadSettings(store).hours).toBe(7);
    expect(loadSettings({ ...store, getItem: () => '{broken' })).toEqual(DEFAULT_SETTINGS);
    const full = { ...store, setItem: () => { throw new Error('full'); } }; // prettier-ignore
    expect(() => saveSettings(DEFAULT_SETTINGS, full)).not.toThrow();
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('weather', () => {
  it('clouds over before it rains, and the road dries slowly', () => {
    const w = new Weather('clear');
    w.set('rain');
    w.update(1);
    expect(w.state.rain).toBe(0);
    for (let i = 0; i < 60; i++) w.update(1);
    expect(w.state.rain).toBeGreaterThan(0.8);
    expect(w.state.wetness).toBe(1);
    w.set('clear');
    for (let i = 0; i < 20; i++) w.update(1);
    expect(w.state.rain).toBe(0);
    expect(w.state.wetness).toBeGreaterThan(0.6);
  });
});

describe('cameras', () => {
  const surfaces = (...heights: number[]): SurfaceQuery => ({
    sample: (_x, _z, maxY) => {
      const h = Math.max(...heights.filter((v) => v <= maxY));
      return { height: h, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt', roadId: null };
    },
  });

  it('keep below a deck overhead', () => {
    const open = new ChaseCamera(surfaces(0));
    const below = new ChaseCamera(surfaces(0, 5));
    open.distance = below.distance = 15;
    expect(open.update(state, COMPACT_SEDAN, 0.1).position.y).toBeGreaterThan(3);
    expect(below.update(state, COMPACT_SEDAN, 0.1).position.y).toBeLessThanOrEqual(2.3);
  });

  it('change over smoothly from the old view to the new one', () => {
    const from = { position: { x: 0, y: 3, z: 8 }, target: { x: 0, y: 1, z: 0 }, fov: 58 };
    const to = hoodView(state, COMPACT_SEDAN);
    const blend = new CameraBlend();
    blend.start(from, state.position);
    const first = blend.apply(to, state.position, 1e-6);
    expect(first.position.z).toBeCloseTo(8, 2);
    let last = first;
    let jump = 0;
    while (blend.active) {
      const next = blend.apply(to, state.position, 1 / 60);
      jump = Math.max(jump, Math.abs(next.position.z - last.position.z));
      last = next;
    }
    expect(jump).toBeLessThan(0.6);
    expect(last.position.z).toBeCloseTo(to.position.z, 9);
  });
});

describe('controller', () => {
  it('reads triggers and stick, and reports a button once', () => {
    const pressed: string[] = [];
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { connected: true, mapping: 'standard', axes: [0.05, 0, 0, 0], buttons };
    const pads = new Gamepads((a) => pressed.push(a), () => [null, pad as never]); // prettier-ignore
    expect(pads.read()!.intent.steer).toBe(0);
    pad.axes[0] = -1;
    buttons[7].value = 0.5;
    buttons[3].pressed = true;
    const s = pads.read()!;
    pads.read();
    expect(s.intent.steer).toBe(-1);
    expect(pressed).toEqual(['camera']);
    const c = new DriverControls().update({ forward: false, back: false, left: false, right: false, handbrake: false, ...s.intent }, 0, 2); // prettier-ignore
    expect(c.throttle).toBeCloseTo(0.5, 2);
    expect(c.steer).toBeCloseTo(-1, 2);
    expect(
      new Gamepads(
        () => undefined,
        () => [],
      ).read(),
    ).toBeNull();
  });
});
