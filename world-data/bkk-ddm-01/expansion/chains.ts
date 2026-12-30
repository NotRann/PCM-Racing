import type { Graph, GraphNode, Link } from './graph';
import { RANK } from './graph';
import type { Plan } from './source';

/**
 * How the roads of the graph are drawn: links that carry on into one another become one chain, and
 * every other meeting of roads is one of a few kinds with its own way of joining the surfaces.
 */
export type NodeKind =
  /** The road stops on the map. */
  | 'end'
  /** One road carries on; nothing else meets it. */
  | 'bend'
  /** One-way roads part or join at a flat angle. */
  | 'flow'
  /** Lesser roads meet one that carries on without a break. */
  | 'side'
  /** Everything else: a paved area that all arms lead into. */
  | 'junction';

export interface Arm {
  link: Link;
  /** True where the link begins at the node. */
  start: boolean;
  /** Direction away from the node, radians clockwise from north. */
  bearing: number;
}

export interface Meeting {
  node: GraphNode;
  kind: NodeKind;
  arms: Arm[];
  /** Links that form one chain across the node: [arrives, leaves]. */
  through: [Link, Link] | null;
  /** At a `flow`: the link that leaves or joins on the left of the chain. */
  branch: Link | null;
  diverge: boolean;
  /** Number of the paved area, for junctions. */
  cluster: number;
}

export interface ChainPart {
  link: Link;
  /** Two-way links may be drawn against their own direction. */
  reversed: boolean;
  from: number;
  to: number;
}
export interface Joint {
  station: number;
  branch: Link;
  diverge: boolean;
}
export interface Chain {
  id: string;
  parts: ChainPart[];
  line: Plan[];
  length: number;
  joints: Joint[];
  start: Meeting;
  end: Meeting;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Point at a distance from one end of a link. */
export function along(line: readonly Plan[], d: number, fromStart: boolean): Plan {
  const n = line.length;
  let left = d;
  for (let i = 1; i < n; i++) {
    const a = fromStart ? line[i - 1] : line[n - i];
    const b = fromStart ? line[i] : line[n - i - 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l >= left || i === n - 1) {
      const t = Math.min(1, left / (l || 1));
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    left -= l;
  }
  return line[0];
}

export function armsOf(node: GraphNode): Arm[] {
  return node.links.flatMap((link) => {
    const ends = link.a === link.b ? [true, false] : [link.a === node.id];
    return ends.map((start) => {
      const p = along(link.line, Math.min(18, link.length * 0.6), start);
      return { link, start, bearing: Math.atan2(p[0] - node.at[0], p[1] - node.at[1]) };
    });
  });
}

const leaves = (a: Arm) => !a.link.oneway || a.start;
const arrives = (a: Arm) => !a.link.oneway || !a.start;

function meet(node: GraphNode, anchored: boolean): Meeting {
  const arms = armsOf(node);
  const m: Meeting = { node, kind: 'junction', arms, through: null, branch: null, diverge: false, cluster: -1 }; // prettier-ignore
  if (anchored) return { ...m, kind: 'end' };
  if (arms.length === 1) return { ...m, kind: 'end' };
  /** How far two arms are from being one straight line. */
  const kink = (a: Arm, b: Arm) => Math.abs(wrap(a.bearing - b.bearing - Math.PI));
  const oneway = arms.every((a) => a.link.oneway);
  if (arms.length === 2) {
    const [a, b] = arms;
    const fits = a.link !== b.link && (oneway ? a.start !== b.start : !a.link.oneway && !b.link.oneway); // prettier-ignore
    if (!fits || kink(a, b) > 1.9) return m;
    const [p, q] = a.start && oneway ? [b, a] : [a, b];
    return { ...m, kind: 'bend', through: [p.link, q.link] };
  }
  if (oneway && arms.length === 3 && !node.signal) {
    const out = arms.filter((a) => a.start);
    const diverge = out.length === 2;
    if (diverge || out.length === 1) {
      const pair = diverge ? out : arms.filter((a) => !a.start);
      const single = arms.find((a) => a.start !== diverge)!;
      const gap = wrap(pair[0].bearing - pair[1].bearing);
      const long = Math.min(...pair.map((a) => a.link.length)) > 24 && single.link.length > 18;
      if (long && Math.abs(gap) < 0.95 && pair.every((a) => kink(a, single) < 0.85)) {
        // Seen along the traffic, the chain keeps to the right-hand road.
        const [left, right] = gap < 0 === diverge ? [pair[0], pair[1]] : [pair[1], pair[0]];
        return {
          ...m, kind: 'flow', diverge, branch: left.link,
          through: diverge ? [single.link, right.link] : [right.link, single.link],
        }; // prettier-ignore
      }
    }
  }
  if (!node.signal) {
    // The straightest pair of the highest rank carries on, where the others are of lower rank.
    let best: { a: Arm; b: Arm; score: number } | null = null;
    for (const a of arms) {
      for (const b of arms) {
        if (a === b || a.link === b.link || !arrives(a) || !leaves(b)) continue;
        if (a.link.oneway !== b.link.oneway || kink(a, b) > 0.6) continue;
        const score = Math.min(RANK[a.link.cls], RANK[b.link.cls]) * 2 + (a.link.name && a.link.name === b.link.name ? 1 : 0) - kink(a, b); // prettier-ignore
        if (!best || score > best.score) best = { a, b, score };
      }
    }
    if (best) {
      const { a, b } = best;
      const rest = arms.filter((x) => x !== a && x !== b);
      const rank = Math.min(RANK[a.link.cls], RANK[b.link.cls]);
      if (rest.every((x) => RANK[x.link.cls] <= 2 || RANK[x.link.cls] < rank)) {
        return { ...m, kind: 'side', through: [a.link, b.link] };
      }
    }
  }
  return m;
}

/** Junction nodes that lie so close together that they are one paved area. */
function cluster(meetings: Map<number, Meeting>, links: readonly Link[]): number {
  const parent = new Map<number, number>();
  const find = (a: number): number => {
    let r = a;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(a, r);
    return r;
  };
  for (const [id, m] of meetings) if (m.kind === 'junction') parent.set(id, id);
  const size = new Map([...parent.keys()].map((k) => [k, [meetings.get(k)!.node.at]]));
  const order = [...links].sort((a, b) => a.length - b.length);
  for (const l of order) {
    if (l.length > 34 || !parent.has(l.a) || !parent.has(l.b)) continue;
    const [a, b] = [find(l.a), find(l.b)];
    if (a === b) continue;
    const all = [...size.get(a)!, ...size.get(b)!];
    const wide = Math.max(...all.map((p) => Math.max(...all.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))); // prettier-ignore
    if (wide > 78) continue;
    parent.set(a, b);
    size.set(b, all);
  }
  const numbers = new Map<number, number>();
  for (const id of parent.keys()) {
    const r = find(id);
    if (!numbers.has(r)) numbers.set(r, numbers.size);
    meetings.get(id)!.cluster = numbers.get(r)!;
  }
  return numbers.size;
}

export interface Layout {
  meetings: Map<number, Meeting>;
  chains: Chain[];
  clusters: number;
  /** Links that lie wholly inside a paved area and are not drawn. */
  inner: Set<Link>;
  chainOf: Map<Link, { chain: Chain; part: ChainPart }>;
}

/** `anchors`: nodes where the network continues in roads that are built elsewhere. */
export function layOut(graph: Graph, use: ReadonlySet<Link>, anchors: ReadonlySet<number>): Layout {
  const meetings = new Map<number, Meeting>();
  for (const n of graph.nodes.values()) {
    const links = n.links.filter((l) => use.has(l));
    if (links.length > 0) meetings.set(n.id, meet({ ...n, links }, anchors.has(n.id)));
  }
  // A ring of links without any end gets one.
  const links = graph.links.filter((l) => use.has(l));
  const clusters = cluster(meetings, links);
  const inner = new Set(
    links.filter((l) => {
      const [a, b] = [meetings.get(l.a)!, meetings.get(l.b)!];
      return a.cluster >= 0 && a.cluster === b.cluster && l.length < 60;
    }),
  );
  const drawn = links.filter((l) => !inner.has(l));
  const chains: Chain[] = [];
  const chainOf: Layout['chainOf'] = new Map();
  const done = new Set<Link>();
  const passes = (m: Meeting, l: Link) => m.through !== null && m.through.includes(l);
  const step = (m: Meeting, l: Link): Link | null => {
    if (!passes(m, l)) return null;
    const other = m.through![0] === l ? m.through![1] : m.through![0];
    return done.has(other) || inner.has(other) ? null : other;
  };
  for (const first of drawn) {
    if (done.has(first)) continue;
    done.add(first);
    // Forward from the first link, then backward.
    const list: { link: Link; reversed: boolean }[] = [{ link: first, reversed: false }];
    const endNode = (e: { link: Link; reversed: boolean }) => (e.reversed ? e.link.a : e.link.b);
    const startNode = (e: { link: Link; reversed: boolean }) => (e.reversed ? e.link.b : e.link.a);
    for (;;) {
      const at = endNode(list[list.length - 1]);
      const l = step(meetings.get(at)!, list[list.length - 1].link);
      if (!l || list.length > 400) break;
      done.add(l);
      list.push({ link: l, reversed: l.a !== at });
    }
    for (;;) {
      const at = startNode(list[0]);
      const l = step(meetings.get(at)!, list[0].link);
      if (!l || list.length > 400) break;
      done.add(l);
      list.unshift({ link: l, reversed: l.b !== at });
    }
    const line: Plan[] = [];
    const parts: ChainPart[] = [];
    let s = 0;
    for (const e of list) {
      const pts = e.reversed ? [...e.link.line].reverse() : e.link.line;
      line.push(...(line.length ? pts.slice(1) : pts));
      parts.push({ ...e, from: s, to: s + e.link.length });
      s += e.link.length;
    }
    const joints: Joint[] = [];
    parts.slice(0, -1).forEach((p) => {
      const m = meetings.get(p.reversed ? p.link.a : p.link.b)!;
      if (m.kind === 'flow') joints.push({ station: p.to, branch: m.branch!, diverge: m.diverge });
    });
    const chain: Chain = {
      id: `OSM-W${first.ways[0]}-${first.id}`, parts, line, length: s, joints,
      start: meetings.get(startNode(list[0]))!, end: meetings.get(endNode(list[list.length - 1]))!,
    }; // prettier-ignore
    chains.push(chain);
    parts.forEach((part) => chainOf.set(part.link, { chain, part }));
  }
  return { meetings, chains, clusters, inner, chainOf };
}
