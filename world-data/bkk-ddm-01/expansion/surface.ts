import type { Corridor } from '../../../src/roads/corridor';
import type { CorridorUse, StreetStyle, TileSet } from '../../../src/roads/compileCorridors';
import type { RoadNote, WallKind } from '../../../src/world/worldFormat';

import { HULL_LIFT, edgeOf, liftOf, type Arm, type NetRoad, type Network } from './build';

import { RANK, type RoadClass } from './graph';
import type { RoadField } from './field';
import type { LaneNet, Setback } from './lanes';
import { SHAPES } from './shapes';
import type { Plan } from './source';

/** Surface, paint and barriers of the wider network. */

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const smooth = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
export const KIND: Record<RoadClass, string> = {
  expressway: 'Expressway', ramp: 'Expressway ramp', trunk: 'Trunk road', primary: 'Main road',
  secondary: 'Secondary road', tertiary: 'Collector road', link: 'Connecting road', local: 'Side street',
}; // prettier-ignore

/** Lights stand, or people cross, at the end of these arms. */
export interface ArmPaint {
  stop: boolean;
  crossing: boolean;
}
export function armPaint(net: Network): (road: NetRoad, atStart: boolean) => ArmPaint {
  const signal = new Set<string>();
  const known = new Set<string>();
  const key = (r: NetRoad, start: boolean) => `${r.id}${start ? '<' : '>'}`;
  for (const c of net.clusters) {
    for (const a of c.arms) {
      known.add(key(a.road, a.start));
      if (c.signal) signal.add(key(a.road, a.start));
    }
  }
  return (road, atStart) => {
    const k = key(road, atStart);
    if (!known.has(k) || road.corridor.curve.length < 26) return { stop: false, crossing: false };
    const lit = signal.has(k);
    const mapped = lit || hasCrossing(net, road, atStart);
    const big = RANK[road.cls] >= 3;
    return { stop: big || lit, crossing: big && mapped && road.cls !== 'ramp' && road.cls !== 'expressway' }; // prettier-ignore
  };
}

function hasCrossing(net: Network, road: NetRoad, atStart: boolean): boolean {
  const { chain } = road;
  const part = atStart ? chain.parts[0] : chain.parts[chain.parts.length - 1];
  const nodes = atStart === part.reversed ? [...part.link.nodes].reverse() : part.link.nodes;
  const from = net.graph.nodes.get(nodes[0])?.at;
  if (!from) return false;
  return nodes.slice(0, 6).some((n) => {
    const p = net.source.at.get(n);
    return net.source.crossings.has(n) && !!p && Math.hypot(p[0] - from[0], p[1] - from[1]) < 45;
  });
}

const STOP = { crossing: 7.2, plain: 1.4 };
export const setbackOf =
  (paint: ReturnType<typeof armPaint>, net: Network): Setback =>
  (road, atStart) => {
    const { stop, crossing } = paint(road, atStart);
    if (crossing) return STOP.crossing + 0.4;
    if (stop) return STOP.plain + 0.4;
    const { parts, start, end } = road.chain;
    // The researched core carries on without a gap; elsewhere an end of the map has a barrier.
    if (parts[atStart ? 0 : parts.length - 1].link.core) return 0;
    if ((atStart ? start : end).kind === 'end') return 4;
    // A side street ends in the middle of the road that it meets.
    const m = atStart ? road.chain.start : road.chain.end;
    if (m.kind !== 'side') return 0;
    const main = net.byChain.get(net.layout.chainOf.get(m.through![0])!.chain);
    return main ? main.width / 2 + 1.6 : 0;
  };

function styleOf(road: NetRoad, gaps: [number, number][]): StreetStyle {
  const rank = RANK[road.cls];
  const n = road.corridor.laneCount;
  return {
    centre: road.against === 0 ? null : rank >= 4 || n > 2 ? 'solid-yellow' : rank === 3 ? 'dashed-yellow' : null, // prettier-ignore
    edges: rank >= 3,
    dividers: rank >= 2,
    gaps,
  };
}

/** What the compiler needs for every road of the network. */
export function networkUses(net: Network, core: ReadonlyMap<string, Corridor>): CorridorUse[] {
  return net.roads.map((road, i): CorridorUse => {
    const { chain, corridor: c, cls } = road;
    const structure = cls === 'expressway' || cls === 'ramp';
    const own = liftOf(road) + (structure ? 0 : (i % 5) * 0.0011);
    const L = c.curve.length;
    /** Height of the paint-thin layer that this road meets at an end. */
    const meets = (atStart: boolean): number => {
      const part = atStart ? chain.parts[0] : chain.parts[chain.parts.length - 1];
      if (part.link.core) return 0.12;
      const m = atStart ? chain.start : chain.end;
      if (m.cluster >= 0) return HULL_LIFT - 0.004;
      if (!m.through) return own;
      const near = m.through[0];
      if (near.core) return 0.12;
      const other = net.byChain.get(net.layout.chainOf.get(near)!.chain);
      if (!other || other === road) return own;
      return m.kind === 'side' ? liftOf(other) - 0.004 : liftOf(other);
    };
    const [a, b] = [meets(true), meets(false)];
    const reach = Math.min(28, L / 2);
    const lift = (s: number) => {
      const k0 = 1 - smooth(s / reach);
      const k1 = 1 - smooth((L - s) / reach);
      return own + (a - own) * k0 + (b - own) * k1;
    };
    const gaps: [number, number][] = [];
    for (const q of chain.parts.slice(0, -1)) {
      const m = net.layout.meetings.get(q.reversed ? q.link.a : q.link.b)!;
      if (m.kind !== 'side') continue;
      const widest = Math.max(...m.arms.map((x) => (x.link === m.through![0] || x.link === m.through![1] ? 0 : (x.link.lanes + x.link.back) * SHAPES[x.link.cls].lane))); // prettier-ignore
      const s = c.fromSource(q.to - road.cutStart);
      const g = widest / 2 + 3;
      gaps.push([Math.max(0, s - g), Math.min(L, s + g)]);
    }
    void core;
    return {
      corridor: c,
      use: 'drivable',
      structure,
      ...(!structure && { street: styleOf(road, gaps) }),
      surface: 'asphalt',
      lift,
      markings: true,
    };
  });
}

/**
 * Places where a parapet would stand in an open road or in the way of a lane: roads on one deck that
 * join, cross or lie side by side have none between them.
 */
export function openParapets(
  uses: CorridorUse[],
  lanes: readonly { points: number[]; turn?: -1 | 1 }[],
  net: Network,
): void {
  const CELL = 8;
  const key = (x: number, z: number) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
  interface Spot { c: Corridor | null; x: number; y: number; z: number; rx: number; rz: number; l: number; r: number } // prettier-ignore
  const grid = new Map<number, Spot[]>();
  const put = (q: Spot, reach: number) => {
    for (let i = Math.floor((q.x - reach) / CELL); i <= Math.floor((q.x + reach) / CELL); i++) {
      for (let j = Math.floor((q.z - reach) / CELL); j <= Math.floor((q.z + reach) / CELL); j++) {
        const k = i * 65536 + j;
        const here = grid.get(k);
        if (here) here.push(q);
        else grid.set(k, [q]);
      }
    }
  };
  const PITCH = 2.5;
  const risen = uses.filter((u) => u.structure || u.corridor.curve.points.some((q) => q.y > 0.5));
  // Only what lies near a parapet matters.
  const WIDE = 48;
  const rough = (x: number, z: number) => Math.floor(x / WIDE) * 65536 + Math.floor(z / WIDE);
  const watched = new Set<number>();
  for (const { corridor: c, structure } of risen) {
    for (let s = 0; s <= c.curve.length; s += 12) {
      const q = c.curve.sample(s).position;
      if (q.y < 0.02 && !structure) continue;
      for (const dx of [-WIDE, 0, WIDE]) for (const dz of [-WIDE, 0, WIDE]) watched.add(rough(q.x + dx, q.z + dz)); // prettier-ignore
    }
  }
  for (const { corridor: c, use } of uses) {
    if (use !== 'drivable') continue;
    for (let s = 0; s <= c.curve.length; s += PITCH) {
      const { position: q, tangent: t } = c.curve.sample(s);
      if (!watched.has(rough(q.x, q.z))) continue;
      const h = Math.hypot(t.x, t.z) || 1;
      const [l, r] = c.paved(s);
      put({ c, x: q.x, y: q.y, z: q.z, rx: -t.z / h, rz: t.x / h, l, r }, Math.max(-l, r) + 1);
    }
  }
  for (const { points: p, turn } of lanes) {
    // Rear wheels cut the corner.
    const room = turn ? 2.4 : 1.8;
    for (let i = 0; i + 3 < p.length; i += 3) {
      const d = Math.hypot(p[i + 3] - p[i], p[i + 5] - p[i + 2]);
      for (let k = 0; k < d; k += 2) {
        const f = k / d;
        const y = p[i + 1] + (p[i + 4] - p[i + 1]) * f;
        if (watched.has(rough(p[i], p[i + 2]))) put({ c: null, x: p[i] + (p[i + 3] - p[i]) * f, y, z: p[i + 2] + (p[i + 5] - p[i + 2]) * f, rx: 1, rz: 0, l: -room, r: room }, room + 0.2); // prettier-ignore
      }
    }
  }
  const inHull = (x: number, y: number, z: number) =>
    net.clusters.some(({ outline: o }) => {
      if (o.length < 3 || Math.abs(o[0].x - x) > 120 || Math.abs(o[0].z - z) > 120 || Math.abs(o[0].y - y) > 2) return false; // prettier-ignore
      return o.every((a, i) => {
        const b = o[(i + 1) % o.length];
        return (b.x - a.x) * (a.z - z) - (a.z - b.z) * (x - a.x) > -0.3 * Math.hypot(b.x - a.x, b.z - a.z); // prettier-ignore
      });
    });
  for (const u of risen) {
    const { corridor: c } = u;
    const gaps = { left: [] as [number, number][], right: [] as [number, number][] };
    const before: Partial<Record<'left' | 'right', { x: number; z: number }>> = {};
    for (let s = 0; s <= c.curve.length; s += 2) {
      const { position: q, tangent: t } = c.curve.sample(s);
      const h = Math.hypot(t.x, t.z) || 1;
      const [l, r] = c.paved(s);
      for (const [side, o] of [['left', l - 0.18], ['right', r + 0.18]] as const) {
        const now = { x: q.x - (t.z / h) * o, z: q.z + (t.x / h) * o };
        const past = before[side] ?? now;
        before[side] = now;
        // Where the road widens at once, the parapet runs slantwise from one place to the next.
        const parts = Math.max(1, Math.ceil(Math.hypot(now.x - past.x, now.z - past.z) / 1.2) - 1);
        let hit = false;
        for (let k = 0; k < parts && !hit; k++) {
          const x = now.x + ((past.x - now.x) * k) / parts;
          const z = now.z + ((past.z - now.z) * k) / parts;
          hit =
            (grid.get(key(x, z)) ?? []).some((w) => {
              if (w.c === c || Math.abs(w.y - q.y) > 1.7) return false;
              const [dx, dz] = [x - w.x, z - w.z];
              if (w.c === null) return Math.hypot(dx, dz) < w.r;
              const across = dx * w.rx + dz * w.rz;
              return Math.abs(dx * w.rz - dz * w.rx) < PITCH * 0.55 && across > w.l + 0.12 && across < w.r - 0.12; // prettier-ignore
            }) || inHull(x, q.y, z);
        }
        if (!hit) continue;
        const list = gaps[side];
        const last = list[list.length - 1];
        if (last && s - last[1] < 7) last[1] = s + 2;
        else list.push([s - 2.5, s + 2]);
      }
    } // prettier-ignore
    if (gaps.left.length + gaps.right.length > 0) u.openSides = gaps;
  }
}

/** Mapped streets that are not open: drawn, but with a barrier at every mouth. */
export function closedLines(net: Network): { id: string; line: Plan[]; width: number }[] {
  return net.closed
    .filter((l) => l.layer.every((v) => v === 0) && l.length > 14 && l.cls !== 'expressway' && l.cls !== 'ramp')
    .map((l) => ({
      id: `OSM-W${l.ways[0]}-${l.id}`,
      line: l.line,
      width: Math.max(3.4, (l.lanes + l.back) * SHAPES[l.cls].lane),
    }));
} // prettier-ignore

export function addSurfaces(
  net: Network,
  tiles: TileSet,
  paint: ReturnType<typeof armPaint>,
  lanes: LaneNet,
): { walls: number; patches: number; raised: number } {
  let raised = 0;
  let patches = 0;
  for (const c of net.clusters) {
    if (c.outline.length < 3) continue;
    const { tile, origin } = tiles.at(c.at[0], -c.at[1]);
    patches++;
    const high = Math.max(...c.outline.map((q) => q.y));
    if (high > 1) raised++;
    tile.junctions.push({
      nodeId: `J${c.id}`,
      surface: 'asphalt',
      outline: c.outline.flatMap((q) => [r3(q.x - origin.x), r3(q.y + HULL_LIFT), r3(q.z - origin.z)]), // prettier-ignore
    });
  }

  // --- Paint across the lanes ----------------------------------------------------------------------
  for (const road of net.roads) {
    for (const start of [true, false]) {
      const { stop, crossing } = paint(road, start);
      if (stop) paintArm({ road, start, node: 0 }, crossing, tiles, lanes);
    }
  }

  // --- Barriers ----------------------------------------------------------------------------------------
  let walls = 0;
  const wall = (kind: WallKind, c: Corridor, s: number, height = 1) => {
    const { position: q, tangent: t } = c.curve.sample(s);
    const h = Math.hypot(t.x, t.z) || 1;
    const [l, r] = c.paved(s);
    const { scenery, origin } = tiles.scenery(q.x, q.z);
    const at = (o: number) => [r3(q.x - (t.z / h) * o - origin.x), r3(q.y + 0.05), r3(q.z + (t.x / h) * o - origin.z)]; // prettier-ignore
    scenery.walls.push({ kind, path: [...at(l), ...at(r)], height, thickness: 0.5 });
    walls++;
  };
  const atEdge = edgeOf(net.source);
  for (const road of net.roads) {
    const c = road.corridor;
    for (const start of [true, false]) {
      const m = start ? road.chain.start : road.chain.end;
      if (m.kind !== 'end') continue;
      const { parts } = road.chain;
      // The core carries on here.
      if (parts[start ? 0 : parts.length - 1].link.core) continue;
      const s = start ? 0 : c.curve.length;
      const { x, y, z } = c.curve.sample(s).position;
      // Real dead ends stay open ground; larger roads, decks and the edge of the data are shut.
      if (RANK[road.cls] >= 3 || y > 0.6 || atEdge([x, -z])) wall('closure', c, s === 0 ? 0.6 : s - 0.6); // prettier-ignore
    }
  }
  return { walls, patches, raised };
}

/** Barriers across closed streets where they meet an open road. */
export function shutClosed(
  net: Network,
  closed: ReadonlyMap<string, Corridor>,
  { drive, main }: { drive: RoadField; main: RoadField },
  tiles: TileSet,
): number {
  let n = 0;
  const open = new Set(net.layout.meetings.keys());
  for (const l of net.closed) {
    const c = closed.get(`OSM-W${l.ways[0]}-${l.id}`);
    for (const start of [true, false]) {
      const node = start ? l.a : l.b;
      if (!open.has(node)) continue;
      const others = net.layout.meetings.get(node)!.arms;
      const across = Math.max(...others.map((a) => net.byChain.get(net.layout.chainOf.get(a.link)?.chain as never)?.width ?? 6)); // prettier-ignore
      const at = across / 2 + 2.2;
      if (c) {
        // Behind the mouth, and never across a road that is open: beside one it stands further in.
        for (let back = at; back < Math.min(c.curve.length - 2, at + 24); back += 2) {
          const s = start ? back : c.curve.length - back;
          const { position: q, tangent: t } = c.curve.sample(s);
          const h = Math.hypot(t.x, t.z) || 1;
          const [a, b] = c.paved(s);
          const place = (o: number): Plan => [q.x - (t.z / h) * o, -q.z - (t.x / h) * o];
          let free = true;
          for (let o = a - 0.4; o < b + 1.4 && free; o++) {
            const [e, n] = place(Math.min(o, b + 0.4));
            free = drive.distance(e, n, 2) > 0.5 && !main.covers(e, n, 0.04);
          } // prettier-ignore
          if (!free) continue;
          const { scenery, origin } = tiles.scenery(q.x, q.z);
          const p = (o: number) => [r3(place(o)[0] - origin.x), 0.04, r3(-place(o)[1] - origin.z)];
          scenery.walls.push({ kind: 'closure', path: [...p(a - 0.4), ...p(b + 0.4)], height: 1, thickness: 0.5 }); // prettier-ignore
          n++;
          break;
        }
      }
    }
  }
  return n;
} // prettier-ignore

/** Stop line, crossing and arrows of one arm. `y` follows the road. */
function paintArm(arm: Arm, crossing: boolean, tiles: TileSet, net: LaneNet): void {
  const { road, start } = arm;
  const c = road.corridor;
  const L = c.curve.length;
  const lift = HULL_LIFT + 0.012;
  const quad = (corners: [s: number, lateral: number][]) => {
    const pts = corners.map(([d, o]) => {
      const { position: q, tangent: t } = c.curve.sample(start ? d : L - d);
      const h = Math.hypot(t.x, t.z) || 1;
      return { x: q.x - (t.z / h) * o, y: q.y + lift, z: q.z + (t.x / h) * o };
    });
    // Counter-clockwise from above, whichever way it was described.
    const [a, b, d] = [pts[0], pts[1], pts[2]];
    const turn = (b.x - a.x) * (d.z - a.z) - (b.z - a.z) * (d.x - a.x);
    const list = turn < 0 ? pts : [...pts].reverse();
    const { tile, origin } = tiles.at(pts[0].x, pts[0].z);
    (tile.marks ??= []).push(...list.flatMap((q) => [r3(q.x - origin.x), r3(q.y), r3(q.z - origin.z)])); // prettier-ignore
  };
  const near = start ? 0.2 : L - 0.2;
  const b = c.boundaries(near);
  const n = c.laneCount;
  if (crossing) {
    // Bars along the road, half a metre wide, as on MRK-TH plates.
    for (let o = b[n] + 0.3; o < b[0] - 0.5; o += 1.1) quad([[2.4, o], [2.4, o + 0.55], [5.4, o + 0.55], [5.4, o]]); // prettier-ignore
  }
  // Lanes that arrive here: with the line at its end, against it at its start.
  const [first, last] = start ? [0, road.against] : [road.against, n];
  if (last <= first) return;
  const stop = crossing ? STOP.crossing : STOP.plain;
  quad([[stop, b[first] - 0.1], [stop, b[last] + 0.1], [stop + 0.45, b[last] + 0.1], [stop + 0.45, b[first] - 0.1]]); // prettier-ignore

  const list = net.movements.get(`${road.id}${start ? '<' : '>'}${start ? 'start' : 'end'}`);
  if (!list || L < 60 || RANK[road.cls] < 4) return;
  const base = stop + 9;
  const at = c.boundaries(start ? base : L - base);
  for (let k = 0; k < last - first; k++) {
    const ways = list[k];
    if (!ways || ways.size === 0) continue;
    // Travel goes towards the junction: distance shrinks, and right is to the traffic's right.
    const i = start ? road.against - 1 - k : road.against + k;
    const mid = (at[i] + at[i + 1]) / 2;
    const side = start ? -1 : 1;
    const shape = (pts: [ahead: number, right: number][]) =>
      quad(pts.map(([f, r]): [number, number] => [base - f, mid + r * side]));
    const shaft = ways.has('through') ? 3 : 2.2;
    shape([[-1.5, -0.08], [-1.5, 0.08], [shaft - 1.5, 0.08], [shaft - 1.5, -0.08]]); // prettier-ignore
    if (ways.has('through')) shape([[1.4, -0.33], [1.4, 0.33], [3, 0], [3, 0]]);
    for (const [way, w] of [['left', -1], ['right', 1]] as const) {
      if (!ways.has(way)) continue;
      const f = ways.has('through') ? -0.3 : 0.7;
      shape([[f - 0.2, 0.06 * w], [f, 0.06 * w], [f + 0.42, 0.62 * w], [f + 0.2, 0.62 * w]]);
      shape([[f - 0.2, 0.55 * w], [f + 0.8, 0.55 * w], [f + 0.35, 1.12 * w], [f + 0.35, 1.12 * w]]);
    }
  }
} // prettier-ignore

/** What the panel shows for a road. */
export function noteOf(road: NetRoad): RoadNote {
  const by = new Map<string, number>();
  for (const { link } of road.chain.parts) {
    const name = link.nameEn || link.name;
    by.set(name, (by.get(name) ?? 0) + link.length);
  }
  const name = [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return {
    name: name || (road.cls === 'local' ? 'Side street' : KIND[road.cls]),
    kind: road.cls,
    ways: [...new Set(road.chain.parts.flatMap((q) => q.link.ways))],
    lanes: road.corridor.laneCount,
    lanesTagged: road.chain.parts.every((q) => q.link.lanesTagged || q.link.core),
    moved: Math.round(road.corridor.moved * 10) / 10,
  };
}

/**
 * Closed ramps of the core come down on the roads that carry the core on. They keep the part that
 * hangs clear of every open road; the rest would stand in the way.
 */
export function clearOf(ramp: Corridor, net: Network, least: number): [number, number][] {
  const keep: [number, number][] = [];
  const near = net.roads.filter((r) => {
    const { points } = r.corridor.curve;
    return ramp.curve.points.some((q, i) => i % 8 === 0 && points.some((w, k) => k % 6 === 0 && Math.abs(w.x - q.x) < 40 && Math.abs(w.z - q.z) < 40)); // prettier-ignore
  });
  for (let s = 0; s <= ramp.curve.length; s += 2) {
    const q = ramp.curve.sample(s).position;
    const [l, r] = ramp.paved(s);
    const hit = near.some(({ corridor: c }) => {
      const at = c.curve.project(q.x, q.z);
      const m = c.curve.sample(at.s).position;
      const [a, b] = c.paved(at.s);
      const reach = Math.max(-l, r) + Math.max(-a, b) + 0.6;
      const inside = at.s > 1 && at.s < c.curve.length - 1;
      return inside && Math.hypot(m.x - q.x, m.z - q.z) < reach && q.y - m.y < least && m.y - q.y < least;
    });
    const last = keep[keep.length - 1];
    if (hit) continue;
    if (last && s - last[1] <= 2.01) last[1] = s;
    else keep.push([s, s]);
  }
  return keep.filter(([a, b]) => b - a > 12);
} // prettier-ignore
