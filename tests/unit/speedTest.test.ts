import { describe, expect, it } from 'vitest';
import { SpeedTest } from '../../src/gameplay/speedTest';

describe('speed test', () => {
  it('waits until the world has settled, then measures for the set time', () => {
    const t = new SpeedTest(2, 1);
    for (let i = 0; i < 100; i++) expect(t.add(50, true)).toBe(false);
    expect(t.progress).toBe(0);
    let n = 0;
    while (!t.add(20, false)) n++;
    expect(n).toBe(149);
    expect(t.result.fps).toBeCloseTo(50, 5);
    expect(t.result.frames).toBe(100);
  });

  it('measures a machine that never becomes idle, and reports slow frames', () => {
    const t = new SpeedTest(1, 0.1, 5);
    while (!t.add(t.progress > 0.4 && t.progress < 0.5 ? 200 : 25, true));
    expect(t.result.worstMs).toBe(200);
    expect(t.result.p95Ms).toBeLessThan(200);
  });
});
