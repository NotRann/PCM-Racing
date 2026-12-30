import type { Corridor } from '../../../src/roads/corridor';
import type { LightPlan, TrafficLane } from '../../../src/traffic/network';
import type { WorldParameters } from '../../../src/world/data/assumptions/world-parameters';
import { hash } from '../occupancy';
import { HULL_LIFT, liftOf, type Arm, type Cluster, type NetRoad, type Network } from './build';
import type { Chain, Meeting } from './chains';
import { RANK, type Link, type RoadClass } from './graph';

/** Free speeds, km/h, where the map has no limit, and the most that traffic drives (ASM-046). */
const SPEED: Record<RoadClass, number> = {
  expressway: 80, ramp: 45, trunk: 65, primary: 52, secondary: 48, tertiary: 40, link: 32, local: 24,
}; // prettier-ignore
/** Traffic compared with an expressway lane. */
const BUSY: Record<RoadClass, number> = {
  expressway: 1, ramp: 0.7, trunk: 1.4, primary: 2.2, secondary: 1.9, tertiary: 1.3, link: 0.8, local: 0.3,
}; // prettier-ignore

/** One direction of a stretch of road between two places where vehicles can turn. */
interface Run {
  road: NetRoad;
  /** True when it follows the drawn line. */
  along: boolean;
  /** Stations on the corridor. */
  from: number;
  to: number;
  /** Lanes from the right in the direction of travel. */
  lanes: (TrafficLane | null)[];
  link: Link;
}
interface P3 {
  x: number;
  y: number;
  z: number;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Half the length of road beside a side street in which vehicles turn in and out. */
export const SIDE_REACH = 9;

/** Where the traffic of an arm waits: metres before the end of its road. */
export type Setback = (road: NetRoad, atStart: boolean) => number;

export interface LaneNet {
  lanes: TrafficLane[];
  /** Movements that a plain look at the map allows, by arm; used for the arrows on the road. */
  movements: Map<string, Set<'left' | 'through' | 'right'>[]>;
  counts: { turns: number; banned: number; dropped: number };
}

export function buildLanes(
  net: Network,
  core: { lanes: TrafficLane[] },
  setback: Setback,
  light: (c: Cluster, a: Arm) => LightPlan | null,
  p: WorldParameters,
): LaneNet {
  const { layout, graph } = net;
  const all = new Map<string, TrafficLane>();
  const runs = new Map<string, Run>();
  const atStart = new Map<NetRoad, { fwd: Run | null; back: Run | null }>();
  const atEnd = new Map<NetRoad, { fwd: Run | null; back: Run | null }>();
  const counts = { turns: 0, banned: 0, dropped: 0 };
  let serial = 0;
  /** Lanes that begin somewhere along their stretch: one has to change over to them. */
  const late = new Set<TrafficLane>();

  const place = (c: Corridor, s: number, lateral: number, lift: number): P3 => {
    const { position: q, tangent: t } = c.curve.sample(s);
    const h = Math.hypot(t.x, t.z) || 1;
    return { x: q.x - (t.z / h) * lateral, y: q.y + lift, z: q.z + (t.x / h) * lateral };
  };

  /** Lanes of one direction between two stations. */
  const makeRun = (road: NetRoad, along: boolean, from: number, to: number, link: Link): Run => {
    const c = road.corridor;
    const n = c.laneCount;
    const own = along
      ? Array.from({ length: n - road.against }, (_, i) => road.against + i + 1)
      : Array.from({ length: road.against }, (_, i) => road.against - i);
    const street = road.cls !== 'expressway' && road.cls !== 'ramp';
    const top = Math.min(SPEED[road.cls] * (street ? p.streetPace : 1), link.maxspeed ?? 200, road.cls === 'expressway' ? p.mainSpeedKph : 200); // prettier-ignore
    const lift = liftOf(road);
    const id = `${road.id}${along ? '' : '<'}@${Math.round(from)}`;
    const lanes = own.map((index, k): TrafficLane | null => {
      const steps = Math.max(1, Math.ceil((to - from) / 3));
      const rows: { s: number; q: P3 }[] = [];
      let last: { s: number; q: P3 } | null = null;
      let skipped: P3[] = [];
      for (let i = 0; i <= steps; i++) {
        const s = from + ((to - from) * i) / steps;
        const b = c.boundaries(i === 0 ? s + 0.2 : i === steps ? s - 0.2 : s);
        if (b[index - 1] - b[index] < c.spec.laneWidth * 0.62) {
          // A lane that runs out keeps the part before; one that begins later starts there.
          if (rows.length > 0) break;
          continue;
        }
        const now = { s, q: place(c, s, (b[index - 1] + b[index]) / 2, lift) };
        const before = rows[rows.length - 1];
        // As few points as keep the path within a hand's breadth of the road.
        const off = before && last ? strays(before.q, now.q, skipped) : 0;
        if (!before) rows.push(now);
        else if (last && (off > 0.12 || s - before.s > 24)) {
          rows.push(last);
          skipped = [];
        }
        skipped.push(now.q);
        last = now;
      }
      if (last && rows[rows.length - 1].s !== last.s) rows.push(last);
      if (rows.length < 2) return null;
      const [reachesFrom, reachesTo] = [rows[0].s < from + 0.01, rows[rows.length - 1].s > to - 0.01]; // prettier-ignore
      if (!along) rows.reverse();
      const l: TrafficLane = {
        id: `${id}-${k + 1}`,
        roadId: `${road.id}${along ? '' : '<'}`,
        index: k + 1,
        speed: r2(top / 3.6),
        points: rows.flatMap(({ q }) => [r2(q.x), r2(q.y), r2(q.z)]),
        stations: rows.map(({ s }) => r2(along ? s : -s)),
        next: [],
        ends: along ? !reachesTo : !reachesFrom,
        leavesArea: false,
        slow: [],
        busy: r2(BUSY[road.cls] * (street ? p.streetTraffic : 1)),
        ...(road.cls !== 'expressway' && road.cls !== 'ramp' && { street: RANK[road.cls] >= 3 ? ('main' as const) : ('small' as const) }), // prettier-ignore
      };
      all.set(l.id, l);
      if (along ? !reachesFrom : !reachesTo) late.add(l);
      return l;
    });
    const run = { road, along, from, to, lanes, link };
    runs.set(id, run);
    return run;
  };

  const join = (from: TrafficLane, to: TrafficLane) => {
    if (!from.next.includes(to.id)) from.next.push(to.id);
  };
  const endOf = (l: TrafficLane): P3 & { h: number } => {
    const [ax, , az, x, y, z] = l.points.slice(-6);
    return { x, y, z, h: Math.atan2(x - ax, -(z - az)) };
  };
  const startOf = (l: TrafficLane): P3 & { h: number } => {
    const [x, y, z, bx, , bz] = l.points;
    return { x, y, z, h: Math.atan2(bx - x, -(bz - z)) };
  };

  /** Takes a piece off the end of a lane, so that there is room to change over to another. */
  const shorten = (l: TrafficLane, by: number) => {
    const { points: p, stations: q } = l;
    const goal = q[q.length - 1] - by;
    while (q.length > 2 && q[q.length - 2] > goal) {
      q.pop();
      p.length -= 3;
    }
    const n = q.length;
    const t = (goal - q[n - 2]) / (q[n - 1] - q[n - 2] || 1);
    if (t <= 0 || t >= 1) return;
    for (let k = 0; k < 3; k++) p[n * 3 - 3 + k] = r2(p[n * 3 - 6 + k] + (p[n * 3 - 3 + k] - p[n * 3 - 6 + k]) * t); // prettier-ignore
    q[n - 1] = r2(goal);
  };

  /** A lane across a junction, bent from the end of one lane to the start of another. */
  const connect = (from: TrafficLane, to: TrafficLane, turn: -1 | 0 | 1, lift = 0): TrafficLane | null => {
    const [a, b] = [endOf(from), startOf(to)];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const bend = Math.abs(wrap(b.h - a.h));
    // Nobody turns round within a car's length.
    if (d < 3 && bend > 1.4) {
      counts.banned++;
      return null;
    }
    if (d < 1.2) {
      join(from, to);
      return null;
    }
    // No path through the air between roads that do not meet at one level.
    if (Math.abs(b.y - a.y) > 0.25 + 0.13 * d) {
      counts.banned++;
      return null;
    }
    const pull = d * (bend > 1.2 ? 0.5 : 0.36);
    const c1 = { x: a.x + Math.sin(a.h) * pull, z: a.z - Math.cos(a.h) * pull };
    const c2 = { x: b.x - Math.sin(b.h) * pull, z: b.z + Math.cos(b.h) * pull };
    const n = Math.max(bend > 0.8 ? 5 : bend > 0.15 ? 3 : 1, Math.min(12, Math.round(d / (bend > 0.15 ? 3 : 12)))); // prettier-ignore
    const points: number[] = [];
    const stations: number[] = [];
    let s = 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      const x = w[0] * a.x + w[1] * c1.x + w[2] * c2.x + w[3] * b.x;
      const z = w[0] * a.z + w[1] * c1.z + w[2] * c2.z + w[3] * b.z;
      const y = a.y + (b.y - a.y) * t + (i > 0 && i < n ? lift : 0);
      if (i > 0) s += Math.hypot(x - points[points.length - 3], z - points[points.length - 1]);
      points.push(r2(x), r2(y), r2(z));
      stations.push(r2(s));
    }
    const l: TrafficLane = {
      id: `T${++serial}`,
      roadId: `T${serial}`,
      index: 1,
      speed: r2(Math.min(from.speed, to.speed, turn === 0 ? 14 : turn < 0 ? 5.6 : 7)),
      points, stations, next: [to.id], ends: false, leavesArea: false, slow: [],
      busy: 0,
      ...(turn !== 0 && { turn }),
      ...(from.street && { street: from.street === 'small' || to.street === 'small' ? ('small' as const) : ('main' as const) }),
    }; // prettier-ignore
    all.set(l.id, l);
    join(from, l);
    counts.turns++;
    return l;
  };

  // --- Turn restrictions ---------------------------------------------------------------------------
  const rules = new Map<string, { kind: string; from: number[]; to: number[] }[]>();
  for (const r of graph.restrictions) {
    if (r.except && /motorcar|motor_vehicle/.test(r.except)) continue;
    for (const v of r.via) rules.set(v, [...(rules.get(v) ?? []), r]);
  }
  const allowed = (from: Link, nodes: readonly number[], via: readonly Link[], to: Link): boolean => {
    const keys = [...nodes.map((n) => `n${n}`), ...via.flatMap((l) => l.ways.map((w) => `w${w}`))];
    for (const k of keys) {
      for (const r of rules.get(k) ?? []) {
        if (!r.from.some((w) => from.ways.includes(w))) continue;
        const hits = r.to.some((w) => to.ways.includes(w));
        if (hits && r.kind.startsWith('no_')) return false;
        if (!hits && r.kind.startsWith('only_') && !via.some((l) => l.ways.some((w) => r.to.includes(w)))) return false; // prettier-ignore
      }
    }
    return true;
  };

  // --- Lanes of every road, cut where vehicles turn -------------------------------------------------
  interface Window {
    road: NetRoad;
    from: number;
    to: number;
    /** Meetings inside, with the links before and after. */
    meetings: Meeting[];
  }
  const windows: Window[] = [];
  const runsOf = new Map<NetRoad, { fwd: Run; back: Run | null; from: number; to: number }[]>();
  for (const road of net.roads) {
    const { chain, corridor: c } = road;
    const L = c.curve.length;
    const st = (u: number) => c.fromSource(u - road.cutStart);
    const lo = Math.min(L * 0.4, setback(road, true));
    const hi = Math.max(L * 0.6, L - setback(road, false));
    const cuts: Window[] = [];
    chain.parts.slice(0, -1).forEach((q) => {
      const m = layout.meetings.get(q.reversed ? q.link.a : q.link.b)!;
      if (m.kind !== 'flow' && m.kind !== 'side') return;
      const s = st(q.to);
      const g = m.kind === 'side' ? SIDE_REACH : 0;
      const [a, b] = [Math.max(lo, s - g), Math.min(hi, s + g)];
      if (b <= lo + 0.5 || a >= hi - 0.5) return;
      const last = cuts[cuts.length - 1];
      if (last && g > 0 && last.to > last.from && a < last.to + 7) {
        last.to = Math.max(last.to, b);
        last.meetings.push(m);
      } else cuts.push({ road, from: last ? Math.max(a, last.to) : a, to: b, meetings: [m] });
    });
    windows.push(...cuts.filter((w) => w.to > w.from));
    const linkAt = (s: number) => {
      const u = c.toSource(s) + road.cutStart;
      return (chain.parts.find((q) => u <= q.to) ?? chain.parts[chain.parts.length - 1]).link;
    };
    const list: { fwd: Run; back: Run | null; from: number; to: number }[] = [];
    let from = lo;
    for (const w of [...cuts, { from: hi, to: L }]) {
      if (w.from - from > 0.8) {
        // Long roads are cut again, so that no lane reaches over many sectors.
        const count = Math.max(1, Math.round((w.from - from) / 420));
        for (let k = 0; k < count; k++) {
          const a = from + ((w.from - from) * k) / count;
          const b = from + ((w.from - from) * (k + 1)) / count;
          const link = linkAt((a + b) / 2);
          list.push({
            from: a, to: b,
            fwd: makeRun(road, true, a, b, link),
            back: road.against > 0 ? makeRun(road, false, a, b, link) : null,
          }); // prettier-ignore
        }
      }
      from = w.to;
    }
    runsOf.set(road, list);
    if (list.length === 0) continue;
    const [first, last] = [list[0], list[list.length - 1]];
    atStart.set(road, { fwd: first.fwd, back: first.back });
    atEnd.set(road, { fwd: last.fwd, back: last.back });
  }

  /** The runs of a road that end nearest before a station and begin nearest after it. */
  const around = (road: NetRoad, from: number, to: number) => {
    const list = runsOf.get(road)!;
    const before = [...list].reverse().find((r) => r.to <= from + 0.6 && r.to > from - 2);
    const after = list.find((r) => r.from >= to - 0.6 && r.from < to + 2);
    return { before, after };
  };

  /** Links the ends of two runs that carry on into one another. */
  const carryOn = (a: Run | null | undefined, b: Run | null | undefined): (TrafficLane | null)[] => {
    if (!a || !b) return [];
    const ends = a.lanes.filter((l) => l !== null).filter((l) => !l.ends);
    const starts = b.lanes.filter((l) => l !== null).filter((l) => !late.has(l));
    return ends.map((l) => {
      const e = endOf(l);
      let best: TrafficLane | null = null;
      // On streets a lane without a follower bends into the next one; on fast roads it has to be left.
      const near0 = a.road.cls === 'expressway' || a.road.cls === 'ramp' ? 2.9 : 9;
      let near = near0;
      for (const n of starts) {
        const q = startOf(n);
        const side = Math.abs((q.x - e.x) * Math.cos(e.h) + (q.z - e.z) * Math.sin(e.h));
        if (side < near) [near, best] = [side, n];
      }
      if (!best) l.ends = true;
      else if (near > 0.7) {
        // Sideways only as fast as a vehicle can: ten metres along for each metre across.
        const q = startOf(best);
        const along = (q.x - e.x) * Math.sin(e.h) - (q.z - e.z) * Math.cos(e.h);
        const lack = near * 9 - along;
        if (lack > 0) shorten(l, Math.min(lack, l.stations[l.stations.length - 1] - l.stations[0] - 4)); // prettier-ignore
      }
      return best && connect(l, best, 0);
    });
  };

  // Joints of one road with itself: long stretches cut in two, and places where a branch leaves.
  for (const list of runsOf.values()) {
    for (let i = 1; i < list.length; i++) {
      const [a, b] = [list[i - 1], list[i]];
      if (b.from - a.to > 0.7) continue;
      carryOn(a.fwd, b.fwd);
      carryOn(b.back, a.back);
    }
  }

  // --- Side streets --------------------------------------------------------------------------------
  type Way = 'left' | 'through' | 'right';
  const movements = new Map<string, Set<Way>[]>();
  const note = (run: Run, k: number, way: Way) => {
    const key = `${run.road.id}${run.along ? '>' : '<'}${run.along ? 'end' : 'start'}`;
    const list = movements.get(key) ?? run.lanes.map(() => new Set<Way>());
    list[k]?.add(way);
    movements.set(key, list);
  };
  /** Lanes that reach the end of a stretch, or begin where it begins. */
  const whole = (r: Run | null | undefined, at: 'end' | 'start') =>
    (r?.lanes.filter((x) => x !== null) ?? []).filter((x) => (at === 'end' ? !x.ends : !late.has(x)));
  const outer = (r: Run | null | undefined, side: 'left' | 'right', at: 'end' | 'start') => {
    const l = whole(r, at);
    return side === 'left' ? l[l.length - 1] : l[0];
  };
  const chainRoad = (c: Chain) => net.byChain.get(c);
  /** Runs that arrive at, and leave from, the end of a chain at a meeting. */
  const armRuns = (chain: Chain, m: Meeting): { arrive: Run | null; leave: Run | null; link: Link }[] => {
    const road = chainRoad(chain);
    if (!road || !atStart.has(road)) return [];
    const out: { arrive: Run | null; leave: Run | null; link: Link }[] = [];
    if (chain.start === m) out.push({ arrive: atStart.get(road)!.back, leave: atStart.get(road)!.fwd, link: chain.parts[0].link }); // prettier-ignore
    if (chain.end === m) out.push({ arrive: atEnd.get(road)!.fwd, leave: atEnd.get(road)!.back, link: chain.parts[chain.parts.length - 1].link }); // prettier-ignore
    return out;
  };
  for (const w of windows) {
    const { before, after } = around(w.road, w.from, w.to);
    const straight = [carryOn(before?.fwd, after?.fwd), carryOn(after?.back, before?.back)].map((l) => l.filter((x) => x !== null)); // prettier-ignore
    const main = [
      { in: before?.fwd, out: after?.fwd, lanes: straight[0], against: straight[1] },
      { in: after?.back, out: before?.back, lanes: straight[1], against: straight[0] },
    ];
    for (const m of w.meetings) {
      const sides = [...new Set(m.arms.map((a) => layout.chainOf.get(a.link)?.chain))]
        .filter((c): c is Chain => c !== undefined && c !== w.road.chain)
        .flatMap((c) => armRuns(c, m));
      const [inLink, outLink] = m.through!;
      for (const side of sides) {
        const leave = outer(side.leave, 'left', 'start');
        const arrive = outer(side.arrive, 'left', 'end');
        for (const dir of main) {
          const from = dir.in;
          if (from && side.leave && leave) {
            const lane = outer(from, 'left', 'end');
            if (lane) {
              const turn = wrap(startOf(leave).h - endOf(lane).h);
              const ok = Math.abs(turn) < 2.5 && allowed(from.link === outLink ? outLink : inLink, [m.node.id], [], side.link); // prettier-ignore
              if (!ok) counts.banned++;
              else if (turn < 0) connect(lane, leave, -1);
              else {
                const t = connect(outer(from, 'right', 'end'), outer(side.leave, 'right', 'start'), 1);
                if (t) t.yields = dir.against.map((l) => l.id);
              }
            }
          }
          const to = dir.out;
          if (to && side.arrive && arrive) {
            const target = outer(to, 'left', 'start');
            if (!target) continue;
            const turn = wrap(startOf(target).h - endOf(arrive).h);
            if (Math.abs(turn) > 2.5 || !allowed(side.link, [m.node.id], [], to.link)) {
              counts.banned++;
              continue;
            }
            const t = turn < 0 ? connect(arrive, target, -1) : connect(outer(side.arrive, 'right', 'end'), outer(to, 'right', 'start'), 1); // prettier-ignore
            if (t) t.yields = [...dir.lanes, ...(turn > 0 ? dir.against : [])].map((l) => l.id);
          }
        }
        // Straight over into another side street.
        for (const other of sides) {
          if (other === side || !arrive || !other.leave) continue;
          const target = outer(other.leave, 'left', 'start');
          if (!target || Math.abs(wrap(startOf(target).h - endOf(arrive).h)) > 0.6) continue;
          const t = connect(arrive, target, 0);
          if (t) t.yields = main.flatMap((d) => d.lanes.map((l) => l.id));
        }
      }
    }
  }

  // --- Junctions -----------------------------------------------------------------------------------
  const inner = new Map<number, Link[]>();
  for (const l of layout.inner) {
    inner.set(l.a, [...(inner.get(l.a) ?? []), l]);
    if (!l.oneway) inner.set(l.b, [...(inner.get(l.b) ?? []), l]);
  }
  for (const c of net.clusters) {
    const plans: { lane: TrafficLane; rank: number; way: Way; arm: number; from: TrafficLane }[] = [];
    c.arms.forEach((arm, ai) => {
      const run = arm.start ? atStart.get(arm.road)?.back : atEnd.get(arm.road)?.fwd;
      if (!run) return;
      const lanes = whole(run, 'end');
      if (lanes.length === 0) return;
      const plan = light(c, arm);
      if (plan) lanes.forEach((l) => (l.signal = plan));
      const heading = endOf(lanes[0]).h;
      const reach = through(arm.node, inner);
      const exits = c.arms.flatMap((to) => {
        const leave = to.start ? atStart.get(to.road)?.fwd : atEnd.get(to.road)?.back;
        const route = reach.get(to.node);
        if (!leave || !route || (to.road === arm.road && to.start === arm.start)) return [];
        const targets = whole(leave, 'start');
        if (targets.length === 0) return [];
        const s = startOf(targets[0]);
        const e = endOf(lanes[0]);
        const turn = wrap(s.h - heading);
        const link = (a: Arm) => (a.start ? a.road.chain.parts[0] : a.road.chain.parts[a.road.chain.parts.length - 1]).link; // prettier-ignore
        // Behind the vehicle, or a turn on the spot.
        const ahead = (s.x - e.x) * Math.sin(heading) - (s.z - e.z) * Math.cos(heading);
        if (Math.abs(turn) > 2.6 || ahead < 1 || !allowed(link(arm), [arm.node, ...route.nodes], route.links, link(to))) { // prettier-ignore
          counts.banned++;
          return [];
        }
        const way: Way = turn < -0.62 ? 'left' : turn > 0.62 ? 'right' : 'through';
        return [{ to, targets, way, turn }];
      });
      for (const way of ['left', 'through', 'right'] as const) {
        const list = exits.filter((e) => e.way === way).sort((a, b) => a.turn - b.turn);
        const others = exits.filter((e) => e.way !== way).length > 0;
        list.forEach(({ to, targets }) => {
          const n = lanes.length;
          // Lanes counted from the right. Two lanes turn where there are many of them.
          const wide = Math.min(targets.length, n >= 4 ? 2 : 1);
          const use =
            way === 'through'
              ? lanes.map((_, k) => k)
              : others
                ? Array.from({ length: wide }, (_, k) => (way === 'right' ? k : n - 1 - k))
                : lanes.map((_, k) => k);
          for (const k of use) {
            const m = targets.length;
            const t =
              way === 'left'
                ? Math.max(0, m - 1 - (n - 1 - k))
                : way === 'right'
                  ? Math.min(m - 1, k)
                  : Math.min(m - 1, Math.round((k * (m - 1)) / Math.max(1, n - 1)) || Math.min(k, m - 1)); // prettier-ignore
            const lane = connect(lanes[k], targets[t], way === 'left' ? -1 : way === 'right' ? 1 : 0, HULL_LIFT - 0.05); // prettier-ignore
            note(run, run.lanes.indexOf(lanes[k]), way);
            if (lane) plans.push({ lane, rank: RANK[arm.road.cls] - (RANK[to.road.cls] < RANK[arm.road.cls] ? 0.4 : 0), way, arm: ai, from: lanes[k] }); // prettier-ignore
          }
        });
      }
    });
    // Without lights the lesser road waits, then whoever turns right, then the later arm.
    const order = (q: (typeof plans)[number]) => q.rank * 10 + (q.way === 'through' ? 2 : q.way === 'left' ? 1 : 0) - q.arm * 0.05; // prettier-ignore
    for (const q of plans) {
      const first = plans.filter((o) => o.arm !== q.arm && order(o) > order(q) && !(q.from.signal && o.from.signal) && cross(q.lane, o.lane)); // prettier-ignore
      if (first.length > 0) q.lane.yields = first.map((o) => o.lane.id);
    }
  }

  // --- Merges, exits and the ends of the core --------------------------------------------------------
  const starts = new Map<string, TrafficLane[]>();
  const cell = (x: number, z: number) => `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
  const every = [...all.values(), ...core.lanes];
  for (const l of every) {
    const k = cell(l.points[0], l.points[2]);
    starts.set(k, [...(starts.get(k) ?? []), l]);
  }
  for (const l of every) {
    if (l.next.length > 0) continue;
    const e = endOf(l);
    let best: { l: TrafficLane; d: number } | null = null;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const n of starts.get(cell(e.x + i * 6, e.z + j * 6)) ?? []) {
          const q = startOf(n);
          const d = Math.hypot(q.x - e.x, q.z - e.z);
          if (n === l || d > 2.4 || Math.abs(q.y - e.y) > 1.2 || Math.cos(q.h - e.h) < 0.86) continue;
          if (!best || d < best.d) best = { l: n, d };
        }
      }
    }
    if (best) {
      join(l, best.l);
      l.ends = false;
      l.leavesArea = false;
    }
  }

  // Lanes that run to the edge of the map data: real traffic drives on.
  for (const road of net.roads) {
    const last = road.chain.end;
    if (last.kind === 'end' && RANK[road.cls] >= 2 && road.chain.parts.some((q) => net.tails.out.has(q.link))) {
      atEnd.get(road)?.fwd?.lanes.forEach((l) => l && l.next.length === 0 && (l.leavesArea = l.ends = true));
    }
  }

  // What leads nowhere gets no traffic, again and again until every lane goes on.
  const before = all.size;
  const coreIds = new Set(core.lanes.map((l) => l.id));
  for (let changed = true; changed;) {
    changed = false;
    const roads = new Map<string, TrafficLane[]>();
    for (const l of all.values()) roads.set(l.roadId, [...(roads.get(l.roadId) ?? []), l]);
    for (const l of all.values()) {
      const next = l.next.filter((id) => all.has(id) || coreIds.has(id));
      if (next.length !== l.next.length) l.next = next;
      if (next.length > 0 || l.leavesArea) continue;
      // A lane that runs out is of use as long as there is one beside it that goes on.
      const end = l.stations[l.stations.length - 1];
      const beside = roads.get(l.roadId)!.some((o) => o !== l && Math.abs(o.index - l.index) === 1 && o.next.length > 0 && o.stations[0] < end - 25 && o.stations[o.stations.length - 1] > end - 1); // prettier-ignore
      if (l.ends && beside) continue;
      all.delete(l.id);
      changed = true;
    }
  }
  counts.dropped = before - all.size;
  for (const l of all.values()) {
    if (l.yields) l.yields = l.yields.filter((id) => all.has(id));
    if (l.yields?.length === 0) delete l.yields;
    if (l.next.length === 0) l.ends = true;
  }
  for (const l of core.lanes) l.next = l.next.filter((id) => all.has(id) || coreIds.has(id)); // prettier-ignore
  return { lanes: [...all.values()], movements, counts };
} // prettier-ignore

/** How far points stand off the straight line between two others; heights count double. */
function strays(a: P3, b: P3, list: readonly P3[]): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const l = Math.hypot(dx, dz) || 1;
  let worst = 0;
  for (const p of list) {
    const t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (l * l);
    const side = Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / l;
    worst = Math.max(worst, side, 2 * Math.abs(p.y - a.y - (b.y - a.y) * t));
  }
  return worst;
}

const headingAt = (c: Corridor, s: number) => {
  const { tangent: t } = c.curve.sample(s);
  return Math.atan2(t.x, -t.z);
};

/** Ways over the inner links of a junction, from one of its nodes to every other. */
function through(start: number, inner: ReadonlyMap<number, Link[]>): Map<number, { nodes: number[]; links: Link[] }> {
  const out = new Map([[start, { nodes: [] as number[], links: [] as Link[], d: 0 }]]);
  const open = [start];
  while (open.length > 0) {
    const n = open.shift()!;
    const here = out.get(n)!;
    for (const l of inner.get(n) ?? []) {
      const to = l.a === n ? l.b : l.a;
      const d = here.d + l.length;
      if (d > 170 || (out.get(to)?.d ?? Infinity) <= d) continue;
      out.set(to, { nodes: [...here.nodes, to], links: [...here.links, l], d });
      open.push(to);
    }
  }
  return out;
} // prettier-ignore

/** True when two lanes across a junction touch before they become one. */
function cross(a: TrafficLane, b: TrafficLane): boolean {
  for (let i = 0; i < a.points.length; i += 3) {
    for (let j = 0; j < b.points.length; j += 3) {
      if (Math.hypot(a.points[i] - b.points[j], a.points[i + 2] - b.points[j + 2]) < 2.3) return true;
    }
  }
  return false;
} // prettier-ignore

/** Phases of the lights of a junction: one approach after the other (ASM-047). */
export function lightPlans(net: Network): Map<Cluster, { plan: (a: Arm) => LightPlan | null; phases: number }> {
  const out = new Map<Cluster, { plan: (a: Arm) => LightPlan | null; phases: number }>();
  for (const c of net.clusters) {
    if (!c.signal) continue;
    const arrive = c.arms.filter((a) => !a.road.oneway || !a.start);
    const heading = (a: Arm) => {
      const { curve } = a.road.corridor;
      const h = headingAt(a.road.corridor, a.start ? Math.min(6, curve.length / 2) : Math.max(curve.length - 6, curve.length / 2)); // prettier-ignore
      return a.start ? h + Math.PI : h;
    };
    const groups: { h: number; arms: Arm[] }[] = [];
    for (const a of arrive) {
      const h = heading(a);
      const g = groups.find((q) => Math.cos(q.h - h) > 0.82);
      if (g) g.arms.push(a);
      else groups.push({ h, arms: [a] });
    }
    if (groups.length < 2) continue;
    groups.sort((a, b) => wrap(a.h) - wrap(b.h));
    const ahead = Math.floor(hash(c.at[0], c.at[1]) * 90);
    const plan = (a: Arm): LightPlan | null => {
      const k = groups.findIndex((g) => g.arms.includes(a));
      return k < 0 ? null : [groups.length, k, ahead];
    };
    out.set(c, { plan, phases: groups.length });
  }
  return out;
} // prettier-ignore
