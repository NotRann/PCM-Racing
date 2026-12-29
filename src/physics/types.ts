import type { Vec3 } from '../core/math';
import type { VehicleSpec } from '../vehicles/spec';

/** Physics contracts. Nothing here may refer to rendering. All units are SI. */
export type SurfaceKind = 'asphalt' | 'concrete' | 'ground';

export interface SurfaceSample {
  height: number;
  normal: Vec3;
  surface: SurfaceKind;
  roadId: string | null;
}

export interface SurfaceQuery {
  /** Highest surface at (x, z) not above maxY, or null where the world is not loaded. */
  sample(x: number, z: number, maxY: number): SurfaceSample | null;
}

export interface PhysicsEnvironment {
  gravity: number;
  airDensity: number;
  /** 0 dry, 1 fully wet. */
  wetness: number;
}

export interface VehicleControls {
  /** 0-1. */
  throttle: number;
  brake: number;
  handbrake: number;
  /** -1 full left, +1 full right. */
  steer: number;
  selector: 'drive' | 'neutral' | 'reverse';
  /** Set when the driver changes gear by hand; otherwise the gearbox does. */
  manual?: boolean;
  /** One gear up or down, for a single step. */
  shift?: -1 | 0 | 1;
}

export interface VehiclePose {
  position: Vec3;
  /** Radians clockwise from north. */
  heading: number;
}

export interface VehicleState extends VehiclePose {
  /** Nose-up positive. */
  pitch: number;
  /** Right-side-down positive. */
  roll: number;
  /** Signed speed along the vehicle's heading, m/s. */
  speed: number;
  verticalSpeed: number;
  yawRate: number;
  steerAngle: number;
  /** -1 reverse, 0 neutral, 1..n forward. */
  gear: number;
  engineRpm: number;
  longitudinalAcceleration: number;
  lateralAcceleration: number;
  /** Vertical tyre loads in newtons: front-left, front-right, rear-left, rear-right. */
  wheelLoads: [number, number, number, number];
  grounded: boolean;
  /** True while frozen because the sector below is not loaded. */
  waitingForWorld: boolean;
  surface: SurfaceKind | null;
  roadId: string | null;
  /** Front-left, front-right, rear-left, rear-right. Only from models that simulate wheels. */
  wheels?: WheelState[];
  /** Speed lost in the latest collision, m/s; 0 without contact. */
  impact?: number;
  /** Speed across the heading, positive to the right, m/s. */
  lateralSpeed?: number;
}

export interface WheelState {
  /** Radians turned since the start. */
  rotation: number;
  /** Upward movement of the wheel relative to the body, m. */
  travel: number;
  /** 0 rolling, 1 at the grip limit, more when sliding. */
  slip: number;
}

/** A barrier in the way of a vehicle: a line on the ground with a thickness. */
export interface WallSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y: number;
  half: number;
}

/** Another vehicle, seen as a moving box. */
export interface Obstacle {
  id: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  halfLength: number;
  halfWidth: number;
  /** Speed along its heading, m/s. */
  speed: number;
  mass: number;
}

export interface CollisionQuery {
  walls(x: number, z: number, y: number, reach: number): readonly WallSegment[];
  obstacles(x: number, z: number, y: number, reach: number): readonly Obstacle[];
  /** Tells the owner of an obstacle that it was hit, with the speed it gained. */
  push(id: string, dvx: number, dvz: number): void;
}

/**
 * The engine-facing physics API. `stepAll` always receives a fixed time step. An implementation
 * may be the preliminary model below, a wheel-level model, or a WASM rigid-body engine.
 */
export interface PhysicsSystem {
  /** Name of the model in use, shown in the debug panel. */
  readonly modelName: string;
  readonly environment: PhysicsEnvironment;
  addVehicle(id: string, spec: VehicleSpec, pose: VehiclePose): void;
  removeVehicle(id: string): void;
  setControls(id: string, controls: VehicleControls): void;
  resetVehicle(id: string, pose: VehiclePose): void;
  stepAll(dt: number): void;
  /** State blended between the last two steps, for smooth rendering. */
  interpolatedState(id: string, alpha: number): VehicleState;
}
