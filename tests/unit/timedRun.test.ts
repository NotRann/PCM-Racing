import { describe, expect, it } from 'vitest';
import {
  TimedRun,
  bestRun,
  formatTime,
  validateCourse,
  type RunEvent,
  type TimedCourse,
} from '../../src/gameplay/timedRun';
import { COURSES, SHOWCASE } from '../../world-data/bkk-ddm-01/roads';

const course: TimedCourse = {
  id: 'c', title: 'C', notice: 'A game', roadId: 'r', laneId: 'l', start: 0, checkpoints: [100, 200], finish: 300,
}; // prettier-ignore
const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

/** Drives the course at a steady speed and returns what happened. */
function drive(speed: number, store = memory(), dt = 1 / 30) {
  const run = new TimedRun(course, 'car', store);
  const events: RunEvent[] = [];
  let s = 0;
  for (let i = 0; i < 5000 && run.phase !== 'finished'; i++) {
    if (run.phase === 'running') s += speed * dt;
    const e = run.update(dt, s);
    if (e) events.push(e);
  }
  return { run, events };
}

describe('timed run', () => {
  it('counts down, passes the checkpoints in order and stops the clock at the finish', () => {
    const { run, events } = drive(20);
    expect(events.map((e) => e.kind)).toEqual(['go', 'checkpoint', 'checkpoint', 'finish']);
    expect(run.time).toBeCloseTo(15, 1);
    expect(run.splits[0]).toBeCloseTo(5, 1);
    expect(run.next).toBeNull();
  });

  it('gives the same time at any frame rate', () => {
    expect(drive(20, memory(), 1 / 144).run.time).toBeCloseTo(
      drive(20, memory(), 1 / 12).run.time,
      1,
    );
  });

  it('keeps the best time of each vehicle and compares later runs with it', () => {
    const store = memory();
    drive(20, store);
    const slower = drive(15, store).events.at(-1)!;
    expect(slower.best).toBe(false);
    expect(slower.delta).toBeCloseTo(5, 1);
    expect(drive(30, store).events.at(-1)!.best).toBe(true);
    expect(bestRun('c', 'car', store)!.time).toBeCloseTo(10, 1);
    expect(bestRun('c', 'bus', store)).toBeNull();
  });

  it('does not count jumps, other roads or driving backwards', () => {
    const run = new TimedRun(course, 'car', null);
    run.update(3.1, 0);
    run.update(0.1, 50);
    expect(run.update(0.1, 150)).toBeNull();
    run.update(0.1, null);
    expect(run.update(0.1, 101)).toBeNull();
    run.update(0.1, 90);
    expect(run.update(0.1, 101)?.kind).toBe('checkpoint');
  });

  it('survives a broken store', () => {
    const store = { getItem: () => '{broken', setItem: () => { throw new Error('full'); } }; // prettier-ignore
    expect(drive(20, store as never).run.phase).toBe('finished');
  });

  it('formats times', () => {
    expect(formatTime(42.3184)).toBe('0:42.318');
    expect(formatTime(61.05)).toBe('1:01.050');
  });

  it('offers a valid course over the finished stretch', () => {
    for (const c of COURSES) {
      expect(validateCourse(c)).toEqual([]);
      expect(c.start).toBeLessThan(SHOWCASE.from);
      expect(c.finish).toBeGreaterThan(SHOWCASE.to);
      expect(c.notice).toMatch(/not a real event/i);
    }
  });
});
