import { describe, expect, it } from "vitest";
import type { CgPool } from "../src/coingecko/schemas.js";
import { TtlCache } from "../src/lib/cache.js";
import { RateLimiter } from "../src/lib/limiter.js";
import { mapPools } from "../src/risk/pools.js";

describe("TtlCache", () => {
  it("de-duplicates concurrent calls and caches until expiry", async () => {
    let t = 0;
    const cache = new TtlCache(10, () => t);
    let calls = 0;
    const fn = async () => ++calls;
    const [a, b] = await Promise.all([cache.wrap("k", 100, fn), cache.wrap("k", 100, fn)]);
    expect(a.value).toBe(1);
    expect(b.value).toBe(1);
    t = 50;
    expect((await cache.wrap("k", 100, fn)).value).toBe(1);
    t = 150;
    expect((await cache.wrap("k", 100, fn)).value).toBe(2);
  });

  it("serves the last good value, marked stale, when the upstream fails", async () => {
    let t = 0;
    const cache = new TtlCache(10, () => t);
    await cache.wrap("k", 100, async () => "good");
    t = 500;
    const r = await cache.wrap("k", 100, async () => {
      throw new Error("down");
    });
    expect(r).toMatchObject({ value: "good", stale: true });
    t = 10_000; // past staleTtl (20 x ttl)
    await expect(
      cache.wrap("k", 100, async () => {
        throw new Error("down");
      }),
    ).rejects.toThrow("down");
  });

  it("evicts the oldest entries beyond capacity", async () => {
    const cache = new TtlCache(2);
    for (const k of ["a", "b", "c"]) await cache.wrap(k, 1000, async () => k);
    expect(cache.size).toBe(2);
    expect(cache.peek("a")).toBeUndefined();
    expect(cache.peek("c")?.value).toBe("c");
  });
});

describe("RateLimiter", () => {
  it("waits for a slot instead of exceeding the budget", async () => {
    let t = 0;
    const waits: number[] = [];
    const limiter = new RateLimiter(2, 120_000, () => t, async (ms) => {
      waits.push(ms);
      t += ms;
    });
    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();
    expect(waits.length).toBe(1);
    expect(waits[0]).toBeGreaterThanOrEqual(60_000);
  });
  it("gives up when the wait would be too long", async () => {
    const t = 0;
    const limiter = new RateLimiter(1, 1000, () => t, async () => {});
    await limiter.acquire();
    await expect(limiter.acquire()).rejects.toThrow("budget");
  });
});

function cgPool(over: { base: string; quote: string; dex?: string; reserve?: number; baseLiq?: number | null; quoteLiq?: number | null; fee?: number | null }): CgPool {
  return {
    id: `solana_${over.base}_${over.quote}`,
    type: "pool",
    attributes: {
      address: `${over.base}-${over.quote}`,
      name: `${over.base} / ${over.quote}`,
      pool_created_at: "2026-01-01T00:00:00Z",
      base_token_price_usd: 1,
      quote_token_price_usd: 1,
      reserve_in_usd: over.reserve ?? 1000,
      base_token_liquidity_usd: null,
      quote_token_liquidity_usd: null,
      pool_fee_percentage: over.fee ?? null,
      locked_liquidity_percentage: null,
      volume_usd: { h24: 10 },
    },
    relationships: {
      base_token: { data: { id: `solana_${over.base}`, type: "token" } },
      quote_token: { data: { id: `solana_${over.quote}`, type: "token" } },
      dex: { data: { id: over.dex ?? "raydium", type: "dex" } },
    },
  };
}

describe("mapPools", () => {
  const SOL = "So11111111111111111111111111111111111111112";
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

  it("uses composition when present and orients sides to the seller", () => {
    const p = cgPool({ base: USDC, quote: "TOK", reserve: 3000 });
    const comp = cgPool({ base: USDC, quote: "TOK" });
    comp.attributes.base_token_liquidity_usd = 1000;
    comp.attributes.quote_token_liquidity_usd = 2000;
    comp.attributes.pool_fee_percentage = 0.3;
    const m = mapPools("TOK", [p], new Map([[p.attributes.address, comp]]));
    expect(m.depths[0]).toMatchObject({ tokenSideUsd: 2000, quoteSideUsd: 1000, feeRate: 0.003, assumedBalanced: false });
    expect(m.views[0]!.counterSymbol).toBe("USDC");
  });

  it("splits reserve 50/50 without composition and flags it", () => {
    const m = mapPools("TOK", [cgPool({ base: "TOK", quote: SOL, reserve: 5000, dex: "orca" })], new Map());
    expect(m.depths[0]).toMatchObject({ tokenSideUsd: 2500, quoteSideUsd: 2500, assumedBalanced: true, concentrated: true });
  });

  it("excludes pools paired with another long-tail token and pools without the token", () => {
    const m = mapPools("TOK", [cgPool({ base: "TOK", quote: "MEME" }), cgPool({ base: "X", quote: SOL })], new Map());
    expect(m.depths).toHaveLength(0);
    expect(m.excluded).toHaveLength(1);
    expect(m.excluded[0]!.reason).toMatch(/long-tail/);
  });

  it("excludes pools with no receiving-side liquidity", () => {
    const m = mapPools("TOK", [cgPool({ base: "TOK", quote: SOL, reserve: 0 })], new Map());
    expect(m.excluded[0]!.reason).toMatch(/no liquidity/);
  });
});
