import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  clip,
  contains,
  distanceToRing,
  ringProblems,
  toGeo,
  toLocal,
  type BoundaryFile,
  type Point,
  type RoadRecord,
} from '../../scripts/area';
import type { SourceRoadFeature } from '../../src/geography/overpassImport';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('area geometry', () => {
  const square: Point[] = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
    [0, 0],
  ];
  const way = (points: Point[]) => ({ geometry: points.map(toGeo) }) as SourceRoadFeature;

  it('finds open and self-crossing rings', () => {
    expect(ringProblems(square)).toEqual([]);
    expect(ringProblems(square.slice(0, 4))).toContain('not closed');
    expect(
      ringProblems([
        [0, 0],
        [100, 100],
        [100, 0],
        [0, 100],
        [0, 0],
      ]),
    ).not.toEqual([]);
  });

  it('cuts a way exactly at the ring and marks the cut ends', () => {
    const [piece, ...rest] = clip(
      square,
      way([
        [-50, 50],
        [50, 50],
        [150, 50],
      ]),
      [1, 2, 3],
    );
    expect(rest).toEqual([]);
    expect(piece.nodes).toEqual([null, 2, null]);
    expect(piece.points[0][0]).toBeCloseTo(0, 3);
    expect(piece.points[2][0]).toBeCloseTo(100, 3);
  });

  it('splits a way that leaves and returns, and drops one that stays outside', () => {
    const wave = way([
      [10, 10],
      [150, 20],
      [150, 60],
      [10, 70],
    ]);
    expect(clip(square, wave, [1, 2, 3, 4]).map((p) => p.nodes)).toEqual([
      [1, null],
      [null, 4],
    ]);
    expect(
      clip(
        square,
        way([
          [-10, 0],
          [-10, 90],
        ]),
        [1, 2],
      ),
    ).toEqual([]);
    const across = clip(
      square,
      way([
        [-20, 50],
        [120, 50],
      ]),
      [1, 2],
    );
    expect(across.map((p) => p.nodes)).toEqual([[null, null]]);
  });
});

describe('Bangkok Prototype 01 area records', () => {
  const boundary = JSON.parse(read('references/areas/BKK-DDM-BOUNDARY-02.geojson')) as BoundaryFile;
  const ring = boundary.features[0].geometry.coordinates[0].map(([lon, lat]) =>
    toLocal({ lon, lat }),
  );
  const files = readdirSync(new URL('../../references/loc/', import.meta.url));
  const records = files.map((f) => JSON.parse(read(`references/loc/${f}`)) as RoadRecord);
  const ids = records.map((r) => r.id);

  it('has a closed boundary that does not cross itself', () => {
    expect(ringProblems(ring)).toEqual([]);
  });

  it('has unique ids that match the file names, and uses each source way once per place', () => {
    expect(new Set(ids).size).toBe(ids.length);
    expect(files).toEqual(ids.map((id) => `${id}.json`));
  });

  it('keeps every road end inside the boundary, and cut ends on it', () => {
    for (const r of records) {
      for (const [end, meets] of [
        [toLocal(r.position), r.candidates.start],
        [toLocal(r.end), r.candidates.end],
      ] as const) {
        if (meets[0]?.road === 'boundary') expect(distanceToRing(ring, end)).toBeLessThan(0.1);
        else expect(contains(ring, end), r.id).toBe(true);
      }
    }
  });

  it('refers only to roads that exist, and cuts ramps only at agreed closures', () => {
    for (const r of records) {
      const meets = [...r.candidates.start, ...r.candidates.end].map((m) => m.road);
      for (const m of meets) if (m.startsWith('LOC-')) expect(ids).toContain(m);
      if (r.kind === 'ramp' && meets.includes('boundary')) {
        expect(r.deliberateChanges).not.toEqual([]);
      }
    }
  });

  it('claims nothing beyond its evidence', () => {
    for (const r of records) {
      for (const [name, p] of Object.entries(r.properties)) {
        expect(p.references.length > 0, `${r.id} ${name}`).toBe(p.confidence !== 'unknown');
        if (p.confidence === 'estimated') expect(p.method).toBeTruthy();
        if (p.confidence === 'verified') {
          expect(r.review.by).toBeTruthy();
          expect(p.references.length).toBeGreaterThan(1);
        }
      }
    }
  });

  it('agrees with the map and the inventory page', () => {
    const map = read('docs/maps/bangkok-prototype-01-boundary.svg');
    const drawn = [...map.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1]);
    expect(drawn.sort()).toEqual([...ids].sort());
    const page = read('docs/BANGKOK_PROTOTYPE_01_ROAD_INVENTORY.md');
    for (const id of ids) expect(page).toContain(`| ${id.slice(-4)} |`);
  });
});
