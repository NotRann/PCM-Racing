import type { CorridorSpec, LaneSpan } from '../../../src/roads/corridor';
import type { WorldParameters } from '../../../src/world/data/assumptions/world-parameters';
import type { Chain, ChainPart, Layout } from './chains';
import type { Link, RoadClass } from './graph';
import type { Plan } from './source';

/** Widths of the new roads by kind, metres. All of them are assumptions (ASM-044). */
export interface Shape {
  lane: number;
  /** Paved beside the outer lanes: [left, right]. */
  shoulders: [number, number];
  smoothing: number;
}
const FAST: Shape = { lane: 3.25, shoulders: [0.6, 0.4], smoothing: 11 };
const USUAL: Record<RoadClass, Shape> = {
  expressway: FAST,
  ramp: { lane: 3.4, shoulders: [0.6, 0.4], smoothing: 8 },
  trunk: { lane: 3.25, shoulders: [0.35, 0.35], smoothing: 6 },
  primary: { lane: 3.2, shoulders: [0.35, 0.35], smoothing: 5 },
  secondary: { lane: 3.1, shoulders: [0.3, 0.3], smoothing: 4 },
  tertiary: { lane: 3, shoulders: [0.25, 0.25], smoothing: 3.5 },
  link: { lane: 3.5, shoulders: [0.4, 0.4], smoothing: 3 },
  local: { lane: 2.75, shoulders: [0.15, 0.15], smoothing: 2.5 },
};
export const SHAPES: Record<RoadClass, Shape> = structuredClone(USUAL);
/** Length over which lanes are added before a road leaves and kept after one joins (ASM-049). */
let AUX = 130;

/** Puts the engineering values in force before a network is built. */
export function applyParameters(p: WorldParameters): void {
  for (const k of Object.keys(USUAL) as RoadClass[])
    SHAPES[k].lane = USUAL[k].lane * p.newLaneScale;
  AUX = p.extraLane;
}
const TAPER = 45;

/** Kind of a chain: the one most of its length has. */
export function classOf(chain: Chain): RoadClass {
  const by = new Map<RoadClass, number>();
  for (const { link } of chain.parts) by.set(link.cls, (by.get(link.cls) ?? 0) + link.length);
  return [...by].sort((a, b) => b[1] - a[1])[0][0];
}

/** Lanes along and against a two-way chain: those of most of its length. */
export function twoWayLanes(chain: Chain): [along: number, against: number] {
  const by = new Map<string, number>();
  for (const { link, reversed } of chain.parts) {
    const k = reversed ? `${link.back},${link.lanes}` : `${link.lanes},${link.back}`;
    by.set(k, (by.get(k) ?? 0) + link.length);
  }
  const [f, b] = [...by]
    .sort((x, y) => y[1] - x[1])[0][0]
    .split(',')
    .map(Number);
  return [f, b];
}

export const lanesOf = (l: Link): number => l.lanes;

/** Full paved width in metres, before anything else is known about a chain. */
export function widthOf(chain: Chain): number {
  const cls = classOf(chain);
  const { lane, shoulders } = SHAPES[cls];
  const oneway = chain.parts[0].link.oneway;
  const n = oneway ? Math.max(...chain.parts.map((p) => p.link.lanes)) : twoWayLanes(chain).reduce((a, b) => a + b); // prettier-ignore
  return Math.max(n * lane, oneway && cls === 'local' ? 3.6 : 0) + shoulders[0] + shoulders[1];
}

const smoothstep = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};

/** Cuts a line to the part between two stations. */
export function cut(line: readonly Plan[], from: number, to: number): Plan[] {
  const out: Plan[] = [];
  let s = 0;
  const push = (p: Plan) => {
    const q = out[out.length - 1];
    if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.02) out.push(p);
  };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (d: number): Plan => [a[0] + ((b[0] - a[0]) * d) / (l || 1), a[1] + ((b[1] - a[1]) * d) / (l || 1)]; // prettier-ignore
    if (s + l >= from && s <= to) {
      if (from > s) push(at(from - s));
      else push(a);
      if (to < s + l) push(at(to - s));
      else push(b);
    }
    s += l;
  }
  return out;
}

/**
 * Cross-section of a one-way chain. Lanes are counted from the right. Where a road leaves or joins
 * on the left, its lanes are handed over at full width, and lanes that the map does not show run
 * alongside for a while, so that nobody has to turn off from a lane that is not there (ASM-049).
 */
export function oneWayLanes(
  chain: Chain,
  from: number,
  to: number,
  lane: number,
): {
  lanes: LaneSpan[];
  right: [number, number][];
} {
  const { parts, joints } = chain;
  type Piece = { from: number; to: number; n: number; step: [low: number, high: number] | null };
  const pieces: Piece[] = [];
  const jointAt = (s: number) => joints.find((j) => Math.abs(j.station - s) < 0.01);
  parts.forEach((p: ChainPart, i) => {
    const n = p.link.lanes;
    const before = i > 0 ? jointAt(p.from) : undefined;
    const after = i < parts.length - 1 ? jointAt(p.to) : undefined;
    const L = p.to - p.from;
    const list: Piece[] = [{ from: p.from, to: p.to, n, step: null }];
    // Lanes that joined at the start run on for a while.
    if (before && !before.diverge) {
      const all = parts[i - 1].link.lanes + before.branch.lanes;
      if (all > n) {
        const end = p.from + Math.min(AUX, L * (after ? 0.5 : 0.8));
        list[0].from = end;
        list.unshift({ from: p.from, to: end, n: all, step: null });
      }
    }
    if (after?.diverge) {
      const all = parts[i + 1].link.lanes + after.branch.lanes;
      if (all > n) {
        const last = list[list.length - 1];
        const start = Math.max(last.from, p.to - Math.min(AUX, L * (before ? 0.5 : 0.8)));
        last.to = start;
        list.push({ from: start, to: p.to, n: all, step: null });
      }
    }
    list.filter((q) => q.to - q.from > 0.01).forEach((q) => pieces.push(q));
    if (after) {
      const own = after.diverge ? parts[i + 1].link.lanes : n;
      pieces[pieces.length - 1].step = [own, own + after.branch.lanes];
    }
  });
  const most = Math.max(...pieces.map((p) => p.n));
  const lanes: LaneSpan[] = [];
  for (let i = 1; i <= most; i++) {
    let run: LaneSpan | null = null;
    pieces.forEach((p, k) => {
      const has = p.n >= i;
      const stepBefore = k > 0 ? pieces[k - 1].step : null;
      const stepped = (s: Piece['step']) => s !== null && i > s[0] && i <= s[1];
      if (has && !run) {
        const taper = k === 0 || stepped(stepBefore) ? 0 : Math.min(TAPER, (p.to - p.from) * 0.5);
        run = {
          index: i,
          from: k === 0 ? p.from - 20 : p.from,
          to: 0,
          taperIn: taper,
          taperOut: 0,
        };
      } else if (has && run && stepped(stepBefore)) {
        // One lane goes away with the branch while another begins at the same place.
        run.to = p.from;
        lanes.push(run);
        run = { index: i, from: p.from, to: 0, taperIn: 0, taperOut: 0 };
      } else if (!has && run) {
        const before = pieces[k - 1];
        run.to = p.from;
        run.taperOut = stepped(stepBefore) ? 0 : Math.min(TAPER, (before.to - before.from) * 0.5);
        lanes.push(run);
        run = null;
      }
    });
    if (run) {
      (run as LaneSpan).to = pieces[pieces.length - 1].to + 20;
      lanes.push(run);
    }
  }
  // The map line lies in the middle of the mapped lanes.
  const right: [number, number][] = [];
  const middle = (s: number) => {
    const k = parts.findIndex((p) => s <= p.to + 1e-6);
    const p = parts[k < 0 ? parts.length - 1 : k];
    return (p.link.lanes * lane) / 2;
  };
  for (let s = from; s <= to + 0.01; s += Math.max(2, Math.min(6, (to - from) / 4))) {
    let v = middle(s);
    parts.slice(1).forEach((p, i) => {
      const old = parts[i].link.lanes;
      if (old === p.link.lanes) return;
      const joint = jointAt(p.from);
      const reach = Math.min(70, (p.to - p.from) * 0.6);
      const back = joint?.diverge
        ? 0
        : Math.min(joint ? 70 : 35, (parts[i].to - parts[i].from) * 0.5);
      const ahead = joint && !joint.diverge ? 0 : joint ? reach : Math.min(35, reach);
      if (s < p.from - back || s > p.from + ahead) return;
      const t = smoothstep((s - p.from + back) / (back + ahead || 1));
      v = ((old + (p.link.lanes - old) * t) * lane) / 2;
    });
    right.push([s - from, v]);
  }
  return {
    lanes: lanes.map((l) => ({ ...l, from: l.from - from, to: l.to - from })),
    right,
  };
}

export type SpecBase = Omit<CorridorSpec, 'start' | 'end' | 'heights' | 'line'>;
export type { Layout };
