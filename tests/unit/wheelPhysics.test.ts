import { describe, expect, it } from 'vitest';
import type { CollisionQuery, SurfaceQuery, VehicleControls } from '../../src/physics/types';
import { WheelPhysics } from '../../src/physics/wheelPhysics';
import { COMPACT_SEDAN, CONCEPT_COUPE, DOUBLE_CAB_PICKUP } from '../../src/vehicles/catalog';

const flat: SurfaceQuery = {
  sample: () => ({ height: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt', roadId: 'R' }),
};
/** Rises to the north by `grade`. */
const slope = (grade: number): SurfaceQuery => ({
  sample: (_x, z) => {
    const l = Math.hypot(1, grade);
    return {
      height: -z * grade,
      normal: { x: 0, y: 1 / l, z: grade / l },
      surface: 'asphalt',
      roadId: 'R',
    };
  },
});
const drive: VehicleControls = { throttle: 0, brake: 0, handbrake: 0, steer: 0, selector: 'drive' };
const pose = { position: { x: 0, y: 0, z: 0 }, heading: 0 };
const DT = 1 / 120;

function car(spec = CONCEPT_COUPE, surface = flat, walls: CollisionQuery | null = null) {
  const p = new WheelPhysics(surface, walls);
  p.addVehicle('a', spec, pose);
  const run = (seconds: number, c: Partial<VehicleControls>) => {
    for (let i = 0; i < seconds / DT; i++) {
      p.setControls('a', { ...drive, ...c });
      p.stepAll(DT);
    }
    return p.interpolatedState('a', 1);
  };
  return { p, run };
}

describe('wheel-level physics', () => {
  it.each([CONCEPT_COUPE, COMPACT_SEDAN, DOUBLE_CAB_PICKUP])(
    '$id stands still and level',
    (spec) => {
      const s = car(spec).run(3, {});
      expect(Math.abs(s.speed)).toBeLessThan(0.01);
      expect(Math.abs(s.position.y)).toBeLessThan(0.01);
      expect(Math.abs(s.pitch)).toBeLessThan(0.004);
      expect(s.wheelLoads.reduce((a, b) => a + b)).toBeCloseTo(spec.mass * 9.79, -2);
    },
  );

  it('accelerates like its class and shifts up on its own', () => {
    const time = (spec: typeof CONCEPT_COUPE) => {
      const { run } = car(spec);
      let t = 0;
      while (run(0.1, { throttle: 1 }).speed < 100 / 3.6 && t < 40) t += 0.1;
      return t;
    };
    const [coupe, sedan, pickup] = [CONCEPT_COUPE, COMPACT_SEDAN, DOUBLE_CAB_PICKUP].map(time);
    expect(coupe).toBeGreaterThan(4);
    expect(coupe).toBeLessThan(7);
    expect(sedan).toBeGreaterThan(9);
    expect(sedan).toBeLessThan(15);
    expect(pickup).toBeGreaterThan(9);
    expect(pickup).toBeLessThan(17);
    expect(car().run(8, { throttle: 1 }).gear).toBeGreaterThan(2);
  });

  it('brakes from 100 km/h within its grip and keeps rolling straight', () => {
    const { run } = car();
    while (run(0.05, { throttle: 1 }).speed < 100 / 3.6);
    const before = run(0, {});
    let s = before;
    while (s.speed > 0.1) s = run(0.02, { brake: 1 });
    const distance = before.position.z - s.position.z;
    expect(distance).toBeGreaterThan(33);
    expect(distance).toBeLessThan(50);
    expect(Math.abs(s.position.x)).toBeLessThan(0.3);
  });

  it('moves load forward under braking and outward in a bend', () => {
    const { run } = car();
    run(4, { throttle: 0.6 });
    const braking = run(0.5, { brake: 0.5 });
    expect(braking.wheelLoads[0]).toBeGreaterThan(braking.wheelLoads[2] * 1.2);
    expect(braking.pitch).toBeLessThan(-0.002);
    const bend = run(1.2, { throttle: 0.2, steer: 0.12 });
    expect(bend.yawRate).toBeGreaterThan(0.05);
    expect(bend.wheelLoads[0]).toBeGreaterThan(bend.wheelLoads[1]);
    expect(bend.roll).toBeLessThan(0);
  });

  it('corners at the limit of its tyres, and less in the wet', () => {
    const limit = (wetness: number) => {
      const { p, run } = car();
      p.environment.wetness = wetness;
      while (run(0.05, { throttle: 0.7 }).speed < 22);
      let most = 0;
      for (let i = 0; i < 60; i++) {
        most = Math.max(most, Math.abs(run(0.05, { throttle: 0.25, steer: 0.25 }).lateralAcceleration)); // prettier-ignore
      }
      return most;
    };
    const dry = limit(0);
    const wet = limit(1);
    expect(dry).toBeGreaterThan(7);
    expect(dry).toBeLessThan(12.5);
    expect(wet).toBeLessThan(dry * 0.85);
  });

  it('holds on a ramp with the brake and rolls back without it', () => {
    const held = car(CONCEPT_COUPE, slope(0.08)).run(4, { brake: 0.4 });
    expect(Math.abs(held.speed)).toBeLessThan(0.02);
    expect(held.pitch).toBeCloseTo(0.08, 1);
    const p = new WheelPhysics(slope(0.08));
    p.addVehicle('a', CONCEPT_COUPE, pose);
    p.setControls('a', { ...drive, selector: 'neutral', throttle: 0.03 });
    for (let i = 0; i < 360; i++) p.stepAll(DT);
    expect(p.interpolatedState('a', 1).speed).toBeLessThan(-1);
  });

  it('drives backwards in reverse', () => {
    expect(car().run(2, { throttle: 0.5, selector: 'reverse' }).speed).toBeLessThan(-2);
  });

  it('shifts by hand only when asked', () => {
    const { p, run } = car();
    run(2, { throttle: 0.4, manual: true });
    expect(p.interpolatedState('a', 1).gear).toBe(1);
    p.setControls('a', { ...drive, throttle: 0.4, manual: true, shift: 1 });
    p.stepAll(DT);
    expect(p.interpolatedState('a', 1).gear).toBe(2);
  });

  it('turns its wheels at road speed', () => {
    const { run } = car();
    const a = run(3, { throttle: 0.4 });
    const b = run(1, { throttle: 0.05 });
    const turned = (b.wheels![0].rotation - a.wheels![0].rotation) * CONCEPT_COUPE.wheelRadius;
    expect(turned).toBeCloseTo(a.position.z - b.position.z, 0);
  });

  it('is stopped by a wall and slides along a slanting one', () => {
    const wall = (ax: number, az: number, bx: number, bz: number): CollisionQuery => ({
      walls: () => [{ ax, az, bx, bz, y: 0, half: 0.1 }],
      obstacles: () => [],
      push: () => undefined,
    });
    const s = car(CONCEPT_COUPE, flat, wall(-50, -60, 50, -60)).run(8, { throttle: 1 });
    expect(s.position.z).toBeGreaterThan(-60 + CONCEPT_COUPE.dimensions.length / 2 - 0.3);
    const slid = car(CONCEPT_COUPE, flat, wall(-6, 0, 2, -120)).run(7, { throttle: 0.7 });
    expect(slid.position.z).toBeLessThan(-60);
    expect(slid.position.x).toBeGreaterThan(-6);
    expect(slid.speed).toBeGreaterThan(5);
  });

  it('pushes another car away and loses speed itself', () => {
    let pushed = 0;
    const other: CollisionQuery = {
      walls: () => [],
      obstacles: () => [
        { id: 'b', x: 0, y: 0, z: -40, heading: 0, halfLength: 2.2, halfWidth: 0.9, speed: 0, mass: 1400 },
      ],
      push: (_id, _x, z) => (pushed += z),
    }; // prettier-ignore
    const { run } = car(CONCEPT_COUPE, flat, other);
    const s = run(5, { throttle: 0.8 });
    expect(pushed).toBeLessThan(-3);
    expect(s.speed).toBeLessThan(8);
  });

  it('waits where the world is not loaded', () => {
    const s = car(CONCEPT_COUPE, { sample: () => null }).run(1, { throttle: 1 });
    expect(s.waitingForWorld).toBe(true);
    expect(s.position).toEqual(pose.position);
  });
});
