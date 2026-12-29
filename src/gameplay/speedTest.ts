/** Collects the time between frames once the world has settled. */
export class SpeedTest {
  private readonly frames: number[] = [];
  private settled = 0;
  private total = 0;
  /** Set while the page was hidden or stopped; such a run says nothing. */
  waited = 0;

  constructor(
    readonly seconds = 15,
    private readonly settle = 2,
    private readonly patience = 60,
  ) {}

  /** Returns true when the measurement is complete. */
  add(frameMs: number, busy: boolean): boolean {
    if (this.total === 0 && this.settled < this.settle * 1000) {
      this.waited += frameMs;
      // A slow machine may never be idle; it is measured all the same.
      if (busy && this.waited < this.patience * 1000) this.settled = 0;
      else this.settled += frameMs;
      return false;
    }
    this.frames.push(frameMs);
    this.total += frameMs;
    return this.total >= this.seconds * 1000;
  }

  /** 0 to 1. */
  get progress(): number {
    return Math.min(1, this.total / (this.seconds * 1000));
  }

  get result(): { fps: number; meanMs: number; p95Ms: number; worstMs: number; frames: number } {
    const sorted = [...this.frames].sort((a, b) => a - b);
    const n = sorted.length;
    const meanMs = n ? this.total / n : 0;
    return {
      fps: meanMs > 0 ? 1000 / meanMs : 0,
      meanMs,
      p95Ms: n ? sorted[Math.min(n - 1, Math.floor(n * 0.95))] : 0,
      worstMs: n ? sorted[n - 1] : 0,
      frames: n,
    };
  }
}
