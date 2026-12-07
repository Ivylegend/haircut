import { API_VERSION, assess, DEFAULT_PARAMS, type ModelInput, type ReferencePrice, type RiskReport, type SourceStamp, valueAtRisk } from "@haircut/model";
import type { CoinGeckoData } from "../coingecko/data.js";
import { ENDPOINTS } from "../coingecko/data.js";
import type { Cached, TtlCache } from "../lib/cache.js";
import { ApiError } from "../lib/errors.js";
import type { MintReading, SolanaReader } from "../solana/rpc.js";
import { mapPools } from "./pools.js";
import { QUOTE_ASSETS } from "./quotes.js";

const iso = (ms: number) => new Date(ms).toISOString();

export interface RiskServiceDeps {
  data: CoinGeckoData;
  solana: SolanaReader;
  cache: TtlCache;
  /** Mints of tokenized real-world assets mapped to their CoinGecko RWA id, for a reference price. */
  rwaByMint: Record<string, string>;
  now?: () => number;
}

function settled<T>(r: PromiseSettledResult<T>): T | null {
  return r.status === "fulfilled" ? r.value : null;
}

function reasonOf(r: PromiseSettledResult<unknown>): ApiError | null {
  if (r.status === "fulfilled") return null;
  return r.reason instanceof ApiError ? r.reason : new ApiError(502, "upstream_unavailable", "Upstream request failed.");
}

export class RiskService {
  private readonly now: () => number;

  constructor(private readonly deps: RiskServiceDeps) {
    this.now = deps.now ?? Date.now;
  }

  private mint(mint: string): Promise<Cached<MintReading | null>> {
    return this.deps.cache.wrap(`mint:${mint}`, 30 * 60_000, () => this.deps.solana.getMint(mint));
  }

  private largest(mint: string, supplyRaw: string) {
    return this.deps.cache.wrap(`largest:${mint}`, 30 * 60_000, () => this.deps.solana.getLargestAccounts(mint, supplyRaw));
  }

  async report(mint: string, sizeUsd: number): Promise<RiskReport> {
    const { data } = this.deps;
    const [tokenR, poolsR, infoR, closesR, mintR] = await Promise.allSettled([
      data.token(mint),
      data.pools(mint),
      data.info(mint),
      data.dailyCloses(mint),
      this.mint(mint),
    ]);

    const token = settled(tokenR);
    const mintReading = settled(mintR);
    const tokenErr = reasonOf(tokenR);

    // An address CoinGecko does not know and Solana says is not a mint: a clean 404.
    if (!token && tokenErr?.code === "not_found" && mintReading && mintReading.value === null) {
      throw new ApiError(404, "not_found", "This address is not a Solana token mint, or it has never traded.");
    }
    // Upstream fully down and nothing cached: surface the upstream error.
    if (!token && tokenErr && tokenErr.code !== "not_found") throw tokenErr;

    const pools = settled(poolsR);
    const info = settled(infoR);
    let closes = settled(closesR);
    const notes: string[] = [];
    const sources: SourceStamp[] = [];
    const stamp = (name: string, endpoint: string, provider: SourceStamp["provider"], c: Cached<unknown> | null) => {
      if (c) sources.push({ name, endpoint, provider, fetchedAt: iso(c.fetchedAt), stale: c.stale });
    };
    stamp("Token price and market data", ENDPOINTS.token, "GeckoTerminal via CoinGecko", token);
    stamp("Pools and per-side liquidity", `${ENDPOINTS.tokenPools} + ${ENDPOINTS.poolsMulti}`, "GeckoTerminal via CoinGecko", pools);
    stamp("Holders, authorities and GT Score", ENDPOINTS.tokenInfo, "GeckoTerminal via CoinGecko", info);
    stamp("Daily OHLCV", ENDPOINTS.tokenOhlcv, "GeckoTerminal via CoinGecko", closes);
    stamp("Mint account (authorities, supply)", "getAccountInfo", "Solana RPC", mintReading);

    // Onchain: RPC is authoritative; CoinGecko's flags are the fallback.
    let mintAuthorityActive: boolean | null = null;
    let freezeAuthorityActive: boolean | null = null;
    let onchain: RiskReport["onchain"];
    const m = mintReading?.value ?? null;
    if (m) {
      mintAuthorityActive = m.mintAuthority !== null;
      freezeAuthorityActive = m.freezeAuthority !== null;
      let largestShare: number | null = null;
      try {
        const l = await this.largest(mint, m.supplyRaw);
        largestShare = l.value.top10Share;
        stamp("Largest token accounts", "getTokenLargestAccounts", "Solana RPC", l);
      } catch {
        notes.push("The Solana RPC did not return the largest token accounts; holder concentration uses CoinGecko holder data only.");
      }
      onchain = {
        ok: true,
        program: m.program,
        decimals: m.decimals,
        supply: m.supply,
        mintAuthority: m.mintAuthority,
        freezeAuthority: m.freezeAuthority,
        largestAccountsTop10Share: largestShare,
        readAt: iso(mintReading!.fetchedAt),
      };
    } else {
      const msg =
        mintR.status === "rejected"
          ? "The Solana RPC did not respond, so mint and freeze authority come from CoinGecko token info instead."
          : "Solana did not return a token mint at this address.";
      onchain = { ok: false, message: msg };
      notes.push(msg);
      const flag = (v: string | null | undefined) => (v === "yes" ? true : v === "no" ? false : null);
      mintAuthorityActive = flag(info?.value.mint_authority);
      freezeAuthorityActive = flag(info?.value.freeze_authority);
    }

    const mapped = pools ? mapPools(mint, pools.value.pools, pools.value.composition) : { depths: [], views: [], excluded: [] };
    if (!pools) notes.push("Pool data could not be fetched from CoinGecko.");
    if (mapped.excluded.length)
      notes.push(`${mapped.excluded.length} pool${mapped.excluded.length === 1 ? " was" : "s were"} left out because the other side is not SOL, a liquid-staked SOL or a stablecoin.`);

    // The token-level series follows the token's most liquid pool, which may be paired with a
    // non-accepted asset or be new. If it is short, use the deepest accepted pool's own history.
    const minReturns = DEFAULT_PARAMS.volatility.minReturns;
    const deepest = mapped.depths[0];
    if ((closes?.value.length ?? 0) <= minReturns && deepest) {
      try {
        const alt = await data.poolDailyCloses(deepest.id, mint);
        if (alt.value.length > (closes?.value.length ?? 0)) {
          closes = alt;
          notes.push(`Volatility uses daily candles from the deepest accepted pool (${deepest.name}) because the token-level series was short.`);
          stamp("Daily OHLCV (deepest pool)", ENDPOINTS.poolOhlcv, "GeckoTerminal via CoinGecko", alt);
        }
      } catch {
        notes.push("Pool-level price history was unavailable.");
      }
    }

    // Reference prices from other CoinGecko sources.
    const references: ReferencePrice[] = [];
    const coinId = token?.value.coingecko_coin_id ?? null;
    if (coinId) {
      try {
        const mp = await data.marketPrice(coinId);
        if (mp.value) {
          references.push({ source: "CoinGecko aggregated market price", priceUsd: mp.value.usd });
          stamp("Aggregated market price", ENDPOINTS.simplePrice, "CoinGecko", mp);
        }
      } catch {
        notes.push("CoinGecko's aggregated market price was unavailable.");
      }
    }
    const rwaId = this.deps.rwaByMint[mint];
    if (rwaId) {
      try {
        const r = await data.rwaPrice(rwaId);
        if (r.value) {
          references.push({ source: `CoinGecko tokenized price for ${r.value.name} across issuers`, priceUsd: r.value.usd });
          stamp("Tokenized asset reference price", ENDPOINTS.rwa, "CoinGecko", r);
        }
      } catch {
        notes.push("The tokenized-asset reference price was unavailable.");
      }
    }

    const createdTimes = mapped.depths.map((p) => p.createdAt).filter((t): t is number => t !== null);
    const nowS = this.now() / 1000;
    const ageDays = createdTimes.length ? (nowS - Math.min(...createdTimes)) / 86_400 : null;
    const top10 = info?.value.holders?.distribution_percentage?.top_10;
    const top10HolderShare = top10 !== null && top10 !== undefined ? top10 / 100 : null;
    const marketFetched = [token?.fetchedAt, pools?.fetchedAt].filter((x): x is number => x !== undefined);
    const dataAgeSeconds = marketFetched.length ? (this.now() - Math.min(...marketFetched)) / 1000 : 0;

    const input: ModelInput = {
      priceUsd: token?.value.price_usd ?? null,
      pools: mapped.depths,
      dailyCloses: closes?.value ?? [],
      top10HolderShare,
      mintAuthorityActive,
      freezeAuthorityActive,
      ageDays,
      referencePrices: references,
      dataAgeSeconds,
    };

    const referenceAsset = QUOTE_ASSETS[mint];
    const result = referenceAsset
      ? ({
          ok: false,
          reason: "reference_asset",
          message: `${referenceAsset} is one of the assets Haircut measures sale proceeds in (SOL, liquid-staked SOL and major stablecoins), so it is not given a haircut. Haircut models long-tail collateral.`,
        } as const)
      : assess(input, sizeUsd);
    const vol = valueAtRisk(input.dailyCloses.map((c) => c.close), DEFAULT_PARAMS.volatility);
    const minOf = (xs: (number | undefined)[]) => {
      const v = xs.filter((x): x is number => x !== undefined);
      return v.length ? iso(Math.min(...v)) : null;
    };

    if (!token) notes.push("CoinGecko has no market data for this token yet.");

    return {
      apiVersion: API_VERSION,
      mint,
      generatedAt: iso(this.now()),
      sizeUsd,
      token: {
        name: token?.value.name ?? null,
        symbol: token?.value.symbol ?? null,
        imageUrl: token?.value.image_url && !token.value.image_url.includes("missing") ? token.value.image_url : null,
        coingeckoId: coinId,
        priceUsd: token?.value.price_usd ?? null,
        marketCapUsd: token?.value.market_cap_usd ?? null,
        fdvUsd: token?.value.fdv_usd ?? null,
        volume24hUsd: token?.value.volume_usd?.h24 ?? null,
        gtScore: info?.value.gt_score ?? null,
      },
      asOf: {
        market: minOf([token?.fetchedAt, pools?.fetchedAt]),
        info: info ? iso(info.fetchedAt) : null,
        ohlcv: closes ? iso(closes.fetchedAt) : null,
        onchain: mintReading ? iso(mintReading.fetchedAt) : null,
      },
      stale: sources.some((s) => s.stale),
      sources,
      onchain,
      holders: {
        top10Share: top10HolderShare,
        count: info?.value.holders?.count ?? null,
        source: top10HolderShare !== null ? "CoinGecko token info (holder distribution)" : null,
      },
      volatility: vol ? { sigmaDaily: vol.sigmaDaily, returns: vol.returns } : null,
      pools: mapped.views,
      excludedPools: mapped.excluded,
      references,
      input,
      assessment: result.ok ? result.assessment : null,
      insufficient: result.ok ? null : { reason: result.reason, message: result.message },
      notes,
    };
  }
}
