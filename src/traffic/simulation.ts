import { clamp, wrapAngle, type Vec3 } from '../core/math';
import type { Obstacle } from '../physics/types';
import { lightAt, type TrafficLane, type TrafficNetwork } from './network';

export type TrafficKind =
  'sedan' | 'hatchback' | 'suv' | 'taxi' | 'pickup' | 'van' | 'truck' | 'bus' | 'motorcycle'; // prettier-ignore

export interface TrafficClass {
  length: number;
  width: number;
  height: number;
  mass: number;
  /** Comfortable acceleration, m/s². */
  acceleration: number;
  /** Free speed compared with the lane's. */
  pace: number;
  /** How often it appears, by assumption. */
  weight: number;
}

/** Motorcycles ride on city streets only: they are not allowed on these expressways. */
export const TRAFFIC_CLASSES: Record<TrafficKind, TrafficClass> = {
  sedan: { length: 4.62, width: 1.79, height: 1.45, mass: 1290, acceleration: 1.7, pace: 1, weight: 25 }, // prettier-ignore
  hatchback: { length: 4.02, width: 1.72, height: 1.5, mass: 1070, acceleration: 1.6, pace: 0.98, weight: 14 }, // prettier-ignore
  suv: { length: 4.76, width: 1.86, height: 1.76, mass: 1720, acceleration: 1.6, pace: 1.01, weight: 14 }, // prettier-ignore
  taxi: { length: 4.62, width: 1.79, height: 1.5, mass: 1350, acceleration: 1.6, pace: 1.02, weight: 14 }, // prettier-ignore
  pickup: { length: 5.32, width: 1.87, height: 1.8, mass: 1950, acceleration: 1.5, pace: 1.03, weight: 18 }, // prettier-ignore
  van: { length: 5.28, width: 1.92, height: 2.1, mass: 2250, acceleration: 1.3, pace: 0.96, weight: 8 }, // prettier-ignore
  truck: { length: 7.6, width: 2.3, height: 3.12, mass: 7500, acceleration: 0.8, pace: 0.8, weight: 5 }, // prettier-ignore
  bus: { length: 11.6, width: 2.5, height: 3.33, mass: 12500, acceleration: 0.8, pace: 0.82, weight: 2 }, // prettier-ignore
  motorcycle: { length: 1.9, width: 0.7, height: 1.6, mass: 170, acceleration: 2, pace: 1.1, weight: 0 }, // prettier-ignore
};
const KINDS = Object.keys(TRAFFIC_CLASSES) as TrafficKind[];

/** Metres beyond which a vehicle is moved only every few steps. */
const FAR = 220;
const FAR_STEPS = 4;

/** What is needed to draw and to hear a vehicle. */
export interface ShownVehicle {
  id: string;
  kind: TrafficKind;
  /** Picks a paint colour. */
  tint: number;
  position: Vec3;
  heading: number;
  pitch: number;
  speed: number;
  braking: boolean;
  /** -1 left, 1 right, 0 off. */
  indicator: number;
  wheelTurn: number;
}

export interface TrafficVehicle extends ShownVehicle {
  lane: LaneTrack;
  /** Distance along the lane to the vehicle's centre, m. */
  s: number;
  acceleration: number;
  /** Sideways distance from the lane centre, positive right; shrinks after a lane change. */
  offset: number;
  character: number;
  /** Seconds until another lane change is allowed. */
  wait: number;
  /** Seconds left after a collision. */
  shaken: number;
  /** The lane it will take at the end of this one. */
  to: LaneTrack | null;
  /** Usual distance from the lane's middle: motorcycles keep to the left. */
  aside: number;
  /** Seconds spent waiting to go. */
  waited: number;
}

/** Geometry of one lane with fast lookup by distance. Worked out when it is first needed. */
export class LaneTrack {
  readonly vehicles: TrafficVehicle[] = [];
  /** Lanes that lead on, as far as they are loaded; see TrafficSimulation. */
  next: LaneTrack[] = [];
  readonly box: { x0: number; x1: number; z0: number; z1: number };
  private distances: number[] | null = null;
  private limits: number[] | null = null;

  constructor(readonly data: TrafficLane) {
    const p = data.points;
    const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (let i = 0; i < p.length; i += 3) {
      box.x0 = Math.min(box.x0, p[i]);
      box.x1 = Math.max(box.x1, p[i]);
      box.z0 = Math.min(box.z0, p[i + 2]);
      box.z1 = Math.max(box.z1, p[i + 2]);
    }
    this.box = box;
  }

  get at(): number[] {
    if (!this.distances) {
      const p = this.data.points;
      const at = [0];
      for (let i = 3; i < p.length; i += 3) {
        at.push(at[at.length - 1] + Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]));
      }
      this.distances = at;
    }
    return this.distances;
  }

  get length(): number {
    return this.at[this.at.length - 1];
  }

  /** Length without looking at the points. */
  get rough(): number {
    const q = this.data.stations;
    return q[q.length - 1] - q[0];
  }

  /** Distance from the rectangle around the lane; 0 inside. */
  away(x: number, z: number): number {
    const { x0, x1, z0, z1 } = this.box;
    return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  }

  /** Highest comfortable speed at every point. */
  get limit(): number[] {
    return (this.limits ??= this.speeds());
  }

  private speeds(): number[] {
    const { data, at } = this;
    const p = data.points;
    const n = p.length / 3;
    const bearing = (i: number) => {
      const a = clamp(i, 0, n - 2) * 3;
      return Math.atan2(p[a + 3] - p[a], -(p[a + 5] - p[a + 2]));
    };
    const limit: number[] = [];
    for (let i = 0; i < n; i++) {
      // Over about eight metres each way, however far apart the points are.
      let lo = i;
      let hi = i;
      while (lo > 0 && at[i] - at[lo] < 8) lo--;
      while (hi < n - 2 && at[hi] - at[i] < 8) hi++;
      const bend =
        Math.abs(wrapAngle(bearing(hi) - bearing(lo))) / Math.min(at[hi] - at[lo] || 1, 24);
      limit.push(Math.min(data.speed, Math.sqrt(2.3 / Math.max(bend, 1e-5))));
    }
    // Slow down early enough: a backward pass at a gentle braking rate.
    for (const [station, speed] of data.slow) {
      limit.forEach((v, i) => {
        if (Math.abs(data.stations[i] - station) < 9) limit[i] = Math.min(v, speed);
      });
    }
    for (let i = n - 2; i >= 0; i--) {
      limit[i] = Math.min(limit[i], Math.sqrt(limit[i + 1] ** 2 + 2 * 1.3 * (at[i + 1] - at[i])));
    }
    return limit;
  }

  private index(s: number): number {
    let lo = 0;
    let hi = this.at.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.at[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  limitAt(s: number): number {
    return this.limit[this.index(s)];
  }

  stationAt(s: number): number {
    const i = this.index(s);
    const t = (s - this.at[i]) / (this.at[i + 1] - this.at[i] || 1);
    return this.data.stations[i] + t * (this.data.stations[i + 1] - this.data.stations[i]);
  }

  /** Distance along the lane at a road station, or null when the lane does not exist there. */
  fromStation(station: number): number | null {
    const q = this.data.stations;
    if (station < q[0] || station > q[q.length - 1]) return null;
    let i = 0;
    let hi = q.length - 2;
    while (i < hi) {
      const mid = (i + hi + 1) >> 1;
      if (q[mid] <= station) i = mid;
      else hi = mid - 1;
    }
    const t = (station - q[i]) / (q[i + 1] - q[i] || 1);
    return this.at[i] + t * (this.at[i + 1] - this.at[i]);
  }

  place(s: number): { x: number; y: number; z: number; heading: number; slope: number } {
    const p = this.data.points;
    const i = this.index(s);
    const t = (s - this.at[i]) / (this.at[i + 1] - this.at[i] || 1);
    const k = i * 3;
    const dx = p[k + 3] - p[k];
    const dy = p[k + 4] - p[k + 1];
    const dz = p[k + 5] - p[k + 2];
    return {
      x: p[k] + dx * t,
      y: p[k + 1] + dy * t,
      z: p[k + 2] + dz * t,
      heading: Math.atan2(dx, -dz),
      slope: dy / (Math.hypot(dx, dz) || 1),
    };
  }

  /** Nearest point to a position: distance along, sideways offset, height difference. */
  locate(x: number, y: number, z: number): { s: number; offset: number; dy: number } | null {
    const p = this.data.points;
    let best = Infinity;
    let k = -1;
    for (let i = 0; i < p.length; i += 3) {
      const d = (p[i] - x) ** 2 + (p[i + 2] - z) ** 2 + 9 * (p[i + 1] - y) ** 2;
      if (d < best) {
        best = d;
        k = i / 3;
      }
    }
    if (best > 900) return null;
    const here = this.place(this.at[k]);
    const dx = x - here.x;
    const dz = z - here.z;
    return {
      s: clamp(
        this.at[k] + dx * Math.sin(here.heading) - dz * Math.cos(here.heading),
        0,
        this.length,
      ),
      offset: dx * Math.cos(here.heading) + dz * Math.sin(here.heading),
      dy: y - here.y,
    };
  }
}

export interface TrafficOptions {
  /** Vehicles per lane and kilometre. */
  density: number;
  maxVehicles: number;
  spawnFar: number;
  /** The same for city streets, where houses hide what is further away. */
  streetFar: number;
  despawn: number;
  seed: number;
}

export const DEFAULT_TRAFFIC: TrafficOptions = {
  density: 9,
  maxVehicles: 150,
  spawnFar: 900,
  streetFar: 430,
  despawn: 1050,
  seed: 7,
};

export interface PlayerPresence {
  position: Vec3;
  heading: number;
  speed: number;
  length: number;
}

const HEADWAY = 1.25;
const STANDSTILL = 2.6;
const BRAKE = 2.4;
const HARDEST = 7.5;
const THINK = 1 / 15;

/** Car following after the Intelligent Driver Model. `gap` is bumper to bumper. */
export function followAcceleration(
  speed: number,
  wanted: number,
  gap: number,
  closing: number,
  acceleration: number,
  headway = HEADWAY,
): number {
  const free = 1 - (speed / Math.max(wanted, 0.1)) ** 4;
  const desired =
    STANDSTILL +
    Math.max(0, speed * headway + (speed * closing) / (2 * Math.sqrt(acceleration * BRAKE)));
  const a = acceleration * (free - (desired / Math.max(gap, 0.15)) ** 2);
  return clamp(a, -HARDEST, acceleration);
}

/** Kinds on city streets, by weight. Motorcycles lead; small streets have nothing heavy. */
const STREET_WEIGHT: Partial<Record<TrafficKind, number>> = { motorcycle: 34, truck: 2, bus: 3 };
/** Seconds that a vehicle waits for others before it takes a smaller gap. */
const PATIENCE = 12;

/**
 * Traffic on the lanes around the player. Lanes come and go with the sectors. Vehicles follow, slow
 * for bends and booths, stop at lights, give way, and change lanes; where a lane ends they have to.
 * Nothing leaves the network it was given.
 */
export class TrafficSimulation {
  readonly vehicles = new Map<string, TrafficVehicle>();
  /** Seconds that the traffic lights have been running. */
  time = 0;
  private readonly byId = new Map<string, LaneTrack>();
  private readonly byRoad = new Map<string, LaneTrack[]>();
  /** Loaded lanes that lead to a lane, by its name. */
  private readonly feeders = new Map<string, LaneTrack[]>();
  private readonly sectors = new Map<string, LaneTrack[]>();
  private random: number;
  private count = 0;
  private clock = 0;
  private tick = 0;
  private filled = false;
  private playerSpots = new Map<LaneTrack, { s: number; speed: number; length: number }>();
  /** Lanes near the player, and the share of traffic that each takes. */
  private close: { lanes: LaneTrack[]; sums: number[]; x: number; y: number; z: number } | null = null; // prettier-ignore

  constructor(
    network: TrafficNetwork,
    public options: TrafficOptions = DEFAULT_TRAFFIC,
  ) {
    this.addLanes('', network.lanes);
    this.random = options.seed;
  }

  /** Adds the lanes of a sector and joins them to those that are there. */
  addLanes(sector: string, list: readonly TrafficLane[]): void {
    const tracks = list.map((l) => new LaneTrack(l));
    this.sectors.set(sector, tracks);
    for (const l of tracks) {
      this.byId.set(l.data.id, l);
      const road = this.byRoad.get(l.data.roadId);
      if (road) road.push(l);
      else this.byRoad.set(l.data.roadId, [l]);
      for (const id of l.data.next) {
        const all = this.feeders.get(id);
        if (all) all.push(l);
        else this.feeders.set(id, [l]);
      }
    }
    for (const l of tracks) {
      l.next = l.data.next.flatMap((id) => this.byId.get(id) ?? []);
      for (const f of this.feeders.get(l.data.id) ?? []) if (!f.next.includes(l)) f.next.push(l);
    }
    this.close = null;
  }

  removeLanes(sector: string): void {
    const tracks = this.sectors.get(sector);
    if (!tracks) return;
    this.sectors.delete(sector);
    const drop = (map: Map<string, LaneTrack[]>, key: string, l: LaneTrack) => {
      const left = (map.get(key) ?? []).filter((o) => o !== l);
      if (left.length > 0) map.set(key, left);
      else map.delete(key);
    };
    for (const l of tracks) {
      for (const v of [...l.vehicles]) this.remove(v);
      this.byId.delete(l.data.id);
      drop(this.byRoad, l.data.roadId, l);
      l.data.next.forEach((id) => drop(this.feeders, id, l));
      for (const f of this.feeders.get(l.data.id) ?? []) f.next = f.next.filter((o) => o !== l);
    }
    for (const v of this.vehicles.values()) {
      if (v.to && !this.byId.has(v.to.data.id)) v.to = null;
    }
    this.close = null;
  }

  lane(id: string): LaneTrack | undefined {
    return this.byId.get(id);
  }

  lanesOf(roadId: string): readonly LaneTrack[] {
    return this.byRoad.get(roadId) ?? [];
  }

  lanesNear(x: number, z: number, reach: number): LaneTrack[] {
    return [...this.byId.values()].filter((l) => l.away(x, z) < reach);
  }

  get laneCount(): number {
    return this.byId.size;
  }

  /** Removes everything and fills the roads again, for example after a teleport. */
  clear(): void {
    for (const v of this.vehicles.values()) v.lane.vehicles.length = 0;
    this.vehicles.clear();
    this.filled = false;
    this.clock = 0;
    this.close = null;
  }

  /** Empties the roads and begins the same sequence of random choices again. */
  restart(): void {
    this.clear();
    this.random = this.options.seed;
    this.clock = 0;
    this.time = 0;
  }

  step(dt: number, player: PlayerPresence): void {
    this.time += dt;
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock += THINK;
      this.think(player);
    }
    this.tick++;
    let k = 0;
    for (const v of this.vehicles.values()) {
      // Distant vehicles move in longer steps, a quarter of them each time.
      const far = Math.hypot(v.position.x - player.position.x, v.position.z - player.position.z) > FAR; // prettier-ignore
      if (!far) this.move(v, dt);
      else if ((this.tick + k++) % FAR_STEPS === 0) this.move(v, dt * FAR_STEPS);
    }
  }

  obstacles(x: number, z: number, y: number, reach: number): Obstacle[] {
    const out: Obstacle[] = [];
    for (const v of this.vehicles.values()) {
      const p = v.position;
      if (Math.abs(p.x - x) > reach || Math.abs(p.z - z) > reach || Math.abs(p.y - y) > 2.2)
        continue;
      const c = TRAFFIC_CLASSES[v.kind];
      out.push({
        id: v.id,
        x: p.x,
        y: p.y,
        z: p.z,
        heading: v.heading,
        halfLength: c.length / 2,
        halfWidth: c.width / 2,
        speed: v.speed,
        mass: c.mass,
      });
    }
    return out;
  }

  push(id: string, dvx: number, dvz: number): void {
    const v = this.vehicles.get(id);
    if (!v) return;
    v.speed = Math.max(0, v.speed + dvx * Math.sin(v.heading) - dvz * Math.cos(v.heading));
    v.offset = clamp(
      v.offset + (dvx * Math.cos(v.heading) + dvz * Math.sin(v.heading)) * 0.08,
      -1.2,
      1.2,
    );
    v.shaken = 3.5;
  }

  private next(): number {
    this.random = (Math.imul(this.random, 1664525) + 1013904223) >>> 0;
    return this.random / 2 ** 32;
  }

  private nearby(player: PlayerPresence): NonNullable<TrafficSimulation['close']> {
    const { x, y, z } = player.position;
    const c = this.close;
    if (c && Math.hypot(c.x - x, c.z - z) < 40 && Math.abs(c.y - y) < 4) return c;
    const lanes: LaneTrack[] = [];
    const sums: number[] = [];
    let total = 0;
    for (const l of this.byId.values()) {
      const street = l.data.street !== undefined;
      if (l.away(x, z) > (street ? this.options.streetFar : this.options.spawnFar)) continue;
      lanes.push(l);
      // Traffic on another level is hardly seen, and what is near is seen most.
      const level = Math.abs(l.data.points[1] - y) < 5 ? (street ? 1 : 3) : 0.3;
      const near = l.data.street === 'small' ? 0.4 : street ? 1 / (1 + l.away(x, z) / 160) : 1;
      total += l.rough > 25 ? l.rough * (l.data.busy ?? 1) * level * near : 0;
      sums.push(total);
    }
    return (this.close = { lanes, sums, x, y, z });
  }

  private think(player: PlayerPresence): void {
    this.playerSpots.clear();
    const { x, y, z } = player.position;
    for (const l of this.nearby(player).lanes) {
      if (l.away(x, z) > 6) continue;
      const spot = l.locate(x, y, z);
      if (!spot || Math.abs(spot.offset) > 1.9 || Math.abs(spot.dy) > 2) continue;
      const along = player.speed * Math.cos(player.heading - l.place(spot.s).heading);
      this.playerSpots.set(l, { s: spot.s, speed: along, length: player.length });
    }
    const { despawn, streetFar } = this.options;
    for (const v of [...this.vehicles.values()]) {
      const d = Math.hypot(v.position.x - x, v.position.z - z);
      const last = v.lane.data.leavesArea || (v.lane.next.length === 0 && !v.lane.data.ends);
      const leaving = last && v.s > v.lane.length - 30 && d > 140;
      if (d > (v.lane.data.street ? streetFar + 90 : despawn) || leaving) this.remove(v);
    }
    const lanes = new Set([...this.vehicles.values()].map((v) => v.lane));
    for (const l of lanes) l.vehicles.sort((a, b) => a.s - b.s);
    this.spawn(player);
    for (const v of this.vehicles.values()) this.decide(v);
  }

  remove(v: TrafficVehicle): void {
    this.vehicles.delete(v.id);
    const list = v.lane.vehicles;
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1);
  }

  private spawn(player: PlayerPresence): void {
    const { density, maxVehicles, spawnFar, streetFar } = this.options;
    if (density <= 0) return;
    const tries = this.filled ? 5 : maxVehicles * 8;
    let reachable = 0;
    const { lanes, sums } = this.nearby(player);
    const total = sums[sums.length - 1] ?? 0;
    if (total === 0) return;
    for (let i = 0; i < tries && this.vehicles.size < maxVehicles; i++) {
      const pick = this.next() * total;
      let lo = 0;
      let hi = sums.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sums[mid] > pick) hi = mid;
        else lo = mid + 1;
      }
      const lane = lanes[lo];
      const street = lane.data.street;
      if (lane.length < 25) continue;
      const s = 6 + this.next() * (lane.length - (lane.length > 60 ? 36 : 14));
      const p = lane.place(s);
      const d = Math.hypot(p.x - player.position.x, p.z - player.position.z);
      // Out of sight: far away on open roads, round a corner in the streets.
      const near = !this.filled ? 30 : street === 'small' ? 130 : street ? 210 : 330;
      if (d < near || d > (street ? streetFar : spawnFar)) continue;
      reachable++;
      const mean = 1000 / (density * (lane.data.busy ?? 1));
      const room = lane.vehicles.every((o) => Math.abs(o.s - s) > Math.min(mean, 160) * (0.3 + 0.5 * this.next())); // prettier-ignore
      if (!room) continue;
      const kind = this.pickKind(lane);
      const v: TrafficVehicle = {
        id: `traffic-${++this.count}`,
        kind,
        tint: this.next(),
        lane,
        s,
        speed: lane.limitAt(s) * 0.85,
        acceleration: 0,
        offset: 0,
        heading: p.heading,
        position: { x: p.x, y: p.y, z: p.z },
        pitch: 0,
        braking: false,
        indicator: 0,
        character: 0.88 + this.next() * 0.26,
        wait: 2 + this.next() * 6,
        shaken: 0,
        wheelTurn: 0,
        to: null,
        aside: kind === 'motorcycle' ? -0.75 + this.next() * 0.5 : 0,
        waited: 0,
      };
      this.choose(v);
      this.vehicles.set(v.id, v);
      lane.vehicles.push(v);
      lane.vehicles.sort((a, b) => a.s - b.s);
    }
    if (reachable > 0) this.filled = true;
  }

  private pickKind(lane: LaneTrack): TrafficKind {
    const { street, index } = lane.data;
    const weight = (k: TrafficKind): number => {
      const heavy = k === 'truck' || k === 'bus';
      // Heavy vehicles keep out of the lane beside the median, and out of small streets.
      if (heavy && (street === 'small' || (index <= 1 && !street))) return 0;
      return (street ? STREET_WEIGHT[k] : undefined) ?? TRAFFIC_CLASSES[k].weight;
    };
    let pick = this.next() * KINDS.reduce((s, k) => s + weight(k), 0);
    return KINDS.find((k) => (pick -= weight(k)) < 0) ?? 'sedan';
  }

  /** Decides where to go at the end of the lane: mostly straight on. */
  private choose(v: TrafficVehicle): void {
    const { next } = v.lane;
    v.to = next[0] ?? null;
    if (next.length < 2) return;
    const heavy = v.kind === 'truck' || v.kind === 'bus';
    const weight = (l: LaneTrack) => (heavy && l.data.street === 'small' ? 0.01 : l.data.turn ? 0.32 : 1); // prettier-ignore
    let pick = this.next() * next.reduce((s, l) => s + weight(l), 0);
    v.to = next.find((l) => (pick -= weight(l)) < 0) ?? next[0];
  }

  /** The nearest vehicle ahead on this lane and those it leads to. */
  private ahead(
    lane: LaneTrack,
    s: number,
    self: TrafficVehicle | null,
    look = 140,
  ): { gap: number; speed: number } | null {
    let base = 0;
    let at = lane;
    for (let hop = 0; hop < 4; hop++) {
      let best: { gap: number; speed: number } | null = null;
      const from = hop === 0 ? s : -1;
      const player = this.playerSpots.get(at);
      if (player && player.s > from) {
        best = { gap: base + player.s - s - player.length / 2, speed: player.speed };
      }
      for (const o of at.vehicles) {
        if (o === self || o.s <= from) continue;
        const gap = base + o.s - s - TRAFFIC_CLASSES[o.kind].length / 2;
        if (!best || gap < best.gap) best = { gap, speed: o.speed };
        break;
      }
      if (best) return best.gap < look ? best : null;
      base += at.length;
      const on = self && at === self.lane ? self.to : at.next[0];
      if (base - s > look || !on) return null;
      at = on;
    }
    return null;
  }

  private behind(lane: LaneTrack, s: number): { gap: number; speed: number } | null {
    let best: { gap: number; speed: number } | null = null;
    for (const o of lane.vehicles) {
      if (o.s >= s) break;
      best = { gap: s - o.s - TRAFFIC_CLASSES[o.kind].length / 2, speed: o.speed };
    }
    const player = this.playerSpots.get(lane);
    if (player && player.s < s) {
      const gap = s - player.s - player.length / 2;
      if (!best || gap < best.gap) best = { gap, speed: player.speed };
    }
    // Whoever is about to come from the lane before counts as well.
    if (!best && s < 60) {
      for (const f of this.feeders.get(lane.data.id) ?? []) {
        for (const o of f.vehicles) {
          if (o.to !== lane) continue;
          const gap = s + f.length - o.s - TRAFFIC_CLASSES[o.kind].length / 2;
          if (!best || gap < best.gap) best = { gap, speed: o.speed };
        }
      }
    }
    return best;
  }

  /** Metres left before the vehicle has to be out of its lane, following the lanes ahead. */
  private roomAhead(v: TrafficVehicle): number {
    let room = v.lane.length - v.s;
    let at = v.lane;
    for (let hop = 0; hop < 4 && room < 500; hop++) {
      if (at.data.leavesArea) return Infinity;
      const on = at === v.lane ? v.to : at.next[0];
      // The road goes on in a sector that is not loaded.
      if (!on) return at.data.ends ? room : Infinity;
      at = on;
      room += at.length;
    }
    return Infinity;
  }

  private accelerationOn(v: TrafficVehicle, lane: LaneTrack, s: number): number {
    const c = TRAFFIC_CLASSES[v.kind];
    const wanted = lane.limitAt(s) * c.pace * v.character;
    const lead = this.ahead(lane, s, v);
    const gap = lead ? lead.gap - c.length / 2 : 1e4;
    return followAcceleration(
      v.speed,
      wanted,
      gap,
      lead ? v.speed - lead.speed : 0,
      c.acceleration,
    );
  }

  /** Nobody may go: somebody on the lanes that come first is there, or about to be. */
  private taken(v: TrafficVehicle, cross: LaneTrack): boolean {
    for (const id of cross.data.yields ?? []) {
      const first = this.byId.get(id);
      if (!first) continue;
      if (first.vehicles.some((o) => o !== v && o.speed > 0.4)) return true;
      if (this.playerSpots.has(first)) return true;
      if (v.waited > PATIENCE) continue;
      for (const f of this.feeders.get(id) ?? []) {
        if (f.data.signal && lightAt(f.data.signal, this.time) === 'red') continue;
        const o = f.vehicles[f.vehicles.length - 1];
        if (o && o !== v && o.to === first && (f.length - o.s) / Math.max(o.speed, 1.5) < 3.4 && f.length - o.s < 60) return true; // prettier-ignore
        const player = this.playerSpots.get(f);
        if (player && player.speed > 1 && (f.length - player.s) / player.speed < 3.4) return true;
      }
    }
    return false;
  }

  /** Vehicles on other lanes that lead to the same place and are nearer to it. */
  private merging(v: TrafficVehicle): { gap: number; speed: number } | null {
    let left = v.lane.length - v.s;
    let from = v.lane;
    let on = v.to;
    let best: { gap: number; speed: number } | null = null;
    for (let hop = 0; hop < 2 && on && left < 42; hop++) {
      const all = this.feeders.get(on.data.id) ?? [];
      if (all.length > 1) {
        for (const f of all) {
          if (f === from) continue;
          for (const o of f.vehicles) {
            if (o === v || o.to !== on) continue;
            const ahead = left - (f.length - o.s);
            if (ahead < 0 || (ahead === 0 && o.id > v.id)) continue;
            // Whoever still waits at a line does not count.
            if (o.speed < 0.3 && f.length - o.s < 3 && from.data.turn === undefined) continue;
            const gap = ahead - TRAFFIC_CLASSES[o.kind].length / 2;
            if (!best || gap < best.gap) best = { gap, speed: o.speed };
          }
        }
      }
      from = on;
      left += on.length;
      on = on.next[0] ?? null;
    }
    return best;
  }

  private decide(v: TrafficVehicle): void {
    const c = TRAFFIC_CLASSES[v.kind];
    let a = this.accelerationOn(v, v.lane, v.s);
    const room = this.roomAhead(v);
    if (room < 400) {
      // The end of the lane acts like a standing vehicle.
      const stop = followAcceleration(
        v.speed,
        50,
        room - c.length / 2,
        v.speed,
        c.acceleration,
        0.4,
      );
      a = Math.min(a, stop);
    }
    if (v.lane.data.leavesArea) {
      const left = v.lane.length - v.s - c.length / 2;
      a = Math.min(a, followAcceleration(v.speed, 50, left, v.speed, c.acceleration, 0.4));
    }
    const line = v.lane.length - v.s - c.length / 2;
    if (!v.to && v.lane.next.length > 0) this.choose(v);
    const { signal } = v.lane.data;
    let wait = false;
    if (signal && line < 90) {
      const colour = lightAt(signal, this.time);
      wait = colour === 'red' || (colour === 'amber' && line > (v.speed * v.speed) / 6);
      if (line < -c.length * 0.4) wait = false;
    }
    if (!wait && v.to?.data.yields && line < 45 && line > -1) wait = this.taken(v, v.to);
    if (wait) {
      a = Math.min(a, followAcceleration(v.speed, 50, line - 0.4 + STANDSTILL * 0.7, v.speed, c.acceleration, 0.35)); // prettier-ignore
      if (v.speed < 0.6 && !signal) v.waited += THINK;
    } else if (v.speed > 2) v.waited = 0;
    const other = this.merging(v);
    if (other) {
      a = Math.min(a, followAcceleration(v.speed, 50, other.gap - c.length / 2, v.speed - other.speed, c.acceleration, 0.8)); // prettier-ignore
    }
    if (v.shaken > 0) a = Math.min(a, -3);
    v.acceleration = a;
    v.braking = a < -0.7 || v.speed < 0.3;
    if (Math.abs(v.offset) < 0.4) v.indicator = v.lane.data.turn ?? (line < 48 ? (v.to?.data.turn ?? 0) : 0); // prettier-ignore
    if (v.wait <= 0 && v.shaken <= 0 && Math.abs(v.offset) < 0.4)
      this.considerLaneChange(v, a, room);
  }

  private considerLaneChange(v: TrafficVehicle, current: number, room: number): void {
    const c = TRAFFIC_CLASSES[v.kind];
    const station = v.lane.stationAt(v.s);
    // The nearest lane of this road that leads on, and how many changes it takes to get there.
    const leads = (lane: LaneTrack, s: number) =>
      lane.data.leavesArea || lane.next.length > 0 || lane.length - s > 320;
    let toward = 0;
    if (room < 520) {
      for (const lane of this.byRoad.get(v.lane.data.roadId)!) {
        const s = lane.fromStation(station + 30);
        const by = v.lane.data.index - lane.data.index;
        if (
          s !== null &&
          by !== 0 &&
          leads(lane, s) &&
          (!toward || Math.abs(by) < Math.abs(toward))
        ) {
          toward = by;
        }
      }
    }
    const forced = room < 200 + 90 * Math.abs(toward);
    let best: { lane: LaneTrack; s: number; gain: number; side: number } | null = null;
    for (const lane of this.byRoad.get(v.lane.data.roadId)!) {
      const side = v.lane.data.index - lane.data.index;
      if (Math.abs(side) !== 1) continue;
      const s = lane.fromStation(station);
      if (s === null || lane.length - s < 25) continue;
      if (lane.data.index === 1 && /truck|bus/.test(v.kind) && !forced) continue;
      if (forced ? side !== Math.sign(toward) : !leads(lane, s)) continue;
      const lead = this.ahead(lane, s, v);
      const tail = this.behind(lane, s);
      const front = lead ? lead.gap - c.length / 2 : 1e4;
      const back = tail ? tail.gap - c.length / 2 : 1e4;
      const need = forced ? 0.45 : 0.9;
      if (front < 2 + Math.max(0, v.speed - (lead?.speed ?? v.speed)) * 2 + v.speed * need * 0.5) {
        continue;
      }
      if (back < 2 + Math.max(0, (tail?.speed ?? 0) - v.speed) * 3 + v.speed * need * 0.4) continue;
      const gain = this.accelerationOn(v, lane, s) - current;
      if (!best || gain > best.gain) best = { lane, s, gain, side };
    }
    if (!best || (!forced && best.gain < 0.35 + this.next() * 0.3)) return;
    const from = v.lane.place(v.s);
    const to = best.lane.place(best.s);
    const h = to.heading;
    v.offset += (from.x - to.x) * Math.cos(h) + (from.z - to.z) * Math.sin(h);
    v.indicator = best.side;
    const list = v.lane.vehicles;
    list.splice(list.indexOf(v), 1);
    v.lane = best.lane;
    v.s = best.s;
    this.choose(v);
    best.lane.vehicles.push(v);
    best.lane.vehicles.sort((a, b) => a.s - b.s);
    v.wait = 5 + this.next() * 7;
  }

  private move(v: TrafficVehicle, dt: number): void {
    v.wait -= dt;
    v.shaken = Math.max(0, v.shaken - dt);
    v.speed = Math.max(0, v.speed + v.acceleration * dt);
    v.s += v.speed * dt;
    if (v.s >= v.lane.length) {
      if (!v.to) this.choose(v);
      const { to } = v;
      if (to) {
        const list = v.lane.vehicles;
        list.splice(list.indexOf(v), 1);
        v.s -= v.lane.length;
        v.lane = to;
        to.vehicles.unshift(v);
        this.choose(v);
      } else {
        v.s = v.lane.length;
        v.speed = 0;
      }
    }
    // Sideways movement needs forward movement, at most about a metre a second.
    const pace = Math.min(1.15, v.speed * 0.09) * dt;
    const before = v.offset;
    v.offset -= clamp(v.offset, -pace, pace);
    const drift = dt > 0 ? (v.offset - before) / dt : 0;
    const p = v.lane.place(v.s);
    v.heading = p.heading + (v.speed > 1 ? Math.atan2(drift, v.speed) : 0);
    const side = v.offset + v.aside;
    v.position.x = p.x + Math.cos(p.heading) * side;
    v.position.y = p.y;
    v.position.z = p.z + Math.sin(p.heading) * side;
    v.pitch = Math.atan(p.slope) - v.acceleration * 0.006;
    v.wheelTurn += (v.speed / 0.32) * dt;
  }
}
