import { buildSectorMeshes, type MeshDetail } from '../roads/sectorMesh';
import type { AreaKind, SectorTile } from '../world/worldFormat';
import { areaGeometry, buildingMeshes } from './cityMesh';
import { facadeMeshes } from './facadeMesh';
import { pack, type PackedMesh } from './packedMesh';

export const AREA_KINDS: readonly AreaKind[] = ['green', 'bare', 'track', 'water'];

/** All numbers a sector's meshes are made of. No three.js object, so any thread can compute it. */
export interface SectorBuild {
  roads: Record<MeshDetail, Record<string, PackedMesh | null>> | null;
  buildings: PackedMesh | null;
  /** Ledges, fins and equipment of ordinary buildings. */
  relief: PackedMesh | null;
  walls: PackedMesh | null;
  fittings: PackedMesh | null;
  areas: (PackedMesh | null)[];
}

export function buildSector(tile: SectorTile): SectorBuild {
  const s = tile.scenery;
  const roads = tile.roads.length > 0 || tile.junctions.length > 0 || s !== undefined;
  const short = (m: Parameters<typeof pack>[0] | null | undefined) => (m ? pack(m) : null);
  const mesh = (detail: MeshDetail) =>
    Object.fromEntries(
      Object.entries(buildSectorMeshes(tile, detail)).map(([k, m]) => [k, short(m)]),
    );
  const facades = s ? facadeMeshes(s.buildings, tile.groundElevation) : null;
  const city = s ? buildingMeshes(s.buildings, tile.groundElevation) : null;
  return {
    roads: roads ? { full: mesh('full'), reduced: mesh('reduced') } : null,
    buildings: short(city?.bodies),
    relief: short(city?.relief),
    walls: short(facades?.walls),
    fittings: short(facades?.fittings),
    areas: AREA_KINDS.map((k) => short(s && areaGeometry(s.areas, k, tile.groundElevation))),
  };
}

/** Memory that can be handed from thread to thread without a copy. */
export function buffersOf(build: SectorBuild): ArrayBuffer[] {
  const found = new Set<ArrayBuffer>();
  const visit = (v: unknown): void => {
    if (ArrayBuffer.isView(v)) found.add(v.buffer as ArrayBuffer);
    else if (v && typeof v === 'object') Object.values(v).forEach(visit);
  };
  visit(build);
  return [...found];
}
