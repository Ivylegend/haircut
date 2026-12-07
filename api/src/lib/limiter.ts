/**
 * Sliding-window limiter for upstream calls. Callers wait for a slot rather than exceeding the
 * budget; if the wait would exceed maxWaitMs they get an error and the API reports
 * upstream_rate_limited instead of hammering CoinGecko.
 */
export class RateLimiter {
  private stamps: number[] = [];

  constructor(
    private readonly perMinute: number,
    private readonly maxWaitMs = 15_000,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Requests made in the last 60 s. */
  get used(): number {
    this.prune();
    return this.stamps.length;
  }

  async acquire(): Promise<void> {
    const start = this.now();
    for (;;) {
      this.prune();
      if (this.stamps.length < this.perMinute) {
        this.stamps.push(this.now());
        return;
      }
      const wait = (this.stamps[0] ?? this.now()) + 60_000 - this.now() + 5;
      if (this.now() + wait - start > this.maxWaitMs) throw new Error("upstream budget exhausted");
      await this.sleep(wait);
    }
  }

  private prune() {
    const cutoff = this.now() - 60_000;
    while (this.stamps.length && (this.stamps[0] as number) <= cutoff) this.stamps.shift();
  }
}
