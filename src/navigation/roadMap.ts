/** Kinds in the order of the numbers used in the file. */
export const MAP_KINDS = [
  'expressway', 'ramp', 'trunk', 'primary', 'secondary', 'tertiary', 'link', 'local',
] as const; // prettier-ignore
export type MapKind = (typeof MAP_KINDS)[number];

/** One link: from node, to node, one way, kind, name, metres, line as x, z pairs. */
export type MapLink = [from: number, to: number, oneway: 0 | 1, kind: number, name: number, metres: number, line: number[]]; // prettier-ignore

/** The network as the map shows it. World coordinates in whole metres. */
export interface RoadMap {
  names: string[];
  /** x, z of every node. */
  nodes: number[];
  links: MapLink[];
  /** Mapped roads that are not open. */
  closed: number[][];
  /** x, z of junctions with lights. */
  signals: number[];
  /** South, west, north, east of the box of map data. */
  box: number[];
}

/** Usual speed on each kind, metres per second, for choosing the quicker way. */
const PACE: Record<MapKind, number> = {
  expressway: 20, ramp: 11, trunk: 13, primary: 9, secondary: 8, tertiary: 7, link: 6, local: 4.5,
}; // prettier-ignore

export interface Route {
  /** Links in order; true where one is driven from its first node to its second. */
  steps: { link: number; forward: boolean }[];
  metres: number;
  seconds: number;
}
interface Edge {
  link: number;
  forward: boolean;
  to: number;
  cost: number;
}
export interface Place {
  link: number;
  /** Metres from the link's first node. */
  along: number;
  /** Metres from the line. */
  away: number;
  x: number;
  z: number;
}

/** Finds places and ways on the network. Every way follows links that can really be driven. */
export class Navigator {
  private readonly from: Edge[][];
  private readonly grid = new Map<string, number[]>();
  private static readonly CELL = 200;

  constructor(readonly map: RoadMap) {
    this.from = Array.from({ length: map.nodes.length / 2 }, () => []);
    map.links.forEach(([a, b, oneway, kind, , metres, line], i) => {
      const cost = metres / PACE[MAP_KINDS[kind]] + 1;
      this.from[a].push({ link: i, forward: true, to: b, cost });
      if (!oneway) this.from[b].push({ link: i, forward: false, to: a, cost });
      const seen = new Set<string>();
      for (let k = 2; k < line.length; k += 2) {
        const [x0, z0, x1, z1] = line.slice(k - 2, k + 2);
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 100));
        for (let j = 0; j <= n; j++) {
          const key = this.key(x0 + ((x1 - x0) * j) / n, z0 + ((z1 - z0) * j) / n);
          if (seen.has(key)) continue;
          seen.add(key);
          const cell = this.grid.get(key);
          if (cell) cell.push(i);
          else this.grid.set(key, [i]);
        }
      }
    });
  }

  private key(x: number, z: number): string {
    return `${Math.floor(x / Navigator.CELL)},${Math.floor(z / Navigator.CELL)}`;
  }

  /** The nearest link. With a heading, links that lead that way come first. */
  locate(x: number, z: number, heading?: number, reach = 400): Place | null {
    let best: (Place & { score: number }) | null = null;
    const R = Math.ceil(reach / Navigator.CELL);
    const done = new Set<number>();
    for (let i = -R; i <= R; i++) {
      for (let j = -R; j <= R; j++) {
        for (const link of this.grid.get(
          this.key(x + i * Navigator.CELL, z + j * Navigator.CELL),
        ) ?? []) {
          // prettier-ignore
          if (done.has(link)) continue;
          done.add(link);
          const p = this.project(link, x, z);
          if (p.away > reach) continue;
          let score = p.away;
          if (heading !== undefined) {
            const cos = Math.cos(p.heading - heading);
            score += this.map.links[link][2] ? (1 - cos) * 12 : (1 - Math.abs(cos)) * 12;
          }
          if (!best || score < best.score) best = { link, along: p.along, away: p.away, x: p.x, z: p.z, score }; // prettier-ignore
        }
      }
    }
    if (!best) return null;
    const { score: _, ...place } = best;
    void _;
    return place;
  }

  private project(link: number, x: number, z: number) {
    const line = this.map.links[link][6];
    let best = { away: Infinity, along: 0, x: 0, z: 0, heading: 0 };
    let s = 0;
    for (let k = 2; k < line.length; k += 2) {
      const [ax, az, bx, bz] = line.slice(k - 2, k + 2);
      const [dx, dz] = [bx - ax, bz - az];
      const l = Math.hypot(dx, dz);
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (l * l || 1)));
      const away = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (away < best.away) best = { away, along: s + l * t, x: ax + dx * t, z: az + dz * t, heading: Math.atan2(dx, -dz) }; // prettier-ignore
      s += l;
    }
    return best;
  }

  /** Quickest way between two places; null when there is none. `heading`: the way the car faces. */
  route(start: Place, goal: Place, heading?: number): Route | null {
    const { links } = this.map;
    const length = (i: number) => links[i][5];
    const pace = (i: number) => PACE[MAP_KINDS[links[i][3]]];
    const cost = new Float64Array(this.from.length).fill(Infinity);
    const via: ({ edge: Edge; at: number } | null)[] = Array.from({ length: this.from.length }, () => null); // prettier-ignore
    const heap: [number, number][] = [];
    const push = (c: number, n: number) => {
      heap.push([c, n]);
      for (let i = heap.length - 1; i > 0;) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = (): [number, number] => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length > 0) {
        heap[0] = last;
        for (let i = 0; ;) {
          let m = i;
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; // prettier-ignore
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const [a, b, oneway] = links[start.link];
    const seed = (node: number, forward: boolean, metres: number) => {
      let c = metres / pace(start.link);
      if (heading !== undefined && !oneway) {
        const p = this.project(start.link, start.x, start.z);
        // Turning round first takes time.
        if (Math.cos(p.heading - heading) > 0 !== forward) c += 40;
      }
      if (c >= cost[node]) return;
      cost[node] = c;
      via[node] = { edge: { link: start.link, forward, to: node, cost: c }, at: -1 };
      push(c, node);
    };
    // Straight along the same link.
    const same = start.link === goal.link && (oneway ? goal.along >= start.along : true);
    if (same) {
      const metres = Math.abs(goal.along - start.along);
      return { steps: [{ link: start.link, forward: goal.along >= start.along }], metres, seconds: metres / pace(start.link) }; // prettier-ignore
    }
    seed(b, true, length(start.link) - start.along);
    if (!oneway) seed(a, false, start.along);
    const [ga, gb, goalOneway] = links[goal.link];
    const last = (node: number): number => {
      const c = node === ga ? goal.along : node === gb && !goalOneway ? length(goal.link) - goal.along : Infinity; // prettier-ignore
      return c / pace(goal.link);
    };
    let best: { node: number; total: number } | null = null;
    while (heap.length > 0) {
      const [c, node] = pop();
      if (c > cost[node]) continue;
      if (best && c >= best.total) break;
      if (node === ga || node === gb) {
        const total = c + last(node);
        if (Number.isFinite(total) && (!best || total < best.total)) best = { node, total };
      }
      for (const e of this.from[node]) {
        const before = via[node]!.edge;
        // No turning on the spot.
        if (e.link === before.link) continue;
        const total = c + e.cost;
        if (total >= cost[e.to]) continue;
        cost[e.to] = total;
        via[e.to] = { edge: e, at: node };
        push(total, e.to);
      }
    }
    if (!best) return null;
    const steps: Route['steps'] = [{ link: goal.link, forward: best.node === ga }];
    let metres = best.node === ga ? goal.along : length(goal.link) - goal.along;
    for (let n = best.node; n >= 0;) {
      const { edge, at }: { edge: Edge; at: number } = via[n]!;
      steps.unshift({ link: edge.link, forward: edge.forward });
      metres += at < 0 ? (edge.forward ? length(edge.link) - start.along : start.along) : length(edge.link); // prettier-ignore
      n = at;
    }
    return { steps, metres, seconds: best.total };
  }

  /** Change of direction between two steps of a route, positive to the right. */
  turn(a: Route['steps'][number], b: Route['steps'][number]): number {
    const line = (s: Route['steps'][number]) => {
      const l = this.map.links[s.link][6];
      const pts: [number, number][] = [];
      for (let i = 0; i < l.length; i += 2) pts.push([l[i], l[i + 1]]);
      return s.forward ? pts : pts.reverse();
    };
    const [p, q] = [line(a), line(b)];
    const [p1, p2] = p.slice(-2);
    const [q1, q2] = q;
    const d = Math.atan2(q2[0] - q1[0], -(q2[1] - q1[1])) - Math.atan2(p2[0] - p1[0], -(p2[1] - p1[1])); // prettier-ignore
    return Math.atan2(Math.sin(d), Math.cos(d));
  }

  nameOf(link: number): string {
    return this.map.names[this.map.links[link][4]];
  }
}
