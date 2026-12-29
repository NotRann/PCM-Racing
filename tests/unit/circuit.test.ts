import { describe, expect, it } from 'vitest';
import { clamp, wrapAngle } from '../../src/core/math';
import { PreliminaryPhysics } from '../../src/physics/preliminaryPhysics';
import { compileNetwork } from '../../src/roads/compileNetwork';
import { laneCenterOffset } from '../../src/roads/model';
import { rightOf, roadCurve } from '../../src/roads/referenceCurve';
import { RoadSurfaceIndex } from '../../src/roads/roadSurfaceIndex';
import { VEHICLE_CATALOG } from '../../src/vehicles/catalog';
import type { VehicleSpec } from '../../src/vehicles/spec';
import type { LoadedSector } from '../../src/world/sectorSource';
import { DEFAULT_STREAMING_CONFIG, SectorStreamer } from '../../src/world/sectorStreamer';
import { engineeringTestNetwork as network } from '../../world-data/engineering-test-01/network';

const DT = 1 / 120;
const CIRCUIT = 'EX-N1 EX-N2 EX-N3 EX-N4 EX-N5 EX-T1 EX-S1 EX-S2 EX-S3 EX-T2'.split(' ');
const EXIT_ROUTE = ['EX-N2', 'EX-N3', 'EX-R1'];
const { tiles } = compileNetwork(network);

/** Points about 1 m apart along one lane of each road. */
function route(roadIds: string[], lane: (roadId: string) => number) {
  return roadIds.flatMap((id) => {
    const road = network.roads.find((r) => r.id === id)!;
    const curve = roadCurve(network, road);
    const offset = laneCenterOffset(road.section, lane(id));
    return Array.from({ length: Math.floor(curve.length) }, (_, s) => {
      const { position: p, tangent } = curve.sample(s);
      const r = rightOf(tangent);
      return { x: p.x + r.x * offset, y: p.y, z: p.z + r.z * offset };
    });
  });
}

/** Drives the real physics over streamed sectors with a simple pure-pursuit driver. */
async function follow(spec: VehicleSpec, path: ReturnType<typeof route>, cruise: number) {
  const surface = new RoadSurfaceIndex();
  const source = {
    has: (id: string) => tiles.has(id),
    load: async (id: string): Promise<LoadedSector> => ({ tile: tiles.get(id)!, bytes: 1 }),
  };
  const streamer = new SectorStreamer(source, [surface], {
    ...DEFAULT_STREAMING_CONFIG,
    loadRadius: 300,
    unloadRadius: 500,
  });
  const physics = new PreliminaryPhysics(surface);
  const heading = Math.atan2(path[5].x - path[0].x, -(path[5].z - path[0].z));
  physics.addVehicle('v', spec, { position: path[0], heading });

  let index = 0;
  let offLane = 0;
  let offRoad = 0;
  let airborne = 0;
  let time = 0;
  let furthestWait = 0;
  while (index < path.length - 12 && time < 1200) {
    const s = physics.interpolatedState('v', 1);
    const gap = (i: number) => Math.hypot(path[i].x - s.position.x, path[i].z - s.position.z);
    while (index < path.length - 1 && gap(index + 1) <= gap(index)) index++;
    const ahead = path[Math.min(path.length - 1, index + 5 + Math.round(s.speed * 0.4))];
    const dx = ahead.x - s.position.x;
    const dz = ahead.z - s.position.z;
    const error = wrapAngle(Math.atan2(dx, -dz) - s.heading);
    const curvature = (2 * Math.sin(error)) / Math.max(1, Math.hypot(dx, dz));
    const angle = Math.atan(
      curvature * (spec.wheelbase + spec.steering.understeer * s.speed * s.speed),
    );
    // Slow for tight bends up to 60 m ahead.
    const far = path[Math.min(path.length - 1, index + 60)];
    const bend = Math.abs(
      wrapAngle(Math.atan2(far.x - ahead.x, -(far.z - ahead.z)) - Math.atan2(dx, -dz)),
    );
    const target = bend > 0.25 ? Math.min(cruise, 10) : cruise;
    physics.setControls('v', {
      throttle: clamp((target - s.speed) * 0.5, 0, 1),
      brake: clamp((s.speed - target - 1) * 0.2, 0, 1),
      handbrake: 0,
      steer: clamp(angle / spec.steering.maxAngle, -1, 1),
      selector: 'drive',
    });
    physics.stepAll(DT);
    time += DT;
    if (Math.round(time / DT) % 12 === 0) {
      const { x, z } = s.position;
      streamer.update({
        x,
        z,
        vx: Math.sin(s.heading) * s.speed,
        vz: -Math.cos(s.heading) * s.speed,
      });
      await Promise.resolve();
      await Promise.resolve();
    }
    if (s.waitingForWorld) furthestWait = Math.max(furthestWait, index);
    else if (time > 1) {
      offLane = Math.max(offLane, gap(index));
      if (s.surface === 'ground') offRoad++;
      if (!s.grounded) airborne++;
    }
  }
  return {
    finished: index >= path.length - 12,
    offLane,
    offRoad,
    airborne,
    time,
    furthestWait,
    streamer,
  };
}

describe('driving the streamed test world', () => {
  it.each(Object.values(VEHICLE_CATALOG))(
    'completes the 13 km circuit without leaving the road: $name',
    async (spec) => {
      const path = route(CIRCUIT, (id) => (id === 'EX-N3' ? 3 : 2));
      expect(path.length).toBeGreaterThan(13_000);
      const lap = await follow(spec, path, 22);
      expect(lap.finished).toBe(true);
      expect(lap.offLane).toBeLessThan(1.2);
      expect(lap.offRoad).toBe(0);
      expect(lap.airborne).toBe(0);
      // Only the very first moments may wait for data.
      expect(lap.furthestWait).toBeLessThan(5);
      expect(lap.streamer.stats().totalUnloads).toBeGreaterThan(40);
    },
    30_000,
  );

  it('leaves the expressway by the exit ramp and reaches street level', async () => {
    const path = route(EXIT_ROUTE, () => 1);
    const exit = await follow(VEHICLE_CATALOG['compact-sedan'], path, 14);
    expect(exit.finished).toBe(true);
    expect(exit.offRoad).toBe(0);
    expect(exit.airborne).toBe(0);
    expect(path[path.length - 1].y).toBeLessThan(0.05);
  });
});
