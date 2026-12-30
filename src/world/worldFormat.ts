import type { LifeData } from '../life/lifeData';
import type { TimedCourse } from '../gameplay/timedRun';
import type { BarrierRange, CrossSection, RoadStructure, RoadSurface } from '../roads/model';
import type { TrafficLane } from '../traffic/network';
import { parseSectorId, sectorId, type SectorId } from './sectorGrid';

/** Bump when the compiled tile layout changes; the loader rejects other versions. */
export const WORLD_FORMAT_VERSION = 2;

/**
 * What may be claimed about a world's geography. The UI shows this value, so a world cannot be
 * presented as real unless its data says so.
 */
export type GeographicStatus = 'synthetic' | 'unverified' | 'verified';

export interface SpawnPoint {
  name: string;
  position: [number, number, number];
  /** Radians clockwise from north. */
  heading: number;
}

export interface WorldManifest {
  formatVersion: number;
  worldId: string;
  title: string;
  geographicStatus: GeographicStatus;
  notice: string;
  attribution: string[];
  sectorSize: number;
  sectors: { id: SectorId; bytes: number }[];
  spawns: SpawnPoint[];
  /** Files beside the manifest, where the world has them. */
  evidence?: string;
  traffic?: string;
  /** People and vehicles that belong to the scenery. */
  life?: string;
  /** Blocks on the horizon. */
  backdrop?: string;
  /** The road network for the map and for finding a way; loaded when it is needed. */
  map?: string;
  /** Lines of text on the sign boards; a gantry names its board by number. */
  signs?: string[][];
  /** Drives against the clock that the region offers. */
  courses?: TimedCourse[];
}

/** Numbers per frame: station, position (3), unit tangent (3). */
export const FRAME_STRIDE = 7;

/** Part of a road inside one sector. Positions are relative to the sector's minimum corner. */
export interface RoadPiece {
  roadId: string;
  structure: RoadStructure;
  surface: RoadSurface;
  section: CrossSection;
  barriers: BarrierRange[];
  /** [s, x, y, z, tx, ty, tz] repeated. `s` is measured along the whole road. */
  frames: number[];
  /** Left and right paved edge at every frame, where the width changes; replaces `section`. */
  edges?: number[];
  /** Painted lines as [station, lateral offset] pairs. Replaces the lines derived from `section`. */
  lines?: { style: LineStyle; points: number[] }[];
  /** Depth of deck and beams, and what the road is for. Absent in simple test worlds. */
  deck?: number;
  use?: RoadUse;
  /** Lamp rhythm along the road in metres; 0 or absent means unlit. */
  lampSpacing?: number;
  /** True when the piece continues in another sector with an identical frame. */
  startSeam: boolean;
  endSeam: boolean;
}

/** Short form of the evidence for a road of the wider network. */
export interface RoadNote {
  name: string;
  kind: string;
  /** Mapped ways the road was built from. */
  ways: number[];
  lanes: number;
  /** False where the map gives no number of lanes. */
  lanesTagged: boolean;
  /** Metres that the line was moved to fit its neighbours. */
  moved: number;
}

export type RoadUse = 'drivable' | 'closed' | 'scenery';
export type LineStyle =
  'solid-white' | 'solid-yellow' | 'dashed-white' | 'dashed-yellow' | 'wide-white';

export interface JunctionPatch {
  nodeId: string;
  surface: RoadSurface;
  /** Convex outline as x, y, z triples, counter-clockwise seen from above. */
  outline: number[];
}

export interface Pier {
  x: number;
  z: number;
  bottom: number;
  top: number;
  heading: number;
  width?: number;
  /** Beam on top, from left to right of the column, metres. */
  cap?: [left: number, right: number];
}

export type WallKind = 'closure' | 'works' | 'island' | 'fence';

/** A barrier that belongs to no road edge: closed ends, plaza islands. Can be hit. */
export interface Wall {
  kind: WallKind;
  /** x, y, z triples along the foot. */
  path: number[];
  height: number;
  thickness: number;
}

export interface Building {
  id: string;
  /** x, z pairs, counter-clockwise seen from above, not closed. */
  ring: number[];
  height: number;
  style: BuildingStyle;
  /** 0-1, for variety that is the same at every start. */
  seed: number;
  /** False when the height is a placeholder. */
  known: boolean;
  /** Close to a finished section, so its walls get openings and fittings of their own. */
  detail?: boolean;
  /** Close enough to a road one can drive on for ledges and equipment to be seen. */
  near?: boolean;
  /** Stands on no map: put there to fill an empty plot. */
  invented?: boolean;
}
export type BuildingStyle = 'shophouse' | 'apartment' | 'office' | 'glass' | 'industrial' | 'house';

export type AreaKind = 'green' | 'water' | 'bare' | 'track';
export interface Area {
  kind: AreaKind;
  /** x, z pairs. */
  ring: number[];
}

export type PropKind =
  | 'tree'
  | 'palm'
  | 'bush'
  | 'grass'
  | 'debris'
  | 'lamp'
  | 'pole'
  | 'gantry'
  | 'billboard'
  | 'booth'
  | 'cone'
  | 'cushion'
  | 'tank'
  | 'sign'
  | 'car'
  | 'motorcycle'
  | 'stall'
  | 'shrine'
  | 'planter'
  | 'signal'
  | 'signal-arm'
  | 'bin'
  | 'footbridge';
/** Numbers per prop: x, y, z, heading, size, variant. */
export const PROP_STRIDE = 6;

/** Raised footways and yard walls along streets that are scenery. Nothing can hit them. */
export interface Strip {
  kind: 'footway' | 'yard-wall';
  /** x, y, z triples along the middle. */
  path: number[];
  width: number;
  height: number;
}

export interface Scenery {
  buildings: Building[];
  areas: Area[];
  walls: Wall[];
  strips?: Strip[];
  /** Flat arrays, PROP_STRIDE numbers each. */
  props: Partial<Record<PropKind, number[]>>;
  /** Overhead cables: x, y, z of both ends and the sag. */
  cables: number[];
  /** Roofs over the toll plaza: centre, heading, half width, half length, underside. */
  canopies: { x: number; y: number; z: number; heading: number; width: number; length: number }[];
}

export interface SectorTile {
  formatVersion: number;
  id: SectorId;
  groundElevation: number;
  roads: RoadPiece[];
  junctions: JunctionPatch[];
  piers: Pier[];
  scenery?: Scenery;
  /** Paint that crosses the lanes: four corners as x, y, z each, counter-clockwise from above. */
  marks?: number[];
  /** Lanes for traffic that begin in this sector, in world coordinates. */
  lanes?: TrafficLane[];
  /** What is known about the roads of this sector, by road. */
  about?: Record<string, RoadNote>;
  /** People of this sector, in world coordinates. */
  life?: Pick<LifeData, 'walks' | 'spots'>;
}

export class WorldFormatError extends Error {
  override name = 'WorldFormatError';
}

const fail = (what: string): never => {
  throw new WorldFormatError(what);
};

const finiteArray = (v: unknown): v is number[] => Array.isArray(v) && v.every(Number.isFinite);

export function parseManifest(json: unknown): WorldManifest {
  const m = json as WorldManifest | null;
  if (!m || typeof m !== 'object') return fail('Manifest is not an object');
  if (m.formatVersion !== WORLD_FORMAT_VERSION) {
    fail(`Unsupported world format ${m.formatVersion}; expected ${WORLD_FORMAT_VERSION}`);
  }
  if (!['synthetic', 'unverified', 'verified'].includes(m.geographicStatus)) {
    fail('Manifest must declare geographicStatus');
  }
  if (!Array.isArray(m.sectors) || !Array.isArray(m.spawns) || m.spawns.length === 0) {
    fail('Manifest needs sectors and at least one spawn');
  }
  m.sectors.forEach((s) => parseSectorId(s.id));
  return m;
}

export function parseSectorTile(json: unknown, expectedId: SectorId): SectorTile {
  const t = json as SectorTile | null;
  if (!t || typeof t !== 'object') return fail(`Sector ${expectedId}: not an object`);
  if (t.formatVersion !== WORLD_FORMAT_VERSION) fail(`Sector ${expectedId}: unsupported format`);
  if (t.id !== expectedId || sectorId(parseSectorId(t.id)) !== expectedId) {
    fail(`Sector ${expectedId}: file contains sector ${t.id}`);
  }
  if (!Number.isFinite(t.groundElevation)) fail(`Sector ${expectedId}: bad ground elevation`);
  if (!Array.isArray(t.roads) || !Array.isArray(t.junctions) || !Array.isArray(t.piers)) {
    fail(`Sector ${expectedId}: missing collections`);
  }
  for (const r of t.roads) {
    const ok =
      finiteArray(r.frames) &&
      r.frames.length >= 2 * FRAME_STRIDE &&
      r.frames.length % FRAME_STRIDE === 0;
    if (!ok) fail(`Sector ${expectedId}: road ${r.roadId} has invalid frames`);
    if (r.edges && r.edges.length !== (r.frames.length / FRAME_STRIDE) * 2) {
      fail(`Sector ${expectedId}: road ${r.roadId} has invalid edges`);
    }
  }
  for (const j of t.junctions) {
    if (!finiteArray(j.outline) || j.outline.length < 9 || j.outline.length % 3 !== 0) {
      fail(`Sector ${expectedId}: junction ${j.nodeId} has an invalid outline`);
    }
  }
  return t;
}
