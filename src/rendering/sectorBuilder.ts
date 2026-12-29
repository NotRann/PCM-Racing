import type { SectorTile } from '../world/worldFormat';
import { buildSector, type SectorBuild } from './sectorBuild';

/**
 * Turns tiles into mesh data on a second thread, so that driving into a new sector never holds up
 * the picture. Where the browser or the page's rules allow no worker, the main thread does it.
 */
export class SectorBuilder {
  private worker: Worker | null = null;
  private readonly waiting = new Map<
    number,
    { tile: SectorTile; done: (b: SectorBuild) => void }
  >();
  private next = 0;

  constructor() {
    try {
      this.worker = new Worker(new URL('./sectorWorker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<{ job: number; build?: SectorBuild }>) => {
        const job = this.waiting.get(data.job);
        if (!job) return;
        this.waiting.delete(data.job);
        job.done(data.build ?? buildSector(job.tile));
      };
      this.worker.onerror = () => this.giveUp();
    } catch {
      this.worker = null;
    }
  }

  get threaded(): boolean {
    return this.worker !== null;
  }

  /** `done` is never called before this returns. */
  build(tile: SectorTile, done: (b: SectorBuild) => void): void {
    const job = this.next++;
    this.waiting.set(job, { tile, done });
    if (this.worker) this.worker.postMessage({ job, tile });
    else this.here(job);
  }

  private here(job: number): void {
    setTimeout(() => {
      const w = this.waiting.get(job);
      if (!w) return;
      this.waiting.delete(job);
      w.done(buildSector(w.tile));
    });
  }

  private giveUp(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const job of this.waiting.keys()) this.here(job);
  }

  dispose(): void {
    this.waiting.clear();
    this.worker?.terminate();
    this.worker = null;
  }
}
