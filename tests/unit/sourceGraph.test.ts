import { describe, expect, it } from 'vitest';
import { importOverpassRoads } from '../../src/geography/overpassImport';
import { ExpresswayGraph } from '../../src/geography/sourceGraph';

// Invented layout in open water, inside the projection's valid area: a main road A-B-C, a ramp from B to a street, and a road crossing overhead.
const P = {
  A: { lat: 12.6, lon: 100.4 },
  B: { lat: 12.601, lon: 100.4 },
  C: { lat: 12.602, lon: 100.4 },
  D: { lat: 12.602, lon: 100.401 },
  S: { lat: 12.602, lon: 100.402 },
  W: { lat: 12.6015, lon: 100.399 },
  E: { lat: 12.6015, lon: 100.4002 },
};
let id = 0;
const way = (highway: string, geometry: { lat: number; lon: number }[], tags = {}) => ({
  type: 'way',
  id: ++id,
  geometry,
  tags: { highway, oneway: 'yes', ...tags },
});
const graph = (elements: unknown[]) =>
  new ExpresswayGraph(importOverpassRoads({ elements }).features);
const main = way('motorway', [P.A, P.B, P.C]);
const ramp = way('motorway_link', [P.B, P.D]);
const street = way('primary', [P.D, P.S]);
const overhead = way('motorway', [P.W, P.E], { bridge: 'yes', layer: '2' });

describe('ExpresswayGraph', () => {
  it('splits a way where a ramp leaves its middle, and finds the street it reaches', () => {
    const g = graph([main, ramp, street]);
    const reached = g.movements().map((m) => [m.from.feature.sourceId, m.to.feature.sourceId]);
    expect(reached).toHaveLength(2);
    const exit = g.exits.find((e) => e.streets.length > 0)!;
    expect(exit.feature.sourceId).toBe(`way/${ramp.id}`);
    expect(exit.streets[0].sourceId).toBe(`way/${street.id}`);
    const through = g.movements().find((m) => m.to.feature.sourceId === `way/${main.id}`)!;
    expect(through.length).toBeCloseTo(221, 0);
  });

  it('never connects roads that only cross', () => {
    const g = graph([main, overhead]);
    for (const m of g.movements()) expect(m.from.feature).toBe(m.to.feature);
  });

  it('respects one-way direction, including reversed ways', () => {
    const reversed = way('motorway', [P.C, P.B, P.A], { oneway: '-1' });
    const [m] = graph([reversed]).movements();
    expect(m.from.point).toEqual(P.A);
    expect(m.to.point).toEqual(P.C);
  });
});
