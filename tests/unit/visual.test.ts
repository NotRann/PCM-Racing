import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AREAS, COLUMNS, SUBJECTS, type VisualFile } from '../../scripts/visual-report';
import type { VideoFile } from '../../scripts/video-report';

const url = (path: string) => new URL(`../../${path}`, import.meta.url);
const read = (path: string) => readFileSync(url(path), 'utf8');

describe('Bangkok Prototype 01 visual catalogue', () => {
  const file = JSON.parse(read('references/ground-level/BKK-DDM-VISUAL.json')) as VisualFile;
  const { references } = file;
  const ids = references.map((r) => r.id);

  it('has unique ids and links, with a creator and a licence for each', () => {
    expect(new Set(ids).size).toBe(ids.length);
    const links = [
      ...references.flatMap((r) => [r.url, ...r.alsoAt]),
      ...file.notUsed.map((n) => n.url),
    ];
    expect(new Set(links).size).toBe(links.length);
    for (const r of references) {
      expect(r.creator && r.licence.name && r.licence.reuse && r.where && r.use, r.id).toBeTruthy();
      expect(r.taken ?? r.published, r.id).toMatch(/^\d{4}/);
      // Only the photographs are openly licensed.
      expect(r.licence.proof !== '', r.id).toBe(r.kind === 'photograph');
    }
  });

  it('uses only known subjects, cells and roads, and valid coordinates', () => {
    const subjects: string[] = Object.values(SUBJECTS).flat();
    for (const r of references) {
      for (const s of r.subjects) expect(subjects, r.id).toContain(s);
      for (const [area, column] of r.cells) {
        expect(AREAS).toContain(area);
        expect(COLUMNS).toContain(column);
      }
      for (const id of r.roads) expect(existsSync(url(`references/loc/${id}.json`))).toBe(true);
      if (r.position) {
        expect(Math.abs(r.position.lat - 13.76)).toBeLessThan(0.05);
        expect(Math.abs(r.position.lon - 100.55)).toBeLessThan(0.05);
      }
    }
  });

  it('never counts an unplaced or general picture as coverage', () => {
    for (const r of references.filter((r) => r.cells.length > 0)) {
      expect(r.locationConfidence, r.id).not.toBe('uncertain');
      expect(['corridor', 'nearby'], r.id).toContain(r.scope);
    }
    for (const r of references.filter((r) => r.scope === 'corridor')) {
      expect(r.locationConfidence, r.id).not.toBe('uncertain');
    }
  });

  it('rates every cell and backs each rating with references', () => {
    for (const area of AREAS) {
      for (const column of COLUMNS) {
        const backing = references.filter((r) =>
          r.cells.some(([a, c]) => a === area && c === column),
        ).length;
        const { rating } = file.matrix[area][column];
        if (rating === 'none') expect(backing).toBe(0);
        else expect(backing, `${area} ${column}`).toBeGreaterThan(rating === 'good' ? 2 : 0);
      }
    }
    for (const r of file.recurring) {
      expect(r.seenIn.length).toBeGreaterThan(1);
      for (const id of r.seenIn) expect(ids).toContain(id);
    }
  });

  it('includes every work package 4 video once', () => {
    const { videos } = JSON.parse(read('references/video/BKK-DDM-VIDEO.json')) as VideoFile;
    const linked = references.flatMap((r) => r.reference ?? []);
    expect(linked.sort()).toEqual(videos.map((v) => v.reference).sort());
  });
});
