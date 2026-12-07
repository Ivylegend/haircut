import type { Cached, TtlCache } from "../lib/cache.js";
import type { CoinGeckoClient } from "./client.js";
import {
  OhlcvSchema,
  PoolListSchema,
  RwaSchema,
  SearchPoolsSchema,
  SimplePriceSchema,
  SimpleTokenPriceSchema,
  TokenInfoSchema,
  TokenSchema,
  type CgPool,
  type CgToken,
  type CgTokenInfo,
} from "./schemas.js";

export const NETWORK = "solana";

const MIN = 60_000;
export const TTL = {
  market: 2 * MIN, // prices, pools, reserves
  info: 30 * MIN, // authorities, holders, metadata
  ohlcv: 60 * MIN, // daily candles
  search: 10 * MIN,
} as const;

/** Endpoint paths, also listed in the README's endpoint-to-feature table. */
export const ENDPOINTS = {
  token: "/onchain/networks/solana/tokens/{address}",
  tokenPools: "/onchain/networks/solana/tokens/{address}/pools",
  poolsMulti: "/onchain/networks/solana/pools/multi/{addresses}",
  tokenInfo: "/onchain/networks/solana/tokens/{address}/info",
  tokenOhlcv: "/onchain/networks/solana/tokens/{address}/ohlcv/day",
  poolOhlcv: "/onchain/networks/solana/pools/{pool}/ohlcv/day",
  tokenPrice: "/onchain/simple/networks/solana/token_price/{addresses}",
  simplePrice: "/simple/price",
  searchPools: "/onchain/search/pools",
  rwa: "/rwas/{id}",
} as const;

export interface PoolSnapshot {
  pools: CgPool[];
  /** Pools fetched with include_composition, keyed by address. */
  composition: Map<string, CgPool>;
}

/** Read-through, cached access to the CoinGecko endpoints Haircut uses. */
export class CoinGeckoData {
  constructor(
    private readonly cg: CoinGeckoClient,
    private readonly cache: TtlCache,
  ) {}

  token(mint: string): Promise<Cached<CgToken>> {
    return this.cache.wrap(`token:${mint}`, TTL.market, async () => {
      const r = await this.cg.get(`/onchain/networks/${NETWORK}/tokens/${mint}`, TokenSchema);
      return r.data.attributes;
    });
  }

  /**
   * Top pools for the token (default sort: 24h volume weighted by liquidity), then the same pools
   * again through pools/multi with include_composition so each side's USD liquidity is known.
   */
  pools(mint: string): Promise<Cached<PoolSnapshot>> {
    return this.cache.wrap(`pools:${mint}`, TTL.market, async () => {
      const list = await this.cg.get(`/onchain/networks/${NETWORK}/tokens/${mint}/pools`, PoolListSchema, { page: 1 });
      const pools = list.data;
      const composition = new Map<string, CgPool>();
      if (pools.length) {
        const addrs = pools.slice(0, 30).map((p) => p.attributes.address);
        const multi = await this.cg.get(`/onchain/networks/${NETWORK}/pools/multi/${addrs.join(",")}`, PoolListSchema, {
          include_composition: true,
        });
        for (const p of multi.data) composition.set(p.attributes.address, p);
      }
      return { pools, composition };
    });
  }

  info(mint: string): Promise<Cached<CgTokenInfo>> {
    return this.cache.wrap(`info:${mint}`, TTL.info, async () => {
      const r = await this.cg.get(`/onchain/networks/${NETWORK}/tokens/${mint}/info`, TokenInfoSchema);
      return r.data.attributes;
    });
  }

  /** Daily USD candles from the token's most liquid pool, oldest first. */
  dailyCloses(mint: string, beforeTimestamp?: number, limit = 60): Promise<Cached<{ t: number; close: number }[]>> {
    const key = `ohlcv:${mint}:${beforeTimestamp ?? "now"}:${limit}`;
    return this.cache.wrap(key, TTL.ohlcv, async () => {
      const r = await this.cg.get(`/onchain/networks/${NETWORK}/tokens/${mint}/ohlcv/day`, OhlcvSchema, {
        limit,
        currency: "usd",
        before_timestamp: beforeTimestamp,
      });
      return r.data.attributes.ohlcv_list
        .map(([t, , , , close]) => ({ t, close }))
        .filter((c) => c.close > 0)
        .sort((a, b) => a.t - b.t);
    });
  }

  /** Daily USD candles of `mint` from one specific pool (fallback when the token series is short). */
  poolDailyCloses(pool: string, mint: string, limit = 60): Promise<Cached<{ t: number; close: number }[]>> {
    return this.cache.wrap(`pohlcv:${pool}:${mint}:${limit}`, TTL.ohlcv, async () => {
      const r = await this.cg.get(`/onchain/networks/${NETWORK}/pools/${pool}/ohlcv/day`, OhlcvSchema, {
        limit,
        currency: "usd",
        token: mint,
      });
      return r.data.attributes.ohlcv_list
        .map(([t, , , , close]) => ({ t, close }))
        .filter((c) => c.close > 0)
        .sort((a, b) => a.t - b.t);
    });
  }

  /** Onchain prices for up to 100 mints in one call. Missing mints are absent from the map. */
  tokenPrices(mints: string[]): Promise<Cached<Record<string, number>>> {
    const sorted = [...new Set(mints)].sort();
    return this.cache.wrap(`tprice:${sorted.join(",")}`, TTL.market, async () => {
      const out: Record<string, number> = {};
      for (let i = 0; i < sorted.length; i += 100) {
        const chunk = sorted.slice(i, i + 100);
        const r = await this.cg.get(`/onchain/simple/networks/${NETWORK}/token_price/${chunk.join(",")}`, SimpleTokenPriceSchema);
        for (const [k, v] of Object.entries(r.data.attributes.token_prices)) if (v !== null && v > 0) out[k] = v;
      }
      return out;
    });
  }

  /** CoinGecko's aggregated market price (CEX and DEX) for a listed coin. */
  marketPrice(coinId: string): Promise<Cached<{ usd: number; lastUpdatedAt: number | null } | null>> {
    return this.cache.wrap(`mprice:${coinId}`, TTL.market, async () => {
      const r = await this.cg.get("/simple/price", SimplePriceSchema, {
        ids: coinId,
        vs_currencies: "usd",
        include_last_updated_at: true,
      });
      const e = r[coinId];
      return e?.usd ? { usd: e.usd, lastUpdatedAt: e.last_updated_at ?? null } : null;
    });
  }

  /** Cross-issuer tokenized price of a real-world asset (e.g. Tesla across xStocks, Ondo, ...). */
  rwaPrice(rwaId: string): Promise<Cached<{ name: string; usd: number } | null>> {
    return this.cache.wrap(`rwa:${rwaId}`, TTL.market, async () => {
      const r = await this.cg.get(`/rwas/${rwaId}`, RwaSchema, { tokenized_market_data: true });
      const p = r.tokenized_market_data?.current_price;
      return p ? { name: r.name, usd: p } : null;
    });
  }

  /**
   * Search results, plus each pool's per-side liquidity from pools/multi with include_composition. A pool's
   * reserve can be almost all the long-tail side at an inflated price; ranking needs the side a seller receives.
   * If the composition call fails, `composition` is empty and callers fall back to the reserve.
   */
  searchPools(query: string) {
    return this.cache.wrap(`search:${query.toLowerCase()}`, TTL.search, async () => {
      const res = await this.cg.get("/onchain/search/pools", SearchPoolsSchema, { query, network: NETWORK, include: "base_token,quote_token" });
      const composition = new Map<string, CgPool>();
      const addrs = res.data.slice(0, 30).map((p) => p.attributes.address);
      if (addrs.length) {
        const multi = await this.cg
          .get(`/onchain/networks/${NETWORK}/pools/multi/${addrs.join(",")}`, PoolListSchema, { include_composition: true })
          .catch(() => null);
        for (const p of multi?.data ?? []) composition.set(p.attributes.address, p);
      }
      return { ...res, composition };
    });
  }
}
