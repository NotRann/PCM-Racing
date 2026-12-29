import { describe, expect, it } from 'vitest';
import { validateTrafficNetwork } from '../../src/traffic/network';
import {
  DEFAULT_TRAFFIC,
  TRAFFIC_CLASSES,
  TrafficSimulation,
  followAcceleration,
} from '../../src/traffic/simulation';
import { buildBangkokWorld, confirmedLinks } from '../../world-data/bkk-ddm-01/world';

const world = buildBangkokWorld();
const spawn = world.manifest.spawns.find((s) => s.name === 'Si Rat, westbound')!;
const player = (speed = 0) => ({
  position: { x: spawn.position[0], y: spawn.position[1], z: spawn.position[2] },
  heading: spawn.heading,
  speed,
  length: 4.4,
});

describe('traffic', () => {
  it('uses confirmed connections only', () => {
    expect(validateTrafficNetwork(world.traffic, confirmedLinks())).toEqual([]);
    expect(validateTrafficNetwork(world.traffic, new Set())).not.toEqual([]);
  });

  it('keeps a safe distance and stops behind a standing car', () => {
    expect(followAcceleration(20, 25, 1e4, 0, 1.5)).toBeGreaterThan(0);
    expect(followAcceleration(20, 25, 12, 0, 1.5)).toBeLessThan(-1);
    expect(followAcceleration(20, 25, 60, 20, 1.5)).toBeLessThan(-2);
  });

  it('drives for five minutes without vehicles running into each other or off their lane', () => {
    const sim = new TrafficSimulation(world.traffic);
    let closest = Infinity;
    let changes = 0;
    const lanes = new Map<string, string>();
    for (let i = 0; i < 300 * 30; i++) {
      sim.step(1 / 30, player());
      for (const v of sim.vehicles.values()) {
        const old = lanes.get(v.id);
        if (old && old !== v.lane.data.id && !v.lane.data.id.startsWith(old)) changes++;
        lanes.set(v.id, v.lane.data.id);
      }
      if (i % 15 || i < 300) continue;
      const byLane = new Map<string, { s: number; half: number }[]>();
      for (const v of sim.vehicles.values()) {
        expect(Math.abs(v.offset)).toBeLessThan(4.5);
        const list = byLane.get(v.lane.data.id) ?? [];
        list.push({ s: v.s, half: TRAFFIC_CLASSES[v.kind].length / 2 });
        byLane.set(v.lane.data.id, list);
      }
      for (const list of byLane.values()) {
        list.sort((a, b) => a.s - b.s);
        for (let k = 1; k < list.length; k++) {
          closest = Math.min(closest, list[k].s - list[k - 1].s - list[k].half - list[k - 1].half);
        }
      }
    }
    const stuck = [...sim.vehicles.values()].filter(
      (v) => v.speed < 0.5 && !v.lane.data.leavesArea,
    );
    expect(stuck.length).toBeLessThan(4);
    expect(sim.vehicles.size).toBeGreaterThan(30);
    expect(changes).toBeGreaterThan(20);
    expect(closest).toBeGreaterThan(0);
  }, 30000);

  it('stops behind the player instead of driving through', () => {
    const sim = new TrafficSimulation(world.traffic, { ...DEFAULT_TRAFFIC, density: 20 });
    const lane = world.traffic.lanes.find((l) => l.id === '0017-1')!;
    // The ramp has a single lane left here.
    const k = 62 * 3;
    const at = { ...player(), position: { x: lane.points[k], y: lane.points[k + 1], z: lane.points[k + 2] } }; // prettier-ignore
    let waiting = 0;
    for (let i = 0; i < 120 * 30; i++) {
      sim.step(1 / 30, at);
      for (const v of sim.vehicles.values()) {
        const d = Math.hypot(v.position.x - at.position.x, v.position.z - at.position.z);
        const gap = d - 2.2 - TRAFFIC_CLASSES[v.kind].length / 2;
        if (i > 60 && v.lane.data.id === '0017-1' && v.s < 246 && Math.abs(v.offset) < 0.5) {
          expect(gap).toBeGreaterThan(0);
          if (gap < 12 && v.speed < 3) waiting++;
        }
      }
    }
    expect(waiting).toBeGreaterThan(0);
  }, 30000);

  it('does nothing in a world without lanes', () => {
    const sim = new TrafficSimulation({ worldId: 'x', lanes: [] });
    sim.step(1, player());
    expect(sim.vehicles.size).toBe(0);
  });

  it('is the same for the same seed', () => {
    const run = () => {
      const sim = new TrafficSimulation(world.traffic);
      for (let i = 0; i < 300; i++) sim.step(1 / 30, player());
      return [...sim.vehicles.values()].map((v) => [v.id, v.lane.data.id, v.s]);
    };
    expect(run()).toEqual(run());
  });
});
