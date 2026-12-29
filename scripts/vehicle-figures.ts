import type { SurfaceQuery, VehicleControls } from '../src/physics/types';
import { WheelPhysics } from '../src/physics/wheelPhysics';
import { VEHICLE_CATALOG } from '../src/vehicles/catalog';

/** Prints what the wheel-level model makes of each vehicle's data, on a flat dry and wet road. */
const flat: SurfaceQuery = {
  sample: () => ({ height: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'asphalt', roadId: null }),
};
const DT = 1 / 120;
const idle: VehicleControls = { throttle: 0, brake: 0, handbrake: 0, steer: 0, selector: 'drive' };

for (const spec of Object.values(VEHICLE_CATALOG)) {
  const make = (wetness: number) => {
    const p = new WheelPhysics(flat);
    p.environment.wetness = wetness;
    p.addVehicle('a', spec, { position: { x: 0, y: 0, z: 0 }, heading: 0 });
    const step = (c: Partial<VehicleControls>) => {
      p.setControls('a', { ...idle, ...c });
      p.stepAll(DT);
      return p.interpolatedState('a', 1);
    };
    return step;
  };
  const go = make(0);
  let t = 0;
  while (go({ throttle: 1 }).speed < 100 / 3.6) t += DT;
  let top = 0;
  for (let i = 0; i < 120 / DT; i++) top = go({ throttle: 1 }).speed;
  const stop = (wetness: number) => {
    const s = make(wetness);
    while (s({ throttle: 1 }).speed < 100 / 3.6);
    const from = s({}).position.z;
    let now = s({ brake: 1 });
    while (now.speed > 0.1) now = s({ brake: 1 });
    return from - now.position.z;
  };
  const corner = (wetness: number) => {
    const s = make(wetness);
    while (s({ throttle: 0.7 }).speed < 22);
    let most = 0;
    for (let i = 0; i < 4 / DT; i++) {
      const steer = Math.min(0.3, (i * DT) / 8);
      most = Math.max(most, Math.abs(s({ throttle: 0.25, steer }).lateralAcceleration));
    }
    return most / 9.79;
  };
  console.log(
    `${spec.name}: 0-100 km/h ${t.toFixed(1)} s, top ${(top * 3.6).toFixed(0)} km/h, ` +
      `100-0 ${stop(0).toFixed(0)} m dry, ${stop(1).toFixed(0)} m wet, ` +
      `cornering ${corner(0).toFixed(2)} g dry, ${corner(1).toFixed(2)} g wet`,
  );
}
