import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { EstimateFile } from '../../scripts/estimate-heights';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Bangkok Prototype 01 estimated heights', () => {
  const file = JSON.parse(
    read('references/elevation/BKK-DDM-ESTIMATED-PROFILE.json'),
  ) as EstimateFile;

  it('says plainly that it is an estimate', () => {
    expect(file.status).toBe('estimated');
    expect(file.warning).toMatch(/^DESIGN ESTIMATE/);
    expect(read('docs/BANGKOK_PROTOTYPE_01_ESTIMATED_HEIGHTS.md')).toContain('not survey data');
    for (const a of file.assumptions) expect(a.why.length, a.name).toBeGreaterThan(10);
  });

  it('keeps each value inside its range, and slopes and crossings within the rules', () => {
    for (const r of file.roads) {
      for (const s of r.stations) {
        expect(s.low, r.id).toBeLessThanOrEqual(s.height);
        expect(s.high, r.id).toBeGreaterThanOrEqual(s.height);
      }
    }
    expect(file.worstGrade.percent).toBeLessThanOrEqual(8);
    expect(file.smallestSpare.metres).toBeGreaterThanOrEqual(-0.05);
  });

  it('gives roads that share a point the same height', () => {
    const at = new Map<string, number>();
    for (const r of file.roads) {
      for (const s of [r.stations[0], r.stations.at(-1)!]) {
        const key = `${s.lat},${s.lon}`;
        expect(at.get(key) ?? s.height, `${r.id} ${key}`).toBe(s.height);
        at.set(key, s.height);
      }
    }
  });

  it('never leaks into the evidence file', () => {
    const { features } = JSON.parse(read('references/elevation/BKK-DDM-VERTICAL.json')) as {
      features: { quantities: Record<string, { value: number | null }> }[];
    };
    for (const f of features) {
      for (const q of Object.values(f.quantities)) expect(q.value).toBeNull();
    }
  });
});
