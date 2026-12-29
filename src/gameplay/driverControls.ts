import { smoothing } from '../core/math';
import type { VehicleControls } from '../physics/types';

/** What the driver is asking for, independent of the input device. */
export interface DriverIntent {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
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
    if (Math.abs(speed) < STANDSTILL) {
      if (intent.back && !intent.forward) this.reverse = true;
      if (intent.forward) this.reverse = false;
    }
    const accelerate = this.reverse ? intent.back : intent.forward;
    const slow = this.reverse ? intent.forward : intent.back;
    const approach = (value: number, target: number, timeConstant: number) =>
      value + (target - value) * smoothing(dt, timeConstant);
    this.throttle = approach(this.throttle, accelerate ? 1 : 0, 0.12);
    this.brake = approach(this.brake, slow ? 1 : 0, 0.08);
    const wanted = Number(intent.right) - Number(intent.left);
    this.steer = approach(this.steer, wanted, 0.1);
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
