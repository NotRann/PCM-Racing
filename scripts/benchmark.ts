import { cpus } from 'node:os';
import { WheelPhysics } from '../src/physics/wheelPhysics';
import { RoadSurfaceIndex } from '../src/roads/roadSurfaceIndex';
import { buildSectorMeshes } from '../src/roads/sectorMesh';
import { COMPACT_SEDAN } from '../src/vehicles/catalog';
import { WORLDS } from './worlds';

/** CPU cost of the renderer-independent hot paths. Numbers depend on the machine. */
const time = (fn: () => void): number => {
  const start = performance.now();
  fn();
  return performance.now() - start;
};
const report = (name: string, value: string) => console.log(`${name.padEnd(34)}${value}`);

report('CPU', cpus()[0]?.model ?? 'unknown');
for (const world of WORLDS) {
  console.log(`\n${world.id}`);
  const { tiles, manifest } = world.build();
  const withRoads = [...tiles.values()].filter((t) => t.roads.length > 0);
  const build = () =>
    withRoads.map((t) =>
      time(() => {
        buildSectorMeshes(t, 'full');
        buildSectorMeshes(t, 'reduced');
      }),
    );
  for (let i = 0; i < 5; i++) build();
  const costs = build().sort((a, b) => a - b);
  report('Sector meshing, median', `${costs[costs.length >> 1].toFixed(2)} ms`);
  report('Sector meshing, worst', `${costs[costs.length - 1].toFixed(2)} ms`);

  const index = new RoadSurfaceIndex();
  tiles.forEach((t) => index.activateSector(t));
  const physics = new WheelPhysics(index);
  const [x, y, z] = manifest.spawns[0].position;
  const { heading } = manifest.spawns[0];
  const VEHICLES = 20;
  for (let i = 0; i < VEHICLES; i++) {
    physics.addVehicle(`v${i}`, COMPACT_SEDAN, { position: { x, y, z }, heading });
  }
  const steps = 1200;
  const total = time(() => {
    for (let i = 0; i < steps; i++) physics.stepAll(1 / 120);
  });
  report('Physics, per vehicle step', `${((total / steps / VEHICLES) * 1000).toFixed(1)} µs`);
}
