import { clamp, lerp, lerpAngle, wrapAngle } from '../core/math';
import { validateVehicleSpec, type VehicleSpec } from '../vehicles/spec';
import { boxContact, wallContact, type Contact } from './contacts';
import { DEFAULT_ENVIRONMENT, SURFACE_GRIP, torqueAt } from './preliminaryPhysics';
import type {
  CollisionQuery,
  PhysicsEnvironment,
  PhysicsSystem,
  SurfaceKind,
  SurfaceQuery,
  SurfaceSample,
  VehicleControls,
  VehiclePose,
  VehicleState,
  WheelState,
} from './types';

const SUBSTEPS = 4;
const CLIMB = 0.6;
/** Slip at which a tyre grips best: along (ratio) and across (tangent of the slip angle). */
const PEAK = { along: 0.1, across: 0.13 };
const SHAPE = 1.45;
const STIFFNESS = Math.tan(Math.PI / (2 * SHAPE));
/** Below this speed slip is measured against a fixed speed, which keeps a standing car calm. */
const SLOW = 2.5;
const WHEEL_INERTIA_PER_KG = 0.00085;
const ENGINE_INERTIA = 0.16;
const RESTITUTION = 0.12;
const WALL_FRICTION = 0.28;
const MAX_TRAVEL = 0.13;

const IDLE: VehicleControls = {
  throttle: 0,
  brake: 0,
  handbrake: 0,
  steer: 0,
  selector: 'drive',
};

interface Wheel {
  /** From the centre of gravity, metres. */
  forward: number;
  right: number;
  staticLoad: number;
  spring: number;
  damper: number;
  steered: boolean;
  driven: boolean;
  omega: number;
  rotation: number;
  load: number;
  travel: number;
  slip: number;
  ground: SurfaceSample | null;
  brakeRelease: number;
}

interface Body {
  spec: VehicleSpec;
  controls: VehicleControls;
  wheels: Wheel[];
  yawInertia: number;
  pitchInertia: number;
  rollInertia: number;
  /** Centre of gravity on the ground plane, and height of the body's reference plane. */
  x: number;
  z: number;
  y: number;
  heading: number;
  pitch: number;
  roll: number;
  vx: number;
  vz: number;
  vy: number;
  yawRate: number;
  pitchRate: number;
  rollRate: number;
  steerAngle: number;
  gear: number;
  rpm: number;
  shiftTimer: number;
  sinceShift: number;
  ax: number;
  ay: number;
  impact: number;
  previous: VehicleState;
  current: VehicleState;
}

/** Grip as a share of the maximum, for slip measured in units of its peak. */
export const gripCurve = (slip: number): number => Math.sin(SHAPE * Math.atan(STIFFNESS * slip));

/**
 * Wheel-level model: four sprung wheels, each with its own load, spin and combined slip; engine,
 * gearbox and differential; anti-lock brakes and traction control; collisions as impulses. Nothing
 * is animated: the renderer shows what these numbers say.
 */
export class WheelPhysics implements PhysicsSystem {
  readonly modelName = 'wheel-level';
  private readonly bodies = new Map<string, Body>();

  constructor(
    private readonly surface: SurfaceQuery,
    private readonly collisions: CollisionQuery | null = null,
    readonly environment: PhysicsEnvironment = { ...DEFAULT_ENVIRONMENT },
  ) {}

  addVehicle(id: string, spec: VehicleSpec, pose: VehiclePose): void {
    if (this.bodies.has(id)) throw new Error(`Vehicle "${id}" already exists`);
    const problems = validateVehicleSpec(spec);
    if (problems.length > 0) throw new Error(`Invalid vehicle ${spec.id}: ${problems.join('; ')}`);
    this.bodies.set(id, this.createBody(spec, pose));
  }

  removeVehicle(id: string): void {
    this.bodies.delete(id);
  }

  setControls(id: string, c: VehicleControls): void {
    const body = this.body(id);
    body.controls = {
      throttle: clamp(c.throttle, 0, 1),
      brake: clamp(c.brake, 0, 1),
      handbrake: clamp(c.handbrake, 0, 1),
      steer: clamp(c.steer, -1, 1),
      selector: c.selector,
      manual: c.manual ?? false,
      // A press lasts until a step has used it.
      shift: c.shift || body.controls.shift || 0,
    };
  }

  resetVehicle(id: string, pose: VehiclePose): void {
    this.bodies.set(id, this.createBody(this.body(id).spec, pose));
  }

  stepAll(dt: number): void {
    for (const body of this.bodies.values()) this.step(body, dt);
  }

  interpolatedState(id: string, alpha: number): VehicleState {
    const { previous: a, current: b } = this.body(id);
    const mix = (k: 'pitch' | 'roll' | 'steerAngle' | 'engineRpm') => lerp(a[k], b[k], alpha);
    return {
      ...b,
      position: {
        x: lerp(a.position.x, b.position.x, alpha),
        y: lerp(a.position.y, b.position.y, alpha),
        z: lerp(a.position.z, b.position.z, alpha),
      },
      heading: lerpAngle(a.heading, b.heading, alpha),
      pitch: mix('pitch'),
      roll: mix('roll'),
      steerAngle: mix('steerAngle'),
      engineRpm: mix('engineRpm'),
      wheels: b.wheels!.map((w, i) => ({
        rotation: lerp(a.wheels![i].rotation, w.rotation, alpha),
        travel: lerp(a.wheels![i].travel, w.travel, alpha),
        slip: w.slip,
      })),
    };
  }

  private body(id: string): Body {
    const body = this.bodies.get(id);
    if (!body) throw new Error(`Unknown vehicle "${id}"`);
    return body;
  }

  private createBody(spec: VehicleSpec, pose: VehiclePose): Body {
    const { mass, wheelbase, trackWidth, frontWeightShare: share, dimensions: d } = spec;
    const g = this.environment.gravity;
    const wheels = [0, 1, 2, 3].map((i): Wheel => {
      const front = i < 2;
      const staticMass = (mass * (front ? share : 1 - share)) / 2;
      const w = 2 * Math.PI * (front ? spec.suspension.frontFrequency : spec.suspension.rearFrequency); // prettier-ignore
      const { layout } = spec.drivetrain;
      return {
        forward: front ? wheelbase * (1 - share) : -wheelbase * share,
        right: (i % 2 === 0 ? -1 : 1) * (trackWidth / 2),
        staticLoad: staticMass * g,
        spring: staticMass * w * w,
        damper: 2 * spec.suspension.damping * staticMass * w,
        steered: front,
        driven: layout === 'awd' || (layout === 'fwd') === front,
        omega: 0,
        rotation: 0,
        load: staticMass * g,
        travel: 0,
        slip: 0,
        ground: null,
        brakeRelease: 0,
      };
    });
    const offset = this.centreOffset(spec);
    const body: Body = {
      spec,
      controls: IDLE,
      wheels,
      yawInertia: (mass * (d.length ** 2 + d.width ** 2)) / 12,
      pitchInertia: (mass * (d.length ** 2 + d.height ** 2)) / 13,
      rollInertia: (mass * (d.width ** 2 + d.height ** 2)) / 11,
      x: pose.position.x + Math.sin(pose.heading) * offset,
      z: pose.position.z - Math.cos(pose.heading) * offset,
      y: pose.position.y,
      heading: pose.heading,
      pitch: 0,
      roll: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      yawRate: 0,
      pitchRate: 0,
      rollRate: 0,
      steerAngle: 0,
      gear: 1,
      rpm: spec.engine.idleRpm,
      shiftTimer: 0,
      sinceShift: 10,
      ax: 0,
      ay: 0,
      impact: 0,
      previous: null!,
      current: null!,
    };
    body.current = this.describe(body, false);
    body.previous = body.current;
    return body;
  }

  /** Distance from the middle of the wheelbase forward to the centre of gravity. */
  private centreOffset(spec: VehicleSpec): number {
    return (spec.frontWeightShare - 0.5) * spec.wheelbase;
  }

  private step(b: Body, dt: number): void {
    b.previous = b.current;
    const sin = Math.sin(b.heading);
    const cos = Math.cos(b.heading);
    for (const w of b.wheels) {
      const x = b.x + sin * w.forward + cos * w.right;
      const z = b.z - cos * w.forward + sin * w.right;
      const height = b.y + b.pitch * w.forward - b.roll * w.right;
      w.ground = this.surface.sample(x, z, height + CLIMB);
      if (!w.ground) {
        // Falling through a world that is still loading would be worse than waiting for it.
        b.current = { ...b.current, waitingForWorld: true };
        return;
      }
    }
    const targetSteer = b.controls.steer * b.spec.steering.maxAngle;
    const most = b.spec.steering.maxRate * dt;
    b.steerAngle += clamp(targetSteer - b.steerAngle, -most, most);
    this.changeGear(b, dt);
    b.impact = Math.max(0, b.impact - dt * 40);
    for (let i = 0; i < SUBSTEPS; i++) this.advance(b, dt / SUBSTEPS);
    this.collide(b);
    b.current = this.describe(b, true);
  }

  private changeGear(b: Body, dt: number): void {
    const { drivetrain: d, engine, wheelRadius } = b.spec;
    const c = b.controls;
    b.shiftTimer = Math.max(0, b.shiftTimer - dt);
    b.sinceShift += dt;
    const wanted = c.selector === 'neutral' ? 0 : c.selector === 'reverse' ? -1 : null;
    const before = b.gear;
    if (wanted !== null) b.gear = wanted;
    else if (b.gear < 1) b.gear = 1;
    else if (b.shiftTimer === 0) {
      const speed = Math.abs(this.speeds(b).along);
      const rpmIn = (gear: number) =>
        ((speed / wheelRadius) * d.forwardRatios[gear - 1] * d.finalDrive * 60) / (2 * Math.PI);
      const top = d.forwardRatios.length;
      if (c.manual) {
        const gear = clamp(b.gear + (c.shift ?? 0), 1, top);
        if (rpmIn(gear) < engine.redlineRpm * 1.02) b.gear = gear;
      } else {
        // The harder the throttle, the longer the gearbox holds a gear.
        const press = c.throttle ** 1.5;
        const up = lerp(engine.idleRpm * 2.1, d.upshiftRpm, press);
        const down = lerp(engine.idleRpm * 1.35, d.downshiftRpm * 1.5, press);
        if (b.gear < top && rpmIn(b.gear) > up && b.sinceShift > 0.4) b.gear++;
        else if (
          b.gear > 1 &&
          b.sinceShift > 0.6 &&
          (rpmIn(b.gear) < down || (c.throttle > 0.85 && rpmIn(b.gear - 1) < d.upshiftRpm * 0.82))
        ) {
          b.gear--;
        }
      }
    }
    c.shift = 0;
    if (b.gear !== before) {
      b.shiftTimer = d.shiftSeconds;
      b.sinceShift = 0;
    }
  }

  private speeds(b: Body): { along: number; across: number } {
    const sin = Math.sin(b.heading);
    const cos = Math.cos(b.heading);
    return { along: b.vx * sin - b.vz * cos, across: b.vx * cos + b.vz * sin };
  }

  /** Torque at each driven wheel, and the inertia that the engine adds to it. */
  private engine(b: Body, dt: number): { torque: number; inertia: number } {
    const { engine: e, drivetrain: d } = b.spec;
    const driven = b.wheels.filter((w) => w.driven);
    const ratio =
      b.gear === 0
        ? 0
        : (b.gear < 0 ? -d.reverseRatio : d.forwardRatios[b.gear - 1]) * d.finalDrive;
    const spin = driven.reduce((s, w) => s + w.omega, 0) / driven.length;
    const coupled = (spin * ratio * 60) / (2 * Math.PI);
    const { throttle } = b.controls;
    // A slipping converter lets the engine run up while the car is slow.
    const stall = e.idleRpm + throttle * (e.redlineRpm * 0.33 - e.idleRpm * 0.6);
    const free = ratio === 0 || b.shiftTimer > 0;
    const target = free
      ? ratio === 0
        ? lerp(e.idleRpm, e.redlineRpm * 0.95, throttle)
        : Math.max(e.idleRpm, coupled)
      : Math.max(e.idleRpm, stall, coupled);
    const pace = free ? 4 : coupled >= stall ? 40 : 9;
    b.rpm += (clamp(target, 0, e.redlineRpm * 1.03) - b.rpm) * Math.min(1, dt * pace);
    if (free) return { torque: 0, inertia: 0 };
    const push = coupled > e.redlineRpm ? 0 : torqueAt(e.torqueCurve, b.rpm) * throttle;
    const drag = e.brakingTorque * clamp(coupled / e.redlineRpm, 0, 1.2) * (1 - throttle);
    return {
      torque: ((push * d.efficiency - drag) * ratio) / driven.length,
      inertia: (ENGINE_INERTIA * ratio * ratio) / driven.length,
    };
  }

  private advance(b: Body, dt: number): void {
    const { spec, controls: c, wheels } = b;
    const { gravity: g, airDensity, wetness } = this.environment;
    const sin = Math.sin(b.heading);
    const cos = Math.cos(b.heading);
    const { along: u, across: v } = this.speeds(b);
    const { torque, inertia: engineInertia } = this.engine(b, dt);
    const wheelInertia = spec.mass * WHEEL_INERTIA_PER_KG * (spec.wheelRadius / 0.33) ** 2;
    const R = spec.wheelRadius;

    let forceAlong = 0;
    let forceAcross = 0;
    let lift = 0;
    let yaw = 0;
    let pitch = 0;
    let roll = 0;

    // Springs and dampers.
    for (const w of wheels) {
      const ground = w.ground!;
      const n = ground.normal;
      const slope = -(n.x * sin - n.z * cos) / n.y;
      const cross = -(n.x * cos + n.z * sin) / n.y;
      const corner = b.y + b.pitch * w.forward - b.roll * w.right;
      const cornerSpeed = b.vy + b.pitchRate * w.forward - b.rollRate * w.right;
      const travel = ground.height - corner;
      const speed = u * slope + v * cross - cornerSpeed;
      const stop = Math.abs(travel) > MAX_TRAVEL ? (Math.abs(travel) - MAX_TRAVEL) * 8 : 0;
      w.travel = clamp(travel, -MAX_TRAVEL, MAX_TRAVEL);
      w.load = Math.max(
        0,
        w.staticLoad + w.spring * (travel + (travel > 0 ? stop : 0)) + w.damper * speed,
      );
      if (travel < -0.16) w.load = 0;
    }
    for (const i of [0, 2]) {
      const bar =
        spec.suspension.antiRoll * wheels[i].spring * (wheels[i].travel - wheels[i + 1].travel);
      const shift = clamp(bar, -wheels[i + 1].load, wheels[i + 1].load) / 2;
      if (wheels[i].load + shift > 0 && wheels[i + 1].load - shift > 0) {
        wheels[i].load += shift;
        wheels[i + 1].load -= shift;
      }
    }

    const driven = wheels.filter((w) => w.driven);
    const meanSpin = driven.reduce((s, w) => s + w.omega, 0) / driven.length;
    const lock =
      spec.drivetrain.differential === 'open'
        ? 0
        : spec.drivetrain.differential === 'locked'
          ? 400
          : 60;

    wheels.forEach((w, i) => {
      const ground = w.ground!;
      const angle = w.steered ? b.steerAngle : 0;
      const cs = Math.cos(angle);
      const ss = Math.sin(angle);
      const wu = u - b.yawRate * w.right;
      const wv = v + b.yawRate * w.forward;
      const rolling = wu * cs + wv * ss;
      const sliding = -wu * ss + wv * cs;
      const grip = SURFACE_GRIP[ground.surface];
      const fade = 1 - 0.07 * (w.load / w.staticLoad - 1);
      const mu = spec.tyres.peakGrip * lerp(grip.dry, grip.wet, wetness) * fade;
      const reference = Math.max(Math.abs(rolling), SLOW);
      const along = (w.omega * R - rolling) / reference / PEAK.along;
      const across = -sliding / reference / PEAK.across;
      const slip = Math.hypot(along, across);
      const limit = mu * w.load;
      const share = slip > 1e-6 ? gripCurve(slip) / slip : SHAPE * STIFFNESS;
      const fx = limit * share * along;
      const fy = limit * share * across;
      w.slip = slip;

      // Wheel spin, solved implicitly: the tyre is a very stiff link at low speed.
      let drive = w.driven ? torque + (meanSpin - w.omega) * lock : 0;
      if (w.driven && c.throttle > 0 && along * Math.sign(b.gear) > 1.3) {
        drive *= 1.3 / (along * Math.sign(b.gear));
      }
      const inertia = wheelInertia + (w.driven ? engineInertia : 0);
      const stiffness = (limit * share * R) / (reference * PEAK.along);
      const damping = inertia + dt * stiffness * R;
      let omega = w.omega + (dt * (drive - fx * R)) / damping;
      const service =
        c.brake *
        spec.brakes.maxForce *
        R *
        0.5 *
        (i < 2 ? spec.brakes.frontBias : 1 - spec.brakes.frontBias);
      // Anti-lock: let go while the wheel slips too much, then build up again.
      const locking = along * Math.sign(rolling) < -1.15 && Math.abs(rolling) > 2;
      w.brakeRelease = clamp(w.brakeRelease + (locking ? 30 : -9) * dt, 0, 0.75);
      const hand = i >= 2 ? c.handbrake * spec.mass * g * 0.55 * R : 0;
      const brake = service * (1 - w.brakeRelease) + hand;
      const resist = brake + spec.tyres.rollingResistance * w.load * R;
      const stop = (dt * resist) / damping;
      omega = Math.abs(omega) <= stop ? 0 : omega - Math.sign(omega) * stop;
      w.omega = omega;
      w.rotation += omega * dt;

      const px = fx * cs - fy * ss;
      const py = fx * ss + fy * cs;
      // The road pushes along its own normal, which is what pulls a car downhill.
      const n = ground.normal;
      const hx = (w.load * n.x) / n.y;
      const hz = (w.load * n.z) / n.y;
      forceAlong += px + hx * sin - hz * cos;
      forceAcross += py + hx * cos + hz * sin;
      lift += w.load;
      yaw += py * w.forward - px * w.right;
      pitch += w.load * w.forward + px * spec.cgHeight;
      roll += -w.load * w.right - py * spec.cgHeight;
    });

    const speed = Math.hypot(u, v);
    const drag = 0.5 * airDensity * spec.aero.dragCoefficient * spec.aero.frontalArea * speed;
    forceAlong -= drag * u;
    forceAcross -= drag * v * 2;

    const ax = forceAlong / spec.mass;
    const ay = forceAcross / spec.mass;
    b.ax += (ax - b.ax) * Math.min(1, dt * 25);
    b.ay += (ay - b.ay) * Math.min(1, dt * 25);
    b.vx += (ax * sin + ay * cos) * dt;
    b.vz += (-ax * cos + ay * sin) * dt;
    b.vy += (lift / spec.mass - g) * dt;
    b.yawRate += (yaw / b.yawInertia) * dt;
    b.pitchRate += (pitch / b.pitchInertia) * dt;
    b.rollRate += (roll / b.rollInertia) * dt;

    // Tyres at rest stick; without this a parked car would creep down a ramp.
    const holding = c.brake > 0.05 || c.handbrake > 0.05 || c.throttle < 0.02;
    if (holding && Math.hypot(b.vx, b.vz) < 0.12 && Math.abs(b.yawRate) < 0.05) {
      b.vx = b.vz = b.yawRate = 0;
      if (c.throttle < 0.02) for (const w of wheels) w.omega = 0;
    }

    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.y += b.vy * dt;
    b.heading = wrapAngle(b.heading + b.yawRate * dt);
    b.pitch = clamp(b.pitch + b.pitchRate * dt, -0.6, 0.6);
    b.roll = clamp(b.roll + b.rollRate * dt, -0.6, 0.6);
    // The body never sinks through the road, however hard the landing.
    const floor = Math.max(...wheels.map((w) => w.ground!.height)) - 0.22;
    if (b.y < floor) {
      b.y = floor;
      b.vy = Math.max(0, b.vy);
    }
  }

  private collide(b: Body): void {
    const query = this.collisions;
    if (!query) return;
    const { length, width } = b.spec.dimensions;
    const box = () => {
      const o = this.centreOffset(b.spec);
      return {
        x: b.x - Math.sin(b.heading) * o,
        z: b.z + Math.cos(b.heading) * o,
        heading: b.heading,
        halfLength: length / 2,
        halfWidth: width / 2,
      };
    };
    const reach = Math.hypot(length, width) / 2 + 1;
    for (const wall of query.walls(b.x, b.z, b.y, reach)) {
      const hit = wallContact(box(), wall);
      if (hit) this.bounce(b, hit, 0, 0, Infinity);
    }
    for (const o of query.obstacles(b.x, b.z, b.y, reach + 8)) {
      const hit = boxContact(box(), o);
      if (!hit) continue;
      const vx = Math.sin(o.heading) * o.speed;
      const vz = -Math.cos(o.heading) * o.speed;
      const j = this.bounce(b, hit, vx, vz, o.mass);
      if (j > 0) query.push(o.id, (-hit.nx * j) / o.mass, (-hit.nz * j) / o.mass);
    }
  }

  /** Applies an impulse at a contact and returns its size along the normal. */
  private bounce(b: Body, c: Contact, vx: number, vz: number, mass: number): number {
    const rx = c.x - b.x;
    const rz = c.z - b.z;
    const share = mass === Infinity ? 1 : mass / (mass + b.spec.mass);
    b.x += c.nx * c.depth * share;
    b.z += c.nz * c.depth * share;
    // Heading grows clockwise seen from above, so a point moves by yawRate × (-rz, rx).
    const px = b.vx - b.yawRate * rz - vx;
    const pz = b.vz + b.yawRate * rx - vz;
    const closing = px * c.nx + pz * c.nz;
    if (closing >= 0) return 0;
    const inverse = 1 / b.spec.mass + 1 / mass;
    const arm = (nx: number, nz: number) => rx * nz - rz * nx;
    const kn = inverse + arm(c.nx, c.nz) ** 2 / b.yawInertia;
    const j = (-(1 + RESTITUTION) * closing) / kn;
    const tx = -c.nz;
    const tz = c.nx;
    const slide = px * tx + pz * tz;
    const kt = inverse + arm(tx, tz) ** 2 / b.yawInertia;
    const f = clamp(-slide / kt, -WALL_FRICTION * j, WALL_FRICTION * j);
    const ix = c.nx * j + tx * f;
    const iz = c.nz * j + tz * f;
    b.vx += ix / b.spec.mass;
    b.vz += iz / b.spec.mass;
    b.yawRate += arm(ix, iz) / b.yawInertia;
    b.impact = Math.max(b.impact, -closing);
    return j;
  }

  private describe(b: Body, simulated: boolean): VehicleState {
    const { along, across } = this.speeds(b);
    const offset = this.centreOffset(b.spec);
    const loads = b.wheels.map((w) => w.load) as [number, number, number, number];
    const main = b.wheels[0].ground;
    return {
      position: {
        x: b.x - Math.sin(b.heading) * offset,
        y: b.y - b.pitch * offset,
        z: b.z + Math.cos(b.heading) * offset,
      },
      heading: b.heading,
      pitch: b.pitch,
      roll: b.roll,
      speed: along,
      lateralSpeed: across,
      verticalSpeed: b.vy,
      yawRate: b.yawRate,
      steerAngle: b.steerAngle,
      gear: b.gear,
      engineRpm: b.rpm,
      longitudinalAcceleration: b.ax,
      lateralAcceleration: b.ay,
      wheelLoads: loads,
      grounded: simulated && loads.some((l) => l > 0),
      waitingForWorld: false,
      surface: (main?.surface ?? null) as SurfaceKind | null,
      roadId: b.wheels.find((w) => w.ground?.roadId)?.ground?.roadId ?? null,
      wheels: b.wheels.map((w): WheelState => ({
        rotation: w.rotation,
        travel: w.travel,
        slip: w.slip,
      })),
      impact: b.impact,
    };
  }
}
