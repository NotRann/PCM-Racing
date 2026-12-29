import { describe, expect, it } from 'vitest';
import { ChaseCamera, FreeCamera, cockpitView } from '../../src/camera/rigs';
import { DriverControls } from '../../src/gameplay/driverControls';
import { PreliminaryPhysics, torqueAt, tyreLoads } from '../../src/physics/preliminaryPhysics';
import type { SurfaceKind, SurfaceQuery, VehicleControls } from '../../src/physics/types';
import { COMPACT_SEDAN, DOUBLE_CAB_PICKUP, VEHICLE_CATALOG } from '../../src/vehicles/catalog';
import { validateVehicleSpec, type VehicleSpec } from '../../src/vehicles/spec';

const DT = 1 / 120;
const UP = { x: 0, y: 1, z: 0 };
const plane = (grade = 0, surface: SurfaceKind = 'asphalt'): SurfaceQuery => ({
  // Rises towards the north (-Z).
  sample: (_x, z) => {
    const n = Math.hypot(1, grade);
    return {
      height: -z * grade,
      normal: grade === 0 ? UP : { x: 0, y: 1 / n, z: grade / n },
      surface,
      roadId: null,
    };
  },
});
const controls = (c: Partial<VehicleControls> = {}): VehicleControls => ({
  throttle: 0,
  brake: 0,
  handbrake: 0,
  steer: 0,
  selector: 'drive',
  ...c,
});

function setup(spec: VehicleSpec = COMPACT_SEDAN, surface = plane()) {
  const physics = new PreliminaryPhysics(surface);
  physics.addVehicle('v', spec, { position: { x: 0, y: 0, z: 0 }, heading: 0 });
  const state = () => physics.interpolatedState('v', 1);
  const run = (seconds: number, c: Partial<VehicleControls>) => {
    physics.setControls('v', controls(c));
    for (let t = 0; t < seconds; t += DT) physics.stepAll(DT);
    return state();
  };
  const until = (done: () => boolean, c: Partial<VehicleControls>, limit = 120) => {
    physics.setControls('v', controls(c));
    let t = 0;
    while (!done() && t < limit) {
      physics.stepAll(DT);
      t += DT;
    }
    return t;
  };
  return { physics, state, run, until };
}

describe('vehicle specs', () => {
  it('ships only valid vehicles', () => {
    for (const spec of Object.values(VEHICLE_CATALOG))
      expect(validateVehicleSpec(spec)).toEqual([]);
  });

  it('explains what is wrong with a bad spec and refuses to simulate it', () => {
    const bad = { ...COMPACT_SEDAN, mass: -1, cgHeight: 9 };
    expect(validateVehicleSpec(bad)).toHaveLength(2);
    expect(() => setup(bad)).toThrow(/mass out of range/);
  });
});

describe('PreliminaryPhysics', () => {
  it('starts at rest and stays there', () => {
    const s = setup().run(5, {});
    expect(s.speed).toBe(0);
    expect(s.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(s.grounded).toBe(true);
  });

  it('accelerates, tops out and brakes like an ordinary small car', () => {
    const car = setup();
    const to100 = car.until(() => car.state().speed >= 100 / 3.6, { throttle: 1 });
    expect(to100).toBeGreaterThan(8);
    expect(to100).toBeLessThan(14);
    const top = car.run(90, { throttle: 1 }).speed * 3.6;
    expect(top).toBeGreaterThan(160);
    expect(top).toBeLessThan(215);

    const stop = setup();
    stop.until(() => stop.state().speed >= 100 / 3.6, { throttle: 1 });
    const from = stop.state().position.z;
    stop.until(() => stop.state().speed === 0, { brake: 1 });
    const distance = from - stop.state().position.z;
    expect(distance).toBeGreaterThan(36);
    expect(distance).toBeLessThan(52);
  });

  it('gives different vehicles different handling from their specs alone', () => {
    const result = (spec: VehicleSpec) => {
      const v = setup(spec);
      const to80 = v.until(() => v.state().speed >= 80 / 3.6, { throttle: 1 });
      const turning = v.run(1.5, { steer: 0.12, throttle: 0.3 });
      return { to80, yawRate: turning.yawRate };
    };
    const sedan = result(COMPACT_SEDAN);
    const pickup = result(DOUBLE_CAB_PICKUP);
    expect(Math.abs(sedan.to80 - pickup.to80)).toBeGreaterThan(0.2);
    expect(sedan.yawRate).toBeGreaterThan(pickup.yawRate * 1.15);
  });

  it('turns right for positive steering, and limits cornering to available grip', () => {
    const car = setup();
    car.until(() => car.state().speed > 25, { throttle: 1 });
    const s = car.run(0.8, { steer: 1 });
    expect(s.heading).toBeGreaterThan(0);
    expect(s.position.x).toBeGreaterThan(0);
    expect(Math.abs(s.lateralAcceleration)).toBeLessThan(
      COMPACT_SEDAN.tyres.peakGrip * 9.79 * 1.02,
    );
  });

  it('needs more distance to stop in the wet', () => {
    const distance = (wetness: number) => {
      const car = setup();
      car.until(() => car.state().speed > 25, { throttle: 1 });
      car.physics.environment.wetness = wetness;
      const from = car.state().position.z;
      car.until(() => car.state().speed === 0, { brake: 1 });
      return from - car.state().position.z;
    };
    expect(distance(1)).toBeGreaterThan(distance(0) * 1.25);
  });

  it('reverses, holds on a hill with the handbrake and rolls back without it', () => {
    expect(setup().run(3, { throttle: 1, selector: 'reverse' }).speed).toBeLessThan(-1);
    const hill = setup(COMPACT_SEDAN, plane(0.08));
    expect(hill.run(3, { handbrake: 1, selector: 'neutral' }).speed).toBe(0);
    const rolling = hill.run(3, { selector: 'neutral' });
    expect(rolling.speed).toBeLessThan(-0.5);
    expect(rolling.pitch).toBeCloseTo(Math.atan(0.08), 3);
  });

  it('conserves total tyre load while transferring it', () => {
    const w = 12000;
    const braking = tyreLoads(COMPACT_SEDAN, w, -8, 0);
    const cornering = tyreLoads(COMPACT_SEDAN, w, 0, 6);
    expect(braking.reduce((a, b) => a + b)).toBeCloseTo(w);
    expect(cornering.reduce((a, b) => a + b)).toBeCloseTo(w);
    expect(braking[0] + braking[1]).toBeGreaterThan(w * COMPACT_SEDAN.frontWeightShare);
    expect(cornering[0]).toBeGreaterThan(cornering[1]);
  });

  it('freezes instead of falling when the world is not loaded', () => {
    let loaded = false;
    const ground = plane();
    const car = setup(COMPACT_SEDAN, {
      sample: (x, z, y) => (loaded ? ground.sample(x, z, y) : null),
    });
    const waiting = car.run(5, { throttle: 1 });
    expect(waiting.waitingForWorld).toBe(true);
    expect(waiting.position).toEqual({ x: 0, y: 0, z: 0 });
    loaded = true;
    expect(car.run(1, { throttle: 1 }).speed).toBeGreaterThan(1);
  });

  it('interpolates between steps and rejects misuse', () => {
    const { physics } = setup();
    physics.setControls('v', controls({ throttle: 1 }));
    for (let i = 0; i < 240; i++) physics.stepAll(DT);
    const z = (a: number) => physics.interpolatedState('v', a).position.z;
    expect(z(0.5)).toBeCloseTo((z(0) + z(1)) / 2, 9);
    expect(() => physics.interpolatedState('ghost', 0)).toThrow(/Unknown vehicle/);
    const pose = { position: { x: 0, y: 0, z: 0 }, heading: 0 };
    expect(() => physics.addVehicle('v', COMPACT_SEDAN, pose)).toThrow(/already exists/);
  });

  it('reads the torque curve between and beyond its points', () => {
    const curve: [number, number][] = [
      [1000, 100],
      [2000, 200],
    ];
    expect([500, 1500, 9000].map((r) => torqueAt(curve, r))).toEqual([100, 150, 200]);
  });
});

describe('driver controls', () => {
  const none = { forward: false, back: false, left: false, right: false, handbrake: false };

  it('brakes while moving and selects reverse only at a standstill', () => {
    const c = new DriverControls();
    const moving = c.update({ ...none, back: true }, 20, 0.5);
    expect(moving.selector).toBe('drive');
    expect(moving.brake).toBeGreaterThan(0.9);
    const stopped = c.update({ ...none, back: true }, 0, 0.5);
    expect(stopped.selector).toBe('reverse');
    expect(stopped.throttle).toBeGreaterThan(0.9);
    expect(c.update({ ...none, forward: true }, 0, 0.5).selector).toBe('drive');
  });

  it('reduces steering with speed', () => {
    const steer = (speed: number) =>
      new DriverControls().update({ ...none, right: true }, speed, 1).steer;
    expect(steer(0)).toBeCloseTo(1, 3);
    expect(steer(30)).toBeLessThan(0.1);
  });
});

describe('cameras', () => {
  const state = () => setup().state();

  it('places the driver on the right-hand side', () => {
    const view = cockpitView(state(), COMPACT_SEDAN);
    expect(view.position.x).toBeCloseTo(COMPACT_SEDAN.driverEye.right);
    expect(view.position.y).toBeCloseTo(COMPACT_SEDAN.driverEye.up);
    expect(view.target.z).toBeLessThan(view.position.z);
  });

  it('follows behind, adjusts distance within limits and stays above ground', () => {
    const flat = new ChaseCamera(plane());
    flat.distance = 100;
    expect(flat.distance).toBe(25);
    flat.distance = 10;
    expect(flat.update(state(), COMPACT_SEDAN, DT).position.z).toBeCloseTo(10);
    const steep = new ChaseCamera({
      sample: () => ({ height: 9, normal: UP, surface: 'ground', roadId: null }),
    });
    expect(steep.update(state(), COMPACT_SEDAN, DT).position.y).toBeGreaterThan(9.5);
  });

  it('lags behind a turn, then catches up', () => {
    const camera = new ChaseCamera(plane());
    camera.update(state(), COMPACT_SEDAN, DT);
    const turned = { ...state(), heading: 1 };
    const first = camera.update(turned, COMPACT_SEDAN, DT).position.x;
    let last = first;
    for (let i = 0; i < 600; i++) last = camera.update(turned, COMPACT_SEDAN, DT).position.x;
    expect(Math.abs(first)).toBeLessThan(1);
    expect(last).toBeCloseTo(-7 * Math.sin(1), 2);
  });

  it('flies where the free camera looks', () => {
    const camera = new FreeCamera();
    camera.copyFrom({
      position: { x: 0, y: 10, z: 0 },
      target: { x: 5, y: 10, z: 0 },
      fov: 60,
    });
    const view = camera.update({ forward: 1, right: 0, up: 0, fast: false }, 1);
    expect(view.position.x).toBeCloseTo(30);
    expect(view.position.z).toBeCloseTo(0);
  });
});
