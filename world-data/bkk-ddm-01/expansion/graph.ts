import type { OsmWay, Plan, Restriction, RoadSource } from './source';

/**
 * From mapped ways to a road graph. Nothing is added here that the map does not have: two roads are
 * connected only where they share a node. What the map leaves out is filled by a stated default and
 * marked as such.
 */
export type RoadClass =
  'expressway' | 'ramp' | 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'link' | 'local';

export const RANK: Record<RoadClass, number> = {
  expressway: 7, ramp: 6, trunk: 5, primary: 5, secondary: 4, tertiary: 3, link: 2, local: 1,
}; // prettier-ignore

export interface Link {
  id: number;
  a: number;
  b: number;
  /** Mapped points from a to b, plan coordinates, with the node of each. */
  line: Plan[];
  nodes: number[];
  cls: RoadClass;
  oneway: boolean;
  /** Lanes in the direction a to b, and against it. */
  lanes: number;
  back: number;
  /** False where the number of lanes is the default of the class. */
  lanesTagged: boolean;
  name: string;
  nameEn: string;
  ref: string;
  /** Mapped layer of every stretch between two points; 0 is the ground. */
  layer: number[];
  tunnel: boolean;
  maxspeed: number | null;
  turns: string | null;
  turnsBack: string | null;
  ways: number[];
  missing: string[];
  length: number;
  /** End of a road of the researched core: it takes part in the layout, but is built elsewhere. */
  core?: CoreEnd;
}

export interface CoreEnd {
  road: string;
  /** The core road begins here, so the network drives onto it. */
  begins: boolean;
}

export interface GraphNode {
  id: number;
  at: Plan;
  links: Link[];
  signal: boolean;
}

export interface Graph {
  nodes: Map<number, GraphNode>;
  links: Link[];
  restrictions: Restriction[];
  /** Ways that were left out, with the reason. */
  skipped: { way: number; why: string }[];
}

const CLASS: Record<string, RoadClass> = {
  motorway: 'expressway', motorway_link: 'ramp', trunk: 'trunk', primary: 'primary',
  secondary: 'secondary', tertiary: 'tertiary', trunk_link: 'link', primary_link: 'link',
  secondary_link: 'link', tertiary_link: 'link', unclassified: 'local', residential: 'local',
  living_street: 'local',
}; // prettier-ignore

/** Lanes for one direction where the map says nothing: a usual number (ASM-045). */
const DEFAULT_LANES: Record<RoadClass, number> = {
  expressway: 3, ramp: 1, trunk: 3, primary: 3, secondary: 2, tertiary: 1, link: 1, local: 1,
}; // prettier-ignore

export const lengthOf = (l: readonly (readonly number[])[]): number =>
  l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);

const number = (v: string | undefined): number | null => {
  const m = v === undefined ? null : /^\d+/.exec(v);
  return m ? Number(m[0]) : null;
};

/** Values of `tunnel` for a street at its usual height with something above it. */
export const OVERHEAD = new Set(['no', 'building_passage', 'covered', 'avalanche_protector']);

function readWay(
  w: OsmWay,
  at: RoadSource['at'],
): { links: Omit<Link, 'id' | 'a' | 'b'> } | string {
  const { t } = w;
  const cls = CLASS[t.highway];
  if (!cls) return `kind ${t.highway} is not driven in the game`;
  if (t.area === 'yes') return 'an area, not a line';
  if (/^(no|private)$/.test(t.motor_vehicle ?? t.vehicle ?? t.access ?? '')) return 'closed to general traffic'; // prettier-ignore
  if (t.tunnel && !OVERHEAD.has(t.tunnel)) return 'tunnel or underpass: its depth is unknown'; // prettier-ignore
  const reverse = t.oneway === '-1';
  const oneway =
    reverse ||
    t.oneway === 'yes' ||
    t.junction === 'roundabout' ||
    t.junction === 'circular' ||
    (t.oneway !== 'no' && (cls === 'expressway' || cls === 'ramp'));
  const total = number(t.lanes);
  let lanes: number;
  let back = 0;
  if (oneway) lanes = total ?? DEFAULT_LANES[cls];
  else {
    const f = number(t['lanes:forward']);
    const b = number(t['lanes:backward']);
    lanes = f ?? (total ? Math.max(1, b ? total - b : Math.floor(total / 2)) : DEFAULT_LANES[cls]);
    back = b ?? (total ? Math.max(1, total - lanes) : DEFAULT_LANES[cls]);
  }
  const nodes = reverse ? [...w.n].reverse() : [...w.n];
  const layer = number(t.layer) ?? (t.bridge && t.bridge !== 'no' ? 1 : 0);
  const line = nodes.map((n) => at.get(n)!);
  return {
    links: {
      line, nodes, cls, oneway,
      lanes: Math.min(lanes, 8), back: Math.min(back, 6), lanesTagged: total !== null,
      name: t.name ?? '', nameEn: t['name:en'] ?? '', ref: t.ref ?? '',
      layer: line.slice(1).map(() => (t.bridge && t.bridge !== 'no' ? Math.max(1, layer) : /^-/.test(t.layer ?? '') ? 0 : 0)),
      tunnel: false, maxspeed: number(t.maxspeed),
      turns: (oneway ? t['turn:lanes'] : t['turn:lanes:forward']) ?? null,
      turnsBack: t['turn:lanes:backward'] ?? null,
      ways: [w.id],
      missing: ['lanes', 'maxspeed', 'surface', 'width', 'sidewalk', 'name'].filter((k) => !t[k]),
      length: lengthOf(line),
    },
  }; // prettier-ignore
}

/** Splits ways at shared nodes, then joins what is one road without a change. */
export function buildGraph(
  source: RoadSource,
  leaveOut: ReadonlySet<number>,
  ends: readonly { core: CoreEnd; line: Plan[]; lanes: number; cls: RoadClass }[] = [],
  mainLanes = 3,
): Graph {
  for (const k of ['expressway', 'trunk', 'primary'] as const) DEFAULT_LANES[k] = mainLanes;
  const skipped: Graph['skipped'] = [];
  const parts: Omit<Link, 'id' | 'a' | 'b'>[] = [];
  for (const w of source.ways) {
    if (leaveOut.has(w.id)) {
      skipped.push({ way: w.id, why: 'part of the researched core, built from its own records' });
      continue;
    }
    if (w.t.highway === 'service') continue;
    const r = readWay(w, source.at);
    if (typeof r === 'string') skipped.push({ way: w.id, why: r });
    else if (r.links.length > 0.5) parts.push(r.links);
  }
  const uses = new Map<number, number>();
  for (const p of parts) {
    p.nodes.forEach((n, i) => {
      const end = i === 0 || i === p.nodes.length - 1;
      uses.set(n, (uses.get(n) ?? 0) + (end ? 1 : 2));
    });
  }
  const nodes = new Map<number, GraphNode>();
  const links = new Set<Link>();
  let next = 1;
  const node = (id: number): GraphNode => {
    let n = nodes.get(id);
    if (!n) nodes.set(id, (n = { id, at: source.at.get(id)!, links: [], signal: source.signals.has(id) })); // prettier-ignore
    return n;
  };
  const attach = (l: Link) => {
    links.add(l);
    node(l.a).links.push(l);
    node(l.b).links.push(l);
  };
  const detach = (l: Link) => {
    links.delete(l);
    for (const id of [l.a, l.b]) {
      const n = nodes.get(id)!;
      n.links = n.links.filter((x) => x !== l);
      if (n.links.length === 0) nodes.delete(id);
    }
  };
  for (const p of parts) {
    let from = 0;
    for (let i = 1; i < p.nodes.length; i++) {
      if (i < p.nodes.length - 1 && uses.get(p.nodes[i])! <= 2) continue;
      const line = p.line.slice(from, i + 1);
      const own = { ...p, line, nodes: p.nodes.slice(from, i + 1), layer: p.layer.slice(from, i), length: lengthOf(line) }; // prettier-ignore
      if (own.length > 0.05) attach({ ...own, ways: [...p.ways], id: next++, a: p.nodes[from], b: p.nodes[i] }); // prettier-ignore
      from = i;
    }
  }
  // The researched core ends at nodes of the map; a short piece of it stands in for the rest there.
  ends.forEach(({ core, line, lanes, cls }, i) => {
    const p = core.begins ? line[0] : line[line.length - 1];
    let best: GraphNode | null = null;
    for (const n of nodes.values()) {
      if (Math.hypot(n.at[0] - p[0], n.at[1] - p[1]) < 2.5) best = n;
    }
    if (!best) return;
    const far = -(i + 1);
    source.at.set(far, core.begins ? line[line.length - 1] : line[0]);
    const [a, b] = core.begins ? [best.id, far] : [far, best.id];
    attach({
      id: next++, a, b, line, nodes: line.map((_, k) => (k === 0 ? a : k === line.length - 1 ? b : 0)),
      cls, oneway: true, lanes, back: 0, lanesTagged: true, name: '', nameEn: '', ref: '',
      layer: line.slice(1).map(() => 0), tunnel: false, maxspeed: null, turns: null, turnsBack: null,
      ways: [], missing: [], length: lengthOf(line), core,
    }); // prettier-ignore
  });
  // A node between two links of the same kind is no junction.
  const same = (p: Link, q: Link) =>
    p.oneway === q.oneway && p.cls === q.cls && p.name === q.name && p.lanes === q.lanes && p.back === q.back; // prettier-ignore
  for (const n of [...nodes.values()]) {
    if (n.links.length !== 2 || n.signal || n.links.some((l) => l.core)) continue;
    let [p, q] = n.links;
    if (p === q || p.a === p.b || q.a === q.b) continue;
    if (p.b !== n.id) [p, q] = [q, p];
    if (p.oneway || q.oneway) {
      if (!(p.b === n.id && q.a === n.id)) continue;
    } else {
      if (p.b !== n.id) turnRound(p);
      if (q.a !== n.id) turnRound(q);
    }
    if (!same(p, q)) continue;
    detach(p);
    detach(q);
    const long = p.length > q.length ? p : q;
    attach({
      ...long, id: next++, a: p.a, b: q.b,
      line: [...p.line, ...q.line.slice(1)], nodes: [...p.nodes, ...q.nodes.slice(1)],
      layer: [...p.layer, ...q.layer], ways: [...new Set([...p.ways, ...q.ways])],
      lanesTagged: p.lanesTagged && q.lanesTagged, turns: q.turns, turnsBack: p.turnsBack,
      missing: [...new Set([...p.missing, ...q.missing])], length: p.length + q.length,
    }); // prettier-ignore
  }
  return { nodes, links: [...links], restrictions: source.restrictions, skipped };
}

/** The same two-way road, described from its other end. */
export function turnRound(l: Link): void {
  if (l.oneway) throw new Error(`Link ${l.id} has one direction only`);
  [l.a, l.b] = [l.b, l.a];
  l.line.reverse();
  l.nodes.reverse();
  l.layer.reverse();
  [l.lanes, l.back] = [l.back, l.lanes];
  [l.turns, l.turnsBack] = [l.turnsBack, l.turns];
}

/**
 * Larger one-way roads that lead out of the region, or into it. They hang on the network at one end
 * only, so they belong to it as far as the edge of the map data.
 */
export function tails(
  graph: Graph,
  inside: ReadonlySet<Link>,
  without: { has(l: Link): boolean },
  atEdge: (p: Plan) => boolean,
): { out: Set<Link>; in: Set<Link> } {
  const free = graph.links.filter((l) => !inside.has(l) && !without.has(l) && !l.core && RANK[l.cls] >= 2); // prettier-ignore
  const core = new Set<number>();
  for (const l of inside) for (const n of [l.a, l.b]) core.add(n);
  const edge = new Set<number>();
  for (const n of graph.nodes.values()) if (n.links.length === 1 && atEdge(n.at)) edge.add(n.id);
  /** Links met when walking from the nodes `from`, along the traffic or against it. */
  const walk = (from: ReadonlySet<number>, along: boolean): Set<Link> => {
    const next = new Map<number, Link[]>();
    for (const l of free) {
      for (const n of l.oneway ? [along ? l.a : l.b] : [l.a, l.b]) next.set(n, [...(next.get(n) ?? []), l]); // prettier-ignore
    }
    const found = new Set<Link>();
    const seen = new Set(from);
    const open = [...from];
    while (open.length > 0) {
      const n = open.pop()!;
      for (const l of next.get(n) ?? []) {
        found.add(l);
        const to = l.a === n ? l.b : l.a;
        if (!seen.has(to)) {
          seen.add(to);
          open.push(to);
        }
      }
    }
    return found;
  };
  const both = (a: Set<Link>, b: Set<Link>) => new Set([...a].filter((l) => b.has(l)));
  return {
    out: both(walk(core, true), walk(edge, false)),
    in: both(walk(core, false), walk(edge, true)),
  };
}

/** Largest set of links from each of which every other can be reached by driving. */
export function strongest(
  graph: Graph,
  extra: readonly (readonly [number, number])[] = [],
  without: { has(l: Link): boolean } = new Set<Link>(),
): { inside: Set<Link>; components: number } {
  const out = new Map<number, number[]>();
  const add = (a: number, b: number) => {
    const l = out.get(a);
    if (l) l.push(b);
    else out.set(a, [b]);
  };
  const links = graph.links.filter((l) => !without.has(l));
  for (const l of links) {
    add(l.a, l.b);
    if (!l.oneway) add(l.b, l.a);
  }
  for (const [a, b] of extra) add(a, b);
  // Tarjan's algorithm without recursion.
  const index = new Map<number, number>();
  const low = new Map<number, number>();
  const comp = new Map<number, number>();
  const stack: number[] = [];
  const on = new Set<number>();
  let count = 0;
  let components = 0;
  const sizes: number[] = [];
  const ids = new Set([...graph.nodes.keys(), ...out.keys()]);
  for (const root of ids) {
    if (index.has(root)) continue;
    const work: [number, number][] = [[root, 0]];
    while (work.length > 0) {
      const top = work[work.length - 1];
      const [v, i] = top;
      if (i === 0) {
        index.set(v, count);
        low.set(v, count++);
        stack.push(v);
        on.add(v);
      }
      const list = out.get(v) ?? [];
      if (i < list.length) {
        top[1]++;
        const w = list[i];
        if (!index.has(w)) work.push([w, 0]);
        else if (on.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
        continue;
      }
      work.pop();
      if (work.length > 0) {
        const u = work[work.length - 1][0];
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
      }
      if (low.get(v) === index.get(v)) {
        let size = 0;
        for (;;) {
          const w = stack.pop()!;
          on.delete(w);
          comp.set(w, components);
          size++;
          if (w === v) break;
        }
        sizes[components++] = size;
      }
    }
  }
  const best = sizes.indexOf(Math.max(...sizes));
  return {
    inside: new Set(links.filter((l) => comp.get(l.a) === best && comp.get(l.b) === best)),
    components,
  };
}
