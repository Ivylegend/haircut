import type { RiskReport, SearchResult, WalletReport, WatchlistRow } from "@haircut/model";

/** Public base URL of the Haircut API. Not a secret. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

export interface ApiFailure {
  ok: false;
  status: number;
  error: string;
  message: string;
}
export type ApiResult<T> = { ok: true; data: T } | ApiFailure;

/** Every call returns a result instead of throwing, so each page can design its own error state. */
export async function apiGet<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      cache: "no-store",
      headers: { accept: "application/json", ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(init?.timeoutMs ?? 45_000),
    });
  } catch {
    return {
      ok: false,
      status: 0,
      error: "network",
      message: "The Haircut API could not be reached. Check your connection and try again.",
    };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // fall through with null body
  }
  if (res.ok) return { ok: true, data: body as T };
  const b = (body ?? {}) as { error?: string; message?: string };
  return {
    ok: false,
    status: res.status,
    error: b.error ?? "error",
    message: b.message ?? `The API returned status ${res.status}.`,
  };
}

export const api = {
  risk: (mint: string, size: number) => apiGet<RiskReport>(`/v1/risk/${encodeURIComponent(mint)}?size=${size}`),
  search: (q: string) => apiGet<{ results: SearchResult[] }>(`/v1/search?q=${encodeURIComponent(q)}`, { timeoutMs: 15_000 }),
  watchlist: (size: number) =>
    apiGet<{ sizeUsd: number; builtAt: string; previousBuiltAt: string | null; rows: WatchlistRow[] }>(`/v1/watchlist?size=${size}`, {
      timeoutMs: 90_000,
    }),
  wallet: (owner: string) => apiGet<WalletReport>(`/v1/wallet/${encodeURIComponent(owner)}`, { timeoutMs: 90_000 }),
  validation: () => apiGet<ValidationReport>("/v1/validation"),
};

export interface ValidationCase {
  mint: string;
  symbol: string | null;
  name: string | null;
  /** The close the model was rebuilt on (YYYY-MM-DD). */
  asOf: string;
  priceAtAsOf: number;
  volBuffer: number;
  totalHaircut: number;
  tier: string;
  maxLtv: number;
  liquidationThreshold: number;
  /** Largest fall from the asOf close over the next 30 days. */
  drawdown30d: number;
  triggerDay: number | null;
  /** Liquidation proceeds divided by the loan. Below 1 means the lender lost money. */
  recovery: number | null;
  outcome: "declined" | "untouched" | "liquidated" | "breach";
}

export interface ValidationReport {
  generatedAt: string;
  sizeUsd: number;
  method: string[];
  sample: { considered: number; included: number; excluded: { mint: string; symbol: string | null; reason: string }[] };
  varBacktest: {
    observations: number;
    exceedances: number;
    expected: number;
    rate: number;
    kupiecPValue: number | null;
    perToken: { mint: string; symbol: string | null; observations: number; exceedances: number; firstDay: string; lastDay: string }[];
  };
  falls: {
    episodes: number;
    loansMade: number;
    declined: number;
    untouched: number;
    liquidated: number;
    breach: number;
    breachRate: number | null;
    cases: ValidationCase[];
  };
  caveats: string[];
}
