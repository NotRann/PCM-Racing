import type { Corridor } from '../../../src/roads/corridor';
import type { CorridorUse, TileSet } from '../../../src/roads/compileCorridors';
import type { LifeData } from '../../../src/life/lifeData';
import type { RoadMap } from '../../../src/navigation/roadMap';
import type { TrafficLane } from '../../../src/traffic/network';
import type { WorldParameters } from '../../../src/world/data/assumptions/world-parameters';
import { sectorAt, sectorId } from '../../../src/world/sectorGrid';
import { PROP_STRIDE, type SpawnPoint } from '../../../src/world/worldFormat';
import { MAIN_ROADS, longId, shortId } from '../roads';
import type { SourceData } from '../sources';
import type { Wider } from '../scenery';
import { buildNetwork, type Network } from './build';
import { RoadField } from './field';
import { OVERHEAD, RANK, type Link, type RoadClass } from './graph';
import { buildLanes, lightPlans, type LaneNet } from './lanes';
import { loadCity } from './source';
import { addSurfaces, armPaint, clearOf, closedLines, networkUses, noteOf, setbackOf, shutClosed } from './surface'; // prettier-ignore

/** The wider network, from the map to tiles. */

const STREET_KIND: Record<RoadClass, string> = {
  expressway: 'primary', ramp: 'primary', trunk: 'primary', primary: 'primary', secondary: 'secondary',
  tertiary: 'tertiary', link: 'tertiary', local: 'residential',
}; // prettier-ignore

export interface Expansion {
  net: Network;
  lanes: LaneNet;
  /** Lanes of the researched roads, joined to the others. Always loaded: courses need them. */
  coreLanes: TrafficLane[];
  /** Ends of core roads that lead on, `0001<` for a beginning and `0001>` for an end. */
  open: Set<string>;
  wider: Wider;
  uses: CorridorUse[];
  counts: { walls: number; patches: number; raised: number; shut: number; signals: number; medians: number }; // prettier-ignore
}

export const openEnds = (net: Network): Set<string> =>
  new Set(net.coreEnds.filter((e) => e.joined).map((e) => `${e.road}${e.begins ? '<' : '>'}`));

export function expand(
  data: SourceData,
  corridors: Map<string, Corridor>,
  coreLanes: (open: ReadonlySet<string>) => TrafficLane[],
  p: WorldParameters,
): Expansion {
  const net = buildNetwork(data, corridors, p);
  const open = openEnds(net);
  const paint = armPaint(net);
  const plans = lightPlans(net);
  const core = { lanes: coreLanes(open) };
  const lanes = buildLanes(net, core, setbackOf(paint, net), (c, a) => plans.get(c)?.plan(a) ?? null, p); // prettier-ignore

  const drive = new RoadField();
  const main = new RoadField();
  for (const r of net.roads) {
    drive.add(r.corridor, 0.8);
    if (RANK[r.cls] >= 3) main.add(r.corridor);
  }
  // Turning vehicles cut the corners of junctions, their rear wheels most of all.
  for (const { roadId, street, points: q } of lanes.lanes) {
    if (roadId.startsWith('T')) {
      drive.addPath(q, 2.3, 4.5);
      continue;
    }
    // So they do in the sharp bends of small streets.
    if (street !== 'small') continue;
    const walk = (from: number, step: 3 | -3) => {
      let left = 5;
      for (let i = from; i + step >= 0 && i + step < q.length; i += step) {
        const d = [q[i + step] - q[i], q[i + step + 2] - q[i + 2]];
        const l = Math.hypot(d[0], d[1]) || 1e-6;
        if (l >= left) return [q[i] + (d[0] / l) * left, q[i + 1], q[i + 2] + (d[1] / l) * left];
        left -= l;
      }
      return null;
    };
    // The turn over ten metres: a bend may be drawn with many small steps.
    for (let i = 3; i + 3 < q.length; i += 3) {
      const [a, b] = [walk(i, -3), walk(i, 3)];
      if (!a || !b) continue;
      const [u, v] = [
        [q[i] - a[0], q[i + 2] - a[2]],
        [b[0] - q[i], b[2] - q[i + 2]],
      ];
      const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
      if (Math.abs(turn) > 0.4) drive.addPath([...a, q[i], q[i + 1], q[i + 2], ...b], 3.3, 0.8);
    }
  }
  for (const [short, row] of Object.entries(MAIN_ROADS)) {
    const c = corridors.get(longId(short));
    if (!c || row.use !== 'drivable') continue;
    drive.add(c, 0.8);
    main.add(c);
  }
  const service = net.source.ways
    .filter((w) => w.t.highway === 'service' && !/parking_aisle|drive-through/.test(w.t.service ?? '') && !(w.t.tunnel && !OVERHEAD.has(w.t.tunnel)) && (w.t.layer ?? '0') === '0' && !(w.t.bridge && w.t.bridge !== 'no'))
    .map((w) => ({ osm: w.id, line: w.n.map((n) => net.source.at.get(n)!) })); // prettier-ignore
  const wider: Wider = {
    streets: net.roads
      .map((r, i) => ({ id: i + 1, kind: STREET_KIND[r.cls], corridor: r.corridor, cls: r.cls }))
      .filter((r) => r.cls !== 'expressway' && r.cls !== 'ramp'),
    closed: closedLines(net),
    service,
    city: loadCity(),
    drive,
    main,
  };
  return {
    net, lanes, coreLanes: core.lanes, open, wider,
    uses: networkUses(net, corridors),
    counts: { walls: 0, patches: 0, raised: 0, shut: 0, signals: 0, medians: 0 },
  }; // prettier-ignore
}

/** Core roads as they are built when the wider network is there. */
export function coreUse(u: CorridorUse, x: Expansion): CorridorUse | null {
  const n = Number(shortId(u.corridor.id));
  // Mapped streets of the core are part of the network now.
  if (n > 22 && n < 63) return null;
  if (u.use === 'drivable') return u;
  return { ...u, keep: clearOf(u.corridor, x.net, 5.6) };
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function finish(
  x: Expansion,
  tiles: TileSet,
  closed: ReadonlyMap<string, Corridor>,
  life: LifeData,
): void {
  const { net, lanes, counts } = x;
  const paint = armPaint(net);
  const made = addSurfaces(net, tiles, paint, lanes);
  Object.assign(counts, made);
  counts.shut = shutClosed(net, closed, x.wider, tiles);
  counts.signals = addSignals(net, tiles);
  counts.medians = addMedians(net, tiles);
  for (const l of lanes.lanes) {
    const { tile } = tiles.at(l.points[0], l.points[2]);
    (tile.lanes ??= []).push(l);
  }
  const notes = new Map(net.roads.map((r) => [r.id, noteOf(r)]));
  for (const t of tiles.tiles.values()) {
    for (const r of t.roads) {
      const note = notes.get(r.roadId);
      if (note) (t.about ??= {})[r.roadId] = note;
    }
  }
  for (const w of life.walks) {
    const { tile } = tiles.at(w.path[0], w.path[2]);
    (tile.life ??= { walks: [], spots: [] }).walks.push(w);
  }
  for (const s of life.spots) {
    const { tile } = tiles.at(s.at[0], s.at[2]);
    (tile.life ??= { walks: [], spots: [] }).spots.push(s);
  }
  life.walks = [];
  life.spots = [];
}

/** A post beside the stop line and an arm beyond the junction for every approach. */
function addSignals(net: Network, tiles: TileSet): number {
  let n = 0;
  const put = (x: number, y: number, z: number, heading: number, arm: number, plan: [number, number, number]) => {
    const { scenery, origin } = tiles.scenery(x, z);
    const list = (scenery.props[arm ? 'signal-arm' : 'signal'] ??= []);
    list.push(r2(x - origin.x), r2(y), r2(z - origin.z), Math.round(heading * 1000) / 1000, 1, plan[0] * 10000 + plan[1] * 1000 + plan[2]); // prettier-ignore
    if (list.length % PROP_STRIDE) throw new Error('Bad signal');
    n++;
  };
  for (const [c, { plan }] of lightPlans(net)) {
    for (const arm of c.arms) {
      const k = plan(arm);
      if (!k || (arm.road.oneway && arm.start)) continue;
      const curve = arm.road.corridor;
      const s = arm.start ? 1.2 : curve.curve.length - 1.2;
      const { position: q, tangent: t } = curve.curve.sample(s);
      const h = Math.hypot(t.x, t.z) || 1;
      const [l, r] = curve.paved(s);
      const travel = Math.atan2(t.x, -t.z) + (arm.start ? Math.PI : 0);
      // Traffic keeps left: its own kerb.
      const kerb = arm.start ? r + 0.9 : l - 0.9;
      const at = (o: number) => ({ x: q.x - (t.z / h) * o, z: q.z + (t.x / h) * o });
      const post = at(kerb);
      put(post.x, q.y, post.z, travel, 0, k);
      // Straight over the paved area, then on the left of what lies beyond.
      let far = 0;
      for (const o of c.outline) {
        far = Math.max(far, (o.x - q.x) * Math.sin(travel) - (o.z - q.z) * Math.cos(travel));
      }
      const beyond = Math.max(9, far + 1.5);
      const side = at(kerb + (arm.start ? 0.5 : -0.5));
      put(side.x + Math.sin(travel) * beyond, q.y, side.z - Math.cos(travel) * beyond, travel, 1, k); // prettier-ignore
    }
  }
  return n;
} // prettier-ignore

/** Raised strips between the two directions of divided streets, where there is room for one. */
function addMedians(net: Network, tiles: TileSet): number {
  const grid = new Map<string, { r: (typeof net.roads)[number]; s: number; x: number; y: number; z: number; h: number }[]>(); // prettier-ignore
  const cell = 24;
  const list = net.roads.filter((r) => r.oneway && RANK[r.cls] >= 3 && r.cls !== 'expressway' && r.cls !== 'ramp'); // prettier-ignore
  const step = 6;
  for (const r of list) {
    for (let s = 14; s < r.corridor.curve.length - 14; s += step) {
      const { position: q, tangent: t } = r.corridor.curve.sample(s);
      const k = `${Math.floor(q.x / cell)},${Math.floor(q.z / cell)}`;
      grid.set(k, [...(grid.get(k) ?? []), { r, s, x: q.x, y: q.y, z: q.z, h: Math.atan2(t.x, -t.z) }]); // prettier-ignore
    }
  }
  let n = 0;
  for (const r of list) {
    const c = r.corridor;
    let run: { x: number; y: number; z: number; gap: number }[] = [];
    const flush = () => {
      if (run.length >= 3) {
        const gap = Math.min(...run.map((q) => q.gap));
        const width = Math.min(6, gap - 0.5);
        const mid = run[Math.floor(run.length / 2)];
        const { scenery, origin } = tiles.scenery(mid.x, mid.z);
        (scenery.strips ??= []).push({
          kind: 'footway',
          path: run.flatMap((q) => [r2(q.x - origin.x), r2(q.y), r2(q.z - origin.z)]),
          width: r2(width),
          height: 0.16,
        });
        n++;
      }
      run = [];
    };
    // Openings where other roads meet this one.
    const holes = r.chain.parts
      .slice(0, -1)
      .filter((q) => net.layout.meetings.get(q.reversed ? q.link.a : q.link.b)!.kind !== 'bend')
      .map((q) => c.fromSource(q.to - r.cutStart));
    for (let s = 14; s < c.curve.length - 14; s += step) {
      const { position: q, tangent: t } = c.curve.sample(s);
      const h = Math.atan2(t.x, -t.z);
      const right = c.paved(s)[1];
      const [rx, rz] = [Math.cos(h), Math.sin(h)];
      const e = { x: q.x + rx * right, z: q.z + rz * right };
      let gap = Infinity;
      if (q.y < 0.4 && !holes.some((v) => Math.abs(v - s) < 13)) {
        const [i, j] = [Math.floor(e.x / cell), Math.floor(e.z / cell)];
        for (let a = i - 1; a <= i + 1; a++) {
          for (let b = j - 1; b <= j + 1; b++) {
            for (const o of grid.get(`${a},${b}`) ?? []) {
              if (o.r === r || o.r.id < r.id || o.y > 0.4 || Math.cos(o.h - h) > -0.9) continue;
              const along = (o.x - e.x) * Math.sin(h) - (o.z - e.z) * Math.cos(h);
              if (Math.abs(along) > step * 0.6) continue;
              const across = (o.x - e.x) * rx + (o.z - e.z) * rz - o.r.corridor.paved(o.s)[1];
              if (across > 0) gap = Math.min(gap, across);
            }
          }
        }
      }
      if (
        gap < 1.1 ||
        gap > 14 ||
        run.length > 8 ||
        (run.length > 0 && Math.abs(gap - run[run.length - 1].gap) > 1)
      ) {
        // prettier-ignore
        const last = run[run.length - 1];
        flush();
        if (gap < 1.1 || gap > 14) continue;
        if (last && Math.abs(gap - last.gap) <= 1) run.push(last);
      }
      const o = right + gap / 2;
      run.push({ x: q.x + rx * o, y: 0, z: q.z + rz * o, gap });
    }
    flush();
  }
  return n;
}

/** Links of the network for the map and for finding a way. */
export function roadMap(x: Expansion, corridors: ReadonlyMap<string, Corridor>): RoadMap {
  const { net } = x;
  const names: string[] = [''];
  const nameOf = new Map([['', 0]]);
  const name = (v: string) => {
    let i = nameOf.get(v);
    if (i === undefined) nameOf.set(v, (i = names.push(v) - 1));
    return i;
  };
  const KINDS: RoadClass[] = ['expressway', 'ramp', 'trunk', 'primary', 'secondary', 'tertiary', 'link', 'local']; // prettier-ignore
  const nodes = new Map<number, number>();
  const at: number[] = [];
  const node = (id: number, e: number, n: number) => {
    let i = nodes.get(id);
    if (i === undefined) {
      nodes.set(id, (i = nodes.size));
      at.push(Math.round(e), Math.round(-n));
    }
    return i;
  };
  const line = (l: readonly (readonly [number, number])[]) => simplify(l, 1.5).flatMap(([e, n]) => [Math.round(e), Math.round(-n)]); // prettier-ignore
  const links: RoadMap['links'] = [];
  const closed: number[][] = [];
  const add = (l: Link) =>
    links.push([
      node(l.a, ...l.line[0]), node(l.b, ...l.line[l.line.length - 1]), l.oneway ? 1 : 0, KINDS.indexOf(l.cls),
      name(l.nameEn || l.name), Math.round(l.length), line(l.line),
    ]); // prettier-ignore
  for (const l of net.graph.links) {
    if (l.core) continue;
    if (net.strong.has(l) || net.tails.in.has(l) || net.tails.out.has(l)) add(l);
    else closed.push(line(l.line));
  }
  // The core: its main roads from end to end, with the drives that its open ramps allow.
  const core: RoadMap['links'] = [];
  const point = new Map<string, number>();
  const coreNode = (road: string, s: number) => {
    const c = corridors.get(longId(road))!;
    const { x: e, z } = c.curve.sample(s).position;
    const end = net.graph.links.find((l) => l.core?.road === road && (l.core.begins ? s < 1 : s > c.curve.length - 1)); // prettier-ignore
    if (end) {
      const id = end.core!.begins ? end.a : end.b;
      return node(id, e, -z);
    }
    const k = `${road}@${Math.round(s)}`;
    let i = point.get(k);
    if (i === undefined) point.set(k, (i = node(-1000 - point.size, e, -z)));
    return i;
  };
  const piece = (road: string, a: number, b: number, from: number, to: number) => {
    const c = corridors.get(longId(road))!;
    const pts: [number, number][] = [];
    for (let k = 0; k <= 24; k++) {
      const q = c.curve.sample(a + ((b - a) * k) / 24).position;
      pts.push([q.x, -q.z]);
    }
    core.push([from, to, 1, MAIN_ROADS[road].ramp ? 1 : 0, name(CORE_NAMES[road] ?? 'Expressway ramp'), Math.round(b - a), line(pts)]); // prettier-ignore
  };
  const drivable = Object.entries(MAIN_ROADS).filter(([, r]) => r.use === 'drivable').map(([k]) => k); // prettier-ignore
  for (const road of drivable) {
    const c = corridors.get(longId(road))!;
    // Every open ramp that leaves or joins cuts the road there.
    const cuts = [
      { s: 0, n: coreNode(road, 0) },
      ...c.openings
        .filter((o) => !o.closed && drivable.includes(shortId(o.road)))
        .map((o) => {
          const other = corridors.get(o.road)!;
          const start = other.besideStart?.road === c.id;
          const s = start ? o.from : o.to;
          return { s, n: coreNode(shortId(o.road), start ? 0 : other.curve.length) };
        }),
      { s: c.curve.length, n: coreNode(road, c.curve.length) },
    ].sort((a, b) => a.s - b.s);
    for (let i = 1; i < cuts.length; i++) {
      if (cuts[i].s - cuts[i - 1].s > 1) piece(road, cuts[i - 1].s, cuts[i].s, cuts[i - 1].n, cuts[i].n); // prettier-ignore
    }
  }
  links.push(...core);
  const mask = net.source.source.box;
  return {
    names, nodes: at, links, closed,
    signals: net.clusters.filter((c) => c.signal).flatMap((c) => [Math.round(c.at[0]), Math.round(-c.at[1])]),
    box: mask,
  }; // prettier-ignore
}

const CORE_NAMES: Record<string, string> = {
  '0001': 'Chaloem Mahanakhon Expressway',
  '0002': 'Chaloem Mahanakhon Expressway',
  '0005': 'Si Rat Expressway',
  '0006': 'Si Rat Expressway',
};

function simplify(
  l: readonly (readonly [number, number])[],
  tolerance: number,
): [number, number][] {
  if (l.length < 3) return l.map((q) => [q[0], q[1]]);
  const [a, b] = [l[0], l[l.length - 1]];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let worst = 0;
  let at = 0;
  for (let i = 1; i < l.length - 1; i++) {
    const v = d < 0.5 ? Math.hypot(l[i][0] - a[0], l[i][1] - a[1]) : Math.abs((l[i][0] - a[0]) * (b[1] - a[1]) - (l[i][1] - a[1]) * (b[0] - a[0])) / d; // prettier-ignore
    if (v > worst) [worst, at] = [v, i];
  }
  if (worst < tolerance) return [[a[0], a[1]], [b[0], b[1]]]; // prettier-ignore
  return [...simplify(l.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(l.slice(at), tolerance)]; // prettier-ignore
}

/** Starts on roads of the wider network, by the English name that the map gives them. */
const STARTS: [title: string, road: string, near: [e: number, n: number], bearing: number][] = [
  ['Sukhumvit Road at Asok', 'Sukhumvit Road', [1150, -1350], 110],
  ['Rama IV Road, Khlong Toei', 'Rama IV Road', [900, -3000], 110],
  ['Ratchadaphisek Road, Huai Khwang', 'Ratchadaphisek Road', [2450, 2300], 0],
  ['Rama IX Road', 'Rama IX Road', [3000, 420], 95],
  ['Phaya Thai Road, Siam', 'Phaya Thai Road', [-2150, -400], 190],
  ['Sathon Tai Road', 'Sathon Tai Road', [-1500, -3000], 240],
  [
    'Chaloem Mahanakhon Expressway, Khlong Toei',
    'Chaloem Mahanakhon Expressway',
    [1500, -4000],
    100,
  ],
  ['Chalong Rat Expressway, northbound', 'Chalong Rat Expressway', [5800, -1200], 0],
];

export function widerSpawns({ net }: Expansion): SpawnPoint[] {
  return STARTS.flatMap(([title, name, [e, n], bearing]) => {
    const wanted = (bearing * Math.PI) / 180;
    let best: { d: number; spawn: SpawnPoint } | null = null;
    for (const r of net.roads) {
      if (!r.chain.parts.some((q) => q.link.nameEn === name)) continue;
      const c = r.corridor;
      for (let s = 30; s < c.curve.length - 60; s += 15) {
        const { position: q, tangent: t } = c.curve.sample(s);
        const part = r.chain.parts.find((w) => c.toSource(s) + r.cutStart <= w.to);
        if (part?.link.nameEn !== name) continue;
        for (const along of r.against > 0 ? [true, false] : [true]) {
          const h = Math.atan2(t.x, -t.z) + (along ? 0 : Math.PI);
          const d = Math.hypot(q.x - e, -q.z - n) + (1 - Math.cos(h - wanted)) * 700;
          if (best && d >= best.d) continue;
          const b = c.boundaries(s);
          const i = along ? Math.min(b.length - 2, r.against + 1) : Math.max(0, r.against - 2);
          const o = (b[i] + b[i + 1]) / 2;
          const w = Math.hypot(t.x, t.z) || 1;
          best = { d, spawn: { name: title, position: [r2(q.x - (t.z / w) * o), r2(q.y + 0.14), r2(q.z + (t.x / w) * o)], heading: Math.round(Math.atan2(Math.sin(h), Math.cos(h)) * 1e4) / 1e4 } }; // prettier-ignore
        }
      }
    }
    return best ? [best.spawn] : [];
  });
}

/** Sector of a place, for reports. */
export const sectorOf = (x: number, z: number) => sectorId(sectorAt(x, z));
