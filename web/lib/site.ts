/** The public origin of the web app, for absolute links in share cards, Solana Actions and metadata. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")
).replace(/\/$/, "");

/** Position sizes accepted in links and share cards: positive and at most $1B, otherwise the default. */
export function parseSize(raw: string | string[] | null | undefined, fallback = 10_000): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(n) && n > 0 && n <= 1_000_000_000 ? n : fallback;
}

export const tokenPath = (mint: string, size: number) => `/t/${mint}?size=${Math.round(size)}`;
