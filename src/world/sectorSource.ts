import type { SectorId } from './sectorGrid';
import { parseManifest, parseSectorTile, type SectorTile, type WorldManifest } from './worldFormat';

export interface LoadedSector {
  tile: SectorTile;
  /** Encoded size, used as the accounting unit for sector memory. */
  bytes: number;
}

/** Where sector data comes from (static files now; a CDN, archive or cache later). */
export interface SectorSource {
  has(id: SectorId): boolean;
  load(id: SectorId, signal: AbortSignal): Promise<LoadedSector>;
}

async function fetchText(url: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  return response.text();
}

export class HttpSectorSource implements SectorSource {
  private readonly known: Set<SectorId>;

  private constructor(
    private readonly baseUrl: string,
    readonly manifest: WorldManifest,
  ) {
    this.known = new Set(manifest.sectors.map((s) => s.id));
  }

  static async open(baseUrl: string): Promise<HttpSectorSource> {
    const text = await fetchText(`${baseUrl}/manifest.json`);
    return new HttpSectorSource(baseUrl, parseManifest(JSON.parse(text)));
  }

  has(id: SectorId): boolean {
    return this.known.has(id);
  }

  async load(id: SectorId, signal: AbortSignal): Promise<LoadedSector> {
    const text = await fetchText(`${this.baseUrl}/sectors/${id}.json`, signal);
    return { tile: parseSectorTile(JSON.parse(text), id), bytes: text.length };
  }
}
