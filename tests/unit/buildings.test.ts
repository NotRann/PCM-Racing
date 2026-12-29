import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contains, ringProblems, toLocal, type BoundaryFile } from '../../scripts/area';
import {
  CATEGORIES,
  CONFIDENCE,
  MASSING,
  massingOf,
  type BuildingFile,
  type MetadataFile,
  type RelationFile,
  type RoadsideRecord,
} from '../../scripts/buildings';
import type { VisualFile } from '../../scripts/visual-report';

const url = (path: string) => new URL(`../../${path}`, import.meta.url);
const read = (path: string) => readFileSync(url(path), 'utf8');
const json = <T>(path: string) => JSON.parse(read(path)) as T;
const DIR = 'references/buildings/BKK-DDM-';

describe('Bangkok Prototype 01 buildings', () => {
  const file = json<BuildingFile>(`${DIR}BUILDINGS.geojson`);
  const meta = json<MetadataFile>(`${DIR}BUILDING-METADATA.json`);
  const { items } = json<{ items: RoadsideRecord[] }>(`${DIR}ROADSIDE-STRUCTURES.json`);
  const relations = json<RelationFile>(`${DIR}BUILDING-RELATIONSHIPS.json`);
  const pictures = json<VisualFile>('references/ground-level/BKK-DDM-VISUAL.json').references;
  const ring = json<BoundaryFile>(
    'references/areas/BKK-DDM-BOUNDARY-02.geojson',
  ).features[0].geometry.coordinates[0].map(([lon, lat]) => toLocal({ lon, lat }));
  const ids = new Set(file.features.map((f) => f.id));

  it('has unique ids and OSM ids, in the declared coordinate system', () => {
    expect(file.crs).toContain('CRS84');
    expect(ids.size).toBe(file.features.length);
    expect(new Set(file.features.map((f) => f.properties.osm)).size).toBe(ids.size);
    for (const f of file.features) {
      expect(f.id).toMatch(/^BLD-BKK-DDM-\d{4}$/);
      expect(f.properties.osm).toMatch(/^(way|relation)\/\d+$/);
      expect(Math.abs(f.properties.lon - 100.55)).toBeLessThan(0.04);
      expect(Math.abs(f.properties.lat - 13.764)).toBeLessThan(0.04);
    }
  });

  it('has closed outlines with an area, and the right zone', () => {
    for (const f of file.features) {
      if (f.geometry.type === 'Point') {
        expect(f.properties.zone).toBe('skyline');
        continue;
      }
      const line = f.geometry.coordinates[0];
      expect(line.length, f.id).toBeGreaterThan(3);
      expect(line[0]).toEqual(line.at(-1));
      expect(f.properties.footprint, f.id).toBeGreaterThan(0);
      const points = line.map(([lon, lat]) => toLocal({ lon, lat }));
      if (points.length < 40) expect(ringProblems(points), f.id).toEqual([]);
      if (points.some((p) => contains(ring, p))) expect(f.properties.zone, f.id).toBe('inside');
      if (f.properties.zone === 'context') expect(f.properties.distance).toBeLessThanOrEqual(150);
    }
  });

  it('uses only known categories, classes and confidence labels', () => {
    for (const f of file.features) {
      const p = f.properties;
      expect(CATEGORIES).toContain(p.category);
      expect(MASSING).toContain(p.massing);
      expect(CONFIDENCE).toContain(p.categoryConfidence);
      expect(p.massing, f.id).toBe(massingOf(meta.buildings[f.id]?.floors?.value ?? null));
    }
  });

  it('keeps floors and heights apart, sourced and plausible', () => {
    expect(meta.defaults.height).toMatchObject({ value: null, confidence: 'UNKNOWN' });
    for (const [id, b] of Object.entries(meta.buildings)) {
      expect(ids.has(id), id).toBe(true);
      for (const fact of [b.floors, b.height, b.roofType, b.materials, b.built]) {
        if (!fact) continue;
        expect(fact.value, id).not.toBeNull();
        expect(['HIGH CONFIDENCE', 'ESTIMATED'], id).toContain(fact.confidence);
        expect(fact.method, id).toBeTruthy();
        expect(fact.references.length, id).toBeGreaterThan(0);
        if (fact.confidence === 'HIGH CONFIDENCE')
          expect(fact.references.length).toBeGreaterThan(1);
      }
      if (b.floors) {
        expect(Number.isInteger(b.floors.value)).toBe(true);
        expect(b.floors.value).toBeGreaterThan(0);
        expect(b.floors.value).toBeLessThan(120);
      }
      if (b.height) {
        const { value, low, high, kind, method } = b.height;
        expect(value, id).toBeGreaterThan(2);
        expect(value, id).toBeLessThan(330);
        if (low !== null) expect(low, id).toBeLessThanOrEqual(value!);
        if (high !== null) expect(high, id).toBeGreaterThanOrEqual(value!);
        if (kind === 'from floors') {
          expect(method, id).toContain('assumed');
          expect(value! / b.floors!.value!, id).toBeGreaterThan(2.5);
        }
      }
    }
  });

  it('refers only to sources that exist and state a licence', () => {
    const cited = new Set([
      ...file.features.flatMap((f) => f.properties.references),
      ...items.flatMap((i) => i.references),
      ...relations.references,
      ...Object.values(meta.buildings).flatMap((b) => [
        ...(b.pictures ?? []),
        ...[b.floors, b.height, b.materials, b.built].flatMap((x) => x?.references ?? []),
      ]),
    ]);
    for (const id of cited) {
      if (id.startsWith('VIS')) {
        expect(pictures.find((p) => p.id === id)?.licence.name, id).toBeTruthy();
        continue;
      }
      expect(existsSync(url(`references/ref/${id}.json`)), id).toBe(true);
      expect(
        json<{ licence: { name: string } }>(`references/ref/${id}.json`).licence.name,
      ).toBeTruthy();
    }
  });

  it('links relationships and roadside objects to things that exist', () => {
    const vertical = read('references/elevation/BKK-DDM-VERTICAL.json');
    const connections = read('references/connections/BKK-DDM-CONNECTIONS.json');
    expect(new Set(relations.relations.map((r) => r.id)).size).toBe(relations.relations.length);
    for (const r of relations.relations) {
      expect(ids.has(r.building), r.id).toBe(true);
      expect(
        vertical.includes(`"${r.structure}"`) || connections.includes(`"${r.structure}"`),
      ).toBe(true);
      expect(r.metresToCentreLine).toBeLessThanOrEqual(40);
    }
    for (const v of relations.views)
      for (const l of v.landmarks) expect(ids.has(l.building)).toBe(true);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    for (const i of items) {
      expect(CONFIDENCE).toContain(i.confidence);
      expect(Boolean(i.position) || Boolean(i.note), i.id).toBe(true);
      if (i.road) expect(existsSync(url(`references/loc/${i.road}.json`)), i.road).toBe(true);
    }
  });

  it('draws every building and mapped object, and reports the same totals', () => {
    const drawn = (map: string) =>
      new Set(
        [...read(`docs/maps/bangkok-prototype-01-${map}.svg`).matchAll(/data-id="([^"]+)"/g)].map(
          (m) => m[1],
        ),
      );
    const ground = file.features.filter((f) => f.properties.zone !== 'skyline').map((f) => f.id);
    for (const map of [
      'buildings',
      'building-massing',
      'building-categories',
      'building-relationships',
    ]) {
      const seen = drawn(map);
      expect(
        ground.filter((id) => !seen.has(id)),
        map,
      ).toEqual([]);
    }
    const roadside = drawn('roadside');
    expect(items.filter((i) => i.position && !roadside.has(i.id)).map((i) => i.id)).toEqual([]);
    const sky = drawn('skyline');
    for (const f of file.features.filter((f) => f.properties.zone === 'skyline'))
      expect(sky.has(f.id), f.id).toBe(true);
    const doc = read('docs/BANGKOK_PROTOTYPE_01_BUILDING_INVENTORY.md');
    expect(doc).toContain(`${ground.length} outlines are catalogued`);
    for (const id of ids) {
      if (meta.buildings[id]?.floors) expect(doc, id).toContain(`B${id.slice(-4)} `);
    }
  });
});
