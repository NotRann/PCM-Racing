import { describe, expect, it } from 'vitest';
import { FixedStepClock } from '../../src/core/fixedStepClock';
import { lerpAngle, wrapAngle } from '../../src/core/math';
import { FrameProfiler, RollingStat, isOverBudget } from '../../src/core/performance';

describe('FixedStepClock', () => {
  it('runs the same number of steps whatever the frame rate', () => {
    for (const fps of [24, 60, 144, 240]) {
      const clock = new FixedStepClock(1 / 120, 12);
      let steps = 0;
      for (let i = 0; i < fps * 10; i++) clock.advance(1 / fps, () => steps++);
      expect(Math.abs(steps - 1200)).toBeLessThanOrEqual(1);
    }
  });

  it('caps work after a stall and records the time it dropped', () => {
    const clock = new FixedStepClock(0.01, 5);
    let steps = 0;
    const { alpha } = clock.advance(1, () => steps++);
    expect(steps).toBe(5);
    // Every second is simulated, dropped, or kept for the next frame.
    expect(clock.droppedSeconds + alpha * 0.01).toBeCloseTo(0.95, 9);
    expect(clock.droppedSeconds).toBeGreaterThan(0.9);
    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThanOrEqual(1);
  });

  it('rejects invalid settings', () => {
    expect(() => new FixedStepClock(0, 5)).toThrow(RangeError);
  });
});

describe('math', () => {
  it('interpolates angles the short way round', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    const mid = lerpAngle((350 * Math.PI) / 180, (10 * Math.PI) / 180, 0.5);
    expect(Math.abs(wrapAngle(mid))).toBeLessThan(1e-9);
  });
});

describe('performance measurement', () => {
  it('computes rolling mean and percentile over the window only', () => {
    const stat = new RollingStat(4);
    [100, 1, 2, 3, 4].forEach((v) => stat.push(v));
    expect(stat.mean).toBe(2.5);
    expect(stat.percentile(0.95)).toBe(4);
  });

  it('attributes time to phases', () => {
    const profiler = new FrameProfiler();
    expect(profiler.measure('physics', () => 42)).toBe(42);
    profiler.endFrame(16);
    expect(profiler.frame.mean).toBe(16);
    expect(profiler.cpu.mean).toBeCloseTo(profiler.phases.physics.mean, 9);
  });

  it('treats unavailable measurements as within budget', () => {
    expect(isOverBudget('drawCalls', null)).toBe(false);
    expect(isOverBudget('drawCalls', 1e6)).toBe(true);
  });
});
