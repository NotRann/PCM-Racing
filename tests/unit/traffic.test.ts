import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  amount,
  loadEvidenceIds,
  loadTraffic,
  trafficProblems,
  type TrafficData,
} from '../../scripts/traffic';
import { DOCS, renderTraffic } from '../../scripts/traffic-report';

const root = new URL('../../', import.meta.url);
const evidence = loadEvidenceIds(root, readdirSync(new URL('references/ref/', root)));
const load = () => loadTraffic(root);
/** Breaks a fresh copy of the data and returns what the checks say. */
const broken = (change: (d: TrafficData) => void) => {
  const data = load();
  change(data);
  return trafficProblems(data, evidence).join('\n');
};

describe('Thai traffic-control standards', () => {
  it('passes every check', () => {
    expect(trafficProblems(load(), evidence)).toEqual([]);
  });

  it('covers every code of the national notice for regulatory and warning signs', () => {
    const codes = new Set(load().signs.items.map((s) => s.code));
    for (let i = 1; i <= 55; i++) expect(codes).toContain(`บ.${i}`);
    for (let i = 1; i <= 74; i++) expect(codes).toContain(`ต.${i}`);
    for (let i = 1; i <= 26; i++) expect(codes).toContain(`ตก.${i}`);
  });

  it('claims nothing as verified and gives no signal timing for a place', () => {
    const text = readdirSync(new URL('references/traffic/', root))
      .map((f) => readFileSync(new URL(`references/traffic/${f}`, root), 'utf8'))
      .join('');
    expect(text).not.toContain('"VERIFIED"');
    expect(text).not.toMatch(/"(lat|lon|position|coordinates)"/);
    expect(load().signals.items.some((s) => /cycle|green time/i.test(s.nameEn))).toBe(false);
  });

  it('catches bad records', () => {
    const first = (d: TrafficData) => d.markings.items[0];
    expect(broken((d) => (d.signs.items[1].id = d.signs.items[0].id))).toContain('duplicate id');
    expect(broken((d) => (d.signs.items[1].code = d.signs.items[0].code))).toContain(
      'duplicate sign code',
    );
    expect(broken((d) => (first(d).source = 'TRS-TH-999'))).toContain('unknown source');
    expect(broken((d) => (first(d).dimensions[0].page = ''))).toContain('no page');
    expect(broken((d) => (first(d).description = 'A line 10 cm wide'))).toContain(
      'measurement hidden in text',
    );
    expect(broken((d) => (first(d).dimensions[0].confidence = 'ESTIMATED'))).toContain(
      'without a method',
    );
    expect(broken((d) => (first(d).dimensions[0].confidence = 'UNKNOWN'))).toContain(
      'UNKNOWN but has a value',
    );
    expect(broken((d) => (first(d).dimensions[0].value = null))).toContain('no value');
    expect(broken((d) => (first(d).dimensions[0].value = 0))).toContain('looks like a default');
    expect(broken((d) => (first(d).confidence = 'VERIFIED'))).toContain('named reviewer');
    expect(broken((d) => (d.sources.sources[0].licence.terms = ''))).toContain('licence terms');
    expect(broken((d) => (d.sources.sources[0].url = 'manual.pdf'))).toContain('bad link');
    expect(broken((d) => (d.sources.sources[0].published = '2561'.slice(0, 3)))).toContain(
      'bad date',
    );
    expect(broken((d) => (d.sources.sources[0].published = null))).toContain('undated');
    const supplier = (d: TrafficData) =>
      d.equipment.items.find((e) => e.basis === 'supplier-specific')!;
    expect(broken((d) => (supplier(d).basis = 'officially specified'))).toContain(
      'presented as official',
    );
    const seen = (d: TrafficData) =>
      d.equipment.items.find((e) => e.basis === 'commonly observed')!;
    expect(broken((d) => (seen(d).evidence = []))).toContain('observed without evidence');
  });

  it('writes amounts in words', () => {
    const base = load().markings.items[0].dimensions[0];
    expect(amount({ ...base, value: 10, unit: 'cm' })).toBe('10 cm');
    expect(amount({ ...base, value: null, min: 1, max: 2, unit: 'm' })).toBe('1 to 2 m');
    expect(amount({ ...base, value: null, min: 3, unit: 'count' })).toBe('at least 3');
    expect(amount({ ...base, value: null })).toBe('UNKNOWN');
  });

  it('has documents and diagrams that match the data', async () => {
    const files = await renderTraffic(root, load());
    expect(files.size).toBe(Object.keys(DOCS).length + 6);
    for (const [path, text] of files) {
      expect(existsSync(new URL(path, root)), path).toBe(true);
      expect(readFileSync(new URL(path, root), 'utf8') === text, `${path} is out of date`).toBe(
        true,
      );
      if (path.endsWith('.svg')) {
        expect(text).toContain('not an official engineering drawing');
        expect(text).not.toMatch(/<image|href=|NaN|undefined/);
      }
    }
  });
});
