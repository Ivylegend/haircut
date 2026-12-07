import type { z } from "zod";
import { ApiError } from "../lib/errors.js";
import type { RateLimiter } from "../lib/limiter.js";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface CoinGeckoClientOptions {
  baseUrl: string;
  apiKey: string;
  limiter: RateLimiter;
  fetch?: FetchLike;
  timeoutMs?: number;
}

/**
 * Thin, validated client for the CoinGecko paid API.
 * Auth: x-cg-pro-api-key header on https://pro-api.coingecko.com/api/v3 (confirmed in the docs and
 * by the hackathon key email). The key is only ever placed in this header.
 */
export class CoinGeckoClient {
  private readonly fetchImpl: FetchLike;

  constructor(private readonly opts: CoinGeckoClientOptions) {
    this.fetchImpl = opts.fetch ?? ((url, init) => fetch(url, init));
  }

  async get<S extends z.ZodType>(path: string, schema: S, query: Record<string, string | number | boolean | undefined> = {}): Promise<z.infer<S>> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined) qs.set(k, String(v));
    const url = `${this.opts.baseUrl}${path}${qs.size ? `?${qs}` : ""}`;

    let lastStatus = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.opts.limiter.acquire();
      } catch {
        throw new ApiError(503, "upstream_rate_limited", "CoinGecko request budget is exhausted for this minute. Try again shortly.");
      }
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          headers: { "x-cg-pro-api-key": this.opts.apiKey, accept: "application/json" },
          signal: AbortSignal.timeout(this.opts.timeoutMs ?? 12_000),
        });
      } catch {
        lastStatus = 0;
        await backoff(attempt);
        continue;
      }
      lastStatus = res.status;
      if (res.ok) {
        const body: unknown = await res.json();
        const parsed = schema.safeParse(body);
        if (!parsed.success) {
          throw new ApiError(502, "upstream_unavailable", `CoinGecko returned an unexpected response for ${path.split("/").slice(0, 4).join("/")}.`, {
            issues: parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`),
          });
        }
        return parsed.data;
      }
      if (res.status === 404) throw new ApiError(404, "not_found", "CoinGecko has no data for this address.");
      if (res.status === 400 || res.status === 422) throw new ApiError(400, "invalid_input", "CoinGecko rejected the request parameters.");
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await backoff(attempt, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined);
        continue;
      }
      break; // 401/403 and other client errors are not retryable
    }
    if (lastStatus === 429) throw new ApiError(503, "upstream_rate_limited", "CoinGecko is rate limiting requests. Try again shortly.");
    throw new ApiError(502, "upstream_unavailable", `CoinGecko is unavailable (status ${lastStatus || "network error"}).`);
  }
}

function backoff(attempt: number, ms?: number) {
  return new Promise((r) => setTimeout(r, Math.min(ms ?? 400 * 2 ** attempt, 5000)));
}
