import type { RoadClass } from './graph';
import type { Plan } from './source';

/**
 * Heights for roads whose height nobody recorded. The map gives an order only: which road lies above
 * which. From that, a clear height, a deck and a steepest grade follow the lowest smooth profiles
 * that keep every crossing apart (ASM-042). They are estimates for driving, never survey values.
 */
export interface Track {
  id: string;
  line: readonly Plan[];
  length: number;
  cls: RoadClass;
  /** Half of the paved width, metres. */
  half: number;
  /** Mapped layer at a station: 0 on the ground. */
  layerAt: (s: number) => number;
  /** Roads that are built already have their height; null where this one does not. */
  fixed?: (s: number) => number | null;
  /** Built, but closed: where it comes down to a street, the street comes first. */
  closed?: boolean;
}
/** Places on two tracks that are one point of the road. */
export interface Tie {
  a: [track: number, station: number];
  b: [track: number, station: number];
}
export interface HeightRules {
  /** Metres between two road surfaces at a crossing. */
  separation: number;
  /** Usual height of an expressway deck on the first mapped layer, and what each further one adds. */
  deckLevel: number;
  layerStep: number;
  expresswayGrade: number;
  grade: number;
}
export interface HeightResult {
  /** [station, height] for every track. */
  profiles: [number, number][][];
  crossings: { upper: number; lower: number; at: Plan; separation: number }[];
  /** Roads on one level that cover each other without being joined on the map. */
  overlaps: { a: number; b: number; at: Plan; ground: boolean }[];
}

const STEP = 9;
const CELL = 14;
/** Two orders on the map can contradict each other; nothing is built higher than this. */
const HIGHEST = 34;

export function solveHeights(tracks: readonly Track[], ties: readonly Tie[], rules: HeightRules): HeightResult {
  const first: number[] = [];
  const count: number[] = [];
  const owner: number[] = [];
  const pos: Plan[] = [];
  const heading: number[] = [];
  const station: number[] = [];
  const layer: number[] = [];
  const h: number[] = [];
  const target: number[] = [];
  const weight: number[] = [];
  const locked: boolean[] = [];
  tracks.forEach((t, k) => {
    first.push(h.length);
    const n = Math.max(1, Math.round(t.length / STEP));
    count.push(n + 1);
    let i = 1;
    let before = 0;
    let l = Math.hypot(t.line[1][0] - t.line[0][0], t.line[1][1] - t.line[0][1]);
    for (let j = 0; j <= n; j++) {
      const s = (j / n) * t.length;
      while (i < t.line.length - 1 && before + l < s) {
        before += l;
        i++;
        l = Math.hypot(t.line[i][0] - t.line[i - 1][0], t.line[i][1] - t.line[i - 1][1]);
      }
      const u = Math.min(1, (s - before) / (l || 1));
      const [a, b] = [t.line[i - 1], t.line[i]];
      owner.push(k);
      station.push(s);
      heading.push(Math.atan2(b[0] - a[0], b[1] - a[1]));
      pos.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
      const level = t.layerAt(s);
      layer.push(level);
      const fast = t.cls === 'expressway' || t.cls === 'ramp';
      const known = t.fixed?.(s) ?? null;
      if (known !== null) {
        h.push(known);
        target.push(0);
        weight.push(0);
        locked.push(true);
        continue;
      }
      locked.push(false);
      const wish = level > 0 && t.cls === 'expressway' ? rules.deckLevel + (level - 1) * rules.layerStep : 0; // prettier-ignore
      target.push(wish);
      h.push(wish);
      // Ground is ground; a deck prefers its usual height; a ramp or flyover only has to get there.
      weight.push(level === 0 ? 0.2 : t.cls === 'expressway' ? 0.03 : fast ? 0.002 : 0.012);
    }
  });
  const sampleAt = (k: number, s: number) => first[k] + Math.round((s / (tracks[k].length || 1)) * (count[k] - 1)); // prettier-ignore

  // Ties become groups that share one height.
  const parent = h.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const joined = new Map<string, Plan[]>();
  const pair = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (const { a, b } of ties) {
    const [i, j] = [sampleAt(...a), sampleAt(...b)];
    parent[find(i)] = find(j);
    const key = pair(a[0], b[0]);
    joined.set(key, [...(joined.get(key) ?? []), pos[i]]);
  }
  const groups = new Map<number, number[]>();
  h.forEach((_, i) => {
    const r = find(i);
    if (r !== i || groups.has(r)) groups.set(r, [...(groups.get(r) ?? [r]), ...(r !== i ? [i] : [])]);
    else groups.set(r, [i]);
  });
  const shared = [...groups.values()].filter((g) => g.length > 1);

  // Which samples lie over which.
  const grid = new Map<number, number[]>();
  const key = (x: number, y: number) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(y / CELL) + 4096;
  pos.forEach((p, i) => {
    const k = key(...p);
    const l = grid.get(k);
    if (l) l.push(i);
    else grid.set(k, [i]);
  });
  const over: [upper: number, lower: number][] = [];
  /**
   * Samples that can be reached by road before the climb to another level would be finished. Such a
   * pair cannot lie over each other, whatever the map says about their layers.
   */
  const groupOf = h.map((_, i) => find(i));
  const members = new Map(shared.map((g) => [find(g[0]), g]));
  const grade = tracks.map((t) => (t.cls === 'expressway' ? rules.expresswayGrade : rules.grade));
  const near = new Map<number, Set<number>>();
  const close = (from: number): Set<number> => {
    const known = near.get(from);
    if (known) return known;
    const reach = rules.separation * 1.1;
    const best = new Map([[from, 0]]);
    const queue = [from];
    while (queue.length > 0) {
      const i = queue.shift()!;
      const d = best.get(i)!;
      const t = owner[i];
      const pitch = (tracks[t].length / (count[t] - 1)) * grade[t];
      const next: [number, number][] = [];
      if (i > first[t]) next.push([i - 1, d + pitch]);
      if (i < first[t] + count[t] - 1) next.push([i + 1, d + pitch]);
      for (const j of members.get(groupOf[i]) ?? []) next.push([j, d]);
      for (const [j, v] of next) {
        if (v > reach || (best.get(j) ?? Infinity) <= v) continue;
        best.set(j, v);
        queue.push(j);
      }
    }
    const out = new Set(best.keys());
    near.set(from, out);
    return out;
  };
  const beside = new Map<string, { a: number; b: number; at: Plan; ground: boolean }>();
  const linked = (a: number, b: number, p: Plan, reach: number) =>
    joined.get(pair(a, b))?.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < reach) ?? false;
  pos.forEach((p, i) => {
    const R = Math.ceil(26 / CELL);
    for (let dx = -R; dx <= R; dx++) {
      for (let dy = -R; dy <= R; dy++) {
        for (const j of grid.get(key(p[0] + dx * CELL, p[1] + dy * CELL)) ?? []) {
          const [a, b] = [owner[i], owner[j]];
          if ((tracks[a].closed && h[i] < 7) || (tracks[b].closed && h[j] < 7)) continue;
          if (a === b || j === i || layer[i] < layer[j] || (locked[i] && locked[j])) continue;
          const d = Math.hypot(pos[j][0] - p[0], pos[j][1] - p[1]);
          const reach = tracks[a].half + tracks[b].half;
          if (d > reach + STEP / 2) continue;
          if (layer[i] === layer[j]) {
            if (i < j && d < reach * 0.55 && !linked(a, b, p, 150)) {
              const k = pair(a, b);
              if (!beside.has(k)) beside.set(k, { a, b, at: p, ground: layer[i] === 0 });
            }
            continue;
          }
          // Near a joint both are the same deck.
          if (linked(a, b, p, 120)) continue;
          // Decks side by side do not lie over each other, whatever the order on the map.
          const parallel = Math.abs(Math.sin(heading[i] - heading[j])) < 0.3;
          const cover = !parallel ? reach + 1.5 : layer[j] === 0 ? reach * 0.62 : reach * 0.3;
          if (d < cover && !close(i).has(j)) over.push([i, j]);
        }
      }
    }
  });

  // No road can be higher than a climb from the nearest height that is already built.
  const cap = h.map((v, i) => (locked[i] ? v : HIGHEST));
  // A street under a deck that is already built has to stay below it.
  for (const [i, j] of over) {
    if (locked[i] && !locked[j]) cap[j] = Math.min(cap[j], Math.max(0, h[i] - rules.separation));
  }
  const rising = h.flatMap((_, i) => (cap[i] < HIGHEST ? [i] : []));
  while (rising.length > 0) {
    const i = rising.shift()!;
    const t = owner[i];
    const step = (tracks[t].length / (count[t] - 1)) * 0.06;
    const next: [number, number][] = [];
    if (i > first[t]) next.push([i - 1, cap[i] + step]);
    if (i < first[t] + count[t] - 1) next.push([i + 1, cap[i] + step]);
    for (const j of members.get(groupOf[i]) ?? []) next.push([j, cap[i]]);
    for (const [j, v] of next) {
      if (locked[j] || v >= cap[j] - 0.01) continue;
      cap[j] = v;
      rising.push(j);
    }
  }
  const move = (i: number, v: number) => {
    if (!locked[i]) h[i] = v;
  };
  const constrain = () => {
    h.forEach((v, i) => v > cap[i] && !locked[i] && (h[i] = cap[i]));
    for (const [i, j] of over) {
      const lack = rules.separation - (h[i] - h[j]);
      if (lack <= 0) continue;
      if (!locked[i]) h[i] = Math.min(cap[i], h[i] + lack);
      else if (!locked[j]) h[j] = Math.max(0, h[j] - lack);
    }
    tracks.forEach((t, k) => {
      const n = count[k];
      const most = (grade[k] * t.length) / (n - 1);
      for (const dir of [1, -1]) {
        for (let q = 1; q < n; q++) {
          const i = first[k] + (dir > 0 ? q : n - 1 - q);
          const j = i - dir;
          const d = h[i] - h[j];
          if (Math.abs(d) <= most) continue;
          // The lower one is lifted: a crossing below must not be pressed down again.
          if (d > 0) {
            if (!locked[j]) h[j] = h[i] - most;
            else move(i, h[j] + most);
          } else if (!locked[i]) h[i] = h[j] - most;
          else move(j, h[i] + most);
        }
      }
    });
    for (const g of shared) {
      const fixed = g.find((i) => locked[i]);
      const v = fixed !== undefined ? h[fixed] : Math.max(...g.map((i) => h[i]));
      for (const i of g) move(i, v);
    }
    h.forEach((v, i) => v > cap[i] && !locked[i] && (h[i] = cap[i]));
  };
  for (let round = 0; round < 900; round++) {
    tracks.forEach((_, k) => {
      const n = count[k];
      let last = h[first[k]];
      for (let q = 0; q < n; q++) {
        const i = first[k] + q;
        const here = h[i];
        if (locked[i]) {
          last = here;
          continue;
        }
        const next = q < n - 1 ? h[i + 1] : here;
        const mid = q === 0 ? next : q === n - 1 ? last : (last + next) / 2;
        h[i] = here + 0.55 * (mid - here) + weight[i] * (target[i] - here);
        last = here;
      }
    });
    if (round % 3 === 0 || round > 860) constrain();
  }
  for (let k = 0; k < 60; k++) constrain();
  h.forEach((v, i) => !locked[i] && (h[i] = Math.max(0, Math.abs(v) < 0.02 ? 0 : v)));

  const worst = new Map<string, HeightResult['crossings'][number]>();
  for (const [i, j] of over) {
    const k = `${owner[i]}>${owner[j]}`;
    const separation = h[i] - h[j];
    const old = worst.get(k);
    if (!old || separation < old.separation) worst.set(k, { upper: owner[i], lower: owner[j], at: pos[i], separation }); // prettier-ignore
  }
  return {
    profiles: tracks.map((_, k) => Array.from({ length: count[k] }, (_x, q): [number, number] => [station[first[k] + q], h[first[k] + q]])), // prettier-ignore
    crossings: [...worst.values()],
    overlaps: [...beside.values()],
  };
} // prettier-ignore
