/** Side of a square streaming sector in metres. Integer power of two: see `quantize`. */
export const SECTOR_SIZE = 512;

export interface SectorCoord {
  ix: number;
  iz: number;
}

export type SectorId = string;

export const sectorId = ({ ix, iz }: SectorCoord): SectorId => `${ix}_${iz}`;

export function parseSectorId(id: SectorId): SectorCoord {
  const match = /^(-?\d+)_(-?\d+)$/.exec(id);
  if (!match) throw new Error(`Invalid sector id "${id}"`);
  return { ix: Number(match[1]), iz: Number(match[2]) };
}

/** Each sector owns the half-open square [min, min + size), so every point has one owner. */
export const sectorAt = (x: number, z: number): SectorCoord => ({
  ix: Math.floor(x / SECTOR_SIZE),
  iz: Math.floor(z / SECTOR_SIZE),
});

/** World position of the sector's minimum corner; tile data is stored relative to it. */
export const sectorOrigin = ({ ix, iz }: SectorCoord): { x: number; z: number } => ({
  x: ix * SECTOR_SIZE,
  z: iz * SECTOR_SIZE,
});

/** Distance in metres from a point to the nearest edge of a sector (0 when inside). */
export function distanceToSector(x: number, z: number, coord: SectorCoord): number {
  const o = sectorOrigin(coord);
  const dx = Math.max(o.x - x, 0, x - (o.x + SECTOR_SIZE));
  const dz = Math.max(o.z - z, 0, z - (o.z + SECTOR_SIZE));
  return Math.hypot(dx, dz);
}

const QUANTUM = 1024;

/**
 * Rounds to 1/1024 m (about 1 mm). Combined with integer sector origins, a point shared by two
 * sectors is exactly representable in both sectors' 32-bit local space, so seams cannot crack.
 */
export const quantize = (v: number): number => Math.round(v * QUANTUM) / QUANTUM;
