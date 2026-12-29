/**
 * Converts variable frame time into a whole number of fixed simulation steps.
 * `alpha` is the leftover fraction, used to interpolate rendered state.
 */
export class FixedStepClock {
  private accumulator = 0;
  /** Simulated time discarded because a frame exceeded `maxSteps`. */
  droppedSeconds = 0;

  constructor(
    readonly stepSeconds: number,
    readonly maxSteps: number,
  ) {
    if (!(stepSeconds > 0) || !(maxSteps >= 1)) throw new RangeError('Invalid fixed-step settings');
  }

  advance(frameSeconds: number, step: (dt: number) => void): { steps: number; alpha: number } {
    this.accumulator += Math.max(0, frameSeconds);
    let steps = 0;
    // The epsilon stops accumulated rounding from postponing a step that is due.
    while (this.accumulator >= this.stepSeconds - 1e-9 && steps < this.maxSteps) {
      step(this.stepSeconds);
      this.accumulator = Math.max(0, this.accumulator - this.stepSeconds);
      steps++;
    }
    if (this.accumulator >= this.stepSeconds) {
      const kept = this.accumulator % this.stepSeconds;
      this.droppedSeconds += this.accumulator - kept;
      this.accumulator = kept;
    }
    return { steps, alpha: this.accumulator / this.stepSeconds };
  }
}
