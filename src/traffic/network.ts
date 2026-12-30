import { assumption } from '../world/data/assumptions/assumption-registry';

/** Lanes that traffic may use. Compiled with the world from confirmed connections only. */
export interface TrafficLane {
  id: string;
  roadId: string;
  /** 1 is the rightmost lane. */
  index: number;
  /** Metres per second. */
  speed: number;
  /** x, y, z triples every few metres, world coordinates. */
  points: number[];
  /** Station of every point on the road, so that neighbouring lanes can be matched. */
  stations: number[];
  next: string[];
  /** True when the lane stops at a closed end or taper and vehicles have to leave it. */
  ends: boolean;
  /** True when the lane stops at the edge of the area, where real traffic would drive on. */
  leavesArea: boolean;
  /** Places where every vehicle slows down: [station, metres per second]. */
  slow: [number, number][];
  /** Light at the end of the lane. */
  signal?: LightPlan;
  /** Lanes across a junction: those whose vehicles go first. */
  yields?: string[];
  /** Direction indicator: -1 left, 1 right. */
  turn?: -1 | 1;
  /** How much traffic there is compared with an expressway lane; 1 when absent. */
  busy?: number;
  /** City streets have motorcycles; small ones have no heavy vehicles. */
  street?: 'main' | 'small';
}

/** Number of phases, the phase of this approach, and the seconds the plan is ahead. */
export type LightPlan = [phases: number, phase: number, ahead: number];
export type LightColour = 'green' | 'amber' | 'red';
/** Seconds for each phase: green, amber, and all red (ASM-047). */
const GREEN = assumption('ASM-047').value;
export const PHASE = { green: GREEN, amber: 3, clear: 2, total: GREEN + 5 };

export function lightAt([phases, phase, ahead]: LightPlan, clock: number): LightColour {
  const cycle = phases * PHASE.total;
  const t = (((clock + ahead) % cycle) + cycle) % cycle - phase * PHASE.total; // prettier-ignore
  if (t < 0 || t >= PHASE.green + PHASE.amber) return 'red';
  return t < PHASE.green ? 'green' : 'amber';
}

export interface TrafficNetwork {
  worldId: string;
  lanes: TrafficLane[];
}

export const POINT_STRIDE = 3;

/** Problems that would make vehicles jump, or leave the confirmed connections. */
export function validateTrafficNetwork(
  net: Pick<TrafficNetwork, 'lanes'>,
  /** Pairs of roads, `from>to`, or a rule for them. */
  allowed: ReadonlySet<string> | ((from: string, to: string) => boolean),
): string[] {
  const out: string[] = [];
  const may = typeof allowed === 'function' ? allowed : (a: string, b: string) => allowed.has(`${a}>${b}`); // prettier-ignore
  const byId = new Map(net.lanes.map((l) => [l.id, l]));
  for (const l of net.lanes) {
    if (l.points.length !== l.stations.length * POINT_STRIDE) out.push(`${l.id}: bad points`);
    if (l.stations.length < 2) out.push(`${l.id}: too short`);
    for (const id of l.next) {
      const n = byId.get(id);
      if (!n) {
        out.push(`${l.id}: unknown next lane ${id}`);
        continue;
      }
      const e = l.points.slice(-3);
      const gap = Math.hypot(e[0] - n.points[0], e[1] - n.points[1], e[2] - n.points[2]);
      if (gap > 3) out.push(`${l.id}: ${gap.toFixed(1)} m gap to ${id}`);
      if (n.roadId !== l.roadId && !may(l.roadId, n.roadId)) {
        out.push(`${l.id}: turn to ${n.roadId} is not confirmed`);
      }
    }
    if (l.next.length === 0 && !l.ends) out.push(`${l.id}: has no next lane and is not an end`);
  }
  return out;
}
