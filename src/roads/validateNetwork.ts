import { wrapAngle } from '../core/math';
import type { RoadClass, RoadNetwork } from './model';
import { roadCurve, type CurveSample } from './referenceCurve';

export interface NetworkIssue {
  code:
    | 'duplicate-id'
    | 'unknown-node'
    | 'bad-geometry'
    | 'bad-lane'
    | 'wrong-side'
    | 'endpoint-off-node'
    | 'join-mismatch'
    | 'too-steep'
    | 'bad-lane-link'
    | 'undeclared-crossing'
    | 'false-verification';
  subject: string;
  message: string;
}

/** Sanity limits that catch bad data. They are not Thai design standards. */
const MAX_GRADE: Record<RoadClass, number> = {
  expressway: 0.07,
  ramp: 0.1,
  arterial: 0.1,
  collector: 0.14,
  local: 0.2,
};
const MIN_CLEARANCE = 4.5;
const JOIN_DISTANCE = 0.01;
const JOIN_ANGLE = (0.5 * Math.PI) / 180;
const CROSSING_STEP = 5;

interface Prepared {
  id: string;
  from: string;
  to: string;
  start: CurveSample;
  end: CurveSample;
  polyline: CurveSample['position'][];
}

/** Checks source data before compilation. An empty result means the network can be compiled. */
export function validateNetwork(network: RoadNetwork): NetworkIssue[] {
  const issues: NetworkIssue[] = [];
  const add = (code: NetworkIssue['code'], subject: string, message: string) =>
    issues.push({ code, subject, message });

  const nodes = new Map(network.nodes.map((n) => [n.id, n]));
  const roads = new Map(network.roads.map((r) => [r.id, r]));
  if (nodes.size !== network.nodes.length) add('duplicate-id', network.id, 'Duplicate node id');
  if (roads.size !== network.roads.length) add('duplicate-id', network.id, 'Duplicate road id');

  const prepared: Prepared[] = [];
  for (const road of network.roads) {
    if (network.geographicStatus === 'verified' && !road.provenance.verified) {
      add('false-verification', road.id, 'Network claims "verified" but this road is not');
    }
    const { lanes } = road.section;
    if (lanes.length === 0 || lanes.some((l) => !(l.width > 0 && l.width < 20))) {
      add('bad-lane', road.id, 'Lanes need widths between 0 and 20 m');
    }
    const traffic = lanes.filter((l) => l.type !== 'shoulder' && l.type !== 'sidewalk');
    const firstBackward = traffic.findIndex((l) => l.direction === 'backward');
    if (firstBackward >= 0 && traffic.slice(firstBackward).some((l) => l.direction === 'forward')) {
      add(
        'wrong-side',
        road.id,
        'Forward lanes must be left of backward lanes (left-hand traffic)',
      );
    }

    let curve;
    try {
      curve = roadCurve(network, road);
      if (!Number.isFinite(curve.length)) throw new RangeError('Non-finite coordinates');
    } catch (error) {
      add('bad-geometry', road.id, (error as Error).message);
      continue;
    }
    const polyline: Prepared['polyline'] = [];
    let steepest = 0;
    const steps = Math.max(1, Math.ceil(curve.length / CROSSING_STEP));
    for (let i = 0; i <= steps; i++) {
      const { position, tangent } = curve.sample((i / steps) * curve.length);
      polyline.push(position);
      steepest = Math.max(steepest, Math.abs(tangent.y) / Math.hypot(tangent.x, tangent.z));
    }
    if (steepest > MAX_GRADE[road.roadClass]) {
      add('too-steep', road.id, `Grade ${(steepest * 100).toFixed(1)}% exceeds the class limit`);
    }
    const start = curve.sample(0);
    const end = curve.sample(curve.length);
    for (const [nodeId, { position: p }] of [
      [road.from, start],
      [road.to, end],
    ] as const) {
      const node = nodes.get(nodeId);
      if (!node) {
        add('unknown-node', road.id, `Node "${nodeId}" does not exist`);
        continue;
      }
      const [e, n, u] = node.position;
      const gap = Math.hypot(
        p.x - network.origin.east - e,
        -p.z - network.origin.north - n,
        p.y - u,
      );
      if (gap > Math.max(node.radius, JOIN_DISTANCE)) {
        add('endpoint-off-node', road.id, `Ends ${gap.toFixed(2)} m from node "${nodeId}"`);
      }
    }
    prepared.push({ id: road.id, from: road.from, to: road.to, start, end, polyline });
  }

  for (const node of network.nodes) {
    if (node.kind !== 'join') continue;
    const incoming = prepared.filter((r) => r.to === node.id);
    const outgoing = prepared.filter((r) => r.from === node.id);
    if (incoming.length !== 1 || outgoing.length !== 1) {
      add('join-mismatch', node.id, 'A join needs exactly one road in and one road out');
      continue;
    }
    const a = incoming[0].end;
    const b = outgoing[0].start;
    const gap = Math.hypot(
      a.position.x - b.position.x,
      a.position.y - b.position.y,
      a.position.z - b.position.z,
    );
    const turn = Math.abs(
      wrapAngle(Math.atan2(a.tangent.x, -a.tangent.z) - Math.atan2(b.tangent.x, -b.tangent.z)),
    );
    if (gap > JOIN_DISTANCE || turn > JOIN_ANGLE) {
      add(
        'join-mismatch',
        node.id,
        `Gap ${gap.toFixed(3)} m, heading change ${((turn * 180) / Math.PI).toFixed(2)} degrees`,
      );
    }
  }

  for (const link of network.laneLinks) {
    const from = roads.get(link.fromRoad);
    const to = roads.get(link.toRoad);
    const a = from?.section.lanes[link.fromLane];
    const b = to?.section.lanes[link.toLane];
    const label = `${link.fromRoad}:${link.fromLane} -> ${link.toRoad}:${link.toLane}`;
    if (!from || !to || !a || !b) {
      add('bad-lane-link', link.node, `${label} refers to a missing road or lane`);
      continue;
    }
    const arrivesAt = a.direction === 'forward' ? from.to : from.from;
    const departsFrom = b.direction === 'forward' ? to.from : to.to;
    if (arrivesAt !== link.node || departsFrom !== link.node) {
      add('bad-lane-link', link.node, `${label} does not pass through this node`);
    }
  }

  findUndeclaredCrossings(prepared).forEach(({ a, b, clearance }) =>
    add(
      'undeclared-crossing',
      `${a} x ${b}`,
      `Cross with ${clearance.toFixed(2)} m clearance and no shared node`,
    ),
  );
  return issues;
}

/** Roads may only cross without a shared node when one passes safely above the other. */
function findUndeclaredCrossings(roads: Prepared[]): { a: string; b: string; clearance: number }[] {
  const found: { a: string; b: string; clearance: number }[] = [];
  const bounds = roads.map((r) => ({
    minX: Math.min(...r.polyline.map((p) => p.x)),
    maxX: Math.max(...r.polyline.map((p) => p.x)),
    minZ: Math.min(...r.polyline.map((p) => p.z)),
    maxZ: Math.max(...r.polyline.map((p) => p.z)),
  }));
  for (let i = 0; i < roads.length; i++) {
    for (let j = i + 1; j < roads.length; j++) {
      const a = roads[i];
      const b = roads[j];
      if ([b.from, b.to].some((n) => n === a.from || n === a.to)) continue;
      const p = bounds[i];
      const q = bounds[j];
      if (p.maxX < q.minX || q.maxX < p.minX || p.maxZ < q.minZ || q.maxZ < p.minZ) continue;
      const clearance = lowestCrossing(a.polyline, b.polyline);
      if (clearance !== null && clearance < MIN_CLEARANCE) {
        found.push({ a: a.id, b: b.id, clearance });
      }
    }
  }
  return found;
}

function lowestCrossing(a: Prepared['polyline'], b: Prepared['polyline']): number | null {
  let lowest: number | null = null;
  for (let i = 1; i < a.length; i++) {
    for (let j = 1; j < b.length; j++) {
      const rx = a[i].x - a[i - 1].x;
      const rz = a[i].z - a[i - 1].z;
      const sx = b[j].x - b[j - 1].x;
      const sz = b[j].z - b[j - 1].z;
      const d = rx * sz - rz * sx;
      if (Math.abs(d) < 1e-12) continue;
      const qx = b[j - 1].x - a[i - 1].x;
      const qz = b[j - 1].z - a[i - 1].z;
      const t = (qx * sz - qz * sx) / d;
      const u = (qx * rz - qz * rx) / d;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const ya = a[i - 1].y + t * (a[i].y - a[i - 1].y);
      const yb = b[j - 1].y + u * (b[j].y - b[j - 1].y);
      const gap = Math.abs(ya - yb);
      if (lowest === null || gap < lowest) lowest = gap;
    }
  }
  return lowest;
}
