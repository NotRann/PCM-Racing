import type { GeographicStatus, SpawnPoint } from '../world/worldFormat';

/**
 * Source representation of a road network. This is authored or imported data; the engine never
 * reads it at runtime. `compileNetwork` turns it into sector tiles.
 *
 * Thailand drives on the left. Lanes are listed left to right facing increasing station, so a
 * two-way road has its forward lanes first.
 */
export type LaneType = 'driving' | 'motorcycle' | 'bus' | 'shoulder' | 'sidewalk' | 'median';

export interface Lane {
  type: LaneType;
  width: number;
  direction: 'forward' | 'backward';
}

export interface CrossSection {
  lanes: Lane[];
  /** Lateral position of the section's middle relative to the reference line (+ is right). */
  centerOffset: number;
}

export type RoadClass = 'expressway' | 'ramp' | 'arterial' | 'collector' | 'local';
export type RoadStructure = 'ground' | 'embankment' | 'elevated' | 'bridge' | 'tunnel';
export type RoadSurface = 'asphalt' | 'concrete';

export interface BarrierRange {
  side: 'left' | 'right';
  fromS: number;
  /** Omitted means "to the end of the road". */
  toS?: number;
  /** Movable barriers of a closure, or the fixed parapet when absent. */
  style?: 'works';
}

/** Where a road's shape came from, and whether somebody has checked it. */
export interface Provenance {
  source: 'synthetic' | 'openstreetmap' | 'survey' | 'aerial' | 'other';
  reference: string;
  verified: boolean;
}

/** East, north, up in metres, relative to the network origin. */
export type NetworkPoint = [east: number, north: number, up: number];

export interface RoadData {
  id: string;
  roadClass: RoadClass;
  from: string;
  to: string;
  points: NetworkPoint[];
  /** End directions. Set them where roads join so the heading is continuous. */
  startTangent?: NetworkPoint;
  endTangent?: NetworkPoint;
  /** Constant along the road; a change of lanes or structure starts a new road at a join. */
  section: CrossSection;
  structure: RoadStructure;
  surface: RoadSurface;
  barriers: BarrierRange[];
  speedLimitKph: number;
  provenance: Provenance;
}

export interface RoadNode {
  id: string;
  /**
   * join: two road ends meet with matching position and heading.
   * split: a carriageway divides or merges.
   * junction: an at-grade intersection; road ends stop at its edge.
   * terminus: end of the modelled network.
   */
  kind: 'join' | 'split' | 'junction' | 'terminus';
  position: NetworkPoint;
  /** Road ends must lie within this distance of the position. */
  radius: number;
}

/** Legal lane-to-lane movement through a node. The future traffic system will route on these. */
export interface LaneLink {
  node: string;
  fromRoad: string;
  fromLane: number;
  toRoad: string;
  toLane: number;
}

export interface RoadNetwork {
  id: string;
  title: string;
  geographicStatus: GeographicStatus;
  notice: string;
  attribution: string[];
  /** Projected position of the network origin (see WorldProjection). */
  origin: { east: number; north: number };
  groundElevation: number;
  nodes: RoadNode[];
  roads: RoadData[];
  laneLinks: LaneLink[];
  spawns: SpawnPoint[];
}

export const sectionWidth = (s: CrossSection): number =>
  s.lanes.reduce((sum, lane) => sum + lane.width, 0);

/** Lateral positions of the left and right pavement edges. */
export function sectionEdges(s: CrossSection): { left: number; right: number } {
  const half = sectionWidth(s) / 2;
  return { left: s.centerOffset - half, right: s.centerOffset + half };
}

export function laneCenterOffset(s: CrossSection, laneIndex: number): number {
  if (!s.lanes[laneIndex]) throw new RangeError(`No lane ${laneIndex}`);
  let left = sectionEdges(s).left;
  for (let i = 0; i < laneIndex; i++) left += s.lanes[i].width;
  return left + s.lanes[laneIndex].width / 2;
}

export type MarkingStyle = 'solid-white' | 'dashed-white' | 'solid-yellow';

const carriesVehicles = (l: Lane) =>
  l.type === 'driving' || l.type === 'bus' || l.type === 'motorcycle';

/** Longitudinal lines implied by neighbouring lanes. */
export function laneMarkings(s: CrossSection): { offset: number; style: MarkingStyle }[] {
  const result: { offset: number; style: MarkingStyle }[] = [];
  let offset = sectionEdges(s).left;
  for (let i = 0; i < s.lanes.length - 1; i++) {
    const a = s.lanes[i];
    const b = s.lanes[i + 1];
    offset += a.width;
    if (carriesVehicles(a) && carriesVehicles(b)) {
      result.push({ offset, style: a.direction === b.direction ? 'dashed-white' : 'solid-yellow' });
    } else if (carriesVehicles(a) !== carriesVehicles(b)) {
      result.push({ offset, style: 'solid-white' });
    }
  }
  return result;
}
