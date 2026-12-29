import { buildSectorMeshes, type MeshData, type MeshDetail } from '../roads/sectorMesh';
import type { AreaKind, SectorTile } from '../world/worldFormat';
import { areaGeometry, buildingGeometry } from './cityMesh';
import type { CityMesh } from './cityMeshData';
import { facadeMeshes } from './facadeMesh';

export const AREA_KINDS: readonly AreaKind[] = ['green', 'bare', 'track', 'water'];

/** All numbers a sector's meshes are made of. No three.js object, so any thread can compute it. */
export interface SectorBuild {
  roads: Record<MeshDetail, Record<string, MeshData | null>> | null;
  buildings: CityMesh | null;
  walls: CityMesh | null;
  fittings: CityMesh | null;
  areas: (CityMesh | null)[];
}

export function buildSector(tile: SectorTile): SectorBuild {
  const s = tile.scenery;
  const roads = tile.roads.length > 0 || tile.junctions.length > 0 || s !== undefined;
  const mesh = (detail: MeshDetail) => ({ ...buildSectorMeshes(tile, detail) });
  const facades = s ? facadeMeshes(s.buildings, tile.groundElevation) : null;
  return {
    roads: roads ? { full: mesh('full'), reduced: mesh('reduced') } : null,
    buildings: s ? buildingGeometry(s.buildings, tile.groundElevation) : null,
    walls: facades?.walls ?? null,
    fittings: facades?.fittings ?? null,
    areas: AREA_KINDS.map((k) => (s ? areaGeometry(s.areas, k, tile.groundElevation) : null)),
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
