import { parseSectorId, sectorOrigin, type SectorId } from './sectorGrid';
import { FRAME_STRIDE, type SectorTile, type WorldManifest } from './worldFormat';

/** Checks compiled tiles: manifest agreement and exact road continuity at every sector seam. */
export function validateWorld(manifest: WorldManifest, tiles: Map<SectorId, SectorTile>): string[] {
  const problems: string[] = [];
  const listed = new Set(manifest.sectors.map((s) => s.id));
  for (const id of listed) if (!tiles.has(id)) problems.push(`Sector ${id} is listed but missing`);
  for (const id of tiles.keys()) if (!listed.has(id)) problems.push(`Sector ${id} is not listed`);

  const starts = new Map<string, string>();
  const ends = new Map<string, string>();
  for (const [id, tile] of tiles) {
    const origin = sectorOrigin(parseSectorId(id));
    for (const { roadId, frames, startSeam, endSeam } of tile.roads) {
      const key = (offset: number) => {
        const [s, x, y, z, tx, ty, tz] = frames.slice(offset, offset + FRAME_STRIDE);
        return { s: `${roadId}@${s}`, frame: [x + origin.x, y, z + origin.z, tx, ty, tz].join() };
      };
      for (let i = FRAME_STRIDE; i < frames.length; i += FRAME_STRIDE) {
        if (!(frames[i] > frames[i - FRAME_STRIDE])) {
          problems.push(`${roadId} in ${id}: stations do not increase`);
          break;
        }
      }
      if (startSeam) {
        const k = key(0);
        starts.set(k.s, k.frame);
      }
      if (endSeam) {
        const k = key(frames.length - FRAME_STRIDE);
        ends.set(k.s, k.frame);
      }
    }
  }
  for (const [station, frame] of ends) {
    if (!starts.has(station)) problems.push(`${station}: road stops at a sector seam`);
    else if (starts.get(station) !== frame) problems.push(`${station}: seam frames differ`);
  }
  for (const station of starts.keys()) {
    if (!ends.has(station)) problems.push(`${station}: road starts at a sector seam`);
  }
  return problems;
}
