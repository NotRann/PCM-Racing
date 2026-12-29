import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  classify,
  loadVerification,
  loadVerificationContext,
  verificationProblems,
  type VerificationContext,
  type VerificationData,
} from '../../scripts/verification';
import { renderVerification } from '../../scripts/verification-report';

const root = new URL('../../', import.meta.url);
const files = readdirSync(new URL('references/', root), { recursive: true })
  .map((f) => String(f).replaceAll('\\', '/'))
  .filter((f) => /\.json$/.test(f))
  .sort();
const broken = (change: (d: VerificationData, c: VerificationContext) => void) => {
  const data = loadVerification(root);
  const context = loadVerificationContext(root, files);
  change(data, context);
  return verificationProblems(data, context).join('\n');
};

describe('position and lane verification', () => {
  it('passes every check', () => {
    expect(broken(() => {})).toBe('');
  });

  it('checks sources and coordinate systems', () => {
    expect(broken((d) => (d.sources.sources[0].licence = ''))).toContain('without licence');
    expect(broken((d) => (d.sources.sources[0].url = ''))).toContain('missing url');
    expect(broken((d) => (d.sources.sources[0].crs = 'EPSG:24047'))).toContain(
      'coordinate systems of source and comparison differ',
    );
    expect(broken((d) => (d.sources.sources[1].id = d.sources.sources[0].id))).toContain(
      'duplicate id',
    );
    expect(broken((d) => (d.sources.sources[0].independentOfOsm = 'NO'))).toContain(
      'not independent',
    );
  });

  it('refuses accuracy that the evidence does not show', () => {
    expect(broken((d) => (d.positions.roads[1].classification = 'VERIFIED'))).toContain(
      'VERIFIED is not supported',
    );
    expect(broken((d) => (d.positions.roads[2].classification = 'HIGH CONFIDENCE'))).toContain(
      'the evidence gives UNKNOWN',
    );
    expect(broken((d) => (d.positions.roads[0].classification = 'CERTAIN'))).toContain(
      'invalid confidence',
    );
    expect(broken((d) => (d.positions.roads[0].uncertaintyMetres = null))).toContain(
      'missing uncertainty',
    );
    expect(broken((d) => (d.comparison.uncertainty.indicativeMetres = 0))).toContain(
      'comparison: missing uncertainty',
    );
    expect(broken((d) => (d.comparison.comparisons[0].offset.max = Number.NaN))).toContain(
      'impossible offsets',
    );
    expect(broken((d) => d.comparison.comparisons[0].samples.reverse())).toContain('out of order');
  });

  it('gives VERIFIED only against a source of known accuracy', () => {
    const c = {
      ...loadVerification(root).comparison.comparisons[1],
      stations: 30,
      matched: 30,
      offset: { mean: 0.2, median: 0.2, p95: 0.4, max: 0.5, rmse: 0.3 },
    };
    expect(classify(c, null).level).toBe('HIGH CONFIDENCE');
    expect(classify(c, 0.4).level).toBe('VERIFIED');
    expect(classify(c, 3).level).toBe('HIGH CONFIDENCE');
    expect(classify({ ...c, matched: 20 }, null).level).toBe('ESTIMATED');
    expect(classify(undefined, null).level).toBe('UNKNOWN');
  });

  it('checks lane observations', () => {
    const o = (d: VerificationData) => d.lanes.observations[2];
    expect(broken((d) => (o(d).published = null))).toContain('no video date');
    expect(broken((d) => (o(d).at = 0))).toContain('no timestamp');
    expect(broken((d) => (o(d).throughLanes = 4))).toContain('conflicting lane counts');
    expect(broken((d) => (o(d).throughLanes = null))).toContain('must be UNKNOWN');
    expect(broken((d) => (d.lanes.roads[0].confidence = 'HIGH CONFIDENCE'))).toContain(
      'more certain than its weakest section',
    );
    expect(
      broken((d) => {
        for (const x of d.lanes.observations) x.published = '2020-01-01';
      }),
    ).toContain('no video of the last 24 months');
  });

  it('protects the four owner decisions', () => {
    type Decided = { by: string; decision: string }[];
    expect(
      broken((_, c) => ((c.decisions as unknown as Decided)[2].decision = 'The world shows 2027.')),
    ).toBe('the four owner decisions were changed');
    expect(broken((_, c) => (c.boundary.precision = 'verified'))).toContain('approximate status');
    expect(broken((_, c) => (c.boundary.geometry = {}))).toContain('boundary was moved');
    expect(
      broken((_, c) => (c.turns.find((t) => t.status === 'UNCONFIRMED')!.status = 'CONFIRMED')),
    ).toContain('a movement status was changed');
    const mark = (c: VerificationContext, n: string) =>
      (c.readiness.find((f) => f.feature === `LOC-BKK-DDM-${n}`)!.firstVersion = 'drivable');
    expect(broken((_, c) => mark(c, '0062'))).toContain('ordinary street is marked drivable');
    expect(broken((_, c) => mark(c, '0016'))).toContain('unconfirmed road is drivable');
  });

  it('has reports and a map that match the data', async () => {
    for (const [path, text] of await renderVerification(root))
      expect(readFileSync(new URL(path, root), 'utf8'), path).toBe(text);
  });
});
