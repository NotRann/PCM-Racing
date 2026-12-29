import { clamp, lerpAngle, smoothing, type Vec3 } from '../core/math';
import type { SurfaceQuery, VehicleState } from '../physics/types';
import type { VehicleSpec } from '../vehicles/spec';

/** Everything the renderer needs to know about a camera, in world coordinates. */
export interface CameraView {
  position: Vec3;
  target: Vec3;
  /** Vertical field of view, degrees. */
  fov: number;
  /** Lean of the picture, right side down positive, radians. */
  roll?: number;
}

export type CameraMode = 'chase' | 'cockpit' | 'hood' | 'free';

/** Where the driver looks, relative to straight ahead. */
export interface Look {
  yaw: number;
  pitch: number;
}
const AHEAD: Look = { yaw: 0, pitch: 0 };

const direction = (heading: number, pitch: number): Vec3 => ({
  x: Math.sin(heading) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(heading) * Math.cos(pitch),
});

/** View from a point fixed to the body, so it pitches and leans with the springs. */
function bodyView(
  state: VehicleState,
  at: { right: number; up: number; forward: number },
  look: Look,
  down: number,
  fov: number,
): CameraView {
  const { heading: h, pitch: p, roll: r } = state;
  const fwd = direction(h, p);
  const right = {
    x: Math.cos(h) * Math.cos(r),
    y: -Math.sin(r),
    z: Math.sin(h) * Math.cos(r),
  };
  const up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };
  const position = {
    x: state.position.x + fwd.x * at.forward + right.x * at.right + up.x * at.up,
    y: state.position.y + fwd.y * at.forward + right.y * at.right + up.y * at.up,
    z: state.position.z + fwd.z * at.forward + right.z * at.right + up.z * at.up,
  };
  const d = direction(h + look.yaw, p + look.pitch - down);
  return {
    position,
    target: { x: position.x + d.x * 20, y: position.y + d.y * 20, z: position.z + d.z * 20 },
    fov,
    roll: r * Math.cos(look.yaw),
  };
}

/** View from the driver's eye point. */
export function cockpitView(
  state: VehicleState,
  spec: VehicleSpec,
  look: Look = AHEAD,
): CameraView {
  // The head gives way a little to braking and cornering.
  const eye = {
    right: spec.driverEye.right - state.lateralAcceleration * 0.0035,
    up: spec.driverEye.up,
    forward: spec.driverEye.forward - state.longitudinalAcceleration * 0.004,
  };
  return bodyView(state, eye, look, 0.055, 62);
}

/** View from the bonnet, just in front of the windscreen. */
export function hoodView(state: VehicleState, spec: VehicleSpec, look: Look = AHEAD): CameraView {
  const { length, height } = spec.dimensions;
  return bodyView(state, { right: 0, up: height * 0.86, forward: length * 0.35 }, look, 0.03, 66);
}

const MIN_CLEARANCE = 0.6;
/** Room below a deck for its beams and the camera. */
const DECK_ROOM = 2.7;

/** Follows a vehicle with a lagging heading. Stays above the road and below any deck overhead. */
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

  update(state: VehicleState, spec: VehicleSpec, dt: number, look: Look = AHEAD): CameraView {
    this.heading =
      this.heading === null
        ? state.heading
        : lerpAngle(this.heading, state.heading, smoothing(dt, 0.22));
    const back = direction(this.heading + look.yaw, 0);
    const distance = this.distanceValue + Math.min(2, Math.abs(state.speed) * 0.04);
    const lookHeight = spec.dimensions.height * 0.75;
    const position = {
      x: state.position.x - back.x * distance,
      y:
        state.position.y +
        lookHeight +
        distance * (0.24 - look.pitch) -
        Math.sin(state.pitch) * distance,
      z: state.position.z - back.z * distance,
    };
    // Search only up to the vehicle's own level, so a viaduct overhead does not lift the camera.
    const ground = this.surface.sample(position.x, position.z, state.position.y + 2);
    const above = this.surface.sample(position.x, position.z, position.y + DECK_ROOM);
    if (above && above.height > state.position.y + 3) {
      position.y = Math.min(position.y, above.height - DECK_ROOM);
    }
    if (ground) position.y = Math.max(position.y, ground.height + MIN_CLEARANCE);
    return {
      position,
      target: { x: state.position.x, y: state.position.y + lookHeight, z: state.position.z },
      fov: 58 + Math.min(9, Math.abs(state.speed) * 0.13),
    };
  }
}

/** Carries the picture from one camera to the next without a cut. */
export class CameraBlend {
  private from: { offset: Vec3; aim: Vec3; fov: number; roll: number } | null = null;
  private t = 1;

  /** Remember the present view, relative to the vehicle, as the start of a change. */
  start(view: CameraView, vehicle: Vec3): void {
    const l = 20;
    const d = {
      x: view.target.x - view.position.x,
      y: view.target.y - view.position.y,
      z: view.target.z - view.position.z,
    };
    const n = Math.hypot(d.x, d.y, d.z) || 1;
    this.from = {
      offset: {
        x: view.position.x - vehicle.x,
        y: view.position.y - vehicle.y,
        z: view.position.z - vehicle.z,
      },
      aim: { x: (d.x / n) * l, y: (d.y / n) * l, z: (d.z / n) * l },
      fov: view.fov,
      roll: view.roll ?? 0,
    };
    this.t = 0;
  }

  get active(): boolean {
    return this.t < 1;
  }

  apply(view: CameraView, vehicle: Vec3, dt: number, seconds = 0.55): CameraView {
    if (!this.from || this.t >= 1) return view;
    this.t = Math.min(1, this.t + dt / seconds);
    const k = this.t * this.t * (3 - 2 * this.t);
    const { offset: o, aim: a, fov, roll } = this.from;
    const mix = (from: number, to: number) => from + (to - from) * k;
    const position = {
      x: mix(vehicle.x + o.x, view.position.x),
      y: mix(vehicle.y + o.y, view.position.y),
      z: mix(vehicle.z + o.z, view.position.z),
    };
    const n =
      Math.hypot(
        view.target.x - view.position.x,
        view.target.y - view.position.y,
        view.target.z - view.position.z,
      ) / 20 || 1;
    return {
      position,
      target: {
        x: position.x + mix(a.x, (view.target.x - view.position.x) / n),
        y: position.y + mix(a.y, (view.target.y - view.position.y) / n),
        z: position.z + mix(a.z, (view.target.z - view.position.z) / n),
      },
      fov: mix(fov, view.fov),
      roll: mix(roll, view.roll ?? 0),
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
