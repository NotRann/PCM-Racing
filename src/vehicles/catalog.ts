import type { VehicleSpec } from './spec';

/**
 * Generic engineering vehicles with plausible class-typical numbers. They are not measurements of
 * any production model.
 */
export const COMPACT_SEDAN: VehicleSpec = {
  id: 'compact-sedan',
  name: 'Sedan (original design)',
  mass: 1210,
  dimensions: { length: 4.62, width: 1.79, height: 1.45 },
  wheelbase: 2.7,
  trackWidth: 1.56,
  wheelRadius: 0.325,
  cgHeight: 0.54,
  frontWeightShare: 0.61,
  driverEye: { right: 0.36, up: 1.17, forward: 0.12 },
  tyres: { peakGrip: 0.95, rollingResistance: 0.012 },
  steering: { maxAngle: 0.6, maxRate: 0.9, understeer: 0.0035 },
  aero: { dragCoefficient: 0.29, frontalArea: 2.15 },
  brakes: { maxForce: 13500, frontBias: 0.68 },
  engine: {
    torqueCurve: [
      [800, 95],
      [2000, 128],
      [4200, 145],
      [5500, 138],
      [6500, 118],
    ],
    idleRpm: 800,
    redlineRpm: 6500,
    brakingTorque: 32,
  },
  suspension: { frontFrequency: 1.35, rearFrequency: 1.5, damping: 0.34, antiRoll: 0.45 },
  drivetrain: {
    layout: 'fwd',
    differential: 'open',
    forwardRatios: [3.55, 1.95, 1.3, 0.95, 0.76],
    reverseRatio: 3.3,
    finalDrive: 4.1,
    efficiency: 0.9,
    shiftSeconds: 0.35,
    upshiftRpm: 6100,
    downshiftRpm: 2200,
  },
};

export const DOUBLE_CAB_PICKUP: VehicleSpec = {
  id: 'double-cab-pickup',
  name: 'Double-cab pickup (original design, RHD)',
  mass: 2010,
  dimensions: { length: 5.32, width: 1.87, height: 1.8 },
  wheelbase: 3.09,
  trackWidth: 1.64,
  wheelRadius: 0.385,
  cgHeight: 0.74,
  frontWeightShare: 0.56,
  driverEye: { right: 0.38, up: 1.5, forward: 0.12 },
  tyres: { peakGrip: 0.82, rollingResistance: 0.015 },
  steering: { maxAngle: 0.58, maxRate: 0.7, understeer: 0.0065 },
  aero: { dragCoefficient: 0.4, frontalArea: 2.85 },
  brakes: { maxForce: 18500, frontBias: 0.66 },
  engine: {
    torqueCurve: [
      [750, 200],
      [1600, 400],
      [2800, 400],
      [3600, 320],
      [4400, 210],
    ],
    idleRpm: 750,
    redlineRpm: 4400,
    brakingTorque: 60,
  },
  suspension: { frontFrequency: 1.4, rearFrequency: 1.75, damping: 0.32, antiRoll: 0.35 },
  drivetrain: {
    layout: 'rwd',
    differential: 'open',
    forwardRatios: [3.6, 2.09, 1.49, 1.0, 0.69, 0.58],
    reverseRatio: 3.73,
    finalDrive: 3.91,
    efficiency: 0.86,
    shiftSeconds: 0.4,
    upshiftRpm: 3700,
    downshiftRpm: 1500,
  },
};

/**
 * Mid-size grand tourer with rear-wheel drive. Its body is the licensed concept car named in
 * docs/ASSETS.md, so the outer sizes follow that model; the technical numbers are class-typical.
 */
export const CONCEPT_COUPE: VehicleSpec = {
  id: 'concept-coupe',
  name: 'Concept coupé (fictional, centre seat)',
  mass: 1495,
  dimensions: { length: 4.37, width: 2.2, height: 1.16 },
  wheelbase: 2.8,
  trackWidth: 1.95,
  wheelRadius: 0.38,
  cgHeight: 0.45,
  frontWeightShare: 0.5,
  driverEye: { right: 0, up: 0.985, forward: 0.14 },
  tyres: { peakGrip: 1.08, rollingResistance: 0.012 },
  steering: { maxAngle: 0.6, maxRate: 1.1, understeer: 0.0022 },
  aero: { dragCoefficient: 0.31, frontalArea: 2.05 },
  brakes: { maxForce: 19500, frontBias: 0.61 },
  engine: {
    torqueCurve: [
      [850, 210],
      [1800, 365],
      [4600, 380],
      [6000, 345],
      [7000, 285],
    ],
    idleRpm: 850,
    redlineRpm: 7000,
    brakingTorque: 48,
  },
  suspension: { frontFrequency: 1.75, rearFrequency: 1.9, damping: 0.42, antiRoll: 0.7 },
  drivetrain: {
    layout: 'rwd',
    differential: 'limited-slip',
    forwardRatios: [4.38, 2.75, 1.9, 1.45, 1.18, 1.0, 0.83, 0.67],
    reverseRatio: 3.5,
    finalDrive: 3.15,
    efficiency: 0.9,
    shiftSeconds: 0.16,
    upshiftRpm: 6700,
    downshiftRpm: 1700,
  },
};

export const VEHICLE_CATALOG: Record<string, VehicleSpec> = {
  [CONCEPT_COUPE.id]: CONCEPT_COUPE,
  [COMPACT_SEDAN.id]: COMPACT_SEDAN,
  [DOUBLE_CAB_PICKUP.id]: DOUBLE_CAB_PICKUP,
};
