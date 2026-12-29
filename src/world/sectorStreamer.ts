import {
  SECTOR_SIZE,
  distanceToSector,
  sectorAt,
  sectorId,
  type SectorCoord,
  type SectorId,
} from './sectorGrid';
import type { LoadedSector, SectorSource } from './sectorSource';
import type { SectorTile } from './worldFormat';

export interface StreamingConfig {
  /** Sectors closer than this are loaded. */
  loadRadius: number;
  /** Sectors farther than this are unloaded. Must exceed loadRadius to prevent thrashing. */
  unloadRadius: number;
  /** Seconds of travel to look ahead, so fast vehicles load what is in front of them. */
  lookAheadSeconds: number;
  maxConcurrentLoads: number;
  /** Activation builds geometry on the main thread, so it is rationed per update. */
  maxActivationsPerUpdate: number;
  maxRetries: number;
  retryBaseMs: number;
  /** Parsed data kept after unloading, for quick returns. */
  cacheBudgetBytes: number;
}

export const DEFAULT_STREAMING_CONFIG: StreamingConfig = {
  loadRadius: 1536,
  unloadRadius: 1920,
  lookAheadSeconds: 6,
  maxConcurrentLoads: 6,
  maxActivationsPerUpdate: 1,
  maxRetries: 3,
  retryBaseMs: 500,
  cacheBudgetBytes: 16 * 1024 * 1024,
};

/** A consumer of sector data, such as the renderer or the physics surface index. */
export interface SectorConsumer {
  activateSector(tile: SectorTile): void;
  deactivateSector(id: SectorId): void;
}

export interface StreamingFocus {
  x: number;
  z: number;
  /** Metres per second. */
  vx: number;
  vz: number;
}

export type SectorState = 'loading' | 'loaded' | 'active' | 'retrying' | 'failed';

interface SectorRecord {
  coord: SectorCoord;
  state: SectorState;
  attempts: number;
  retryAt: number;
  startedAt: number;
  abort?: AbortController;
  data?: LoadedSector;
  error?: string;
}

export interface StreamingStats {
  active: number;
  loading: number;
  waiting: number;
  failed: number;
  cached: number;
  activeBytes: number;
  cachedBytes: number;
  totalLoads: number;
  totalUnloads: number;
  lastLoadMs: number;
  lastError: string | null;
}

/**
 * Decides which sectors exist around the player. It knows nothing about rendering or physics;
 * they subscribe as consumers. Call `update` once per frame.
 */
export class SectorStreamer {
  private readonly records = new Map<SectorId, SectorRecord>();
  /** Insertion order is least-recently-used order. */
  private readonly cache = new Map<SectorId, LoadedSector>();
  private cachedBytes = 0;
  private totalLoads = 0;
  private totalUnloads = 0;
  private lastLoadMs = 0;
  private lastError: string | null = null;
  private disposed = false;

  constructor(
    private readonly source: SectorSource,
    private readonly consumers: readonly SectorConsumer[],
    readonly config: StreamingConfig = DEFAULT_STREAMING_CONFIG,
    private readonly now: () => number = () => performance.now(),
  ) {
    if (config.unloadRadius <= config.loadRadius) {
      throw new RangeError('unloadRadius must be greater than loadRadius');
    }
  }

  update(focus: StreamingFocus): void {
    if (this.disposed) return;
    const distance = (c: SectorCoord) => this.effectiveDistance(focus, c);

    for (const [id, record] of this.records) {
      const away = distance(record.coord);
      // A sector that arrived after the player left goes to the cache instead of waiting for ever.
      const stranded = record.state === 'loaded' && away > this.config.loadRadius;
      if (away > this.config.unloadRadius || stranded) this.unload(id, record);
    }

    const wanted = this.candidates(focus)
      .map((coord) => ({ coord, id: sectorId(coord), distance: distance(coord) }))
      .filter((c) => c.distance <= this.config.loadRadius && this.source.has(c.id))
      .sort((a, b) => a.distance - b.distance);

    let loading = this.count('loading');
    let activations = 0;
    for (const { coord, id } of wanted) {
      let record = this.records.get(id);
      const retryDue = record?.state === 'retrying' && this.now() >= record.retryAt;
      if (!record || retryDue) {
        const cached = this.cache.get(id);
        if (cached) {
          this.cache.delete(id);
          this.cachedBytes -= cached.bytes;
          record = this.createRecord(coord, 'loaded');
          record.data = cached;
          this.records.set(id, record);
        } else if (loading < this.config.maxConcurrentLoads) {
          this.startLoad(id, coord, record?.attempts ?? 0);
          loading++;
          continue;
        } else {
          continue;
        }
      }
      if (record.state === 'loaded' && activations < this.config.maxActivationsPerUpdate) {
        this.activate(id, record);
        activations++;
      }
    }
  }

  stateOf(id: SectorId): SectorState | 'cached' | 'unloaded' {
    return this.records.get(id)?.state ?? (this.cache.has(id) ? 'cached' : 'unloaded');
  }

  states(): { coord: SectorCoord; state: SectorState }[] {
    return [...this.records.values()].map(({ coord, state }) => ({ coord, state }));
  }

  stats(): StreamingStats {
    let activeBytes = 0;
    for (const r of this.records.values()) activeBytes += r.data?.bytes ?? 0;
    return {
      active: this.count('active'),
      loading: this.count('loading'),
      waiting: this.count('loaded') + this.count('retrying'),
      failed: this.count('failed'),
      cached: this.cache.size,
      activeBytes,
      cachedBytes: this.cachedBytes,
      totalLoads: this.totalLoads,
      totalUnloads: this.totalUnloads,
      lastLoadMs: this.lastLoadMs,
      lastError: this.lastError,
    };
  }

  dispose(): void {
    for (const [id, record] of this.records) this.unload(id, record);
    this.cache.clear();
    this.cachedBytes = 0;
    this.disposed = true;
  }

  /** The nearer of the current position and the predicted one, so both stay loaded. */
  private effectiveDistance(f: StreamingFocus, c: SectorCoord): number {
    const t = this.config.lookAheadSeconds;
    return Math.min(
      distanceToSector(f.x, f.z, c),
      distanceToSector(f.x + f.vx * t, f.z + f.vz * t, c),
    );
  }

  private candidates(f: StreamingFocus): SectorCoord[] {
    const reach = Math.ceil(this.config.loadRadius / SECTOR_SIZE);
    const t = this.config.lookAheadSeconds;
    const found = new Map<SectorId, SectorCoord>();
    for (const centre of [sectorAt(f.x, f.z), sectorAt(f.x + f.vx * t, f.z + f.vz * t)]) {
      for (let ix = centre.ix - reach; ix <= centre.ix + reach; ix++) {
        for (let iz = centre.iz - reach; iz <= centre.iz + reach; iz++) {
          found.set(sectorId({ ix, iz }), { ix, iz });
        }
      }
    }
    return [...found.values()];
  }

  private createRecord(coord: SectorCoord, state: SectorState): SectorRecord {
    return { coord, state, attempts: 0, retryAt: 0, startedAt: this.now() };
  }

  private startLoad(id: SectorId, coord: SectorCoord, attempts: number): void {
    const record = this.createRecord(coord, 'loading');
    record.attempts = attempts + 1;
    const abort = new AbortController();
    record.abort = abort;
    this.records.set(id, record);
    this.totalLoads++;

    this.source.load(id, abort.signal).then(
      (data) => {
        // The sector may have been unloaded, or reloaded, while this request was in flight.
        if (this.records.get(id) !== record) return;
        record.data = data;
        record.state = 'loaded';
        this.lastLoadMs = this.now() - record.startedAt;
      },
      (error: unknown) => {
        if (this.records.get(id) !== record) return;
        this.recordFailure(id, record, error, record.attempts > this.config.maxRetries);
      },
    );
  }

  private activate(id: SectorId, record: SectorRecord): void {
    const tile = record.data!.tile;
    const done: SectorConsumer[] = [];
    try {
      for (const consumer of this.consumers) {
        consumer.activateSector(tile);
        done.push(consumer);
      }
      record.state = 'active';
    } catch (error) {
      // One broken sector must not stop the frame loop or leave a half-active world.
      done.forEach((c) => c.deactivateSector(id));
      record.data = undefined;
      this.recordFailure(id, record, error, true);
    }
  }

  private recordFailure(
    id: SectorId,
    record: SectorRecord,
    error: unknown,
    permanent: boolean,
  ): void {
    record.error = error instanceof Error ? error.message : String(error);
    this.lastError = `${id}: ${record.error}`;
    record.state = permanent ? 'failed' : 'retrying';
    record.retryAt = this.now() + this.config.retryBaseMs * 2 ** (record.attempts - 1);
  }

  private unload(id: SectorId, record: SectorRecord): void {
    this.records.delete(id);
    record.abort?.abort();
    if (record.state === 'active') {
      this.consumers.forEach((c) => c.deactivateSector(id));
      this.totalUnloads++;
    }
    if (record.data) {
      this.cache.set(id, record.data);
      this.cachedBytes += record.data.bytes;
      this.trimCache();
    }
  }

  private trimCache(): void {
    for (const [id, data] of this.cache) {
      if (this.cachedBytes <= this.config.cacheBudgetBytes) return;
      this.cache.delete(id);
      this.cachedBytes -= data.bytes;
    }
  }

  private count(state: SectorState): number {
    let n = 0;
    for (const r of this.records.values()) if (r.state === state) n++;
    return n;
  }
}
