import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderAssumptions } from '../../scripts/assumptions-report';
import { ASSUMPTIONS, assumption } from '../../src/world/data/assumptions/assumption-registry';
import {
  validateAssumptions,
  validateEvidenced,
  type Evidenced,
} from '../../src/world/data/assumptions/assumption-schema';
import { stretchAt, weakest } from '../../src/world/data/assumptions/world-evidence';
import { worldParameters } from '../../src/world/data/assumptions/world-parameters';

const value = (change: Partial<Evidenced<unknown>> = {}): Evidenced<unknown> => ({
  value: 3,
  unit: 'lanes',
  status: 'ESTIMATED',
  sources: ['ASM-001'],
  method: 'm',
  uncertainty: 'u',
  reviewed: '2026-12-29',
  independent: true,
  ...change,
});
const known = new Set(['ASM-001', 'REF-BKK-DDM-0031']);

describe('assumptions', () => {
  it('have a list in the documents that matches', async () => {
    const doc = new URL('../../docs/BANGKOK_PROTOTYPE_01_ASSUMPTIONS.md', import.meta.url);
    expect(readFileSync(doc, 'utf8')).toBe(await renderAssumptions());
  });

  it('are complete and never claim to be verified', () => {
    expect(validateAssumptions(ASSUMPTIONS)).toEqual([]);
    expect(ASSUMPTIONS.map((a) => a.status)).not.toContain('VERIFIED');
    const bad = { ...ASSUMPTIONS[0], value: 99, reviewed: '', status: 'VERIFIED' as 'ASSUMED' };
    expect(validateAssumptions([bad, ASSUMPTIONS[0]])).toHaveLength(4);
  });

  it('point to references that exist and are not excluded', () => {
    const files = new Set(
      readdirSync(new URL('../../references/ref/', import.meta.url), {
        recursive: true,
      }).map((f) => String(f).replace(/^.*\/|\.json$/g, '')),
    );
    for (const a of ASSUMPTIONS) for (const r of a.references) expect(files, r).toContain(r);
    const excluded = { ...ASSUMPTIONS[0], references: ['REF-BKK-DDM-0033'] };
    expect(validateAssumptions([excluded], ['REF-BKK-DDM-0033'])[0]).toContain('excluded');
  });

  it('can be changed one at a time, within their range', () => {
    const p = worldParameters({ deckDepth: 1.5 });
    expect(p.deckDepth).toBe(1.5);
    expect(p.laneWidth).toBe(assumption('ASM-001').value);
    expect(() => worldParameters({ laneWidth: 9 })).toThrow('outside');
    expect(() => assumption('ASM-999')).toThrow('Unknown');
  });

  it('keep a value from being trusted more than its sources', () => {
    expect(validateEvidenced('x', value(), known)).toEqual([]);
    expect(validateEvidenced('x', value({ status: 'HIGH_CONFIDENCE' }), known)[0]).toContain(
      'cannot be HIGH_CONFIDENCE',
    );
    expect(validateEvidenced('x', value({ sources: [] }), known)[0]).toContain('no source');
    expect(validateEvidenced('x', value({ value: null }), known)[0]).toContain('UNKNOWN');
    expect(validateEvidenced('x', value({ sources: ['REF-1'] }), known)[0]).toContain(
      'unknown source',
    );
    expect(weakest(['VERIFIED', 'ASSUMED', 'ESTIMATED'])).toBe('ASSUMED');
  });

  it('leave the excluded layer out of the game', () => {
    const files = ['world.ts', 'roads.ts', 'sources.ts', 'scenery.ts', 'vertical-profiles.json'];
    for (const f of files) {
      const text = readFileSync(
        new URL(`../../world-data/bkk-ddm-01/${f}`, import.meta.url),
        'utf8',
      );
      expect(text, f).not.toMatch(/PUBLISHED-Z|RECONCILED|REF-BKK-DDM-0033|exat-clip/);
    }
  });

  it('find the evidence for a station', () => {
    const lanes = value() as Evidenced<number | null>;
    const road = {
      stretches: [
        { from: 0, to: 50, lanes },
        { from: 60, to: 90, lanes },
      ],
    } as never;
    expect(stretchAt(road, 70)?.from).toBe(60);
    expect(stretchAt(road, 55)).toBeNull();
  });
});
