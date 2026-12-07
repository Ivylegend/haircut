/** One liquidity pool where the token can be sold. All values in USD at the time of the snapshot. */
export interface PoolDepth {
  id: string;
  name: string;
  dex: string;
  /** USD value of the token's own reserve in the pool (the side the seller adds to). */
  tokenSideUsd: number;
  /** USD value of the other reserve (the side the seller receives). */
  quoteSideUsd: number;
  /** Swap fee as a fraction (0.0025 = 0.25%). Null when the source does not report it. */
  feeRate: number | null;
  /** True when per-side balances were unavailable and reserve_in_usd was split 50/50. */
  assumedBalanced: boolean;
  /** Share of the pool's liquidity reported as locked, 0..1. Null when unknown. */
  lockedShare: number | null;
  /** Token price implied by this pool, USD. */
  priceUsd: number | null;
  /** Pool creation time, unix seconds. */
  createdAt: number | null;
  /** True for concentrated-liquidity pools, where constant-product is an approximation. */
  concentrated: boolean;
}

export interface ReferencePrice {
  /** Human-readable source, e.g. "CoinGecko aggregated market price". */
  source: string;
  priceUsd: number;
}

export interface ModelInput {
  /** The quoted price the position is marked at, USD. */
  priceUsd: number | null;
  pools: PoolDepth[];
  /** Daily closes in ascending time order (unix seconds, USD). */
  dailyCloses: { t: number; close: number }[];
  /** Share of supply held by the 10 largest holders, 0..1. Null when unknown. */
  top10HolderShare: number | null;
  /** Null when the mint account could not be read. */
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  /** Age of the token's oldest pool in days. Null when unknown. */
  ageDays: number | null;
  /** Independent prices to cross-check the pool price against. */
  referencePrices: ReferencePrice[];
  /** Age in seconds of the oldest piece of market data used. */
  dataAgeSeconds: number;
}

export type FactorKey = "slippage" | "volatility" | "concentration" | "authorityAge" | "dispersion";

export interface Factor {
  key: FactorKey;
  label: string;
  /** Fraction of value removed by this factor, 0..1. */
  haircut: number;
  /** Share of the total haircut attributed to this factor (sums to the total haircut). */
  contribution: number;
  /** One-sentence explanation with the numbers that drove it. */
  explanation: string;
  /** True when the factor used a documented default because data was missing. */
  usedDefault: boolean;
}

export type Tier = "A" | "B" | "C" | "D" | "E";
export type Confidence = "high" | "medium" | "low";

export interface ConfidenceReason {
  severity: "minor" | "major";
  message: string;
}

export interface SaleRoute {
  poolId: string;
  sizeUsd: number;
  proceedsUsd: number;
}

export interface Assessment {
  sizeUsd: number;
  quotedValueUsd: number;
  /** What the position would fetch if sold now across the listed pools. */
  realizableValueUsd: number;
  priceImpact: number;
  totalHaircut: number;
  factors: Factor[];
  tier: Tier;
  /** Max loan as a fraction of quoted value. */
  maxLtv: number;
  liquidationThreshold: number;
  /** maxLtv * quoted value. */
  lendableValueUsd: number;
  confidence: Confidence;
  confidenceReasons: ConfidenceReason[];
  route: SaleRoute[];
}

export type AssessResult =
  | { ok: true; assessment: Assessment }
  | { ok: false; reason: "no_price" | "no_pools" | "no_depth" | "invalid_size"; message: string };
