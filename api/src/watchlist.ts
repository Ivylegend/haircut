import { API_VERSION, type WatchlistRow } from "@haircut/model";
import { ApiError } from "./lib/errors.js";
import type { RiskService } from "./risk/service.js";

export interface WatchItem {
  mint: string;
  kind: "crypto" | "tokenized";
  /** CoinGecko RWA id, for tokenized assets: gives a cross-issuer reference price. */
  rwaId?: string;
}

/**
 * Curated Solana collateral candidates spanning deep to thin liquidity, plus tokenized stocks.
 * Every mint was checked against CoinGecko onchain token data (and RWA data for the stocks) on 7 Dec 2026.
 */
export const WATCHLIST: WatchItem[] = [
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", kind: "crypto" },
  { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", kind: "crypto" },
  { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", kind: "crypto" },
  { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", kind: "crypto" },
  { mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", kind: "crypto" },
  { mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", kind: "crypto" },
  { mint: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", kind: "crypto" },
  { mint: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", kind: "crypto" },
  { mint: "KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS", kind: "crypto" },
  { mint: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", kind: "crypto" },
  { mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", kind: "crypto" },
  { mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", kind: "crypto" },
  { mint: "ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY", kind: "crypto" },
  { mint: "CLoUDKc4Ane7HeQcPpE3YHnznRxhMimJ4MyaUqyHFzAu", kind: "crypto" },
  { mint: "DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7", kind: "crypto" },
  { mint: "ZEUS1aR7aX8DFFJf5QjWj2ftDDdNTroMNGo8YoQm3Gq", kind: "crypto" },
  { mint: "TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6", kind: "crypto" },
  { mint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB", kind: "tokenized", rwaId: "tesla" },
  { mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", kind: "tokenized", rwaId: "nvidia" },
  { mint: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp", kind: "tokenized", rwaId: "apple" },
  { mint: "Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu", kind: "tokenized", rwaId: "coinbase" },
];

export const RWA_BY_MINT: Record<string, string> = Object.fromEntries(
  WATCHLIST.filter((w) => w.rwaId).map((w) => [w.mint, w.rwaId as string]),
);

interface Snapshot {
  size: number;
  builtAt: number;
  rows: WatchlistRow[];
}

const REBUILD_MS = 5 * 60_000;
const CONCURRENCY = 4;
const snapshots = new Map<number, Snapshot>();
const previous = new Map<number, Snapshot>();
const building = new Map<number, Promise<Snapshot>>();

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i] as T);
      }
    }),
  );
  return out;
}

async function build(risk: RiskService, size: number): Promise<Snapshot> {
  const prev = snapshots.get(size);
  const rows = await mapLimit(WATCHLIST, CONCURRENCY, async (item): Promise<WatchlistRow> => {
    const before = prev?.rows.find((r) => r.mint === item.mint);
    try {
      const r = await risk.report(item.mint, size);
      const a = r.assessment;
      const depth = r.pools.reduce((acc, p) => acc + p.depthUsd, 0);
      return {
        mint: item.mint,
        name: r.token.name,
        symbol: r.token.symbol,
        imageUrl: r.token.imageUrl,
        kind: item.kind,
        priceUsd: r.token.priceUsd,
        depthUsd: r.pools.length ? depth : null,
        totalHaircut: a?.totalHaircut ?? null,
        tier: a?.tier ?? null,
        maxLtv: a?.maxLtv ?? null,
        confidence: a?.confidence ?? null,
        haircutChange: a && before?.totalHaircut != null ? a.totalHaircut - before.totalHaircut : null,
        previousAt: before ? before.asOf : null,
        insufficient: r.insufficient?.message ?? null,
        asOf: r.asOf.market ?? r.generatedAt,
      };
    } catch (err) {
      return {
        mint: item.mint,
        name: before?.name ?? null,
        symbol: before?.symbol ?? null,
        imageUrl: before?.imageUrl ?? null,
        kind: item.kind,
        priceUsd: null,
        depthUsd: null,
        totalHaircut: null,
        tier: null,
        maxLtv: null,
        confidence: null,
        haircutChange: null,
        previousAt: null,
        insufficient: err instanceof ApiError ? err.message : "Assessment failed.",
        asOf: new Date().toISOString(),
      };
    }
  });
  if (prev) previous.set(size, prev);
  const snap = { size, builtAt: Date.now(), rows };
  snapshots.set(size, snap);
  return snap;
}

/**
 * Watchlist at a position size. Rebuilt at most every five minutes; while a rebuild runs, the last
 * snapshot is served. "Change" compares each row with the previous rebuild.
 */
export async function buildWatchlist(risk: RiskService, size: number) {
  let snap = snapshots.get(size);
  const fresh = snap && Date.now() - snap.builtAt < REBUILD_MS;
  if (!fresh) {
    let p = building.get(size);
    if (!p) {
      p = build(risk, size).finally(() => building.delete(size));
      building.set(size, p);
    }
    if (!snap) snap = await p;
  }
  const s = snap as Snapshot;
  return {
    apiVersion: API_VERSION,
    sizeUsd: size,
    builtAt: new Date(s.builtAt).toISOString(),
    previousBuiltAt: previous.get(size) ? new Date((previous.get(size) as Snapshot).builtAt).toISOString() : null,
    rows: s.rows,
  };
}
