import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RULES, flat, linePieces, match, stations, stats, type Clip } from '../../scripts/position';
import {
  GATES,
  loadInputs,
  reconcile,
  reconciliationProblems,
  renderData,
  type Inputs,
  type Reconciled,
} from '../../scripts/reconciliation';
import { renderReconciliation } from '../../scripts/reconciliation-report';
import {
  DATUM_UNKNOWN,
  Heights,
  TARGETS,
  Z_UNKNOWN,
  findDiscontinuities,
  steps,
  type PublishedZ,
} from '../../scripts/vertical';

const root = new URL('../../', import.meta.url);
/** Breaks a fresh copy of the inputs, then of the results, and returns what the checks say. */
const broken = (input: (i: Inputs) => void, result: (r: Reconciled) => void = () => {}) => {
  const i = structuredClone(loadInputs(root));
  input(i);
  const r = structuredClone(reconcile(i));
  result(r);
  return reconciliationProblems(i, r).join('\n');
};
const keep = () => {};

/** A low road in two pieces, cut where a high road passes over it. The shared point has 18 m. */
const crossing = (): PublishedZ => {
  const touch = (line: string, at: number, its: string) => ({ line, at, z: 18, distance: 0, its });
  const line = (name: string, vertices: [number, number][], start: string[][], end: string[][]) => ({
    line: name,
    expressway: 'T',
    vertices,
    ends: [
      { end: 'start', touches: start.map(([l, its]) => touch(l, its === 'end' ? 100 : 0, its)) },
      { end: 'end', touches: end.map(([l, its]) => touch(l, its === 'end' ? 100 : 0, its)) },
    ],
  });
  return {
    extracted: '',
    reference: 'REF',
    sourceSha256: '0'.repeat(64),
    lines: [
      line('A', [[0, 9], [50, 10], [98, 10], [100, 18]], [], [['B', 'start'], ['C', 'end'], ['D', 'start']]),
      line('B', [[0, 18], [2, 10], [100, 9]], [['A', 'end'], ['C', 'end'], ['D', 'start']], []),
      line('C', [[0, 17], [100, 18]], [], [['A', 'end'], ['B', 'start'], ['D', 'start']]),
      line('D', [[0, 18], [100, 17]], [['A', 'end'], ['B', 'start'], ['C', 'end']], []),
    ],
    roads: [{ road: 'LOC-BKK-DDM-0001', lines: ['A', 'B'], stations: [] }],
    crossings: [],
    rails: [],
  };
}; // prettier-ignore

describe('steps in published heights', () => {
  it('finds steep steps, not steep or long climbs', () => {
    expect(steps([[0, 0], [10, 0.7], [20, 1.4]])).toEqual([]); // prettier-ignore
    expect(steps([[0, 0], [100, 8]])).toEqual([]); // prettier-ignore
    expect(steps([[0, 0], [2, 0.4]])).toEqual([]); // prettier-ignore
    expect(steps([[0, 10], [2, 18.5], [4, 18.5]])).toEqual([0]); // prettier-ignore
    expect(steps([[0, 10], [0, 12]])).toEqual([0]); // prettier-ignore
  });

  it('blames the shared point only when another road explains its height', () => {
    const data = crossing();
    const found = findDiscontinuities(data);
    expect(found.map((d) => [d.line, d.end, d.step, d.cause])).toEqual([
      ['A', 'end', 8, 'DATA_ERROR'],
      ['B', 'start', -8, 'DATA_ERROR'],
    ]);
    expect(found[0].feature).toBe('line end at a crossing in plan');
    // Without the road above, the cause is not known and nothing may be adjusted.
    for (const l of data.lines)
      for (const e of l.ends) e.touches = e.touches.filter((t) => !['C', 'D'].includes(t.line));
    const alone = findDiscontinuities(data);
    expect(alone.map((d) => d.cause)).toEqual(['UNKNOWN', 'UNKNOWN']);
    expect(new Heights(data, alone).adjusted('A', 99, ['A', 'B'])).toEqual({ z: 14, method: 'published' }); // prettier-ignore
  });

  it('keeps raw values and joins the road across the wrong point', () => {
    const data = crossing();
    const before = JSON.stringify(data);
    const h = new Heights(data, findDiscontinuities(data));
    expect(h.raw('A', 99)).toBe(14);
    expect(h.adjusted('A', 99, ['A', 'B'])).toEqual({ z: 10, method: 'bridged' });
    expect(h.adjusted('A', 60, ['A', 'B'])).toEqual({ z: 10, method: 'published' });
    // The next piece is not part of this road, so there is nothing to join to.
    expect(h.adjusted('A', 99, ['A'])).toEqual({ z: null, method: 'none' });
    expect(h.adjusted('C', 99, ['C', 'D']).z).toBeCloseTo(17.99);
    expect(JSON.stringify(data)).toBe(before);
  });
});

describe('position arithmetic', () => {
  it('turns degrees into metres in the projection of the game', () => {
    const [x, y] = flat(100.55, 13.75);
    expect(Math.hypot(x, y)).toBeLessThan(0.01);
    const [e, n] = [flat(100.551, 13.75)[0], flat(100.55, 13.751)[1]];
    expect(e).toBeCloseTo(108.15, 1);
    expect(n).toBeCloseTo(110.6, 1);
  });

  it('measures the side, and refuses other directions and distant lines', () => {
    const road = stations([[100.55, 13.75], [100.55, 13.751]]); // prettier-ignore
    expect(road[0].at).toBe(RULES.step / 2);
    const line = (lon: number, up: boolean) => {
      const c: [number, number, number][] = [[lon, 13.7495, 5], [lon, 13.7515, 5]]; // prettier-ignore
      return linePieces({ d: [{ a: { route: 'X' }, p: [{ i: 1, c: up ? c : c.reverse() }] }] } as Clip).get('X1')!; // prettier-ignore
    };
    const right = match(road[3], line(100.55002, true))!;
    expect(right.side).toBeCloseTo(2.16, 1);
    expect(right.z).toBe(5);
    expect(match(road[3], line(100.54998, true))!.side).toBeCloseTo(-2.16, 1);
    expect(match(road[3], line(100.55002, false))).toBeNull();
    expect(match(road[3], line(100.5504, true))).toBeNull();
  });

  it('gives the committed figures again from the committed offsets', () => {
    const { comparisons } = JSON.parse(
      readFileSync(new URL('references/verification/BKK-DDM-POSITION-COMPARISON.json', root), 'utf8'),
    ) as { comparisons: { road: string; offset: { median: number; p95: number }; samples: [number, number | null][] }[] }; // prettier-ignore
    const { uncertainty } = loadInputs(root);
    for (const c of comparisons) {
      const s = stats(c.samples.flatMap(([, v]) => (v === null ? [] : [Math.abs(v)])));
      expect(Math.abs(s.median - c.offset.median), c.road).toBeLessThan(0.1);
      const u = uncertainty.roads.find((r) => r.road === c.road)!;
      expect([u.median, u.p95], c.road).toEqual([c.offset.median, c.offset.p95]);
    }
  });
});

describe('package 10.3 records', () => {
  it('passes every check', () => {
    expect(broken(keep)).toBe('');
  });

  it('can be worked out again, byte for byte', () => {
    const input = loadInputs(root);
    for (const [path, text] of renderData(input, reconcile(input)))
      expect(readFileSync(new URL(path, root), 'utf8'), path).toBe(text);
  });

  it('has reports and drawings that match the data', async () => {
    for (const [path, text] of await renderReconciliation(root))
      expect(readFileSync(new URL(path, root), 'utf8'), path).toBe(text);
  });

  it('never changes a published height and adjusts only explained ones', () => {
    const r = reconcile(loadInputs(root));
    expect(r.discontinuities.counts).toMatchObject({ all: 50, dataErrors: 44, unknown: 6 });
    for (const p of r.profiles)
      for (const s of p.stations) if (s.raw !== s.adjusted) expect(s.method).not.toBe('published');
    expect(broken(keep, (x) => (x.discontinuities.records[0].from.z += 1))).toContain('published values were changed'); // prettier-ignore
    expect(broken(keep, (x) => (x.profiles[0].stations[60].adjusted! += 1))).toContain('changed without a method'); // prettier-ignore
    expect(
      broken(keep, (x) => (x.discontinuities.records.find((d) => d.cause === 'UNKNOWN')!.action = 'Left out')), // prettier-ignore
    ).toContain('adjusted without a known cause');
  });

  it('keeps profiles continuous where they claim to be', () => {
    const { vertical, profiles } = reconcile(loadInputs(root));
    for (const road of vertical.roads) {
      expect(road.steepestAdjustedPercent, road.road).toBeLessThan(8);
      const s = profiles.find((p) => p.road === road.road)!.stations;
      s.slice(1).forEach((x, i) => expect(x.at - s[i].at, road.road).toBe(10));
      expect(road.withAdjusted + s.filter((x) => x.adjusted === null).length).toBe(road.stations);
    }
  });

  it('keeps the datum unknown until there is evidence', () => {
    const { datum } = loadInputs(root);
    expect([datum.datumStatus, datum.zStatus]).toEqual([DATUM_UNKNOWN, Z_UNKNOWN]);
    expect(broken((i) => (i.datum.datumType = 'orthometric'))).toContain('status and values disagree'); // prettier-ignore
    expect(broken((i) => (i.datum.datumStatus = 'Ko Lak 1915'))).toContain('status and values disagree'); // prettier-ignore
    expect(broken((i) => (i.datum.zStatus = 'ROAD_SURFACE'))).toContain('needs a source');
    expect(broken((i) => (i.datum.findings[0].references = []))).toContain('no source');
    expect(
      broken(keep, (r) => (r.integrated.roads[0].gates.find((g) => g.gate === 'G4')!.result = 'PASS')), // prettier-ignore
    ).toContain('G4 cannot pass while the datum is unknown');
  });

  it('agrees on the order at all 16 crossings', () => {
    const { crossings } = reconcile(loadInputs(root)).vertical;
    expect(crossings).toHaveLength(16);
    for (const c of crossings) {
      expect(c.orderAgrees, c.relationship).toBe(true);
      expect(c.surfaceDifference).toBeGreaterThan(7);
      expect(c.surfaceDifference).toBeLessThan(10);
      if (c.mapLayers[0] !== null && c.mapLayers[1] !== null)
        expect(Number(c.mapLayers[0])).toBeGreaterThan(Number(c.mapLayers[1]));
    }
  });

  it('never calls a surface difference a clearance', () => {
    type Loose = { value: number | null };
    expect(
      broken(keep, (r) => ((r.vertical.crossings[0].clearance as Loose).value = 9.5)),
    ).toContain('clearance without a measurement');
    expect(
      broken(keep, (r) => ((r.rails.crossings[0].quantities.topOfRail as Loose).value = 1.2)),
    ).toContain('topOfRail without a source');
    expect(
      broken(keep, (r) => ((r.vertical.chaturathit.heightAboveGround as Loose).value = 4)),
    ).toContain('Chaturathit Road: height without a source');
    expect(
      broken(keep, (r) => (r.integrated.roads[2].gates.find((g) => g.gate === 'G7')!.result = 'PASS')), // prettier-ignore
    ).toContain('G7 cannot pass without a clearance');
  });

  it('claims no right without a licence text', () => {
    const exat = (i: Inputs) => i.sources.sources.find((s) => s.references.includes('REF-BKK-DDM-0033'))!; // prettier-ignore
    expect(broken((i) => (exat(i).rights.commercialUse = 'CONFIRMED'))).toContain('rights claimed without a licence text'); // prettier-ignore
    expect(broken((i) => (exat(i).rights.derivatives = 'probably'))).toContain('derivatives has no status'); // prettier-ignore
    expect(broken((i) => (exat(i).publisher = ''))).toContain('missing publisher');
    expect(
      broken((i) => (i.references.get('REF-BKK-DDM-0033')!.licence.commercialUse = true)),
    ).toContain('claims rights');
    expect(broken((i) => (i.sources.ownerApproval.status = 'GIVEN'))).toContain('needs a decision record'); // prettier-ignore
    const text = readFileSync(new URL('references/elevation/BKK-DDM-PUBLISHED-Z.json', root), 'utf8'); // prettier-ignore
    expect(text).not.toMatch(/100\.5\d{3}|13\.7\d{4}/);
  });

  it('covers every road with lane segments and admits what is missing', () => {
    const seg = (i: Inputs, n: number) => i.lanes.segments.filter((s) => s.road === TARGETS[0])[n];
    expect(broken((i) => (seg(i, 1).from += 20))).toContain('gap or overlap');
    expect(broken((i) => (seg(i, 6).to = 2500))).toContain('do not cover the road');
    expect(broken((i) => (seg(i, 1).throughLanes = null))).toContain(
      'must be UNKNOWN, and only that',
    );
    expect(broken((i) => (seg(i, 3).throughLanes = 4))).toContain(
      'no clear observation supports 4',
    );
    expect(broken((i) => (seg(i, 3).observations = []))).toContain('missing observation');
    expect(broken((i) => (i.lanes.roads[0].confidence = 'HIGH CONFIDENCE'))).toContain('differs from its weakest segment'); // prettier-ignore
    expect(broken((i) => (i.lanes.observations[0].url = 'https://example.com'))).toContain('no timestamp'); // prettier-ignore
    expect(
      broken((i) => {
        for (const o of [...i.lanes.observations, ...i.oldObservations]) o.published = '2020-01-01';
      }),
    ).toContain('no video of the last 24 months');
  });

  it('keeps the lane gate shut until another person has read the videos', () => {
    const g2 = (r: Reconciled) => r.integrated.roads[1].gates.find((g) => g.gate === 'G2')!;
    expect(g2(reconcile(loadInputs(root))).result).toBe('CONDITIONAL PASS');
    expect(broken(keep, (r) => (g2(r).result = 'PASS'))).toContain('before the second reading');
    expect(broken((i) => (i.secondReader.status = 'COMPLETED'))).toContain(
      'only a separate person',
    );
    expect(broken(keep, (r) => (r.integrated.roads[0].mayBeDriven = true))).toContain('opened by a research package'); // prettier-ignore
  });

  it('keeps gates, positions and overall results honest', () => {
    const r = reconcile(loadInputs(root));
    expect(r.integrated.roads.map((x) => x.road)).toEqual(TARGETS);
    expect(broken(keep, (x) => (x.integrated.roads[1].overall = 'PASS'))).toContain('hides a failed gate'); // prettier-ignore
    expect(broken(keep, (x) => x.integrated.roads[1].gates.pop())).toContain('not all listed');
    expect(broken(keep, (x) => (x.positions[0].strategy = 'RETAIN OSM'))).toContain('evidence does not support'); // prettier-ignore
    expect(broken(keep, (x) => (x.positions[1].classification = 'VERIFIED'))).toContain('does not make a position VERIFIED'); // prettier-ignore
    for (const x of r.integrated.roads) expect(x.gates).toHaveLength(Object.keys(GATES).length);
  });

  it('agrees with the other packages', () => {
    const i = loadInputs(root);
    expect([...i.drivable].sort()).toEqual(TARGETS);
    expect(i.turns.filter((t) => t.status === 'CONFIRMED')).toHaveLength(25);
    for (const x of reconcile(i).integrated.roads)
      for (const id of x.movements.unconfirmed) {
        const t = i.turns.find((y) => y.id === id)!;
        expect(i.drivable.has(t.from) && i.drivable.has(t.to), id).toBe(false);
      }
    expect(broken((x) => x.drivable.delete(TARGETS[3]))).toContain('not among the roads of the first version'); // prettier-ignore
  });
});
