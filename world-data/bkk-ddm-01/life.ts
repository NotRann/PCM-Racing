import type { Corridor } from '../../src/roads/corridor';
import type { LifeData, SpotKind } from '../../src/life/lifeData';
import { hash, type Plan } from './occupancy';
import { beside } from './world';

export type { LifeData };

/** One side of a street, as the street furniture was laid out along it. */
export interface Side {
  osm: number;
  side: number;
  edge: number;
  steps: {
    s: number;
    kind: 'walk' | 'cross' | 'block';
    /** Distance of the walking line from the kerb; negative is on the road. */
    lateral: number;
    at: (s: number, lateral: number) => ReturnType<typeof beside>;
  }[];
  spots: {
    s: number;
    lateral: number;
    turn: 'street' | 'house' | 'along' | 'back' | 'cook' | 'guest';
    kind: SpotKind;
    across?: number;
  }[];
  detours?: { from: number; to: number; lateral: number }[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const KERB = 0.14;
/** Widest side street that people cross on their way, metres. */
const CROSSING = 18;
const SHORTEST = 24;

/** Lines that people walk along and places where they stand or sit (ASM-039). */
export function walkways(sides: Side[]): Pick<LifeData, 'walks' | 'spots'> {
  const walks: LifeData['walks'] = [];
  const spots: LifeData['spots'] = [];
  for (const row of sides) {
    let run: Side['steps'] = [];
    const flush = () => {
      while (run.length && run[0].kind === 'cross') run.shift();
      while (run.length && run[run.length - 1].kind === 'cross') run.pop();
      if (run.length > 1 && run[run.length - 1].s - run[0].s >= SHORTEST) {
        const path = run.flatMap((t) => {
          const q = t.at(t.s, t.lateral);
          return [r2(q.x), t.kind === 'cross' || t.lateral < 0 ? 0.05 : KERB, r2(q.z)];
        });
        walks.push({ path });
      }
      run = [];
    };
    let crossed = 0;
    for (const t of row.steps) {
      crossed = t.kind === 'cross' ? crossed + 3 : 0;
      if (t.kind === 'block' || crossed > CROSSING) flush();
      if (t.kind !== 'block' && crossed <= CROSSING) run.push(t);
    }
    flush();
    for (const spot of row.spots) {
      const step = row.steps.find((t) => Math.abs(t.s - spot.s) < 1.6 && t.kind === 'walk');
      if (!step) continue;
      const q = step.at(spot.s, spot.lateral);
      // Away from the street, as the street furniture is turned.
      const away = q.heading + (row.side > 0 ? 0 : Math.PI);
      const cart = away + Math.PI / 2;
      let { x, z } = q;
      let heading = { street: away - Math.PI / 2, house: away + Math.PI / 2, along: away, back: away + Math.PI, cook: cart, guest: cart }[spot.turn]; // prettier-ignore
      if (spot.turn === 'cook' || spot.turn === 'guest') {
        const [a, b] = spot.turn === 'cook' ? [0.1, 0.78] : [spot.across!, -0.75];
        x += a * Math.cos(cart) - b * Math.sin(cart);
        z += a * Math.sin(cart) + b * Math.cos(cart);
      } else heading += (hash(x, z) - 0.5) * 0.7;
      spots.push({ kind: spot.kind, at: [r2(x), KERB, r2(z), r2(heading)] });
    }
  }
  return { walks, spots };
}

interface Edge {
  to: string;
  line: Plan[];
  width: number;
  length: number;
}

const keyOf = (q: Plan) => `${Math.round(q[0] * 2)} ${Math.round(q[1] * 2)}`;
const lengthOf = (l: Plan[]) =>
  l.reduce((t, q, i) => (i ? t + Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0);

/**
 * Closed rounds for vehicles on streets that are scenery (ASM-040). They follow mapped streets and
 * keep left; directions, turns and numbers are the game's own. Nobody can drive there.
 */
export function lifeOf(
  streets: { osm: number; kind: string; line: Plan[]; width: number }[],
  ground: Corridor[],
  distanceToDrive: (e: number, n: number) => number,
  /** False inside a building or where a deck comes down. */
  clear: (e: number, n: number) => boolean,
): LifeData['rides'] {
  const rides: LifeData['rides'] = [];
  const net = new Map<string, Edge[]>();
  const used = new Map<string, number>();
  const usable = streets.filter((s) => s.kind !== 'service');
  for (const s of usable) for (const q of s.line) used.set(keyOf(q), (used.get(keyOf(q)) ?? 0) + 1);
  const link = (line: Plan[], width: number) => {
    const length = lengthOf(line);
    if (length < 6) return;
    // Some mapped outlines reach over the street; nobody drives through a wall.
    let hits = 0;
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const side = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l].map((v) => v * Math.min(2.4, width / 2));
      for (let d = 0; d < l; d += 2) {
        const [e, n] = [p[0] + ((q[0] - p[0]) * d) / l, p[1] + ((q[1] - p[1]) * d) / l];
        if (![-1, 0, 1].every((k) => clear(e + side[0] * k, n + side[1] * k))) hits += 2;
      }
    }
    if (hits > 4) return;
    const [a, b] = [keyOf(line[0]), keyOf(line[line.length - 1])];
    if (a === b) return;
    net.set(a, [...(net.get(a) ?? []), { to: b, line, width, length }]);
    net.set(b, [...(net.get(b) ?? []), { to: a, line: [...line].reverse(), width, length }]);
  };
  for (const s of usable) {
    let part: Plan[] = [s.line[0]];
    for (let i = 1; i < s.line.length; i++) {
      part.push(s.line[i]);
      if (i === s.line.length - 1 || used.get(keyOf(s.line[i]))! > 1) {
        link(part, s.width);
        part = [s.line[i]];
      }
    }
  }
  // Streets that lead nowhere are left out, so that no round has to turn on the spot.
  for (let changed = true; changed;) {
    changed = false;
    for (const [k, list] of net) {
      if (list.length !== 1) continue;
      changed = true;
      net.delete(k);
      const other = net.get(list[0].to);
      if (other) net.set(list[0].to, other.filter((e) => e.to !== k || e.length !== list[0].length)); // prettier-ignore
    }
  }
  const covered = new Map<string, number>();
  const name = (from: string, e: Edge) => `${from}>${e.to}:${Math.round(e.length)}`;
  const starts = [...net].flatMap(([from, list]) =>
    list
      .filter((e) => e.length > 25 && distanceToDrive(...e.line[Math.floor(e.line.length / 2)]) < 260)
      .map((e) => ({ from, e })),
  ); // prettier-ignore
  starts.sort((a, b) => hash(a.e.length, a.e.line[0][0]) - hash(b.e.length, b.e.line[0][0]));
  for (const start of starts) {
    if (covered.has(name(start.from, start.e))) continue;
    const route = round(net, start.from, start.e, covered, name);
    if (!route) continue;
    for (const { from, e } of route) covered.set(name(from, e), 1);
    const line = route.flatMap(({ e }) => e.line.slice(0, -1));
    const width = Math.min(...route.map(({ e }) => e.width));
    const path = beside2(soft(line, true), Math.min(1.7, width / 4), true);
    if (path.length < 8) continue;
    rides.push({ path: flat(path, 0.05), speed: width > 7 ? 10 : 7 });
    if (rides.length >= 70) break;
  }
  // Larger roads on the ground: out on one side, back on the other.
  for (const c of ground) {
    if (c.curve.length < 90) continue;
    const there: Plan[] = [];
    const back: Plan[] = [];
    let near = Infinity;
    for (let s = 4; s < c.curve.length - 4; s += 7) {
      const [l, r] = c.paved(s);
      const reach = Math.min((r - l) * 0.27, 5.4);
      const mid = (l + r) / 2;
      const a = beside(c, s, mid - reach);
      const b = beside(c, s, mid + reach);
      // Traffic keeps left: out along the left-hand side.
      there.push([a.x, -a.z]);
      back.push([b.x, -b.z]);
      near = Math.min(near, distanceToDrive(a.x, -a.z));
    }
    if (near > 300) continue;
    rides.push({ path: flat(soft([...there, ...back.reverse()], true), 0.06), speed: 11.5 });
  }
  return rides;
}

/** Walks through the net and back to the first street without turning on the spot. */
function round(
  net: Map<string, Edge[]>,
  from: string,
  first: Edge,
  covered: Map<string, number>,
  name: (from: string, e: Edge) => string,
): { from: string; e: Edge }[] | null {
  const route = [{ from, e: first }];
  let length = first.length;
  const onward = (at: { from: string; e: Edge }) =>
    (net.get(at.e.to) ?? []).filter((n) => !(n.to === at.from && Math.abs(n.length - at.e.length) < 0.01)); // prettier-ignore
  while (length < 700) {
    const last = route[route.length - 1];
    const next = onward(last);
    if (next.length === 0) return null;
    const fresh = next.filter((n) => !covered.has(name(last.e.to, n)) && !route.some((r) => r.e === n)); // prettier-ignore
    const list = fresh.length ? fresh : next;
    const e = list[Math.floor(hash(length, list.length) * list.length)];
    route.push({ from: last.e.to, e });
    length += e.length;
  }
  // Shortest way home, over streets in their direction.
  const best = new Map<Edge, { cost: number; via: Edge | null; from: string }>();
  const last = route[route.length - 1];
  const open: { e: Edge; from: string; cost: number; via: Edge | null }[] = [
    { ...last, cost: 0, via: null },
  ];
  while (open.length) {
    open.sort((a, b) => b.cost - a.cost);
    const at = open.pop()!;
    if (best.has(at.e)) continue;
    best.set(at.e, { cost: at.cost, via: at.via, from: at.from });
    if (at.e === first) break;
    if (at.cost > 1800) return null;
    for (const n of onward(at)) {
      if (!best.has(n)) open.push({ e: n, from: at.e.to, cost: at.cost + n.length, via: at.e });
    }
  }
  if (!best.has(first)) return null;
  const home: { from: string; e: Edge }[] = [];
  for (let e = best.get(first)!.via; e && e !== last.e; e = best.get(e)!.via) {
    home.push({ from: best.get(e)!.from, e });
  }
  return [...route, ...home.reverse()];
}

/** Rounds corners, twice. */
function soft(line: Plan[], closed: boolean): Plan[] {
  let l = line;
  for (let k = 0; k < 2; k++) {
    const out: Plan[] = [];
    const n = l.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b] = [l[i], l[(i + 1) % n]];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d < 0.3) continue;
      // Long straights keep their length; only the last metres bend.
      const t = Math.min(0.25, 4.5 / d);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      out.push([b[0] - (b[0] - a[0]) * t, b[1] - (b[1] - a[1]) * t]);
    }
    l = out;
  }
  return l;
}

/** The same line further left. */
function beside2(line: Plan[], left: number, closed: boolean): Plan[] {
  const n = line.length;
  return line.map((q, i) => {
    const a = line[closed ? (i + n - 1) % n : Math.max(0, i - 1)];
    const b = line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [q[0] - ((b[1] - a[1]) / l) * left, q[1] + ((b[0] - a[0]) / l) * left];
  });
}

const flat = (line: Plan[], y: number) => line.flatMap(([e, n]) => [r2(e), y, r2(-n)]);
