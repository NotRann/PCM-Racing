import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contains, toLocal, type BoundaryFile } from '../../scripts/area';
import type { ConnectionFile } from '../../scripts/connections';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Bangkok Prototype 01 connection records', () => {
  const file = JSON.parse(
    read('references/connections/BKK-DDM-CONNECTIONS.json'),
  ) as ConnectionFile;
  const roads = readdirSync(new URL('../../references/loc/', import.meta.url)).map((f) =>
    f.replace('.json', ''),
  );
  const ids = file.connections.map((c) => c.id);

  it('covers every inventoried ramp once', () => {
    const ramps = roads.filter(
      (id) => (JSON.parse(read(`references/loc/${id}.json`)) as { kind: string }).kind === 'ramp',
    );
    expect(file.ramps.map((r) => r.id)).toEqual(ramps);
  });

  it('has unique connections that refer to real roads, inside the boundary', () => {
    expect(new Set(ids).size).toBe(ids.length);
    const area = JSON.parse(read(`references/areas/${file.boundary}.geojson`)) as BoundaryFile;
    const ring = area.features[0].geometry.coordinates[0].map(([lon, lat]) =>
      toLocal({ lon, lat }),
    );
    for (const c of file.connections) {
      for (const road of [...c.arriving, ...c.leaving]) expect(roads).toContain(road);
      expect(c.arriving.length * c.leaving.length, c.id).toBeGreaterThan(0);
      expect(contains(ring, toLocal(c.position)), c.id).toBe(true);
    }
  });

  it('gives every ramp end a connection or a boundary crossing', () => {
    for (const r of file.ramps) {
      const crossing = file.boundaryCrossings.find((b) => b.road === r.id);
      const cut = Number(crossing?.enters ?? false) + Number(crossing?.leaves ?? false);
      expect(r.connections.length + cut, r.id).toBe(2);
      for (const c of r.connections) expect(ids).toContain(c);
    }
  });

  it('leaves unreviewed connections unknown', () => {
    for (const c of file.connections) if (!c.review.by) expect(c.confidence).toBe('unknown');
  });

  it('agrees with the map and the report', () => {
    const map = read('docs/maps/bangkok-prototype-01-connections.svg');
    const drawn = [...map.matchAll(/data-connection="([^"]+)"/g)].map((m) => m[1]);
    expect(drawn.sort()).toEqual([...ids].sort());
    const page = read('docs/BANGKOK_PROTOTYPE_01_RAMP_CONNECTIONS.md');
    for (const id of ids) expect(page).toContain(`| C${id.slice(-2)} `);
  });
});
