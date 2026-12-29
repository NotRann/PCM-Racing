import { clamp, lerpAngle, smoothing, type Vec3 } from '../core/math';
import type { SurfaceQuery, VehicleState } from '../physics/types';
import type { VehicleSpec } from '../vehicles/spec';

/** Everything the renderer needs to know about a camera, in world coordinates. */
export interface CameraView {
  position: Vec3;
  target: Vec3;
  /** Vertical field of view, degrees. */
  fov: number;
}

export type CameraMode = 'chase' | 'cockpit' | 'free';

const direction = (heading: number, pitch: number): Vec3 => ({
  x: Math.sin(heading) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(heading) * Math.cos(pitch),
});

/**
 * View from the driver's eye point. There is no interior model yet: v0.1 only establishes the
 * right-hand-drive viewpoint that the dashboard and mirrors will be built around.
 */
export function cockpitView(state: VehicleState, spec: VehicleSpec): CameraView {
  const f = direction(state.heading, state.pitch);
  const right = { x: Math.cos(state.heading), z: Math.sin(state.heading) };
  const eye = spec.driverEye;
  const position = {
    x: state.position.x + f.x * eye.forward + right.x * eye.right,
    y: state.position.y + f.y * eye.forward + eye.up,
    z: state.position.z + f.z * eye.forward + right.z * eye.right,
  };
  return {
    position,
    target: { x: position.x + f.x * 20, y: position.y + f.y * 20 - 0.6, z: position.z + f.z * 20 },
    fov: 62,
  };
}

const MIN_CLEARANCE = 0.6;

/** Follows a vehicle with a lagging heading. Avoids going below surfaces; walls come in v0.4. */
export class ChaseCamera {
  private distanceValue = 7;
  private heading: number | null = null;

  constructor(private readonly surface: SurfaceQuery) {}

  get distance(): number {
    return this.distanceValue;
  }

  set distance(metres: number) {
    this.distanceValue = clamp(metres, 4, 25);
  }

  /** Forget the previous heading, for example after a teleport. */
  reset(): void {
    this.heading = null;
  }

  update(state: VehicleState, spec: VehicleSpec, dt: number): CameraView {
    this.heading =
      this.heading === null
        ? state.heading
        : lerpAngle(this.heading, state.heading, smoothing(dt, 0.22));
    const back = direction(this.heading, 0);
    const distance = this.distanceValue + Math.min(2, Math.abs(state.speed) * 0.04);
    const lookHeight = spec.dimensions.height * 0.75;
    const position = {
      x: state.position.x - back.x * distance,
      y: state.position.y + lookHeight + distance * 0.24 - Math.sin(state.pitch) * distance,
      z: state.position.z - back.z * distance,
    };
    // Search only up to the vehicle's own level, so a viaduct overhead does not lift the camera.
    const ground = this.surface.sample(position.x, position.z, state.position.y + 2);
    if (ground) position.y = Math.max(position.y, ground.height + MIN_CLEARANCE);
    return {
      position,
      target: { x: state.position.x, y: state.position.y + lookHeight, z: state.position.z },
      fov: 58,
    };
  }
}

export interface FreeCameraInput {
  forward: number;
  right: number;
  up: number;
  fast: boolean;
}

/** Debug fly camera. */
export class FreeCamera {
  position: Vec3 = { x: 0, y: 0, z: 0 };
  heading = 0;
  pitch = 0;
  velocity: Vec3 = { x: 0, y: 0, z: 0 };

  copyFrom(view: CameraView): void {
    this.position = { ...view.position };
    const d = {
      x: view.target.x - view.position.x,
      y: view.target.y - view.position.y,
      z: view.target.z - view.position.z,
    };
    this.heading = Math.atan2(d.x, -d.z);
    this.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  }

  look(deltaHeading: number, deltaPitch: number): void {
    this.heading += deltaHeading;
    this.pitch = clamp(this.pitch + deltaPitch, -1.5, 1.5);
  }

  update(input: FreeCameraInput, dt: number): CameraView {
    const speed = input.fast ? 150 : 30;
    const f = direction(this.heading, this.pitch);
    const r = { x: Math.cos(this.heading), z: Math.sin(this.heading) };
    this.velocity = {
      x: (f.x * input.forward + r.x * input.right) * speed,
      y: (f.y * input.forward + input.up) * speed,
      z: (f.z * input.forward + r.z * input.right) * speed,
    };
    this.position = {
      x: this.position.x + this.velocity.x * dt,
      y: Math.max(0.5, this.position.y + this.velocity.y * dt),
      z: this.position.z + this.velocity.z * dt,
    };
    const p = this.position;
    return { position: { ...p }, target: { x: p.x + f.x, y: p.y + f.y, z: p.z + f.z }, fov: 60 };
  }
}
