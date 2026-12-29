import type { BarrierRange, CrossSection, RoadStructure, RoadSurface } from '../roads/model';
import { parseSectorId, sectorId, type SectorId } from './sectorGrid';

/** Bump when the compiled tile layout changes; the loader rejects other versions. */
export const WORLD_FORMAT_VERSION = 1;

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
  /** True when the piece continues in another sector with an identical frame. */
  startSeam: boolean;
  endSeam: boolean;
}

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
}

export interface SectorTile {
  formatVersion: number;
  id: SectorId;
  groundElevation: number;
  roads: RoadPiece[];
  junctions: JunctionPatch[];
  piers: Pier[];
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
  }
  for (const j of t.junctions) {
    if (!finiteArray(j.outline) || j.outline.length < 9 || j.outline.length % 3 !== 0) {
      fail(`Sector ${expectedId}: junction ${j.nodeId} has an invalid outline`);
    }
  }
  return t;
}
