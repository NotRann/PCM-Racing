import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SECTOR_SIZE,
  distanceToSector,
  parseSectorId,
  quantize,
  sectorAt,
  sectorId,
  sectorOrigin,
} from '../../src/world/sectorGrid';
import {
  HttpSectorSource,
  type LoadedSector,
  type SectorSource,
} from '../../src/world/sectorSource';
import {
  DEFAULT_STREAMING_CONFIG,
  SectorStreamer,
  type SectorConsumer,
  type StreamingConfig,
} from '../../src/world/sectorStreamer';
import { parseManifest, parseSectorTile, type SectorTile } from '../../src/world/worldFormat';

const tile = (id: string): SectorTile => ({
  formatVersion: 2,
  id,
  groundElevation: 0,
  roads: [],
  junctions: [],
  piers: [],
});

class FakeSource implements SectorSource {
  pending = new Map<string, { resolve: () => void; reject: (e: Error) => void }>();
  aborted: string[] = [];
  loads = 0;
  constructor(
    private readonly auto = true,
    private readonly exists: (id: string) => boolean = () => true,
  ) {}
  has(id: string) {
    return this.exists(id);
  }
  load(id: string, signal: AbortSignal): Promise<LoadedSector> {
    this.loads++;
    signal.addEventListener('abort', () => this.aborted.push(id));
    if (this.auto) return Promise.resolve({ tile: tile(id), bytes: 1000 });
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: () => resolve({ tile: tile(id), bytes: 1000 }), reject });
    });
  }
}

class FakeConsumer implements SectorConsumer {
  active = new Set<string>();
  activateSector(t: SectorTile) {
    if (this.active.has(t.id)) throw new Error(`double activation of ${t.id}`);
    this.active.add(t.id);
  }
  deactivateSector(id: string) {
    if (!this.active.delete(id)) throw new Error(`deactivated inactive ${id}`);
  }
}

const config = (c: Partial<StreamingConfig> = {}): StreamingConfig => ({
  ...DEFAULT_STREAMING_CONFIG,
  loadRadius: 600,
  unloadRadius: 900,
  maxActivationsPerUpdate: 100,
  maxConcurrentLoads: 100,
  ...c,
});
const still = (x: number, z: number) => ({ x, z, vx: 0, vz: 0 });
const flush = () => new Promise<void>((r) => setTimeout(r));
const only = (...ids: string[]) => new FakeSource(false, (id) => ids.includes(id));

describe('sector grid', () => {
  it('gives every boundary point exactly one owner', () => {
    expect(sectorAt(0, 0)).toEqual({ ix: 0, iz: 0 });
    expect(sectorAt(SECTOR_SIZE, 0)).toEqual({ ix: 1, iz: 0 });
    expect(sectorAt(SECTOR_SIZE - 1e-6, 0)).toEqual({ ix: 0, iz: 0 });
    expect(sectorAt(-1e-6, -SECTOR_SIZE)).toEqual({ ix: -1, iz: -1 });
  });

  it('round-trips ids, including negative ones', () => {
    expect(parseSectorId(sectorId({ ix: -33, iz: 249 }))).toEqual({ ix: -33, iz: 249 });
    expect(() => parseSectorId('../etc')).toThrow();
  });

  it('measures distance to the nearest edge', () => {
    expect(distanceToSector(10, 10, { ix: 0, iz: 0 })).toBe(0);
    expect(distanceToSector(-3, -4, { ix: 0, iz: 0 })).toBe(5);
  });

  it('quantised points survive 32-bit local storage in both neighbours of a seam', () => {
    const world = quantize(-16384 + 123.456789);
    for (const ix of [-32, -33]) {
      const { x } = sectorOrigin({ ix, iz: 0 });
      expect(Math.fround(world - x) + x).toBe(world);
    }
  });
});

describe('SectorStreamer', () => {
  it('loads what is near, unloads what is far, and never double-activates', async () => {
    const consumer = new FakeConsumer();
    const streamer = new SectorStreamer(new FakeSource(), [consumer], config());
    streamer.update(still(256, 256));
    await flush();
    streamer.update(still(256, 256));
    expect(consumer.active.has('0_0')).toBe(true);
    expect(consumer.active.has('1_1')).toBe(true);
    expect(consumer.active.has('3_0')).toBe(false);

    streamer.update(still(50_000, 256));
    expect(consumer.active.size).toBe(0);
  });

  it('keeps sectors between the two radii, so hovering at an edge causes no thrashing', async () => {
    const source = new FakeSource();
    const consumer = new FakeConsumer();
    const streamer = new SectorStreamer(source, [consumer], config());
    streamer.update(still(100, 100));
    await flush();
    streamer.update(still(100, 100));
    const loads = source.loads;
    for (let i = 0; i < 100; i++) {
      streamer.update(still(100 + (i % 2) * 20, 100));
      await flush();
    }
    expect(source.loads - loads).toBeLessThanOrEqual(3);
    expect(streamer.stats().totalUnloads).toBe(0);
  });

  it('does not leave a late sector waiting when the player has moved on', async () => {
    const consumer = new FakeConsumer();
    const streamer = new SectorStreamer(new FakeSource(), [consumer], config());
    streamer.update(still(256, 256));
    await flush();
    // Some sectors loaded for the first place now lie between the two radii.
    for (let i = 0; i < 3; i++) {
      streamer.update(still(256 + 700, 256));
      await flush();
    }
    streamer.update(still(256 + 700, 256));
    expect(streamer.stats().waiting).toBe(0);
    expect(streamer.stats().cached).toBeGreaterThan(0);
  });

  it('loads ahead of a fast vehicle', async () => {
    const consumer = new FakeConsumer();
    const streamer = new SectorStreamer(new FakeSource(), [consumer], config());
    const focus = { x: 256, z: 256, vx: 150, vz: 0 };
    streamer.update(focus);
    await flush();
    streamer.update(focus);
    expect(consumer.active.has('3_0')).toBe(true);
    expect(consumer.active.has('-3_0')).toBe(false);
  });

  it('requests the nearest sectors first and respects the concurrency limit', () => {
    const source = new FakeSource(false);
    const streamer = new SectorStreamer(source, [], config({ maxConcurrentLoads: 2 }));
    streamer.update(still(250, 256));
    streamer.update(still(250, 256));
    expect([...source.pending.keys()]).toEqual(['0_0', '-1_0']);
  });

  it('rations activations per update', async () => {
    const consumer = new FakeConsumer();
    const limits = config({ maxActivationsPerUpdate: 1 });
    const streamer = new SectorStreamer(new FakeSource(), [consumer], limits);
    streamer.update(still(256, 256));
    await flush();
    streamer.update(still(256, 256));
    expect([...consumer.active]).toEqual(['0_0']);
    streamer.update(still(256, 256));
    expect(consumer.active.size).toBe(2);
  });

  it('cancels a load that is no longer needed and ignores its late result', async () => {
    const source = only('0_0');
    const consumer = new FakeConsumer();
    const streamer = new SectorStreamer(source, [consumer], config());
    streamer.update(still(256, 256));
    streamer.update(still(90_000, 0));
    expect(source.aborted).toEqual(['0_0']);
    source.pending.get('0_0')!.resolve();
    await flush();
    streamer.update(still(90_000, 0));
    expect(consumer.active.size).toBe(0);
    expect(streamer.stateOf('0_0')).toBe('unloaded');
  });

  it('retries with backoff, then reports failure without throwing', async () => {
    let now = 0;
    const source = only('0_0');
    const limits = config({ maxRetries: 2, retryBaseMs: 100 });
    const streamer = new SectorStreamer(source, [], limits, () => now);
    const failOnce = async () => {
      source.pending.get('0_0')!.reject(new Error('offline'));
      await flush();
    };
    streamer.update(still(0, 0));
    await failOnce();
    expect(streamer.stateOf('0_0')).toBe('retrying');
    streamer.update(still(0, 0));
    expect(source.loads).toBe(1);
    now = 100;
    streamer.update(still(0, 0));
    expect(source.loads).toBe(2);
    await failOnce();
    now = 10_000;
    streamer.update(still(0, 0));
    await failOnce();
    expect(streamer.stateOf('0_0')).toBe('failed');
    expect(streamer.stats().lastError).toBe('0_0: offline');
    now = 1e9;
    streamer.update(still(0, 0));
    expect(source.loads).toBe(3);
  });

  it('rolls back a sector that one consumer cannot activate', async () => {
    const good = new FakeConsumer();
    const broken: SectorConsumer = {
      activateSector: () => {
        throw new Error('bad mesh');
      },
      deactivateSector: () => {},
    };
    const source = new FakeSource(true, (id) => id === '0_0');
    const streamer = new SectorStreamer(source, [good, broken], config());
    streamer.update(still(0, 0));
    await flush();
    streamer.update(still(0, 0));
    expect(good.active.size).toBe(0);
    expect(streamer.stats()).toMatchObject({ failed: 1, lastError: '0_0: bad mesh' });
  });

  it('reuses cached data on return', async () => {
    const source = new FakeSource();
    const consumer = new FakeConsumer();
    const streamer = new SectorStreamer(source, [consumer], config());
    streamer.update(still(0, 0));
    await flush();
    streamer.update(still(0, 0));
    streamer.update(still(90_000, 0));
    await flush();
    const loads = source.loads;
    streamer.update(still(0, 0));
    expect(source.loads).toBe(loads);
    expect(consumer.active.has('0_0')).toBe(true);
  });

  it('keeps memory bounded over a 1000 km drive', async () => {
    const consumer = new FakeConsumer();
    const limits = config({ cacheBudgetBytes: 20_000 });
    const streamer = new SectorStreamer(new FakeSource(), [consumer], limits);
    let mostActive = 0;
    for (let km = 0; km < 1000; km += 0.25) {
      streamer.update({ x: km * 1000, z: 0, vx: 40, vz: 0 });
      await Promise.resolve();
      await Promise.resolve();
      mostActive = Math.max(mostActive, consumer.active.size);
      expect(streamer.stats().cachedBytes).toBeLessThanOrEqual(20_000);
    }
    expect(mostActive).toBeGreaterThan(5);
    expect(mostActive).toBeLessThan(40);
    streamer.dispose();
    expect(consumer.active.size).toBe(0);
  });

  it('rejects radii that would thrash', () => {
    const bad = config({ loadRadius: 900, unloadRadius: 900 });
    expect(() => new SectorStreamer(new FakeSource(), [], bad)).toThrow(RangeError);
  });
});

describe('world files', () => {
  afterEach(() => vi.unstubAllGlobals());
  const manifest = {
    formatVersion: 2,
    worldId: 't',
    title: 't',
    geographicStatus: 'synthetic',
    notice: '',
    attribution: [],
    sectorSize: 512,
    sectors: [{ id: '0_0', bytes: 1 }],
    spawns: [{ name: 'a', position: [0, 0, 0], heading: 0 }],
  };

  it('rejects other versions, undeclared geography and mislabelled tiles', () => {
    expect(() => parseManifest(manifest)).not.toThrow();
    expect(() => parseManifest({ ...manifest, formatVersion: 99 })).toThrow(/Unsupported/);
    expect(() => parseManifest({ ...manifest, geographicStatus: undefined })).toThrow(/geographic/);
    expect(() => parseSectorTile(tile('0_0'), '0_1')).toThrow(/contains sector/);
    expect(() => parseSectorTile(null, '0_0')).toThrow();
    const road = { roadId: 'r', frames: [0, NaN] };
    expect(() => parseSectorTile({ ...tile('0_0'), roads: [road] }, '0_0')).toThrow(/frames/);
  });

  it('reports HTTP errors', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('manifest.json')
        ? new Response(JSON.stringify(manifest))
        : new Response('', { status: 404, statusText: 'Not Found' }),
    );
    const source = await HttpSectorSource.open('/world');
    expect(source.has('0_0')).toBe(true);
    await expect(source.load('0_0', new AbortController().signal)).rejects.toThrow(/404/);
  });
});
