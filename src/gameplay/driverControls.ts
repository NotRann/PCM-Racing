import { smoothing } from '../core/math';
import type { VehicleControls } from '../physics/types';

/** What the driver is asking for, independent of the input device. */
export interface DriverIntent {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  /** Analogue steering, -1 to 1; used instead of the keys when it is not 0. */
  steer?: number;
  /** Analogue pedals, 0 to 1. */
  gas?: number;
  brakePedal?: number;
}

/** Speed at which full keyboard steering is halved. */
const STEER_REFERENCE_SPEED = 9;
const STANDSTILL = 0.4;

/**
 * Turns on/off keys into pedal and wheel positions. Steering is reduced with speed here, as an
 * input aid; the physics model itself receives an ordinary wheel position.
 */
export class DriverControls {
  private throttle = 0;
  private brake = 0;
  private steer = 0;
  private reverse = false;

  update(intent: DriverIntent, speed: number, dt: number): VehicleControls {
    const forward = Math.max(Number(intent.forward), intent.gas ?? 0);
    const back = Math.max(Number(intent.back), intent.brakePedal ?? 0);
    if (Math.abs(speed) < STANDSTILL) {
      if (back > 0.1 && forward < 0.1) this.reverse = true;
      if (forward > 0.1) this.reverse = false;
    }
    const accelerate = this.reverse ? back : forward;
    const slow = this.reverse ? forward : back;
    const approach = (value: number, target: number, timeConstant: number) =>
      value + (target - value) * smoothing(dt, timeConstant);
    this.throttle = approach(this.throttle, accelerate, 0.12);
    this.brake = approach(this.brake, slow, 0.08);
    const keys = Number(intent.right) - Number(intent.left);
    const wanted = intent.steer || keys;
    // Letting go returns the wheel faster than a key turns it.
    this.steer = approach(this.steer, wanted, wanted === 0 ? 0.08 : 0.13);
    return {
      throttle: this.throttle,
      brake: this.brake,
      handbrake: intent.handbrake ? 1 : 0,
      steer: this.steer / (1 + (speed / STEER_REFERENCE_SPEED) ** 2),
      selector: this.reverse ? 'reverse' : 'drive',
    };
  }

  reset(): void {
    this.throttle = this.brake = this.steer = 0;
    this.reverse = false;
  }
}
