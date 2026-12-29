import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contains, toLocal, type BoundaryFile } from '../../scripts/area';
import { QUANTITIES, type DemFile, type Figure, type VerticalFile } from '../../scripts/heights';

const url = (path: string) => new URL(`../../${path}`, import.meta.url);
const read = (path: string) => readFileSync(url(path), 'utf8');
const json = <T>(path: string) => JSON.parse(read(path)) as T;

describe('Bangkok Prototype 01 vertical records', () => {
  const file = json<VerticalFile>('references/elevation/BKK-DDM-VERTICAL.json');
  const { figures } = json<{ figures: Figure[] }>(
    'references/elevation/BKK-DDM-PUBLISHED-FIGURES.json',
  );
  const ring = json<BoundaryFile>(
    'references/areas/BKK-DDM-BOUNDARY-02.geojson',
  ).features[0].geometry.coordinates[0].map(([lon, lat]) => toLocal({ lon, lat }));
  const hasReference = (id: string) => existsSync(url(`references/ref/${id}.json`));

  it('uses each id once and keeps OSM ids', () => {
    for (const list of [file.features, file.relationships]) {
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
      expect(new Set(list.map((x) => x.key)).size).toBe(list.length);
    }
    for (const x of [...file.features, ...file.relationships]) {
      expect(x.osm.length, x.id).toBeGreaterThan(0);
      for (const id of x.osm) expect(id).toMatch(/^(way|node)\/\d+$/);
    }
  });

  it('places everything inside the boundary, on roads that exist', () => {
    // A point where the boundary cut a road lies on the edge, so allow for rounding there.
    for (const f of file.features) {
      expect(contains(ring, toLocal(f.position)), f.id).toBe(true);
      if (f.road) expect(existsSync(url(`references/loc/${f.road}.json`)), f.road).toBe(true);
    }
    for (const r of file.relationships) {
      for (const p of r.points) expect(contains(ring, toLocal(p)), r.id).toBe(true);
      for (const id of [r.upper, r.lower]) {
        if (id.startsWith('LOC')) expect(existsSync(url(`references/loc/${id}.json`))).toBe(true);
      }
    }
  });

  it('never states a height without its source, method and error', () => {
    const all = [
      ...file.features.flatMap((f) => QUANTITIES.map((q) => ({ id: f.id, q, v: f.quantities[q] }))),
      ...file.relationships.map((r) => ({ id: r.id, q: 'separation', v: r.separation })),
    ];
    for (const { id, q, v } of all) {
      if (v.value === null) {
        expect(v, `${id} ${q}`).toMatchObject({ confidence: 'unknown', references: [] });
        continue;
      }
      expect(v.confidence, id).not.toBe('unknown');
      expect(v.references.length, id).toBeGreaterThan(0);
      expect(v.method && v.error, id).toBeTruthy();
      if (q.endsWith('Elevation')) expect(v.verticalDatum, id).toBeTruthy();
    }
  });

  it('puts the higher OSM layer on top, and agrees with the connection file', () => {
    for (const r of file.relationships) {
      if (r.kind === 'ramp joins elevated road') continue;
      expect(r.upperLayer ?? 0, r.id).toBeGreaterThanOrEqual(r.lowerLayer ?? 0);
      expect(r.orderConfidence).toBe(r.kind === 'order unclear' ? 'unknown' : 'estimated');
    }
    const { stacking } = json<{ stacking: { upper: string; lower: string }[] }>(
      'references/connections/BKK-DDM-CONNECTIONS.json',
    );
    const pairs = (list: { upper: string; lower: string }[]) =>
      [...new Set(list.map((s) => `${s.upper}>${s.lower}`))].sort();
    expect(
      pairs(file.relationships.filter((r) => r.kind === 'expressway structures crossing')),
    ).toEqual(pairs(stacking));
  });

  it('keeps published figures general and sourced', () => {
    for (const f of figures) {
      expect(hasReference(f.reference), f.id).toBe(true);
      expect(f.confidence).toBe('estimated');
      expect(f.scope && f.method && f.error && f.verticalDatum, f.id).toBeTruthy();
    }
    const ids = figures.map((f) => f.id);
    for (const f of file.features) for (const p of f.publishedFigures) expect(ids).toContain(p);
  });

  it('records the datum and source of every surface model', () => {
    const dem = json<DemFile>('references/elevation/BKK-DDM-DEM-SAMPLES.json');
    for (const m of dem.models) {
      expect(m.verticalDatum).toMatch(/^EGM/);
      expect(hasReference(m.reference)).toBe(true);
      for (const p of dem.points) expect(Number.isFinite(p[m.key])).toBe(true);
    }
  });

  it('draws and lists every structure and crossing', () => {
    const map = read('docs/maps/bangkok-prototype-01-heights.svg');
    const drawn = (attribute: string) =>
      [
        ...new Set([...map.matchAll(new RegExp(`${attribute}="([^"]+)"`, 'g'))].map((m) => m[1])),
      ].sort();
    expect(drawn('data-id')).toEqual(file.features.map((f) => f.id).sort());
    expect(drawn('data-relation')).toEqual(
      file.relationships
        .filter((r) => r.kind !== 'ramp joins elevated road')
        .map((r) => r.id)
        .sort(),
    );
    const doc = read('docs/BANGKOK_PROTOTYPE_01_STRUCTURE_HEIGHTS.md');
    for (const f of file.features) expect(doc).toContain(`| V${f.id.slice(-3)} `);
    for (const r of file.relationships) expect(doc).toContain(`| R${r.id.slice(-3)} `);
  });
});
