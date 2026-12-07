import { z } from "zod";

/** CoinGecko returns most numbers as decimal strings. Parse to number, null when absent or invalid. */
export const num = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number.parseFloat(v);
    return Number.isFinite(n) ? n : null;
  });

const rel = z.object({ data: z.object({ id: z.string(), type: z.string() }).nullable().optional() }).optional();

export const PoolSchema = z.object({
  id: z.string(),
  type: z.literal("pool"),
  attributes: z.object({
    address: z.string(),
    name: z.string(),
    pool_created_at: z.string().nullable().optional(),
    base_token_price_usd: num,
    quote_token_price_usd: num,
    reserve_in_usd: num,
    base_token_liquidity_usd: num,
    quote_token_liquidity_usd: num,
    pool_fee_percentage: num,
    locked_liquidity_percentage: num,
    volume_usd: z.object({ h24: num }).partial().optional(),
  }),
  relationships: z.object({ base_token: rel, quote_token: rel, dex: rel }),
});
export type CgPool = z.infer<typeof PoolSchema>;

export const PoolListSchema = z.object({ data: z.array(PoolSchema) });

export const TokenSchema = z.object({
  data: z.object({
    id: z.string(),
    attributes: z.object({
      address: z.string(),
      name: z.string().nullable(),
      symbol: z.string().nullable(),
      decimals: z.number().nullable().optional(),
      image_url: z.string().nullable().optional(),
      coingecko_coin_id: z.string().nullable().optional(),
      price_usd: num,
      total_reserve_in_usd: num,
      volume_usd: z.object({ h24: num }).partial().optional(),
      market_cap_usd: num,
      fdv_usd: num,
    }),
  }),
});
export type CgToken = z.infer<typeof TokenSchema>["data"]["attributes"];

export const TokenInfoSchema = z.object({
  data: z.object({
    attributes: z.object({
      gt_score: num,
      mint_authority: z.string().nullable().optional(),
      freeze_authority: z.string().nullable().optional(),
      holders: z
        .object({
          count: z.number().nullable().optional(),
          distribution_percentage: z.object({ top_10: num }).partial().nullable().optional(),
          last_updated: z.string().nullable().optional(),
        })
        .nullable()
        .optional(),
      image_url: z.string().nullable().optional(),
    }),
  }),
});
export type CgTokenInfo = z.infer<typeof TokenInfoSchema>["data"]["attributes"];

export const OhlcvSchema = z.object({
  data: z.object({
    attributes: z.object({
      ohlcv_list: z.array(z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()])),
    }),
  }),
});

export const SimpleTokenPriceSchema = z.object({
  data: z.object({
    attributes: z.object({
      token_prices: z.record(z.string(), num).default({}),
    }),
  }),
});

export const SimplePriceSchema = z.record(
  z.string(),
  z.object({ usd: z.number().optional(), last_updated_at: z.number().optional() }),
);

export const SearchPoolsSchema = PoolListSchema.extend({
  included: z
    .array(
      z.object({
        id: z.string(),
        type: z.string(),
        attributes: z.object({ address: z.string().optional(), name: z.string().nullable().optional(), symbol: z.string().nullable().optional(), image_url: z.string().nullable().optional() }).partial(),
      }),
    )
    .optional(),
});

export const RwaSchema = z.object({
  id: z.string(),
  name: z.string(),
  tokenized_market_data: z.object({ current_price: z.number().nullable().optional() }).nullable().optional(),
  last_updated: z.string().nullable().optional(),
});
