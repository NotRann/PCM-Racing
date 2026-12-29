/** Physical description of a vehicle. Handling must come from these numbers, not special cases. */
export interface VehicleSpec {
  id: string;
  name: string;
  /** Kerb mass plus driver, kg. */
  mass: number;
  dimensions: { length: number; width: number; height: number };
  wheelbase: number;
  trackWidth: number;
  wheelRadius: number;
  /** Centre of gravity height above ground, m. */
  cgHeight: number;
  /** Share of static weight on the front axle, 0-1. */
  frontWeightShare: number;
  /** Driver's eye relative to ground, vehicle centre and centreline. +right: right-hand drive. */
  driverEye: { right: number; up: number; forward: number };
  tyres: {
    /** Peak friction coefficient on dry asphalt. */
    peakGrip: number;
    rollingResistance: number;
  };
  steering: {
    maxAngle: number;
    /** Road-wheel rate, rad/s. */
    maxRate: number;
    /** Understeer gradient, rad per m/s^2 of lateral acceleration. */
    understeer: number;
  };
  aero: { dragCoefficient: number; frontalArea: number };
  brakes: { maxForce: number; frontBias: number };
  engine: {
    /** [rpm, Nm] in ascending rpm. */
    torqueCurve: [number, number][];
    idleRpm: number;
    redlineRpm: number;
    /** Closed-throttle drag torque at redline, Nm. */
    brakingTorque: number;
  };
  suspension: {
    /** Body bounce frequency on each axle, Hz. */
    frontFrequency: number;
    rearFrequency: number;
    /** Share of critical damping. */
    damping: number;
    /** Extra roll stiffness from anti-roll bars, as a share of the springs' own. */
    antiRoll: number;
  };
  drivetrain: {
    layout: 'fwd' | 'rwd' | 'awd';
    /** Used by the wheel-level model only. */
    differential: 'open' | 'limited-slip' | 'locked';
    forwardRatios: number[];
    reverseRatio: number;
    finalDrive: number;
    efficiency: number;
    shiftSeconds: number;
    upshiftRpm: number;
    downshiftRpm: number;
  };
}

/** Returns human-readable problems; empty when the spec can be simulated. */
export function validateVehicleSpec(v: VehicleSpec): string[] {
  const problems: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) problems.push(message);
  };
  check(v.mass > 50 && v.mass < 60000, 'mass out of range');
  check(v.wheelbase > 0 && v.wheelbase < v.dimensions.length, 'wheelbase must fit the length');
  check(v.wheelRadius > 0.1 && v.wheelRadius < 1, 'wheelRadius out of range');
  check(v.cgHeight > 0 && v.cgHeight < v.dimensions.height, 'cgHeight must be inside the body');
  check(v.frontWeightShare > 0.2 && v.frontWeightShare < 0.8, 'frontWeightShare out of range');
  check(v.tyres.peakGrip > 0 && v.tyres.peakGrip < 2.5, 'peakGrip out of range');
  check(v.steering.maxAngle > 0 && v.steering.maxAngle < 1.2, 'steering angle out of range');
  check(v.brakes.maxForce > 0, 'brakes need force');
  const { frontFrequency, rearFrequency, damping, antiRoll } = v.suspension;
  check(
    [frontFrequency, rearFrequency].every((f) => f > 0.7 && f < 4),
    'suspension frequency out of range',
  );
  check(damping > 0.1 && damping < 1 && antiRoll >= 0, 'damping or roll stiffness out of range');
  const curve = v.engine.torqueCurve;
  check(
    curve.length >= 2 && curve.every((p, i) => i === 0 || p[0] > curve[i - 1][0]),
    'torque curve must have ascending rpm',
  );
  check(
    v.engine.idleRpm > 0 && v.engine.idleRpm < v.engine.redlineRpm,
    'idle must be below redline',
  );
  const ratios = v.drivetrain.forwardRatios;
  check(
    ratios.length > 0 && ratios.every((r, i) => r > 0 && (i === 0 || r < ratios[i - 1])),
    'forward ratios must be positive and descending',
  );
  check(
    v.drivetrain.downshiftRpm < v.drivetrain.upshiftRpm &&
      v.drivetrain.upshiftRpm <= v.engine.redlineRpm,
    'shift points must be ordered and below redline',
  );
  return problems;
}
