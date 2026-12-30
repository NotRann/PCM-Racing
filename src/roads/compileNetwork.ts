import {
  SECTOR_SIZE,
  parseSectorId,
  quantize,
  sectorAt,
  sectorId,
  sectorOrigin,
  type SectorId,
} from '../world/sectorGrid';
import { WORLD_FORMAT_VERSION, type SectorTile, type WorldManifest } from '../world/worldFormat';
import { sectionEdges, type RoadData, type RoadNetwork } from './model';
import { rightOf, roadCurve, type CurveSample, type ReferenceCurve } from './referenceCurve';
import { validateNetwork, type NetworkIssue } from './validateNetwork';

export class NetworkValidationError extends Error {
  override name = 'NetworkValidationError';
  constructor(readonly issues: NetworkIssue[]) {
    super(
      `Road network is invalid:\n${issues.map((i) => `  [${i.code}] ${i.subject}: ${i.message}`).join('\n')}`,
    );
  }
}

export interface CompiledWorld {
  manifest: WorldManifest;
  tiles: Map<SectorId, SectorTile>;
}

const FRAME_SPACING = 5;
const PIER_SPACING = 40;
const PIER_MIN_HEIGHT = 3.5;
const PIER_MARGIN = 2;

export interface Frame extends CurveSample {
  s: number;
}

export const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * Splits a source network into sector tiles. Every road is sampled once in world space and then
 * cut, so both sides of a sector boundary receive the same frame.
 */
export function compileNetwork(network: RoadNetwork): CompiledWorld {
  const issues = validateNetwork(network);
  if (issues.length > 0) throw new NetworkValidationError(issues);

  const tiles = new Map<SectorId, SectorTile>();
  const tile = (id: SectorId): SectorTile => {
    let t = tiles.get(id);
    if (!t) {
      t = {
        formatVersion: WORLD_FORMAT_VERSION,
        id,
        groundElevation: network.groundElevation,
        roads: [],
        junctions: [],
        piers: [],
      };
      tiles.set(id, t);
    }
    return t;
  };

  const compiled = network.roads.map((road) => {
    const curve = roadCurve(network, road);
    return { road, curve, frames: sampleFrames(curve) };
  });

  for (const { road, curve, frames } of compiled) {
    const cuts = [0, ...sectorCrossings(curve), curve.length];
    for (let i = 1; i < cuts.length; i++) {
      const middle = curve.sample((cuts[i - 1] + cuts[i]) / 2).position;
      const id = sectorId(sectorAt(middle.x, middle.z));
      const origin = sectorOrigin(parseSectorId(id));
      const own = frames.filter((f) => f.s >= cuts[i - 1] && f.s <= cuts[i]);
      tile(id).roads.push({
        roadId: road.id,
        structure: road.structure,
        surface: road.surface,
        section: road.section,
        barriers: road.barriers,
        frames: own.flatMap(({ s, position: p, tangent: t }) => [
          round6(s),
          p.x - origin.x,
          p.y,
          p.z - origin.z,
          t.x,
          t.y,
          t.z,
        ]),
        startSeam: i > 1,
        endSeam: i < cuts.length - 1,
      });
    }
  }

  for (const { road, curve } of compiled) {
    if (road.structure !== 'elevated' && road.structure !== 'bridge') continue;
    for (let s = PIER_SPACING / 2; s < curve.length; s += PIER_SPACING) {
      const { position, tangent } = curve.sample(s);
      const right = rightOf(tangent);
      const x = position.x + right.x * road.section.centerOffset;
      const z = position.z + right.z * road.section.centerOffset;
      if (position.y - network.groundElevation < PIER_MIN_HEIGHT) continue;
      if (blocksRoadBelow(x, position.y, z, road, compiled)) continue;
      const coord = sectorAt(x, z);
      const origin = sectorOrigin(coord);
      tile(sectorId(coord)).piers.push({
        x: quantize(x - origin.x),
        z: quantize(z - origin.z),
        bottom: network.groundElevation,
        top: quantize(position.y),
        heading: round6(Math.atan2(tangent.x, -tangent.z)),
      });
    }
  }

  for (const node of network.nodes) {
    if (node.kind !== 'junction') continue;
    const corners = compiled.flatMap(({ road, curve }) => [
      ...(road.from === node.id ? mouthCorners(road, curve.sample(0)) : []),
      ...(road.to === node.id ? mouthCorners(road, curve.sample(curve.length)) : []),
    ]);
    const coord = sectorAt(
      network.origin.east + node.position[0],
      -(network.origin.north + node.position[1]),
    );
    const origin = sectorOrigin(coord);
    tile(sectorId(coord)).junctions.push({
      nodeId: node.id,
      surface: 'asphalt',
      outline: convexHull(corners).flatMap((p) => [
        quantize(p.x - origin.x),
        quantize(p.y),
        quantize(p.z - origin.z),
      ]),
    });
  }

  // Terrain is needed beside a road even where no road centreline enters the neighbouring sector.
  for (const id of [...tiles.keys()]) {
    const { ix, iz } = parseSectorId(id);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) tile(sectorId({ ix: ix + dx, iz: iz + dz }));
    }
  }

  const spawns = network.spawns.map((s) => ({
    ...s,
    position: [
      network.origin.east + s.position[0],
      s.position[2],
      -(network.origin.north + s.position[1]),
    ] as [number, number, number],
  }));
  const sorted = [...tiles.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  return {
    tiles: new Map(sorted.map((t) => [t.id, t])),
    manifest: {
      formatVersion: WORLD_FORMAT_VERSION,
      worldId: network.id,
      title: network.title,
      geographicStatus: network.geographicStatus,
      notice: network.notice,
      attribution: network.attribution,
      sectorSize: SECTOR_SIZE,
      sectors: sorted.map((t) => ({ id: t.id, bytes: JSON.stringify(t).length })),
      spawns,
    },
  };
}

/** Frames every few metres, at both ends, at sector boundaries and at `extra` stations. */
export function sampleFrames(
  curve: ReferenceCurve,
  extra: readonly number[] = [],
  spacing = FRAME_SPACING,
): Frame[] {
  const crossings = [...sectorCrossings(curve)];
  for (const s of extra) if (!crossings.some((c) => Math.abs(c - s) < 0.05)) crossings.push(s);
  const steps = Math.max(1, Math.round(curve.length / spacing));
  const regular = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * curve.length).filter(
    (s) => !crossings.some((c) => Math.abs(c - s) < 0.05),
  );
  if (regular[0] !== 0) regular.unshift(0);
  if (regular[regular.length - 1] !== curve.length) regular.push(curve.length);
  return [...regular, ...crossings]
    .sort((a, b) => a - b)
    .map((s) => {
      const { position: p, tangent: t } = curve.sample(s);
      return {
        s,
        position: { x: quantize(p.x), y: quantize(p.y), z: quantize(p.z) },
        tangent: { x: round6(t.x), y: round6(t.y), z: round6(t.z) },
      };
    });
}

/** Stations where the reference line changes sector, located by bisection. */
export function sectorCrossings(curve: ReferenceCurve): number[] {
  const idAt = (s: number) => {
    const { x, z } = curve.sample(s).position;
    return sectorId(sectorAt(x, z));
  };
  const result: number[] = [];
  const steps = Math.max(1, Math.ceil(curve.length));
  let s0 = 0;
  let id0 = idAt(0);
  for (let i = 1; i <= steps; i++) {
    const s1 = (i / steps) * curve.length;
    const id1 = idAt(s1);
    // Two changes can fall in one step when a road clips a sector corner.
    while (id0 !== id1) {
      let lo = s0;
      let hi = s1;
      while (hi - lo > 1e-7) {
        const mid = (lo + hi) / 2;
        if (idAt(mid) === id0) lo = mid;
        else hi = mid;
      }
      if (hi > 1e-3 && hi < curve.length - 1e-3) result.push(hi);
      s0 = hi;
      id0 = idAt(hi);
    }
    s0 = s1;
  }
  return result;
}

function blocksRoadBelow(
  x: number,
  deckY: number,
  z: number,
  self: RoadData,
  all: { road: RoadData; frames: Frame[] }[],
): boolean {
  return all.some(({ road, frames }) => {
    if (road === self) return false;
    const { left, right } = sectionEdges(road.section);
    const reach = Math.max(Math.abs(left), Math.abs(right)) + PIER_MARGIN;
    return frames.some(
      ({ position: p }) =>
        p.y < deckY - PIER_MIN_HEIGHT && Math.hypot(p.x - x, p.z - z) < reach + FRAME_SPACING / 2,
    );
  });
}

function mouthCorners(road: RoadData, { position: p, tangent }: CurveSample) {
  const r = rightOf(tangent);
  const { left, right } = sectionEdges(road.section);
  return [left, right].map((o) => ({ x: p.x + r.x * o, y: p.y, z: p.z + r.z * o }));
}

/** Convex hull (monotone chain) on the ground plane, counter-clockwise seen from above. */
export function convexHull<T extends { x: number; z: number }>(points: T[]): T[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || b.z - a.z);
  const turn = (o: T, a: T, b: T) => (a.x - o.x) * (o.z - b.z) - (o.z - a.z) * (b.x - o.x);
  const chain = (input: T[]) => {
    const out: T[] = [];
    for (const p of input) {
      while (out.length >= 2 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...chain(sorted), ...chain([...sorted].reverse())];
}
