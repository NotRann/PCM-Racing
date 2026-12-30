import { clamp } from '../core/math';
import { TRAFFIC_CLASSES, type ShownVehicle, type TrafficKind } from '../traffic/simulation';
import type { LifeData } from './lifeData';
import { Path, type LifeView } from './streetLife';

/** Kinds on city streets with their shares by eye; motorcycles lead. */
const MIX: [TrafficKind, number][] = [
  ['motorcycle', 0.52], ['sedan', 0.13], ['hatchback', 0.1], ['taxi', 0.09], ['pickup', 0.08], ['suv', 0.05], ['van', 0.03],
]; // prettier-ignore
/** Metres of street for each vehicle at full numbers. */
const SPACING = 62;
const THINK = 0.1;
/** Metres past the range before a round is forgotten again. */
const SLACK = 70;

export interface StreetVehicle extends ShownVehicle {
  ride: number;
  s: number;
  wanted: number;
  acceleration: number;
  /** Seconds it has stood still; after a while it goes ahead of the others. */
  stuck: number;
  /** Distance from the viewer at the last look. */
  away: number;
}

const kindFor = (r: number): TrafficKind => {
  let left = r;
  for (const [kind, share] of MIX) {
    left -= share;
    if (left <= 0) return kind;
  }
  return 'motorcycle';
};

const random = (seed: number): number => {
  let h = Math.imul(seed ^ 0x9e3779b9, 2246822519);
  h = Math.imul(h ^ (h >>> 15), 3266489917);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};

/**
 * Vehicles on streets that belong to the scenery. Each closed round keeps a fixed number of them
 * while it is near; they follow the one in front and let the other through where rounds cross.
 * They never meet the player, so physics does not know them.
 */
export class StreetTraffic {
  private readonly rides: { path: Path; speed: number }[];
  private readonly active = new Map<number, StreetVehicle[]>();
  private clock = 0;

  constructor(
    data: LifeData,
    private readonly share: number,
    private readonly range: number,
  ) {
    this.rides = data.rides.map((r) => ({ path: new Path(r.path, true), speed: r.speed }));
  }

  get vehicles(): StreetVehicle[] {
    return [...this.active.values()].flat();
  }

  clear(): void {
    this.active.clear();
  }

  step(dt: number, view: LifeView): void {
    if (this.share <= 0 || dt <= 0) return;
    this.rides.forEach(({ path }, i) => {
      const away = path.away(view.x, view.z);
      if (!this.active.has(i) && away < this.range) this.active.set(i, this.fill(i));
      else if (this.active.has(i) && away > this.range + SLACK) this.active.delete(i);
    });
    this.clock += dt;
    if (this.clock >= THINK) {
      this.clock %= THINK;
      this.think(view);
    }
    for (const list of this.active.values()) {
      for (const v of list) {
        v.speed = Math.max(0, v.speed + v.acceleration * dt);
        v.s = (v.s + v.speed * dt) % this.rides[v.ride].path.length;
        v.wheelTurn += (v.speed * dt) / 0.31;
        v.stuck = v.speed < 0.4 ? v.stuck + dt : 0;
        this.settle(v);
      }
    }
  }

  private fill(ride: number): StreetVehicle[] {
    const { path, speed } = this.rides[ride];
    const count = Math.max(1, Math.round((path.length / SPACING) * this.share));
    return Array.from({ length: count }, (_, k) => {
      const seed = ride * 1009 + k * 17;
      const kind = kindFor(random(seed));
      const pace = kind === 'motorcycle' ? 0.95 + random(seed + 1) * 0.35 : 0.8 + random(seed + 1) * 0.25; // prettier-ignore
      const v: StreetVehicle = {
        id: `street-${ride}-${k}`, ride, kind, tint: random(seed + 2),
        s: ((k + random(seed + 3) * 0.6) / count) * path.length,
        speed: speed * pace, wanted: speed * pace, acceleration: 0, heading: 0, pitch: 0,
        position: { x: 0, y: 0, z: 0 }, braking: false, indicator: 0, wheelTurn: 0, stuck: 0, away: 0,
      }; // prettier-ignore
      this.settle(v);
      return v;
    });
  }

  private settle(v: StreetVehicle): void {
    const { path } = this.rides[v.ride];
    const p = path.place(v.s);
    const half = TRAFFIC_CLASSES[v.kind].length * 0.32;
    const front = path.place(v.s + half);
    const back = path.place(v.s - half);
    v.heading = Math.atan2(front.x - back.x, -(front.z - back.z));
    // Two-wheelers ride nearer to the kerb and use the gaps.
    const aside = v.kind === 'motorcycle' ? -0.25 - v.tint * 0.45 : 0;
    v.position.x = p.x + Math.cos(v.heading) * aside;
    v.position.y = p.y;
    v.position.z = p.z + Math.sin(v.heading) * aside;
  }

  private think(view: LifeView): void {
    const all = this.vehicles;
    const cell = 16;
    const grid = new Map<string, StreetVehicle[]>();
    for (const v of all) {
      v.away = Math.hypot(v.position.x - view.x, v.position.z - view.z);
      const key = `${Math.floor(v.position.x / cell)} ${Math.floor(v.position.z / cell)}`;
      const list = grid.get(key);
      if (list) list.push(v);
      else grid.set(key, [v]);
    }
    for (const v of all) {
      const own = TRAFFIC_CLASSES[v.kind];
      const [fx, fz] = [Math.sin(v.heading), -Math.cos(v.heading)];
      let gap = Infinity;
      let other = 0;
      const [cx, cz] = [Math.floor(v.position.x / cell), Math.floor(v.position.z / cell)];
      for (let i = -1; i <= 1; i++) {
        for (let k = -1; k <= 1; k++) {
          for (const o of grid.get(`${cx + i} ${cz + k}`) ?? []) {
            if (o === v) continue;
            const dx = o.position.x - v.position.x;
            const dz = o.position.z - v.position.z;
            const ahead = dx * fx + dz * fz;
            if (ahead <= 0.2 || ahead > 15) continue;
            const across = Math.abs(dx * -fz + dz * fx);
            const c = TRAFFIC_CLASSES[o.kind];
            const along = Math.cos(o.heading - v.heading);
            // Oncoming traffic has its own side.
            if (along < -0.6) continue;
            const reach = along > 0.7 ? c.length / 2 : c.width / 2 + 0.6;
            if (across > (own.width + (along > 0.7 ? c.width : c.length)) / 2 + 0.25) continue;
            // Where ways cross, one of the two waits: whoever came later in the list, unless it
            // has waited long enough.
            if (along <= 0.7 && ahead > 4 && (v.stuck > 4 || v.id < o.id)) continue;
            const d = ahead - own.length / 2 - reach;
            if (d < gap) {
              gap = d;
              other = Math.max(0, o.speed * along);
            }
          }
        }
      }
      const bend = this.bend(v);
      const wanted = Math.max(2, Math.min(v.wanted, bend));
      let a = own.acceleration * (1 - (v.speed / wanted) ** 4);
      if (gap < Infinity) {
        const need = 1.6 + v.speed * 0.9 + (v.speed * (v.speed - other)) / 4.5;
        a -= own.acceleration * (Math.max(need, 0) / Math.max(gap, 0.4)) ** 2;
      }
      v.acceleration = clamp(a, -6, own.acceleration);
      v.braking = v.acceleration < -0.7;
    }
  }

  /** Comfortable speed for the next corner. */
  private bend(v: StreetVehicle): number {
    const { path } = this.rides[v.ride];
    let least = Infinity;
    for (const d of [3, 8, 14]) {
      const turn = Math.abs(Math.sin((path.place(v.s + d + 3).heading - path.place(v.s + d - 3).heading) / 2)) * 2; // prettier-ignore
      const radius = 6 / Math.max(turn, 0.02);
      least = Math.min(least, Math.sqrt(1.9 * radius + 2 * 1.2 * Math.max(0, d - 4)));
    }
    return least;
  }
}
