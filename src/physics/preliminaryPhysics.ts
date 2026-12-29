import { clamp, lerp, lerpAngle, wrapAngle } from '../core/math';
import { validateVehicleSpec, type VehicleSpec } from '../vehicles/spec';
import type {
  PhysicsEnvironment,
  PhysicsSystem,
  SurfaceKind,
  SurfaceQuery,
  VehicleControls,
  VehiclePose,
  VehicleState,
} from './types';

export const SURFACE_GRIP: Record<SurfaceKind, { dry: number; wet: number }> = {
  asphalt: { dry: 1, wet: 0.72 },
  concrete: { dry: 0.96, wet: 0.68 },
  ground: { dry: 0.55, wet: 0.35 },
};

export const DEFAULT_ENVIRONMENT: PhysicsEnvironment = {
  gravity: 9.79,
  airDensity: 1.17,
  wetness: 0,
};

const IDLE_CONTROLS: VehicleControls = {
  throttle: 0,
  brake: 0,
  handbrake: 0,
  steer: 0,
  selector: 'drive',
};

/** How far above the contact point a surface may be and still be climbed. */
const STEP_HEIGHT = 0.6;

interface Body {
  spec: VehicleSpec;
  controls: VehicleControls;
  previous: VehicleState;
  current: VehicleState;
  shiftTimer: number;
}

/**
 * Preliminary vehicle model (v0.1): longitudinal forces through a geared drivetrain with load
 * transfer and a friction limit, plus a kinematic bicycle whose cornering is capped by grip.
 *
 * Not modelled yet: suspension motion, tyre slip, differentials, collisions. These need the
 * wheel-level model planned for v0.4, which will implement the same PhysicsSystem interface.
 */
export class PreliminaryPhysics implements PhysicsSystem {
  readonly modelName = 'preliminary (bicycle)';
  private readonly bodies = new Map<string, Body>();

  constructor(
    private readonly surface: SurfaceQuery,
    readonly environment: PhysicsEnvironment = { ...DEFAULT_ENVIRONMENT },
  ) {}

  addVehicle(id: string, spec: VehicleSpec, pose: VehiclePose): void {
    if (this.bodies.has(id)) throw new Error(`Vehicle "${id}" already exists`);
    const problems = validateVehicleSpec(spec);
    if (problems.length > 0) throw new Error(`Invalid vehicle ${spec.id}: ${problems.join('; ')}`);
    const state = initialState(spec, pose);
    this.bodies.set(id, {
      spec,
      controls: IDLE_CONTROLS,
      previous: state,
      current: state,
      shiftTimer: 0,
    });
  }

  removeVehicle(id: string): void {
    this.bodies.delete(id);
  }

  setControls(id: string, c: VehicleControls): void {
    this.body(id).controls = {
      throttle: clamp(c.throttle, 0, 1),
      brake: clamp(c.brake, 0, 1),
      handbrake: clamp(c.handbrake, 0, 1),
      steer: clamp(c.steer, -1, 1),
      selector: c.selector,
    };
  }

  resetVehicle(id: string, pose: VehiclePose): void {
    const body = this.body(id);
    body.current = initialState(body.spec, pose);
    body.previous = body.current;
    body.shiftTimer = 0;
  }

  stepAll(dt: number): void {
    for (const body of this.bodies.values()) this.step(body, dt);
  }

  interpolatedState(id: string, alpha: number): VehicleState {
    const { previous: a, current: b } = this.body(id);
    return {
      ...b,
      position: {
        x: lerp(a.position.x, b.position.x, alpha),
        y: lerp(a.position.y, b.position.y, alpha),
        z: lerp(a.position.z, b.position.z, alpha),
      },
      heading: lerpAngle(a.heading, b.heading, alpha),
      pitch: lerp(a.pitch, b.pitch, alpha),
      roll: lerp(a.roll, b.roll, alpha),
      steerAngle: lerp(a.steerAngle, b.steerAngle, alpha),
    };
  }

  private body(id: string): Body {
    const body = this.bodies.get(id);
    if (!body) throw new Error(`Unknown vehicle "${id}"`);
    return body;
  }

  private step(body: Body, dt: number): void {
    const { spec, controls } = body;
    const s = body.current;
    body.previous = s;
    const { gravity: g, airDensity, wetness } = this.environment;

    const ground = this.surface.sample(s.position.x, s.position.z, s.position.y + STEP_HEIGHT);
    if (!ground) {
      // Falling through a world that is still loading would be worse than waiting for it.
      body.current = { ...s, waitingForWorld: true };
      return;
    }

    const targetSteer = controls.steer * spec.steering.maxAngle;
    const steerStep = spec.steering.maxRate * dt;
    const steerAngle = s.steerAngle + clamp(targetSteer - s.steerAngle, -steerStep, steerStep);

    const grounded = s.position.y <= ground.height + 0.03;
    const forwardX = Math.sin(s.heading);
    const forwardZ = -Math.cos(s.heading);
    const rightX = -forwardZ;
    const rightZ = forwardX;
    // Uphill slope along the heading, from the surface normal.
    const n = ground.normal;
    const slope = grounded ? -(n.x * forwardX + n.z * forwardZ) / n.y : 0;
    const crossSlope = grounded ? -(n.x * rightX + n.z * rightZ) / n.y : 0;
    const pitch = Math.atan(slope);

    const surfaceGrip = SURFACE_GRIP[ground.surface];
    const mu = spec.tyres.peakGrip * lerp(surfaceGrip.dry, surfaceGrip.wet, wetness);
    const weight = spec.mass * g * Math.cos(pitch);
    const wheelLoads = tyreLoads(spec, weight, s.longitudinalAcceleration, s.lateralAcceleration);
    const frontLoad = wheelLoads[0] + wheelLoads[1];
    const rearLoad = wheelLoads[2] + wheelLoads[3];

    const { gear, rpm, driveForce } = this.drivetrain(body, s, dt);
    const { layout } = spec.drivetrain;
    const drivenLoad =
      layout === 'fwd' ? frontLoad : layout === 'rwd' ? rearLoad : frontLoad + rearLoad;

    let speed = s.speed;
    let ax = 0;
    if (grounded) {
      const drive = clamp(driveForce, -mu * drivenLoad, mu * drivenLoad);
      const drag =
        0.5 *
        airDensity *
        spec.aero.dragCoefficient *
        spec.aero.frontalArea *
        speed *
        Math.abs(speed);
      const grade = spec.mass * g * Math.sin(pitch);
      const brakeDemand = controls.brake * spec.brakes.maxForce;
      const braking =
        Math.min(brakeDemand * spec.brakes.frontBias, mu * frontLoad) +
        Math.min(
          brakeDemand * (1 - spec.brakes.frontBias) + controls.handbrake * weight,
          mu * rearLoad,
        );
      const resistance = braking + spec.tyres.rollingResistance * weight;

      const free = speed + ((drive - drag - grade) / spec.mass) * dt;
      const dv = (resistance / spec.mass) * dt;
      // Friction opposes motion and can hold the car still, but never reverse it.
      speed = Math.abs(free) <= dv ? 0 : free - Math.sign(free) * dv;
      ax = (speed - s.speed) / dt;
    }

    let yawRate = s.yawRate;
    let slipAngle = 0;
    if (grounded) {
      const { understeer } = spec.steering;
      const tan = Math.tan(steerAngle);
      const wanted = (speed * tan) / (spec.wheelbase + understeer * speed * speed);
      const limit = (mu * g) / Math.max(Math.abs(speed), 0.1);
      yawRate = clamp(wanted, -limit, limit);
      // The CG tracks at an angle to the heading. Its distance to the rear axle, as a fraction of
      // the wheelbase, equals the front axle's share of the weight.
      const tightness = Math.abs(wanted) > 1e-9 ? yawRate / wanted : 1;
      slipAngle =
        Math.atan(spec.frontWeightShare * tan) *
        tightness *
        (spec.wheelbase / (spec.wheelbase + understeer * speed * speed));
    }
    const heading = wrapAngle(s.heading + yawRate * dt);
    const course = heading + slipAngle;
    const horizontal = speed * Math.cos(pitch);

    let y = s.position.y;
    let verticalSpeed = s.verticalSpeed - g * dt;
    y += verticalSpeed * dt;
    const x = s.position.x + Math.sin(course) * horizontal * dt;
    const z = s.position.z - Math.cos(course) * horizontal * dt;
    const next = this.surface.sample(x, z, s.position.y + STEP_HEIGHT);
    let landed = false;
    // While driving, follow small drops (a descending ramp) instead of hopping down them.
    const followDepth = grounded ? 0.05 + Math.abs(horizontal) * dt * 0.3 : 0;
    if (next && y <= next.height + followDepth) {
      y = next.height;
      verticalSpeed = 0;
      landed = true;
    }

    body.current = {
      position: { x, y, z },
      heading,
      pitch: landed ? pitch : s.pitch,
      roll: landed ? -Math.atan(crossSlope) : s.roll,
      speed,
      verticalSpeed,
      yawRate,
      steerAngle,
      gear,
      engineRpm: rpm,
      longitudinalAcceleration: ax,
      lateralAcceleration: yawRate * speed,
      wheelLoads,
      grounded: landed,
      waitingForWorld: false,
      surface: ground.surface,
      roadId: ground.roadId,
    };
  }

  private drivetrain(
    body: Body,
    s: VehicleState,
    dt: number,
  ): { gear: number; rpm: number; driveForce: number } {
    const { spec, controls } = body;
    const { engine, drivetrain: d } = spec;
    body.shiftTimer = Math.max(0, body.shiftTimer - dt);
    let gear = s.gear;
    if (controls.selector === 'neutral') gear = 0;
    else if (controls.selector === 'reverse') gear = -1;
    else if (gear < 1) gear = 1;

    const ratioOf = (g: number) =>
      g === 0 ? 0 : (g < 0 ? -d.reverseRatio : d.forwardRatios[g - 1]) * d.finalDrive;
    const rpmAt = (g: number) =>
      Math.abs((s.speed / spec.wheelRadius) * ratioOf(g)) * (60 / (2 * Math.PI));

    if (gear > 0 && body.shiftTimer === 0) {
      if (rpmAt(gear) > d.upshiftRpm && gear < d.forwardRatios.length) {
        gear++;
        body.shiftTimer = d.shiftSeconds;
      } else if (gear > 1 && rpmAt(gear) < d.downshiftRpm && rpmAt(gear - 1) < d.upshiftRpm * 0.9) {
        gear--;
        body.shiftTimer = d.shiftSeconds;
      }
    }
    const wheelRpm = rpmAt(gear);
    const rpm = clamp(wheelRpm, engine.idleRpm, engine.redlineRpm);
    if (gear === 0 || body.shiftTimer > 0) return { gear, rpm, driveForce: 0 };

    const ratio = ratioOf(gear);
    const push = wheelRpm >= engine.redlineRpm ? 0 : torqueAt(engine.torqueCurve, rpm);
    const engineDrag =
      wheelRpm > engine.idleRpm
        ? engine.brakingTorque * (rpm / engine.redlineRpm) * (1 - controls.throttle)
        : 0;
    const direction = Math.sign(ratio);
    const wheelForce = (torque: number) => (torque * Math.abs(ratio)) / spec.wheelRadius;
    return {
      gear,
      rpm,
      driveForce:
        direction * wheelForce(push * controls.throttle) * d.efficiency -
        Math.sign(s.speed) * wheelForce(engineDrag),
    };
  }
}

export function torqueAt(curve: readonly [number, number][], rpm: number): number {
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    if (rpm <= curve[i][0]) {
      const [r0, t0] = curve[i - 1];
      const [r1, t1] = curve[i];
      return lerp(t0, t1, (rpm - r0) / (r1 - r0));
    }
  }
  return curve[curve.length - 1][1];
}

/** Quasi-static tyre loads: braking loads the front axle, cornering loads the outside wheels. */
export function tyreLoads(
  spec: VehicleSpec,
  weight: number,
  longitudinalAcceleration: number,
  lateralAcceleration: number,
): [number, number, number, number] {
  const pitchTransfer = (spec.mass * longitudinalAcceleration * spec.cgHeight) / spec.wheelbase;
  const front = clamp(weight * spec.frontWeightShare - pitchTransfer, 0, weight);
  const rear = weight - front;
  // Positive lateral acceleration is a right turn, which loads the left wheels.
  const rollTransfer = (spec.mass * lateralAcceleration * spec.cgHeight) / spec.trackWidth;
  const share = clamp(rollTransfer / weight, -0.5, 0.5);
  return [front * (0.5 + share), front * (0.5 - share), rear * (0.5 + share), rear * (0.5 - share)];
}

function initialState(spec: VehicleSpec, pose: VehiclePose): VehicleState {
  return {
    position: { ...pose.position },
    heading: pose.heading,
    pitch: 0,
    roll: 0,
    speed: 0,
    verticalSpeed: 0,
    yawRate: 0,
    steerAngle: 0,
    gear: 1,
    engineRpm: spec.engine.idleRpm,
    longitudinalAcceleration: 0,
    lateralAcceleration: 0,
    wheelLoads: tyreLoads(spec, spec.mass * DEFAULT_ENVIRONMENT.gravity, 0, 0),
    grounded: false,
    waitingForWorld: false,
    surface: null,
    roadId: null,
  };
}
