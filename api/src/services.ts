import { CoinGeckoClient, type FetchLike } from "./coingecko/client.js";
import { CoinGeckoData } from "./coingecko/data.js";
import type { Config } from "./config.js";
import { TtlCache } from "./lib/cache.js";
import { RateLimiter } from "./lib/limiter.js";
import { RiskService } from "./risk/service.js";
import { SolanaReader } from "./solana/rpc.js";
import { RWA_BY_MINT } from "./watchlist.js";

export interface Services {
  cache: TtlCache;
  limiter: RateLimiter;
  data: CoinGeckoData;
  solana: SolanaReader;
  risk: RiskService;
}

export function createServices(config: Config, opts: { fetch?: FetchLike; solana?: SolanaReader; now?: () => number } = {}): Services {
  const cache = new TtlCache(5000, opts.now);
  const limiter = new RateLimiter(config.CG_MAX_RPM);
  const client = new CoinGeckoClient({
    baseUrl: config.COINGECKO_BASE_URL,
    apiKey: config.COINGECKO_API_KEY,
    limiter,
    fetch: opts.fetch,
  });
  const data = new CoinGeckoData(client, cache);
  const solana = opts.solana ?? new SolanaReader(config.SOLANA_RPC_URL);
  const risk = new RiskService({ data, solana, cache, rwaByMint: RWA_BY_MINT, now: opts.now });
  return { cache, limiter, data, solana, risk };
}
