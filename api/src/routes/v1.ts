import { API_VERSION, type SearchResult, type WalletHolding, type WalletReport } from "@haircut/model";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApiError } from "../lib/errors.js";
import { QUOTE_ASSETS } from "../risk/quotes.js";
import type { Services } from "../services.js";
import { isSolanaAddress } from "../solana/rpc.js";
import { buildWatchlist } from "../watchlist.js";
import { loadValidation } from "../validation/store.js";

const WSOL = "So11111111111111111111111111111111111111112";
const Mint = z.string().trim().refine(isSolanaAddress, "Not a valid Solana address.");
const Size = z.coerce
  .number({ error: "size must be a number of US dollars" })
  .positive("size must be greater than zero")
  .max(1_000_000_000, "size must be at most 1,000,000,000")
  .default(10_000);

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new ApiError(400, "invalid_input", r.error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ` : "") + i.message).join("; "));
  }
  return r.data;
}

export const WATCHLIST_SIZES = [1_000, 10_000, 50_000, 100_000, 250_000];
const WALLET_ASSESS_LIMIT = 12;
const WALLET_MIN_VALUE_USD = 1;

export async function v1Routes(app: FastifyInstance, { services }: { services: Services }) {
  const { risk, data, solana } = services;

  app.get("/v1/risk/:mint", async (req) => {
    const { mint } = parse(z.object({ mint: Mint }), req.params);
    const { size } = parse(z.object({ size: Size }), req.query);
    return risk.report(mint, size);
  });

  app.post("/v1/risk/batch", async (req) => {
    const body = parse(
      z.object({
        items: z
          .array(z.object({ mint: Mint, size: Size }))
          .min(1, "items must contain at least one entry")
          .max(20, "items may contain at most 20 entries"),
      }),
      req.body,
    );
    const results = await Promise.all(
      body.items.map(async (item) => {
        try {
          return { mint: item.mint, ok: true as const, report: await risk.report(item.mint, item.size) };
        } catch (err) {
          const e = err instanceof ApiError ? err : new ApiError(500, "internal", "Unexpected error.");
          return { mint: item.mint, ok: false as const, error: { error: e.code, message: e.message } };
        }
      }),
    );
    return { apiVersion: API_VERSION, generatedAt: new Date().toISOString(), results };
  });

  app.get("/v1/search", async (req) => {
    const { q } = parse(z.object({ q: z.string().trim().min(1, "q is required").max(64) }), req.query);
    if (isSolanaAddress(q)) {
      const t = await data.token(q).catch(() => null);
      const result: SearchResult[] = t
        ? [{ mint: q, name: t.value.name, symbol: t.value.symbol, imageUrl: t.value.image_url ?? null, liquidityUsd: t.value.total_reserve_in_usd ?? 0 }]
        : [{ mint: q, name: null, symbol: null, imageUrl: null, liquidityUsd: 0 }];
      return { apiVersion: API_VERSION, query: q, results: result };
    }
    const res = await data.searchPools(q);
    const meta = new Map<string, { name: string | null; symbol: string | null; imageUrl: string | null }>();
    for (const inc of res.value.included ?? []) {
      if (inc.type === "token" && inc.attributes.address)
        meta.set(inc.attributes.address, { name: inc.attributes.name ?? null, symbol: inc.attributes.symbol ?? null, imageUrl: inc.attributes.image_url ?? null });
    }
    // Rank by usable depth, the same rule the model uses: only pools whose other side is SOL, liquid-staked SOL or a
    // stablecoin count, and each counts only the USD on that side, which is what a seller receives. Copycat tokens
    // often report a huge reserve that is almost all their own token at an inflated price; they list with little
    // or no depth. Without composition data, half the reserve stands in for the receivable side.
    const liq = new Map<string, number>();
    for (const p of res.value.data) {
      const ids = [p.relationships.base_token?.data?.id, p.relationships.quote_token?.data?.id].map((id) => id?.replace(/^solana_/, "") ?? "");
      const [base, quote] = ids as [string, string];
      const target = QUOTE_ASSETS[quote] ? base : QUOTE_ASSETS[base] ? quote : base;
      if (!target || QUOTE_ASSETS[target]) continue;
      const usable = Boolean(QUOTE_ASSETS[quote]) !== Boolean(QUOTE_ASSETS[base]);
      const comp = res.value.composition.get(p.attributes.address);
      const receivable = QUOTE_ASSETS[quote] ? comp?.attributes.quote_token_liquidity_usd : comp?.attributes.base_token_liquidity_usd;
      const depth = usable ? (receivable ?? (p.attributes.reserve_in_usd ?? 0) / 2) : 0;
      liq.set(target, (liq.get(target) ?? 0) + depth);
    }
    const needle = q.toLowerCase();
    const results: SearchResult[] = [...liq.entries()]
      .map(([mint, liquidityUsd]) => ({ mint, liquidityUsd, ...(meta.get(mint) ?? { name: null, symbol: null, imageUrl: null }) }))
      .sort((a, b) => {
        const exact = (r: SearchResult) => (r.symbol?.toLowerCase() === needle || r.name?.toLowerCase() === needle ? 1 : 0);
        return exact(b) - exact(a) || b.liquidityUsd - a.liquidityUsd;
      })
      .slice(0, 8);
    return { apiVersion: API_VERSION, query: q, results };
  });

  app.get("/v1/wallet/:owner", async (req): Promise<WalletReport> => {
    const { owner } = parse(z.object({ owner: Mint }), req.params);
    const notes: string[] = [];
    const [tokenHoldings, sol] = await Promise.all([solana.getHoldings(owner), solana.getSolBalance(owner).catch(() => null)]);
    if (sol === null) notes.push("SOL balance could not be read.");
    const holdings = [...tokenHoldings];
    // Native SOL is valued and assessed as wrapped SOL, the same asset in a pool.
    if (sol !== null && sol > 0) {
      const wsol = holdings.find((h) => h.mint === WSOL);
      if (wsol) wsol.amount += sol;
      else holdings.push({ mint: WSOL, amount: sol, decimals: 9 });
    }
    const mints = holdings.map((h) => h.mint);
    const prices = mints.length ? (await data.tokenPrices(mints)).value : {};

    const rows: WalletHolding[] = holdings.map((h) => {
      const price = prices[h.mint] ?? null;
      return {
        mint: h.mint,
        symbol: QUOTE_ASSETS[h.mint] ?? null,
        name: null,
        imageUrl: null,
        amount: h.amount,
        priceUsd: price,
        valueUsd: price !== null ? price * h.amount : null,
        lendableUsd: null,
        totalHaircut: null,
        tier: null,
        confidence: null,
        notAssessed: price === null ? "No onchain price on CoinGecko, so there is no value to lend against." : null,
      };
    });
    rows.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));

    for (const r of rows) {
      const ref = QUOTE_ASSETS[r.mint];
      if (ref) {
        r.name = ref;
        r.notAssessed = "Reference asset: Haircut measures sale proceeds in SOL and stablecoins, so it does not haircut them.";
      }
    }
    const toAssess = rows
      .filter((r) => !r.notAssessed && r.valueUsd !== null && r.valueUsd >= WALLET_MIN_VALUE_USD)
      .slice(0, WALLET_ASSESS_LIMIT);
    for (const r of rows) {
      if (r.notAssessed) continue;
      if (r.valueUsd !== null && r.valueUsd < WALLET_MIN_VALUE_USD) r.notAssessed = `Worth under $${WALLET_MIN_VALUE_USD}; not assessed.`;
      else if (r.valueUsd !== null && !toAssess.includes(r)) r.notAssessed = `Only the ${WALLET_ASSESS_LIMIT} largest holdings are assessed per request.`;
    }
    await Promise.all(
      toAssess.map(async (r) => {
        try {
          const rep = await risk.report(r.mint, r.valueUsd as number);
          r.symbol = rep.token.symbol ?? r.symbol;
          r.name = rep.token.name;
          r.imageUrl = rep.token.imageUrl;
          if (rep.assessment) {
            r.lendableUsd = rep.assessment.lendableValueUsd;
            r.totalHaircut = rep.assessment.totalHaircut;
            r.tier = rep.assessment.tier;
            r.confidence = rep.assessment.confidence;
          } else r.notAssessed = rep.insufficient?.message ?? "Not enough data.";
        } catch (err) {
          r.notAssessed = err instanceof ApiError ? err.message : "Assessment failed.";
        }
      }),
    );

    const assessed = rows.filter((r) => r.lendableUsd !== null);
    return {
      apiVersion: API_VERSION,
      owner,
      generatedAt: new Date().toISOString(),
      solBalance: sol,
      holdings: rows,
      totals: {
        headlineUsd: assessed.reduce((a, r) => a + (r.valueUsd ?? 0), 0),
        lendableUsd: assessed.reduce((a, r) => a + (r.lendableUsd ?? 0), 0),
        referenceUsd: rows.filter((r) => QUOTE_ASSETS[r.mint]).reduce((a, r) => a + (r.valueUsd ?? 0), 0),
        assessedCount: assessed.length,
        unassessedCount: rows.length - assessed.length,
      },
      notes,
    };
  });

  app.get("/v1/watchlist", async (req) => {
    const { size } = parse(
      z.object({
        size: z.coerce
          .number()
          .refine((n) => WATCHLIST_SIZES.includes(n), `size must be one of ${WATCHLIST_SIZES.join(", ")}`)
          .default(10_000),
      }),
      req.query,
    );
    return buildWatchlist(risk, size);
  });

  app.get("/v1/validation", async () => loadValidation());
}
