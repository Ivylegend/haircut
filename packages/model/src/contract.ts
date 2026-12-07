/**
 * The public API contract (v1), shared by /api and /web. Types only, no runtime code.
 * docs/api and the OpenAPI document describe the same shapes.
 */
import type { Assessment, ModelInput, ReferencePrice } from "./types.js";

export const API_VERSION = "1";

export interface SourceStamp {
  /** What the data is, in plain words. */
  name: string;
  /** Endpoint or RPC method it came from. */
  endpoint: string;
  provider: "CoinGecko" | "GeckoTerminal via CoinGecko" | "Solana RPC";
  fetchedAt: string;
  stale: boolean;
}

export interface PoolView {
  address: string;
  name: string;
  dex: string;
  dexName: string;
  /** Symbol of the asset the seller receives. */
  counterSymbol: string;
  /** Model depth: USD value of the receiving side. */
  depthUsd: number;
  tokenSideUsd: number;
  feeRate: number | null;
  lockedShare: number | null;
  concentrated: boolean;
  assumedBalanced: boolean;
  createdAt: string | null;
  volume24hUsd: number | null;
  priceUsd: number | null;
}

export interface ExcludedPool {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number | null;
  reason: string;
}

export type OnchainView =
  | {
      ok: true;
      program: string;
      decimals: number;
      supply: number;
      mintAuthority: string | null;
      freezeAuthority: string | null;
      /** Share of supply in the 10 largest token accounts per RPC (includes pool vaults). */
      largestAccountsTop10Share: number | null;
      readAt: string;
    }
  | { ok: false; message: string };

export interface TokenView {
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  coingeckoId: string | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  volume24hUsd: number | null;
  gtScore: number | null;
}

export interface RiskReport {
  apiVersion: typeof API_VERSION;
  mint: string;
  generatedAt: string;
  sizeUsd: number;
  token: TokenView;
  /** Oldest fetch time for each kind of data. */
  asOf: { market: string | null; info: string | null; ohlcv: string | null; onchain: string | null };
  /** True when any source was served from cache after an upstream failure. */
  stale: boolean;
  sources: SourceStamp[];
  onchain: OnchainView;
  holders: { top10Share: number | null; count: number | null; source: string | null };
  volatility: { sigmaDaily: number; returns: number } | null;
  pools: PoolView[];
  excludedPools: ExcludedPool[];
  references: ReferencePrice[];
  /** Exactly what the model was given, so any client can recompute at another size. */
  input: ModelInput;
  assessment: Assessment | null;
  /** Set when there is not enough data for a number. */
  insufficient: { reason: string; message: string } | null;
  /** Plain-language notes about data quality or fallbacks. */
  notes: string[];
}

export interface SearchResult {
  mint: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  /** Total reserve of accepted pools found by the search, USD. */
  liquidityUsd: number;
}

export interface WatchlistRow {
  mint: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  kind: "crypto" | "tokenized";
  priceUsd: number | null;
  depthUsd: number | null;
  totalHaircut: number | null;
  tier: string | null;
  maxLtv: number | null;
  confidence: string | null;
  /** Change in total haircut since the previous fetch of this row, in fraction points. */
  haircutChange: number | null;
  previousAt: string | null;
  insufficient: string | null;
  asOf: string;
}

export interface WalletHolding {
  mint: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  amount: number;
  priceUsd: number | null;
  valueUsd: number | null;
  lendableUsd: number | null;
  totalHaircut: number | null;
  tier: string | null;
  confidence: string | null;
  /** Why the model did not produce a number for this holding. */
  notAssessed: string | null;
}

export interface WalletReport {
  apiVersion: typeof API_VERSION;
  owner: string;
  generatedAt: string;
  solBalance: number | null;
  holdings: WalletHolding[];
  totals: {
    /** Headline value of the holdings the model assessed. */
    headlineUsd: number;
    lendableUsd: number;
    /** Value held in reference assets (SOL, liquid-staked SOL, stablecoins), listed but not haircut. */
    referenceUsd: number;
    assessedCount: number;
    unassessedCount: number;
  };
  notes: string[];
}
