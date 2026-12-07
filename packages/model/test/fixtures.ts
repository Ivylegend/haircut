import type { ModelInput, PoolDepth } from "../src/index.js";

export function pool(id: string, depth: number, over: Partial<PoolDepth> = {}): PoolDepth {
  return {
    id,
    name: id,
    dex: "raydium",
    tokenSideUsd: depth,
    quoteSideUsd: depth,
    feeRate: 0,
    assumedBalanced: false,
    lockedShare: null,
    priceUsd: 1,
    createdAt: null,
    concentrated: false,
    ...over,
  };
}

/** 31 closes with alternating +a / -a log returns: mean 0, sigma = a * sqrt(30/29). */
export function alternatingCloses(a: number, n = 31): { t: number; close: number }[] {
  const out: { t: number; close: number }[] = [];
  let price = 1;
  for (let i = 0; i < n; i++) {
    if (i > 0) price *= Math.exp(i % 2 === 1 ? a : -a);
    out.push({ t: 1_790_000_000 + i * 86_400, close: price });
  }
  return out;
}

export function baseInput(over: Partial<ModelInput> = {}): ModelInput {
  return {
    priceUsd: 1,
    pools: [pool("p1", 1_000_000)],
    dailyCloses: alternatingCloses(0.05),
    top10HolderShare: 0.2,
    mintAuthorityActive: false,
    freezeAuthorityActive: false,
    ageDays: 400,
    referencePrices: [{ source: "CoinGecko aggregated market price", priceUsd: 1 }],
    dataAgeSeconds: 30,
    ...over,
  };
}
