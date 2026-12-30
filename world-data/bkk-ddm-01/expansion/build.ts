import {
  buildCorridors,
  table,
  type Corridor,
  type CorridorEnd,
  type CorridorSpec,
} from '../../../src/roads/corridor';
import { convexHull } from '../../../src/roads/compileNetwork';
import type { WorldParameters } from '../../../src/world/data/assumptions/world-parameters';
import { MAIN_ROADS, longId, stationOn } from '../roads';
import { readJson, toPlan, type SourceData } from '../sources';
import { along, layOut, type Chain, type Layout } from './chains';
import { RANK, buildGraph, strongest, tails, type CoreEnd, type Graph, type Link, type RoadClass } from './graph'; // prettier-ignore
import { solveHeights, type HeightResult, type Tie, type Track } from './heights';
import { SHAPES, applyParameters, classOf, cut, oneWayLanes, twoWayLanes, widthOf } from './shapes';
import { loadRoads, type Plan, type RoadSource } from './source';

/** Roads of the researched core that are built from their own records. */
const CORE_ROADS = [...Array(22).keys()].map((i) => i + 1).concat([63, 64, 65, 66, 67, 68]);
/** Main carriageways of the core; both ends of each lie on nodes of the map. */
const CORE_MAIN = ['0001', '0002', '0005', '0006'];

export interface NetRoad {
  id: string;
  chain: Chain;
  cls: RoadClass;
  corridor: Corridor;
  /** Metres cut from the chain's line at its start. */
  cutStart: number;
  cutEnd: number;
  oneway: boolean;
  against: number;
  width: number;
}
export interface Arm {
  road: NetRoad;
  /** True at the start of the drawn road. */
  start: boolean;
  node: number;
}
export interface Cluster {
  id: number;
  nodes: number[];
  at: Plan;
  arms: Arm[];
  signal: boolean;
  outline: { x: number; y: number; z: number }[];
}
export interface Network {
  source: RoadSource;
  graph: Graph;
  layout: Layout;
  roads: NetRoad[];
  byChain: Map<Chain, NetRoad>;
  clusters: Cluster[];
  /** Links that are on the map but cannot be reached and left again. */
  closed: Link[];
  /** Those of them that failed a check of the geometry, with the reason. */
  failed: Map<Link, string>;
  heights: HeightResult & { ids: string[] };
  components: number;
  /** Links from each of which every other one of them can be reached. */
  strong: Set<Link>;
  /** Roads that leave or enter the region: open, but there is no way round. */
  tails: { out: Set<Link>; in: Set<Link> };
  coreEnds: { road: string; begins: boolean; joined: boolean }[];
}

const LIFT: Record<RoadClass, number> = {
  expressway: 0.12, ramp: 0.115, trunk: 0.05, primary: 0.05, secondary: 0.046, tertiary: 0.042,
  link: 0.037, local: 0.03,
}; // prettier-ignore
export const liftOf = (r: NetRoad): number => LIFT[r.cls];
export const HULL_LIFT = 0.056;

export function coreWays(): Set<number> {
  const out = new Set<number>();
  for (const i of CORE_ROADS) {
    const id = longId(String(i).padStart(4, '0'));
    const r = readJson<{ sourceWays: string[] }>(`references/loc/${id}.json`);
    r.sourceWays.forEach((w) => out.add(Number(w.slice(4))));
  }
  return out;
}

/** Drives that the core offers from one of its ends to another. */
const CORE_THROUGH: [from: string, to: string][] = [
  ['0001', '0001'], ['0002', '0002'], ['0005', '0005'], ['0006', '0006'], ['0002', '0006'],
  ['0005', '0001'], ['0005', '0002'], ['0006', '0001'], ['0006', '0002'],
]; // prettier-ignore

export function buildNetwork(
  data: SourceData,
  core: ReadonlyMap<string, Corridor>,
  p: WorldParameters,
): Network {
  applyParameters(p);
  const source = loadRoads();
  const ends = CORE_MAIN.flatMap((road) => {
    const { line } = data.roads.get(longId(road))!;
    const total = core.get(longId(road))!.source.at(-1)!;
    return [true, false].map((begins) => {
      const c = core.get(longId(road))!;
      const u = begins ? 0.5 : total - 0.5;
      const lanes = c.boundaries(c.fromSource(u)).filter((v, i, b) => i > 0 && b[i - 1] - v > 1).length; // prettier-ignore
      return {
        core: { road, begins } satisfies CoreEnd,
        line: begins ? cut(line as Plan[], 0, 80) : cut(line as Plan[], total - 80, total),
        lanes,
        cls: 'expressway' as const,
      };
    });
  });
  const graph = buildGraph(source, coreWays(), ends, Math.round(p.newMainLanes));

  // Which links one can drive to and from. The core joins its own ends.
  const endNode = endNodeOf(graph);
  const extra: [number, number][] = [];
  for (const [from, to] of CORE_THROUGH) {
    const [a, b] = [endNode(from, true), endNode(to, false)];
    if (a && b) extra.push([a.b, b.a]);
  }
  const failed = new Map<Link, string>();
  /** Roads that do not fit beside the one they join; they simply meet it. */
  const loose = new Set<string>();
  for (let round = 0; ; round++) {
    const net = attempt(source, graph, extra, failed, loose, core, p);
    const more = round < 6 ? faults(net, core, p) : new Map<Link, string>();
    const before = loose.size;
    for (const r of net.roads) {
      const { points } = r.corridor.curve;
      if (points.some((q, i) => i > 0 && Math.hypot(q.x - points[i - 1].x, q.z - points[i - 1].z) > 6)) loose.add(r.id); // prettier-ignore
    }
    if (more.size === 0 && (round >= 6 || loose.size === before)) return net;
    more.forEach((why, l) => failed.set(l, why));
  }
}

const endNodeOf = (graph: Graph) => (road: string, begins: boolean) =>
  graph.links.find((l) => l.core?.road === road && l.core.begins === begins);

/** Roads that cannot be driven as they came out. The lesser road of a pair is given up. */
function faults(
  net: Network,
  core: ReadonlyMap<string, Corridor>,
  p: WorldParameters,
): Map<Link, string> {
  const out = new Map<Link, string>();
  const rank = (c: Chain) => RANK[classOf(c)];
  const drop = (c: Chain, s: number, why: string) => {
    const part = c.parts.find((q) => !q.link.core && s <= q.to + 0.01) ?? c.parts.find((q) => !q.link.core)!; // prettier-ignore
    out.set(part.link, why);
  };
  for (const r of net.roads) {
    const { curve } = r.corridor;
    const limit = rank(r.chain) >= 5 ? 0.085 : 0.095;
    for (let s = 0; s < curve.length; s += 4) {
      const { tangent: t } = curve.sample(s);
      if (Math.abs(t.y) / (Math.hypot(t.x, t.z) || 1e-9) > limit) {
        drop(r.chain, r.corridor.toSource(s) + r.cutStart, 'grade too steep for the known order of levels'); // prettier-ignore
        break;
      }
    }
  }
  // Roads that meet have to be level with each other there.
  const endOf = (r: NetRoad, start: boolean) => r.corridor.curve.sample(start ? 0 : r.corridor.curve.length).position; // prettier-ignore
  const dropEnd = (r: NetRoad, start: boolean, why: string) =>
    drop(r.chain, start ? 0 : r.chain.length, why);
  const apart = (a: { x: number; y: number; z: number }, b: typeof a) =>
    Math.abs(a.y - b.y) > 0.5 + 0.1 * Math.hypot(a.x - b.x, a.z - b.z);
  for (const { arms } of net.clusters) {
    const list = [...arms].sort((a, b) => rank(b.road.chain) - rank(a.road.chain));
    list.forEach((arm, i) => {
      const q = endOf(arm.road, arm.start);
      if (list.slice(0, i).some((o) => apart(q, endOf(o.road, o.start)))) dropEnd(arm.road, arm.start, 'not level with the junction it leads to'); // prettier-ignore
    });
  }
  for (const r of net.roads) {
    for (const start of [true, false]) {
      const m = start ? r.chain.start : r.chain.end;
      if (m.kind !== 'side' || !m.through) continue;
      const main = net.byChain.get(net.layout.chainOf.get(m.through[0])?.chain as Chain);
      if (!main || main === r) continue;
      const q = endOf(r, start);
      const { curve } = main.corridor;
      let near = { d: Infinity, y: q.y };
      for (let s = 0; s <= curve.length; s += 3) {
        const o = curve.sample(s).position;
        const d = Math.hypot(o.x - q.x, o.z - q.z);
        if (d < near.d) near = { d, y: o.y };
      }
      if (near.d < 30 && Math.abs(near.y - q.y) > 0.6) dropEnd(r, start, 'not level with the road it leads to'); // prettier-ignore
    }
    // A line that comes back over itself at the same level.
    if (rank(r.chain) >= 5) continue;
    const { curve } = r.corridor;
    const list: { s: number; x: number; y: number; z: number }[] = [];
    for (let s = 0; s < curve.length && curve.length < 900; s += 5) list.push({ s, ...curve.sample(s).position }); // prettier-ignore
    const fold = list.find((a) => list.some((b) => b.s - a.s > 30 && Math.hypot(a.x - b.x, a.z - b.z) < r.width * 0.7 && Math.abs(a.y - b.y) > 0.3 && Math.abs(a.y - b.y) < 4)); // prettier-ignore
    if (fold) drop(r.chain, r.corridor.toSource(fold.s) + r.cutStart, 'runs back over itself without room for a deck'); // prettier-ignore
  }
  const byId = new Map(net.layout.chains.map((c) => [c.id, c]));
  const least = p.deckDepth + p.minClearHeight - 0.05;
  const ends = CORE_MAIN.flatMap((id) => {
    const { points } = core.get(longId(id))!.curve;
    return [points[0], points[points.length - 1]];
  });
  for (const c of net.heights.crossings) {
    if (c.separation >= least) continue;
    // A main road is worth more than headroom for the tallest vehicles; the report names these places.
    if (c.separation >= p.deckDepth + 3.6 && Math.min(...[c.upper, c.lower].map((k) => { const x = byId.get(net.heights.ids[k]); return x ? rank(x) : 9; })) >= 4) continue; // prettier-ignore
    // Where the core ends, its closed ramps come down beside the road that carries it on.
    if (ends.some((q) => Math.hypot(q.x - c.at[0], -q.z - c.at[1]) < 520) && !byId.has(net.heights.ids[c.upper])) continue; // prettier-ignore
    const [a, b] = [byId.get(net.heights.ids[c.upper]), byId.get(net.heights.ids[c.lower])];
    const lesser = !a ? b : !b ? a : rank(a) < rank(b) ? a : b;
    if (lesser)
      drop(
        lesser,
        stationOn(lesser.line, c.at).station,
        `too little height at a crossing (${c.separation.toFixed(1)} m between ${net.heights.ids[c.upper]} and ${net.heights.ids[c.lower]})`,
      );
  }
  return out;
}

function attempt(
  source: RoadSource,
  graph: Graph,
  extra: readonly [number, number][],
  failed: Map<Link, string>,
  loose: ReadonlySet<string>,
  core: ReadonlyMap<string, Corridor>,
  p: WorldParameters,
): Network {
  const endNode = endNodeOf(graph);
  const { inside: strong, components } = strongest(graph, extra, failed);
  const ways = tails(graph, strong, failed, edgeOf(source));
  const inside = new Set([...strong, ...ways.out, ...ways.in]);
  const layout = layOut(graph, inside, new Set());
  const chains = layout.chains;

  // --- Where roads stop before a junction ---------------------------------------------------
  const half = new Map(chains.map((c) => [c, widthOf(c) / 2]));
  const drawnLength = (c: Chain) => c.parts.filter((q) => !q.link.core).reduce((s, q) => s + q.link.length, 0); // prettier-ignore
  const isCore = (c: Chain, start: boolean) => (start ? c.parts[0] : c.parts[c.parts.length - 1]).link.core; // prettier-ignore
  type End = { chain: Chain; start: boolean; line: Plan[]; half: number; bearing: number };
  const byCluster = new Map<number, End[]>();
  const strips = new Map<number, { line: Plan[]; half: number }[]>();
  for (const chain of chains) {
    for (const start of [true, false]) {
      const m = start ? chain.start : chain.end;
      if (m.cluster < 0) continue;
      const line = start ? chain.line : [...chain.line].reverse();
      const q = along(chain.line, Math.min(25, chain.length * 0.6), start);
      const e: End = { chain, start, line: cut(line, 0, 90), half: half.get(chain)!, bearing: Math.atan2(q[0] - line[0][0], q[1] - line[0][1]) }; // prettier-ignore
      byCluster.set(m.cluster, [...(byCluster.get(m.cluster) ?? []), e]);
    }
  }
  for (const l of layout.inner) {
    const k = layout.meetings.get(l.a)!.cluster;
    const w = ((l.lanes + l.back) * SHAPES[l.cls].lane) / 2;
    strips.set(k, [...(strips.get(k) ?? []), { line: l.line, half: w }]);
  }
  const trims = new Map<Chain, [number, number]>(chains.map((c) => [c, [0, 0]]));
  for (const [k, list] of byCluster) {
    for (const e of list) {
      const margin = RANK[classOf(e.chain)] >= 3 ? 3.5 : 1.6;
      const others = [
        ...list.filter((o) => o !== e && Math.abs(wrap(o.bearing - e.bearing)) > 0.42),
        ...(strips.get(k) ?? []),
      ];
      const most = Math.min(46, drawnLength(e.chain) * 0.42);
      let t = Math.min(1.5, most);
      for (; t < most; t += 1) {
        const a = along(e.line, t, true);
        const b = along(e.line, t + 1.5, true);
        const h = Math.atan2(b[0] - a[0], b[1] - a[1]);
        const r: Plan = [Math.cos(h), -Math.sin(h)];
        const clear = others.every((o) =>
          [-1, 0, 1].every((side) => {
            const q: Plan = [a[0] + r[0] * side * e.half, a[1] + r[1] * side * e.half];
            return stationOn(o.line, q).distance > o.half + margin * (side === 0 ? 0.5 : 1);
          }),
        );
        if (clear) break;
      }
      trims.get(e.chain)![e.start ? 0 : 1] = Math.min(t + 0.5, most);
    }
  }

  // --- Heights ------------------------------------------------------------------------------
  const tracks: Track[] = chains.map((c) => ({
    id: c.id, line: c.line, length: c.length, cls: classOf(c), half: half.get(c)!,
    layerAt: layerOf(c),
    ...(c.parts.some((q) => q.link.core) && { fixed: onCore(c, core) }),
  })); // prettier-ignore
  const indexOf = new Map(chains.map((c, i) => [c, i]));
  const ties: Tie[] = [];
  const nodeStation = (c: Chain, node: number): number | null => {
    for (const q of c.parts) {
      const [a, b] = q.reversed ? [q.link.b, q.link.a] : [q.link.a, q.link.b];
      if (a === node) return q.from;
      if (b === node) return q.to;
    }
    return null;
  };
  for (const m of layout.meetings.values()) {
    const here = [...new Set(m.arms.map((a) => layout.chainOf.get(a.link)?.chain).filter((c) => c !== undefined))]; // prettier-ignore
    for (let i = 1; i < here.length; i++) {
      ties.push({
        a: [indexOf.get(here[0])!, nodeStation(here[0], m.node.id)!],
        b: [indexOf.get(here[i])!, nodeStation(here[i], m.node.id)!],
      });
    }
  }
  // A road that leaves or joins shares the surface of the other one until they have parted.
  for (const m of layout.meetings.values()) {
    if (m.kind !== 'flow') continue;
    const branch = layout.chainOf.get(m.branch!)!;
    const main = layout.chainOf.get(m.through![m.diverge ? 1 : 0])!;
    if (branch.chain === main.chain) continue;
    const dir = m.diverge ? 1 : -1;
    const [s0, t0] = [m.diverge ? branch.part.from : branch.part.to, m.diverge ? main.part.from : main.part.to]; // prettier-ignore
    const reach = half.get(branch.chain)! + half.get(main.chain)! + 2.2;
    const levels = [layerOf(branch.chain), layerOf(main.chain)];
    for (let d = 9; d < 190; d += 9) {
      const [s, t] = [s0 + dir * d, t0 + dir * d];
      if (s < 0 || t < 0 || s > branch.chain.length || t > main.chain.length) break;
      const [p1, q1] = [along(branch.chain.line, s, true), along(main.chain.line, t, true)];
      if (Math.hypot(p1[0] - q1[0], p1[1] - q1[1]) > reach) break;
      // One of them climbs away while the other stays below, side by side.
      if (d > 20 && levels[0](s) !== levels[1](t)) break;
      ties.push({ a: [indexOf.get(branch.chain)!, s], b: [indexOf.get(main.chain)!, t] });
    }
  }
  for (const list of byCluster.values()) {
    for (let i = 1; i < list.length; i++) {
      const at = (e: End): [number, number] => [indexOf.get(e.chain)!, e.start ? 0 : e.chain.length]; // prettier-ignore
      ties.push({ a: at(list[0]), b: at(list[i]) });
    }
  }
  // The core keeps its heights, and holds the new roads that carry it on.
  const coreLayers = layersOfCore(source);
  for (const [id, c] of core) {
    const n = Number(id.slice(-4));
    if (n > 22 && n < 63) continue;
    const line = c.curve.points.filter((_, i) => i % 3 === 0 || i === c.curve.points.length - 1).map((q): Plan => [q.x, -q.z]); // prettier-ignore
    const length = line.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) : 0), 0); // prettier-ignore
    const y = (s: number) => c.curve.sample((s / length) * c.curve.length).position.y;
    const k = tracks.length;
    tracks.push({ id, line, length, cls: 'expressway', half: 6, fixed: y, closed: MAIN_ROADS[id.slice(-4)]?.use !== 'drivable', layerAt: (s) => (y(s) > 3 ? Math.max(1, coreLayers(along(line, s, true))) : 0) }); // prettier-ignore
    for (const begins of [true, false]) {
      const l = endNode(id.slice(-4), begins);
      const hit = l && layout.chainOf.get(l);
      if (hit) ties.push({ a: [k, begins ? 0 : length], b: [indexOf.get(hit.chain)!, begins ? hit.part.from : hit.part.to] }); // prettier-ignore
    }
  }
  const heights = solveHeights(tracks, ties, {
    separation: p.deckDepth + p.minClearHeight + 0.35,
    deckLevel: p.newDeckLevel, layerStep: p.newLayerStep,
    expresswayGrade: 0.045, grade: Math.min(0.07, p.maxGrade),
  }); // prettier-ignore

  const room = roomFor(chains, half, heights.profiles, layout);

  // --- Cross-sections and lines -----------------------------------------------------------------
  const specs: CorridorSpec[] = [];
  const kept: { chain: Chain; cls: RoadClass; a: number; b: number; against: number }[] = [];
  chains.forEach((chain, k) => {
    if (chain.parts.every((q) => q.link.core)) return;
    const cls = classOf(chain);
    const shape = SHAPES[cls];
    const coreStart = isCore(chain, true);
    const coreEnd = isCore(chain, false);
    const [t0, t1] = trims.get(chain)!;
    const a = coreStart ? chain.parts[0].to : t0;
    const b = coreEnd ? chain.parts[chain.parts.length - 1].from : chain.length - t1;
    const oneway = chain.parts[0].link.oneway;
    let against = 0;
    let section: Pick<CorridorSpec, 'lanes' | 'right'>;
    if (oneway) section = oneWayLanes(chain, a, b, shape.lane);
    else {
      const [f, w] = twoWayLanes(chain);
      against = w;
      section = {
        lanes: Array.from({ length: f + w }, (_, i) => ({ index: i + 1, from: -50, to: b - a + 50, taperIn: 0, taperOut: 0 })), // prettier-ignore
        right: [[0, w * shape.lane]],
      };
    }
    const single = oneway && cls === 'local' && chain.parts.every((q) => q.link.lanes === 1);
    const lane = single ? 3.6 : shape.lane;
    if (single) section.right = [[0, lane / 2]];
    const side = (start: boolean): CorridorEnd => {
      const m = start ? chain.start : chain.end;
      const own = (start ? chain.parts[0] : chain.parts[chain.parts.length - 1]).link;
      if (m.kind !== 'flow' || m.branch !== own || loose.has(chain.id)) return { kind: 'free' };
      // Beside the part of the main road that runs along with this one.
      const near = m.through![m.diverge ? 1 : 0];
      if (near.core) return { kind: 'beside', road: longId(near.core.road), closed: false };
      const { chain: main, part } = layout.chainOf.get(near)!;
      if (main === chain) return { kind: 'free' };
      const first = main.parts[0].link.core ? main.parts[0].to : trims.get(main)![0];
      return { kind: 'beside', road: main.id, closed: false, at: (m.diverge ? part.from : part.to) - first }; // prettier-ignore
    };
    const pinOf = (end: CoreEnd | undefined) => {
      if (!end) return undefined;
      const c = core.get(longId(end.road))!;
      return { c, s: end.begins ? 0 : c.curve.length };
    };
    const [p0, p1] = [pinOf(coreStart), pinOf(coreEnd)];
    // The right edge meets that of the core.
    const right = section.right!.map(([s, v]): [number, number] => {
      let out = v;
      if (p0) out += (p0.c.rightAt(p0.s) - section.right![0][1]) * Math.max(0, 1 - s / 70);
      if (p1) out += (p1.c.rightAt(p1.s) - section.right!.at(-1)![1]) * Math.max(0, 1 - (b - a - s) / 70); // prettier-ignore
      return [s, out];
    });
    if (right.length === 1 && right[0][0] === 0) right.push([b - a, right[0][1]]);
    // Narrower lanes stay in the middle of the mapped line.
    const own = room[k];
    if (own) {
      const rows = [...right.map(([s]) => s), ...own.map(([s]) => s - a)].filter((s) => s >= 0 && s <= b - a); // prettier-ignore
      const old = right.map((q): [number, number] => [...q]);
      right.length = 0;
      for (const s of [...new Set(rows)].sort((x, y) => x - y)) right.push([s, table(old, s) * table(own, s + a)]); // prettier-ignore
    }
    specs.push({
      id: chain.id,
      line: cut(chain.line, a, b),
      heights: heights.profiles[k].filter(([s]) => s >= a - 12 && s <= b + 12).map(([s, h]) => [s - a, h]), // prettier-ignore
      laneWidth: lane,
      lanes: section.lanes,
      rightLanes: right[0][1] / lane,
      right,
      against,
      ...(room[k] && { squeeze: room[k].map(([s, v]): [number, number] => [s - a, v]) }),
      shoulders: shape.shoulders,
      smoothing: Math.min(shape.smoothing, Math.max(1, (b - a) / 6)),
      straightEnds: true,
      pin: {
        ...(p0 && { start: p0.c.curve.sample(p0.s).position }),
        ...(p1 && { end: p1.c.curve.sample(p1.s).position }),
      },
      start: side(true),
      end: side(false),
    });
    kept.push({ chain, cls, a, b, against });
  });
  const corridors = buildCorridors(specs, {
    shoulderLeft: 0.4, shoulderRight: 0.4, edgeGap: p.edgeGap, lineSmoothing: 5, profileSmoothing: 9, settle: 60,
  }, core); // prettier-ignore
  const roads: NetRoad[] = kept.map((q) => ({
    id: q.chain.id, chain: q.chain, cls: q.cls, corridor: corridors.get(q.chain.id)!,
    cutStart: q.a, cutEnd: q.chain.length - q.b, oneway: q.chain.parts[0].link.oneway, against: q.against,
    width: half.get(q.chain)! * 2,
  })); // prettier-ignore
  const byChain = new Map(roads.map((r) => [r.chain, r]));

  // --- Paved areas -------------------------------------------------------------------------------
  const nodesOf = new Map<number, number[]>();
  for (const [id, m] of layout.meetings) {
    if (m.cluster >= 0) nodesOf.set(m.cluster, [...(nodesOf.get(m.cluster) ?? []), id]);
  }
  const clusters: Cluster[] = [];
  for (const [k, nodes] of nodesOf) {
    const arms: Arm[] = (byCluster.get(k) ?? []).flatMap((e) => {
      const road = byChain.get(e.chain);
      return road ? [{ road, start: e.start, node: (e.start ? e.chain.start : e.chain.end).node.id }] : []; // prettier-ignore
    });
    const corners = arms.flatMap(({ road, start }) => mouth(road.corridor, start ? 0 : road.corridor.curve.length)); // prettier-ignore
    for (const n of nodes) {
      for (const a of layout.meetings.get(n)!.arms) {
        if (!a.link.core) continue;
        const c = core.get(longId(a.link.core.road))!;
        corners.push(...mouth(c, a.link.core.begins ? 0 : c.curve.length));
      }
    }
    const at = nodes.reduce<Plan>((s, n) => { const q = graph.nodes.get(n)!.at; return [s[0] + q[0] / nodes.length, s[1] + q[1] / nodes.length]; }, [0, 0]); // prettier-ignore
    clusters.push({
      id: k, nodes, at, arms,
      signal: nodes.some((n) => source.signals.has(n)) || arms.some((a) => signalNear(a, source)),
      outline: corners.length > 2 ? convexHull(corners) : [],
    }); // prettier-ignore
  }
  return {
    source, graph, layout, roads, byChain, clusters,
    closed: graph.links.filter((l) => !inside.has(l) && !l.core),
    failed,
    heights: { ...heights, ids: tracks.map((t) => t.id) },
    components,
    strong,
    tails: ways,
    coreEnds: CORE_MAIN.flatMap((road) => [true, false].map((begins) => {
      const l = endNode(road, begins);
      return { road, begins, joined: !!l && inside.has(l) && layout.meetings.get(begins ? l.a : l.b)!.arms.length > 1 };
    })),
  }; // prettier-ignore
} // prettier-ignore

/**
 * Share of its usual width that each road has room for. Mapped lines of two directions often lie
 * closer together than usual lanes need; both then get narrower lanes instead of covering each other.
 */
function roomFor(
  chains: readonly Chain[],
  half: ReadonlyMap<Chain, number>,
  profiles: readonly [number, number][][],
  layout: Layout,
): ([number, number][] | null)[] {
  const STEP = 10;
  const CELL = 30;
  const NARROWEST = 0.74;
  interface Spot { k: number; s: number; p: Plan; h: number; y: number } // prettier-ignore
  const grid = new Map<string, Spot[]>();
  const spots: Spot[][] = chains.map((c, k) => {
    const out: Spot[] = [];
    if (RANK[classOf(c)] < 2) return out;
    const n = Math.max(1, Math.round(c.length / STEP));
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * c.length;
      const p = along(c.line, s, true);
      const [a, b] = [along(c.line, Math.max(0, s - 3), true), along(c.line, s + 3, true)];
      out.push({ k, s, p, h: Math.atan2(b[0] - a[0], b[1] - a[1]), y: table(profiles[k], s) });
    }
    return out;
  });
  const key = (p: Plan) => `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
  for (const q of spots.flat()) grid.set(key(q.p), [...(grid.get(key(q.p)) ?? []), q]);
  // Roads that leave or join each other run side by side by intention.
  const joined = new Set<string>();
  const pair = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  const index = new Map(chains.map((c, i) => [c, i]));
  for (const m of layout.meetings.values()) {
    if (m.kind !== 'flow') continue;
    const [a, b] = [m.branch!, m.through![0]].map((l) => index.get(layout.chainOf.get(l)!.chain)!);
    joined.add(pair(a, b));
  }
  return spots.map((list, k) => {
    if (list.length === 0) return null;
    const share = list.map((q) => {
      let least = 1;
      const [i, j] = [Math.floor(q.p[0] / CELL), Math.floor(q.p[1] / CELL)];
      for (let a = i - 1; a <= i + 1; a++) {
        for (let b = j - 1; b <= j + 1; b++) {
          for (const o of grid.get(`${a},${b}`) ?? []) {
            if (o.k === k || Math.abs(o.y - q.y) > 3 || joined.has(pair(o.k, k))) continue;
            if (Math.abs(Math.sin(o.h - q.h)) > 0.25) continue;
            const [dx, dy] = [o.p[0] - q.p[0], o.p[1] - q.p[1]];
            if (Math.abs(dx * Math.sin(q.h) + dy * Math.cos(q.h)) > STEP * 0.6) continue;
            const apart = Math.abs(dx * Math.cos(q.h) - dy * Math.sin(q.h));
            const need = half.get(chains[k])! + half.get(chains[o.k])! + 0.5;
            // Closer than half of that is one place mapped twice, not two roads.
            if (apart < need && apart > need * 0.5) least = Math.min(least, apart / need);
          }
        }
      }
      return Math.max(NARROWEST, least);
    });
    if (share.every((v) => v > 0.995)) return null;
    // Change over some length, never in a step.
    const wide = share.map((_, i) => Math.min(...share.slice(Math.max(0, i - 3), i + 4)));
    const soft = wide.map((_, i) => {
      const part = wide.slice(Math.max(0, i - 3), i + 4);
      return part.reduce((a, b) => a + b, 0) / part.length;
    });
    return list.map((q, i): [number, number] => [q.s, soft[i]]);
  });
}

/** True for places at the edge of the box that was fetched, or beyond it. */
export function edgeOf(source: RoadSource): (p: Plan) => boolean {
  const [s, w, n, e] = source.source.box;
  const [x0, y0] = toPlan([w, s]);
  const [x1, y1] = toPlan([e, n]);
  const near = 60;
  return ([x, y]) => x < x0 + near || x > x1 - near || y < y0 + near || y > y1 - near;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Both edges of a road at a station. */
export function mouth(c: Corridor, s: number): { x: number; y: number; z: number }[] {
  const { position: q, tangent: t } = c.curve.sample(s);
  const h = Math.hypot(t.x, t.z) || 1;
  return c.paved(s).map((o) => ({ x: q.x - (t.z / h) * o, y: q.y, z: q.z + (t.x / h) * o }));
}

/** Height along the stretches that belong to the core, null elsewhere. */
function onCore(c: Chain, core: ReadonlyMap<string, Corridor>): (s: number) => number | null {
  return (s) => {
    for (const { link, from, to } of c.parts) {
      if (!link.core || s < from - 0.01 || s > to + 0.01) continue;
      const road = core.get(longId(link.core.road))!;
      return road.curve.sample(link.core.begins ? s - from : road.curve.length - (to - s)).position.y; // prettier-ignore
    }
    return null;
  };
}

function layerOf(c: Chain): (s: number) => number {
  const rows: [number, number][] = [];
  for (const { link, reversed, from } of c.parts) {
    const n = link.line.length;
    let s = from;
    for (let i = 1; i < n; i++) {
      const k = reversed ? n - i : i;
      s += Math.hypot(link.line[k][0] - link.line[k - 1][0], link.line[k][1] - link.line[k - 1][1]);
      rows.push([s, link.layer[k - 1]]);
    }
  }
  return (s) => (rows.find((r) => s <= r[0] + 1e-6) ?? rows[rows.length - 1])[1];
}

/** Mapped layer of the core road nearest to a point. */
function layersOfCore(source: RoadSource): (p: Plan) => number {
  const ways = coreWays();
  const list = source.ways
    .filter((w) => ways.has(w.id) && w.t.bridge && w.t.bridge !== 'no')
    .map((w) => ({ line: w.n.map((n) => source.at.get(n)!), layer: Math.max(1, Number(w.t.layer ?? 1)) })); // prettier-ignore
  return (p) => {
    let best = { d: 12, layer: 1 };
    for (const w of list) {
      const { distance } = stationOn(w.line, p);
      if (distance < best.d) best = { d: distance, layer: w.layer };
    }
    return best.layer;
  };
}

/** The map often puts the light at the stop line, some way before the junction. */
function signalNear({ road, start }: Arm, source: RoadSource): boolean {
  const { chain } = road;
  let s = 0;
  const parts = start ? chain.parts : [...chain.parts].reverse();
  for (const { link, reversed } of parts) {
    const forward = reversed !== start;
    const n = link.nodes.length;
    for (let i = 0; i < n; i++) {
      const k = forward ? i : n - 1 - i;
      if (i > 0) {
        const q = forward ? k - 1 : k + 1;
        s += Math.hypot(link.line[k][0] - link.line[q][0], link.line[k][1] - link.line[q][1]);
      }
      if (s > 48) return false;
      if (source.signals.has(link.nodes[k])) return true;
    }
  }
  return false;
}
