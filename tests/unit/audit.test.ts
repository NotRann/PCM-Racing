import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { auditProblems, loadAudit, loadContext, type AuditData } from '../../scripts/audit';
import { renderAudit } from '../../scripts/audit-report';

const root = new URL('../../', import.meta.url);
const context = loadContext(root);
const broken = (change: (d: AuditData) => void) => {
  const data = loadAudit(root);
  change(data);
  return auditProblems(data, context).join('\n');
};
const roadOf = (d: AuditData, n: string) =>
  d.readiness.features.find((f) => f.feature === `LOC-BKK-DDM-${n}`)!;

describe('final research audit', () => {
  it('passes every check', () => {
    expect(auditProblems(loadAudit(root), context)).toEqual([]);
  });

  it('refuses a confirmed connection without a recent independent view', () => {
    const open = (d: AuditData) => d.movements.turns.find((t) => t.status === 'UNCONFIRMED')!;
    expect(
      broken((d) => Object.assign(open(d), { status: 'CONFIRMED', observations: [] })),
    ).toContain('confirmed without a recent independent view');
    expect(broken((d) => (open(d).confidence = 'VERIFIED'))).toContain('named reviewer');
    expect(broken((d) => d.movements.turns.pop())).toContain('is not listed');
    expect(
      broken((d) => {
        const m = d.movements.movements.find((x) => x.status === 'UNCONFIRMED')!;
        Object.assign(m, { status: 'CONFIRMED', drive: 'REF-BKK-DDM-0031' });
      }),
    ).toContain('confirmed over an unconfirmed turn');
  });

  it('refuses a road that looks more ready than its evidence', () => {
    expect(broken((d) => (roadOf(d, '0005').status = 'READY'))).toContain('ready but blocked');
    expect(broken((d) => (roadOf(d, '0063').status = 'CONDITIONAL'))).toContain(
      'connections is UNKNOWN but not blocked',
    );
    expect(broken((d) => (roadOf(d, '0039').properties.direction = 'HIGH CONFIDENCE'))).toContain(
      'direction is HIGH CONFIDENCE, the record says unknown',
    );
    expect(broken((d) => (roadOf(d, '0063').blockers = []))).toContain('no blocker named');
    expect(broken((d) => (roadOf(d, '0001').evidence = []))).toContain('no evidence');
    expect(broken((d) => (d.readiness.zones[4].status = 'CONDITIONAL'))).toContain(
      'conditional in part',
    );
  });

  it('keeps package statuses honest', () => {
    const set = (n: number) => (d: AuditData) => {
      d.readiness.packages[n - 1].research = 'COMPLETED';
    };
    expect(broken(set(2))).toContain('package 2 cannot be complete');
    expect(broken(set(3))).toContain('package 3 cannot be complete');
    expect(broken(set(5))).toContain('package 5 produced no data');
    expect(broken((d) => d.readiness.packages.pop())).toContain('packages listed');
  });

  it('refuses unlicensed material, broken links and a false pass', () => {
    expect(
      broken((d) =>
        d.readiness.ready.push({ name: 'Frames', features: ['REF-BKK-DDM-0031'], why: 'x' }),
      ),
    ).toContain('is not licensed');
    expect(broken((d) => (d.readiness.ready[0].use = 'copy'))).toContain('needs permission');
    expect(broken((d) => d.gaps.gaps.pop())).toContain('unknown gap EVG');
    expect(broken((d) => (d.readiness.gates[0].result = 'PASS'))).toContain('cannot pass');
    expect(broken((d) => (d.readiness.recommendation.outcome = 1))).toContain('not ready');
  });

  it('has reports and a map that match the data', async () => {
    for (const [path, text] of await renderAudit(root, loadAudit(root)))
      expect(readFileSync(new URL(path, root), 'utf8'), path).toBe(text);
  });
});
