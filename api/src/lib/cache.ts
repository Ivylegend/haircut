/**
 * In-memory TTL cache with in-flight de-duplication and stale fallback.
 * - Concurrent callers for the same key share one upstream request.
 * - Expired entries are kept (up to staleTtl) so an upstream outage can serve the last good value,
 *   marked stale, instead of failing.
 */
export interface Cached<T> {
  value: T;
  fetchedAt: number;
  stale: boolean;
}

interface Entry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
  staleUntil: number;
}

export class TtlCache {
  private entries = new Map<string, Entry<unknown>>();
  private inflight = new Map<string, Promise<Cached<unknown>>>();

  constructor(
    private readonly maxEntries = 5000,
    private readonly now: () => number = Date.now,
  ) {}

  async wrap<T>(key: string, ttlMs: number, fn: () => Promise<T>, staleTtlMs = ttlMs * 20): Promise<Cached<T>> {
    const t = this.now();
    const hit = this.entries.get(key) as Entry<T> | undefined;
    if (hit && hit.expiresAt > t) return { value: hit.value, fetchedAt: hit.fetchedAt, stale: false };

    const pending = this.inflight.get(key) as Promise<Cached<T>> | undefined;
    if (pending) return pending;

    const p = (async () => {
      try {
        const value = await fn();
        const fetchedAt = this.now();
        this.set(key, { value, fetchedAt, expiresAt: fetchedAt + ttlMs, staleUntil: fetchedAt + staleTtlMs });
        return { value, fetchedAt, stale: false };
      } catch (err) {
        if (hit && hit.staleUntil > this.now()) return { value: hit.value, fetchedAt: hit.fetchedAt, stale: true };
        throw err;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p as Promise<Cached<unknown>>);
    return p;
  }

  peek<T>(key: string): Cached<T> | undefined {
    const hit = this.entries.get(key) as Entry<T> | undefined;
    if (!hit) return undefined;
    return { value: hit.value, fetchedAt: hit.fetchedAt, stale: hit.expiresAt <= this.now() };
  }

  get size(): number {
    return this.entries.size;
  }

  private set<T>(key: string, e: Entry<T>) {
    this.entries.delete(key);
    this.entries.set(key, e as Entry<unknown>);
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}
