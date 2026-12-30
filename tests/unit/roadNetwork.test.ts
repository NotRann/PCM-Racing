import { describe, expect, it } from 'vitest';
import { Navigator, type RoadMap } from '../../src/navigation/roadMap';
import { RoadGuide } from '../../src/navigation/roadGuide';
import { PHASE, lightAt, type TrafficLane } from '../../src/traffic/network';
import { DEFAULT_TRAFFIC, TrafficSimulation } from '../../src/traffic/simulation';
import { layOut } from '../../world-data/bkk-ddm-01/expansion/chains';
import { buildGraph, strongest, tails } from '../../world-data/bkk-ddm-01/expansion/graph';
import { solveHeights, type Track } from '../../world-data/bkk-ddm-01/expansion/heights';
import { loadCity, loadRoads, type OsmWay, type Plan, type RoadSource } from '../../world-data/bkk-ddm-01/expansion/source'; // prettier-ignore
import { readJson } from '../../world-data/bkk-ddm-01/sources';

const source = (nodes: Record<number, Plan>, ways: OsmWay[], signals: number[] = []): RoadSource => ({
  source: { endpoint: '', box: [0, 0, 1, 1], databaseFrom: '', databaseTo: '', sha256: '' },
  at: new Map(Object.entries(nodes).map(([k, v]) => [Number(k), v])),
  signals: new Set(signals),
  crossings: new Set(),
  barriers: new Set(),
  restrictions: [],
  ways,
}); // prettier-ignore
const way = (id: number, n: number[], t: Record<string, string>): OsmWay => ({ id, n, t });

describe('source of the wider network', () => {
  const roads = loadRoads();

  it('names its source, licence and dates, and never the excluded layer', () => {
    expect(roads.source.endpoint).toContain('overpass');
    expect(roads.source.databaseTo).toMatch(/^2026-12/);
    expect(roads.source.sha256).toHaveLength(64);
    const ref = readJson<{ licence: { name: string }; limitations: string }>('references/ref/REF-BKK-DDM-0061.json'); // prettier-ignore
    expect(ref.licence.name).toContain('ODbL');
    expect(JSON.stringify(ref)).not.toContain('0033');
  });

  it('has a place for every node of every road', () => {
    for (const w of roads.ways) for (const n of w.n) expect(roads.at.has(n)).toBe(true);
    expect(roads.ways.length).toBeGreaterThan(20_000);
    expect(new Set(roads.ways.map((w) => w.id)).size).toBe(roads.ways.length);
  });

  it('keeps recorded heights apart from missing ones', () => {
    const { buildings } = loadCity();
    expect(buildings.length).toBeGreaterThan(100_000);
    const known = buildings.filter((b) => b.height > 0 || b.storeys > 0).length;
    expect(known / buildings.length).toBeLessThan(0.2);
  });
});

describe('road graph', () => {
  const nodes: Record<number, Plan> = {
    1: [0, 0], 2: [200, 0], 3: [400, 0], 4: [200, 150], 5: [200, -150], 6: [600, 0], 7: [900, 0], 8: [200, 300],
  }; // prettier-ignore

  it('connects roads only where they share a node', () => {
    const g = buildGraph(
      source(nodes, [
        way(1, [1, 2, 3], { highway: 'primary', name: 'A' }),
        way(2, [4, 5], { highway: 'residential' }), // crosses way 1 without a node
      ]),
      new Set(),
    );
    expect(g.links).toHaveLength(2);
    expect(strongest(g).components).toBe(2);
  });

  it('marks numbers of lanes that the map does not give', () => {
    const g = buildGraph(source(nodes, [way(1, [1, 2], { highway: 'primary' }), way(2, [2, 4], { highway: 'primary', lanes: '4' })]), new Set()); // prettier-ignore
    const [a, b] = [1, 2].map((w) => g.links.find((l) => l.ways.includes(w))!);
    expect([a.lanesTagged, a.lanes, a.back]).toEqual([false, 3, 3]);
    expect([b.lanesTagged, b.lanes, b.back]).toEqual([true, 2, 2]);
  });

  it('leaves tunnels out and keeps covered streets', () => {
    const g = buildGraph(
      source(nodes, [
        way(1, [1, 2], { highway: 'primary', tunnel: 'yes', layer: '-1' }),
        way(2, [2, 3], { highway: 'primary', tunnel: 'covered', layer: '-1' }),
      ]),
      new Set(),
    );
    expect(g.links.map((l) => l.ways[0])).toEqual([2]);
    expect(g.skipped[0]).toMatchObject({ way: 1 });
  });

  it('opens what can be reached and left again, and roads that lead out at the edge', () => {
    const g = buildGraph(
      source(nodes, [
        way(1, [1, 2], { highway: 'primary' }),
        way(2, [2, 4], { highway: 'residential' }),
        way(3, [2, 3], { highway: 'primary', oneway: 'yes' }),
        way(4, [3, 6], { highway: 'primary', oneway: 'yes', name: 'B' }),
      ]),
      new Set(),
    );
    const { inside } = strongest(g);
    expect([...inside].map((l) => l.ways[0]).sort()).toEqual([1, 2]);
    const t = tails(g, inside, new Set(), ([x]) => x > 500);
    expect([...t.out].map((l) => l.ways[0]).sort()).toEqual([3, 4]);
    expect(t.in.size).toBe(0);
  });

  it('tells a side street from a junction with lights', () => {
    const ways = [
      way(1, [1, 2, 3], { highway: 'primary' }),
      way(2, [2, 4], { highway: 'residential' }),
    ];
    const kinds = (signals: number[]) => {
      const g = buildGraph(source(nodes, ways, signals), new Set());
      return layOut(g, new Set(g.links), new Set()).meetings.get(2)!.kind;
    };
    expect(kinds([])).toBe('side');
    expect(kinds([2])).toBe('junction');
  });
});

describe('heights from the order of levels', () => {
  const rules = { separation: 7, deckLevel: 8.5, layerStep: 6.5, expresswayGrade: 0.045, grade: 0.07 }; // prettier-ignore
  const track = (id: string, line: Plan[], cls: Track['cls'], layer: number): Track => ({
    id, line, cls, half: 5, layerAt: () => layer,
    length: Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]),
  }); // prettier-ignore

  it('keeps crossings apart without a steep road', () => {
    const r = solveHeights(
      [
        track('street', [[-400, 0], [400, 0]], 'primary', 0),
        track('flyover', [[0, -400], [0, 400]], 'secondary', 1),
      ],
      [],
      rules,
    ); // prettier-ignore
    expect(r.crossings).toHaveLength(1);
    expect(r.crossings[0].separation).toBeGreaterThan(6.9);
    const p = r.profiles[1];
    for (let i = 1; i < p.length; i++) {
      expect(Math.abs(p[i][1] - p[i - 1][1]) / (p[i][0] - p[i - 1][0])).toBeLessThan(0.072);
    }
  });

  it('leaves finished roads alone', () => {
    const built = { ...track('core', [[-300, 0], [300, 0]], 'expressway', 1), fixed: () => 8 }; // prettier-ignore
    const r = solveHeights([built, track('street', [[0, -300], [0, 300]], 'primary', 0)], [], rules); // prettier-ignore
    expect(r.profiles[0].every(([, h]) => h === 8)).toBe(true);
    expect(Math.max(...r.profiles[1].map(([, h]) => h))).toBeLessThan(1.01);
  });
});

describe('traffic lights', () => {
  it('gives every approach its turn and never two at once', () => {
    const seen = [0, 0, 0];
    for (let t = 0; t < 3 * PHASE.total; t += 0.5) {
      const now = [0, 1, 2].map((k) => lightAt([3, k, 40], t));
      expect(now.filter((c) => c !== 'red').length).toBeLessThanOrEqual(1);
      now.forEach((c, k) => c === 'green' && seen[k]++);
    }
    for (const n of seen) expect(n).toBeCloseTo(PHASE.green * 2, -1);
  });
});

/** Straight lane along x at a given z. */
const lane = (id: string, from: number, to: number, z: number, more: Partial<TrafficLane> = {}): TrafficLane => {
  const n = Math.max(2, Math.ceil(Math.abs(to - from) / 10) + 1);
  const xs = Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));
  return {
    id, roadId: id, index: 1, speed: 12, points: xs.flatMap((x) => [x, 0, z]), stations: xs.map((x) => Math.abs(x - from)),
    next: [], ends: false, leavesArea: false, slow: [], street: 'main', busy: 2, ...more,
  };
}; // prettier-ignore

describe('traffic in streets', () => {
  const far = { position: { x: 0, y: 0, z: 400 }, heading: 0, speed: 0, length: 4.6 };
  const options = { ...DEFAULT_TRAFFIC, streetFar: 900, density: 14, maxVehicles: 40 };

  it('stops at red and goes at green', () => {
    const sim = new TrafficSimulation(
      {
        worldId: 't',
        lanes: [
          lane('a', -400, 0, 0, { next: ['b'], signal: [2, 1, 0] }),
          lane('b', 0, 400, 0, { ends: true, leavesArea: true }),
        ],
      },
      options,
    );
    let ran = 0;
    let passed = 0;
    const before = new Map<string, string>();
    for (let i = 0; i < 90 * 60; i++) {
      sim.step(1 / 60, far);
      for (const v of sim.vehicles.values()) {
        if (before.get(v.id) === 'a' && v.lane.data.id === 'b') {
          passed++;
          if (lightAt([2, 1, 0], sim.time) === 'red') ran++;
        }
        before.set(v.id, v.lane.data.id);
      }
    }
    expect(passed).toBeGreaterThan(5);
    expect(ran).toBe(0);
  });

  it('gives way where the lane across says so', () => {
    const turn: TrafficLane = { ...lane('turn', 0, 4, 0), points: [0, 0, -6, 0, 0, 0, 0, 0, 6], stations: [0, 6, 12], yields: ['x'], next: ['out'] }; // prettier-ignore
    const sim = new TrafficSimulation(
      {
        worldId: 't',
        lanes: [
          { ...lane('side', 0, 1, 0), points: [0, 0, -150, 0, 0, -6], stations: [0, 144], next: ['turn'] }, // prettier-ignore
          turn,
          { ...lane('out', 0, 1, 0), points: [0, 0, 6, 0, 0, 150], stations: [0, 144], ends: true, leavesArea: true }, // prettier-ignore
          lane('in', -400, -8, 0, { next: ['x'] }),
          lane('x', -8, 8, 0, { next: ['on'], busy: 0 }),
          lane('on', 8, 400, 0, { ends: true, leavesArea: true }),
        ],
      },
      options,
    );
    let close = Infinity;
    let turned = 0;
    for (let i = 0; i < 120 * 60; i++) {
      sim.step(1 / 60, far);
      const across = sim.lane('x')!.vehicles;
      for (const v of sim.lane('turn')!.vehicles) {
        turned++;
        for (const o of across) close = Math.min(close, Math.hypot(v.position.x - o.position.x, v.position.z - o.position.z)); // prettier-ignore
      }
    }
    expect(turned).toBeGreaterThan(0);
    expect(close).toBeGreaterThan(1.6);
  });

  it('joins lanes of sectors that come, and forgets those that go', () => {
    const sim = new TrafficSimulation({ worldId: 't', lanes: [lane('a', 0, 100, 0, { next: ['b'] })] }, options); // prettier-ignore
    expect(sim.lane('a')!.next).toHaveLength(0);
    sim.addLanes('s', [lane('b', 100, 200, 0, { next: ['a'] })]);
    expect(sim.lane('a')!.next.map((l) => l.data.id)).toEqual(['b']);
    expect(sim.lane('b')!.next.map((l) => l.data.id)).toEqual(['a']);
    for (let i = 0; i < 600; i++) sim.step(1 / 60, { ...far, position: { x: 0, y: 0, z: 100 } });
    sim.removeLanes('s');
    expect(sim.lane('a')!.next).toHaveLength(0);
    expect(sim.laneCount).toBe(1);
    for (const v of sim.vehicles.values()) expect(v.lane.data.id).toBe('a');
    expect(() => sim.step(1 / 60, far)).not.toThrow();
  });
});

describe('finding a way', () => {
  // A one-way pair and a street between them.
  const map: RoadMap = {
    names: ['', 'East Road', 'West Road', 'Cross Street'],
    nodes: [0, 0, 500, 0, 500, 100, 0, 100],
    links: [
      [0, 1, 1, 3, 1, 500, [0, 0, 500, 0]],
      [1, 2, 0, 7, 3, 100, [500, 0, 500, 100]],
      [2, 3, 1, 3, 2, 500, [500, 100, 0, 100]],
      [3, 0, 0, 7, 3, 100, [0, 100, 0, 0]],
    ],
    closed: [],
    signals: [],
    box: [0, 0, 1, 1],
  };
  const nav = new Navigator(map);

  it('never drives a one-way road the wrong way', () => {
    const start = nav.locate(300, 2, Math.PI / 2)!;
    const goal = nav.locate(100, 1, undefined)!;
    expect(start.link).toBe(0);
    const r = nav.route(start, goal, Math.PI / 2)!;
    expect(r.steps.map((s) => s.link)).toEqual([0, 1, 2, 3, 0]);
    expect(r.steps.every((s) => s.forward || !map.links[s.link][2])).toBe(true);
    expect(r.metres).toBeCloseTo(200 + 100 + 500 + 100 + 100, 0);
  });

  it('says so when no way leads there', () => {
    const cut = new Navigator({ ...map, links: map.links.slice(0, 2) });
    expect(cut.route(cut.locate(500, 80)!, cut.locate(100, 0)!)).toBeNull();
  });

  it('tells the next turn, and plans again after a wrong one', async () => {
    const guide = new RoadGuide(() => Promise.resolve(map));
    await guide.open();
    guide.goal = guide.navigator!.locate(300, 100)!;
    expect(guide.follow(400, 0, Math.PI / 2)).toMatch(/In 100 m right: Cross Street/);
    expect(guide.follow(300, 101, -Math.PI / 2)).toBe('You have arrived');
    expect(guide.follow(0, 50, 0)).toMatch(/right|left/);
  });
});
