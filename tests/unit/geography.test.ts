import { describe, expect, it } from 'vitest';
import { importOverpassRoads } from '../../src/geography/overpassImport';
import { TransverseMercator } from '../../src/geography/transverseMercator';
import { WorldProjection } from '../../src/geography/worldProjection';
import { sunDirection, sunPosition } from '../../src/environment/sun';

// Expected values were produced by PROJ (pyproj), not by this code.
const UTM47N: [lon: number, lat: number, east: number, north: number][] = [
  [100.55, 13.75, 667583.325699, 1520616.709183],
  [100.501765, 13.756331, 662362.791616, 1521284.060896],
  [98.98, 18.79, 497892.37556, 2077591.796269],
  [102.1, 14.97, 833461.527913, 1657339.763836],
];
const PCM: [lon: number, lat: number, east: number, north: number][] = [
  [100.55, 13.75, 0, 0],
  [100.56, 13.76, 1081.451666, 1106.393232],
  [100.4, 12.6, -16298.396738, -127222.165371],
  [98.98, 18.79, -165531.25071, 558467.568209],
  [105.6, 15.2, 543232.810623, 166722.064199],
];

describe('coordinate conversion', () => {
  it('matches PROJ for UTM zone 47N to a millimetre', () => {
    const utm = new TransverseMercator({
      lon0: 99,
      lat0: 0,
      k0: 0.9996,
      falseEast: 500000,
      falseNorth: 0,
    });
    for (const [lon, lat, east, north] of UTM47N) {
      const p = utm.forward({ lon, lat });
      expect(Math.abs(p.east - east)).toBeLessThan(1e-3);
      expect(Math.abs(p.north - north)).toBeLessThan(1e-3);
    }
  });

  it('matches PROJ for the PCM world projection, with +X east and -Z north', () => {
    const world = new WorldProjection();
    for (const [lon, lat, east, north] of PCM) {
      const p = world.toWorld({ lon, lat }, 7);
      expect(Math.abs(p.x - east)).toBeLessThan(1e-3);
      expect(Math.abs(p.z + north)).toBeLessThan(1e-3);
      expect(p.y).toBe(7);
    }
  });

  it('round-trips across Thailand to better than a millimetre', () => {
    const world = new WorldProjection();
    for (let lon = 97; lon <= 106; lon += 1.5) {
      for (let lat = 5; lat <= 21; lat += 2) {
        const back = world.toGeo(world.toWorld({ lon, lat }));
        expect(Math.abs(back.lon - lon) * 111_000_000).toBeLessThan(1);
        expect(Math.abs(back.lat - lat) * 111_000_000).toBeLessThan(1);
      }
    }
  });

  it('rejects unusable coordinates', () => {
    const world = new WorldProjection();
    expect(() => world.toWorld({ lon: NaN, lat: 13 })).toThrow(RangeError);
    expect(() => world.toWorld({ lon: 100, lat: 90 })).toThrow(RangeError);
  });
});

describe('OpenStreetMap import', () => {
  // Invented ways in Overpass format; not real map data.
  const geometry = [
    { lat: 1, lon: 1 },
    { lat: 1.001, lon: 1.001 },
  ];
  const sample = {
    elements: [
      { type: 'node', id: 1 },
      {
        type: 'way',
        id: 10,
        geometry,
        tags: { highway: 'motorway', lanes: '3', bridge: 'viaduct', layer: '2', ref: 'X1' },
      },
      { type: 'way', id: 11, geometry, tags: { highway: 'secondary', bridge: 'yes' } },
      { type: 'way', id: 12, geometry: [geometry[0], null], tags: { highway: 'primary' } },
      { type: 'way', id: 13, geometry, tags: { building: 'yes' } },
    ],
  };

  it('keeps known attributes and reports missing ones instead of guessing', () => {
    const { features, skipped, attribution } = importOverpassRoads(sample);
    expect(features.map((f) => f.sourceId)).toEqual(['way/10', 'way/11']);
    expect(features[0]).toMatchObject({ lanes: 3, layer: 2, bridge: true, oneway: 'forward' });
    expect(features[0].gaps).toEqual(['elevation', 'lane-widths']);
    expect(features[1].lanes).toBeUndefined();
    expect(features[1].gaps).toEqual(['elevation', 'lanes', 'oneway', 'lane-widths', 'layer']);
    expect(skipped).toEqual([{ id: 'way/12', reason: 'missing or clipped geometry' }]);
    expect(attribution).toContain('OpenStreetMap');
  });

  it('rejects data that is not an Overpass response', () => {
    expect(() => importOverpassRoads({})).toThrow(TypeError);
    expect(() => importOverpassRoads(null)).toThrow(TypeError);
  });
});

describe('sun position', () => {
  const bangkok = { lon: 100.55, lat: 13.75 };
  const DEG = 180 / Math.PI;

  it('puts the equinox noon sun due south at 90 degrees minus latitude', () => {
    // Solar noon in Bangkok at the March equinox is about 12:25 local time (05:25 UTC).
    const s = sunPosition(new Date('2026-03-20T05:25:00Z'), bangkok);
    expect(s.elevation * DEG).toBeCloseTo(90 - 13.75, 0);
    expect(Math.abs(s.azimuth * DEG - 180)).toBeLessThan(4);
  });

  it('rises in the east, sets in the west and is down at midnight', () => {
    const morning = sunPosition(new Date('2026-03-20T00:00:00Z'), bangkok);
    const evening = sunPosition(new Date('2026-03-20T10:30:00Z'), bangkok);
    expect(sunDirection(morning).x).toBeGreaterThan(0.9);
    expect(sunDirection(evening).x).toBeLessThan(-0.9);
    expect(sunPosition(new Date('2026-03-20T17:00:00Z'), bangkok).elevation).toBeLessThan(-1);
  });
});
