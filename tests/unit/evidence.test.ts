import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evidenceProblems, loadEvidence, type Evidence } from '../../scripts/evidence';
import { renderEvidence } from '../../scripts/evidence-report';
import { independentRecords } from '../../scripts/independent';
import { loadInputs } from '../../scripts/reconciliation';

const root = new URL('../../', import.meta.url);
const broken = (change: (e: Evidence) => void) => {
  const e = structuredClone(loadEvidence(root));
  change(e);
  return evidenceProblems(e).join('\n');
};

describe('package 10.4 evidence', () => {
  it('passes every check, and its pages match the data', async () => {
    const e = loadEvidence(root);
    expect(evidenceProblems(e)).toEqual([]);
    for (const [path, text] of await renderEvidence(root, e))
      expect(readFileSync(new URL(path, root), 'utf8'), path).toBe(text);
  });

  it('keeps booth channels, open channels and lanes apart', () => {
    const { summary } = loadEvidence(root).plaza;
    expect(summary).toEqual({ approachLanes: 4, physicalChannels: 10, availableChannels2026: 9, closedChannels2026: 1, lanesAfterPlaza: 3 }); // prettier-ignore
    expect(broken((e) => e.plaza.channels.pop())).toContain('do not add up');
    expect(broken((e) => (e.plaza.channels[9].stateIn2026 = 'AVAILABLE'))).toContain('do not add up'); // prettier-ignore
    expect(broken((e) => (e.plaza.segments[1].count = 7))).toContain('must be UNKNOWN, and only that'); // prettier-ignore
    expect(broken((e) => (e.plaza.segments[0].evidence[0].url = 'https://x'))).toContain('no timestamp'); // prettier-ignore
  });

  it('never calls the recheck independent', () => {
    expect(broken((e) => (e.review.independent = true))).toContain('may not be called independent');
    expect(broken((e) => (e.review.reviews[3].laneCount = 4))).toContain('disagrees with the lane list'); // prettier-ignore
    expect(broken((e) => e.review.reviews.pop())).toContain('does not cover every lane segment');
    expect(broken((e) => (e.review.reviews[0].changed = true))).toContain('change not explained');
  });

  it('keeps the skipped second reading blank, blind and tied to a decision', () => {
    expect(broken((e) => (e.packet.review.status = 'COMPLETED'))).toContain('separate person');
    expect(broken((e) => delete e.packet.review.decision)).toContain(
      'only a decision of the owner',
    );
    expect(broken((e) => (e.packet.review.status = 'PENDING'))).toContain('only a decision of the owner'); // prettier-ignore
    expect(broken((e) => (e.packet.review.reader = 'Someone'))).toContain('separate person');
    expect(broken((e) => (e.packet.items[4].answer.lanes = 3))).toContain('already answered');
    expect(broken((e) => (e.packet.items[4].place = 'Three lanes'))).toContain('gives the answer away'); // prettier-ignore
    const page = readFileSync(new URL('docs/BANGKOK_PROTOTYPE_01_SECOND_READER_PACKET.md', root), 'utf8'); // prettier-ignore
    expect(page).not.toMatch(/LANE_SELF_REVIEW|LANE_COMPLETION|TOLL_PLAZA/);
  });

  it('gives no height for Chaturathit Road without a usable picture', () => {
    const q = (e: Evidence) => e.chaturathit.quantities;
    for (const v of Object.values(q(loadEvidence(root)))) expect([v.value, v.status]).toEqual([null, 'UNKNOWN']); // prettier-ignore
    expect(broken((e) => Object.assign(q(e).undersideClearance, { value: 4, status: 'ESTIMATED' }))).toContain('without a usable picture'); // prettier-ignore
    expect(broken((e) => Object.assign(q(e).deckElevation, { value: 5, status: 'VERIFIED' }))).toContain('cannot make it VERIFIED'); // prettier-ignore
    expect(broken((e) => (e.chaturathit.pictures[0].verdict = 'USABLE'))).toContain('without a vehicle specification'); // prettier-ignore
    expect(broken((e) => (e.chaturathit.attempt.heightReported = 5))).toContain('a height is reported'); // prettier-ignore
  });
});

describe('exclusion of the EXAT layer', () => {
  it('marks history, and finds a use of the source anywhere', () => {
    const file = 'references/elevation/BKK-DDM-PUBLISHED-Z.json';
    const edit = (path: string, f: (s: string) => string) =>
      broken((e) => e.texts.set(path, f(e.texts.get(path)!)));
    expect(edit(file, (s) => s.replace('EXCLUDED FROM', 'FREE FOR'))).toContain('not marked');
    expect(broken((e) => e.texts.delete(file))).toContain('History may not be deleted');
    const now = 'references/audit/BKK-DDM-INTEGRATED-ROADS.json';
    expect(edit(now, (s) => `${s}REF-BKK-DDM-0033`)).toContain(`${now}: uses REF-BKK-DDM-0033`);
    const other = 'references/buildings/BKK-DDM-BUILDINGS.geojson';
    expect(edit(other, (s) => `${s}REF-BKK-DDM-0033`)).toContain('is not listed as history');
  });

  it('works out the current records without any excluded input', () => {
    const input = loadInputs(root);
    const { relationships, rails, lanes, turns, drivable, pictures, secondReader } = input;
    const only = { relationships, rails, lanes, turns, drivable, pictures, secondReader };
    const { integrated, clearances, rails: r } = independentRecords(only);
    expect(JSON.stringify([integrated, clearances, r])).not.toContain('REF-BKK-DDM-0033');
    expect(integrated.roads).toHaveLength(12);
    for (const x of integrated.roads) {
      expect(x.overall, x.road).toBe('FAIL');
      expect([x.mayBeBuilt, x.mayBeDriven]).toEqual([false, false]);
      const failed = x.gates.filter((g) => g.result === 'FAIL').map((g) => g.gate);
      expect(failed, x.road).toEqual(['G1', 'G4', 'G5', 'G7']);
      expect(x.gates.find((g) => g.gate === 'G2')!.result).not.toBe('PASS');
    }
  });

  it('is not known to the game', () => {
    for (const f of readdirSync(new URL('src/', root), { recursive: true })) {
      const path = `src/${String(f)}`;
      if (!/\.(ts|json)$/.test(path)) continue;
      expect(readFileSync(new URL(path, root), 'utf8'), path).not.toMatch(/REF-BKK-DDM-0033|PUBLISHED-Z|RECONCILED-PROFILES/); // prettier-ignore
    }
  });
});
