import type { PoolDepth, SaleRoute } from "./types.js";

/**
 * Depth used for a pool: the USD value of the side the seller RECEIVES (the quote side).
 *
 * In a constant-product pool both sides are worth the same, so this equals the token side. For
 * concentrated or unbalanced pools the quote side is the binding constraint: a seller can never
 * receive more than it holds. Modelling the pool as constant-product with depth V = quote side keeps
 * the starting price equal to the pool price and caps proceeds at V.
 */
export function poolDepthUsd(pool: PoolDepth): number {
  return Number.isFinite(pool.quoteSideUsd) && pool.quoteSideUsd > 0 ? pool.quoteSideUsd : 0;
}

export function poolFee(pool: PoolDepth, defaultFeeRate: number): number {
  const f = pool.feeRate ?? defaultFeeRate;
  return Math.min(Math.max(f, 0), 0.99);
}

/**
 * Constant-product sale with the fee taken on input.
 * Selling s USD of token into depth V with fee f: proceeds = V * g*s / (V + g*s), g = 1 - f.
 * With f = 0 this is the textbook V*s/(V+s), and price impact is s/(V+s).
 */
export function cpmmProceeds(depthUsd: number, sizeUsd: number, feeRate = 0): number {
  if (!(depthUsd > 0) || !(sizeUsd > 0)) return 0;
  const g = 1 - feeRate;
  return (depthUsd * g * sizeUsd) / (depthUsd + g * sizeUsd);
}

/** Price impact of a single-pool sale, ignoring fees: s / (V + s). */
export function cpmmPriceImpact(depthUsd: number, sizeUsd: number): number {
  if (!(sizeUsd > 0)) return 0;
  if (!(depthUsd > 0)) return 1;
  return sizeUsd / (depthUsd + sizeUsd);
}

interface Leg {
  id: string;
  depth: number;
  g: number;
}

/** Amount routed to one pool when the marginal price everywhere is lambda. */
function legSize(leg: Leg, lambda: number): number {
  if (lambda >= leg.g) return 0;
  return (leg.depth * (Math.sqrt(leg.g / lambda) - 1)) / leg.g;
}

/**
 * Optimal split of a sale across pools: route so every pool used ends at the same marginal price.
 *
 * For pool i, marginal proceeds per extra dollar sold are m_i(s) = V_i^2 g_i / (V_i + g_i s)^2.
 * Setting m_i = lambda gives s_i = V_i (sqrt(g_i / lambda) - 1) / g_i (zero if lambda >= g_i).
 * Total routed size falls monotonically as lambda rises, so lambda is found by bisection.
 * Because proceeds are concave in each s_i, equal marginal prices maximise total proceeds.
 */
export function routeSale(
  pools: PoolDepth[],
  sizeUsd: number,
  defaultFeeRate: number,
): { proceedsUsd: number; route: SaleRoute[] } {
  const legs: Leg[] = pools
    .map((p) => ({ id: p.id, depth: poolDepthUsd(p), g: 1 - poolFee(p, defaultFeeRate) }))
    .filter((l) => l.depth > 0 && l.g > 0);
  if (!(sizeUsd > 0) || legs.length === 0) {
    return { proceedsUsd: 0, route: [] };
  }

  const total = (lambda: number) => legs.reduce((acc, l) => acc + legSize(l, lambda), 0);
  let hi = Math.max(...legs.map((l) => l.g)); // total(hi) = 0
  let lo = hi / 2;
  while (total(lo) < sizeUsd) lo /= 2; // total(lo) >= size; terminates since total -> inf as lambda -> 0
  for (let i = 0; i < 200 && hi - lo > hi * 1e-15; i++) {
    const mid = (lo + hi) / 2;
    if (total(mid) >= sizeUsd) lo = mid;
    else hi = mid;
  }

  const raw = legs.map((l) => legSize(l, lo));
  const rawSum = raw.reduce((a, b) => a + b, 0);
  const scale = rawSum > 0 ? sizeUsd / rawSum : 0; // removes bisection residue so legs sum exactly
  const route: SaleRoute[] = legs
    .map((l, i) => {
      const s = (raw[i] ?? 0) * scale;
      return { poolId: l.id, sizeUsd: s, proceedsUsd: cpmmProceeds(l.depth, s, 1 - l.g) };
    })
    .filter((r) => r.sizeUsd > 0);
  const proceedsUsd = route.reduce((acc, r) => acc + r.proceedsUsd, 0);
  return { proceedsUsd, route };
}

/** Proceeds at a set of sizes, for the proceeds-versus-size curve. */
export function proceedsCurve(
  pools: PoolDepth[],
  sizesUsd: number[],
  defaultFeeRate: number,
): { sizeUsd: number; proceedsUsd: number; slippage: number }[] {
  return sizesUsd.map((s) => {
    const { proceedsUsd } = routeSale(pools, s, defaultFeeRate);
    return { sizeUsd: s, proceedsUsd, slippage: s > 0 ? 1 - proceedsUsd / s : 0 };
  });
}

/** Geometrically spaced sizes between min and max, inclusive. */
export function geometricSizes(minUsd: number, maxUsd: number, count: number): number[] {
  if (count < 2 || !(minUsd > 0) || !(maxUsd > minUsd)) return [minUsd];
  const r = Math.pow(maxUsd / minUsd, 1 / (count - 1));
  return Array.from({ length: count }, (_, i) => minUsd * Math.pow(r, i));
}
