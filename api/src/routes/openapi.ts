/** OpenAPI 3.1 description of the public Haircut API, served at /openapi.json. */
export function openApiDocument() {
  const err = { $ref: "#/components/schemas/Error" };
  const errors = {
    "400": { description: "Invalid input (bad address, size or body).", content: { "application/json": { schema: err } } },
    "404": { description: "Not a token mint, or no data.", content: { "application/json": { schema: err } } },
    "429": { description: "Too many requests from this IP.", content: { "application/json": { schema: err } } },
    "502": { description: "CoinGecko returned an error or an unexpected response.", content: { "application/json": { schema: err } } },
    "503": { description: "Upstream rate limit reached or Solana RPC unavailable.", content: { "application/json": { schema: err } } },
  };
  const mint = { name: "mint", in: "path", required: true, description: "Solana token mint address (base58).", schema: { type: "string" } };
  const size = {
    name: "size",
    in: "query",
    required: false,
    description: "Position size in USD at the quoted price. 0 < size <= 1,000,000,000. Default 10000.",
    schema: { type: "number", default: 10000 },
  };
  const num = { type: "number" };
  const numOrNull = { type: ["number", "null"] };
  const strOrNull = { type: ["string", "null"] };

  return {
    openapi: "3.1.0",
    info: {
      title: "Haircut API",
      version: "1.0.0",
      description:
        "Collateral risk for Solana tokens: quoted value versus realizable value, the haircut and its factors, recommended max LTV and liquidation threshold. Market and onchain data from CoinGecko; mint state from Solana RPC. Every response carries asOf timestamps and sources. Breaking changes ship under a new path prefix (/v2); fields may be added to v1 without notice.",
      license: { name: "MIT" },
    },
    servers: [{ url: "https://haircut-api.hosting.cmsa.ng" }, { url: "http://localhost:4000" }],
    paths: {
      "/v1/risk/{mint}": {
        get: {
          summary: "Risk report for one token at one position size",
          parameters: [mint, size],
          responses: { "200": { description: "Risk report", content: { "application/json": { schema: { $ref: "#/components/schemas/RiskReport" } } } }, ...errors },
        },
      },
      "/v1/risk/batch": {
        post: {
          summary: "Risk reports for up to 20 tokens",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["items"],
                  properties: {
                    items: {
                      type: "array",
                      minItems: 1,
                      maxItems: 20,
                      items: { type: "object", required: ["mint"], properties: { mint: { type: "string" }, size: { type: "number", default: 10000 } } },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "One result per item, in order. Items fail individually without failing the batch.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      apiVersion: { type: "string" },
                      generatedAt: { type: "string", format: "date-time" },
                      results: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            mint: { type: "string" },
                            ok: { type: "boolean" },
                            report: { $ref: "#/components/schemas/RiskReport" },
                            error: err,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
            ...errors,
          },
        },
      },
      "/v1/search": {
        get: {
          summary: "Find Solana tokens by name, symbol or mint",
          parameters: [{ name: "q", in: "query", required: true, schema: { type: "string", maxLength: 64 } }],
          responses: { "200": { description: "Up to 8 matches, ranked by exact match then liquidity" }, ...errors },
        },
      },
      "/v1/watchlist": {
        get: {
          summary: "Ranked watchlist of curated tokens",
          parameters: [{ name: "size", in: "query", schema: { type: "number", enum: [1000, 10000, 50000, 100000, 250000], default: 10000 } }],
          responses: { "200": { description: "Rows with haircut, depth, tier and change since the previous rebuild" }, ...errors },
        },
      },
      "/v1/wallet/{owner}": {
        get: {
          summary: "Read-only wallet assessment: headline versus lendable value per holding",
          parameters: [{ name: "owner", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Holdings, totals and the holdings that could not be assessed" }, ...errors },
        },
      },
      "/v1/validation": { get: { summary: "Latest published back-test of the model", responses: { "200": { description: "Validation results" }, ...errors } } },
      "/health": { get: { summary: "Liveness", responses: { "200": { description: "OK" } } } },
    },
    components: {
      schemas: {
        Error: {
          type: "object",
          required: ["error", "message"],
          properties: {
            error: {
              type: "string",
              enum: ["invalid_input", "not_found", "no_pools", "insufficient_data", "upstream_unavailable", "upstream_rate_limited", "rpc_unavailable", "rate_limited", "internal"],
            },
            message: { type: "string" },
            details: {},
          },
        },
        Factor: {
          type: "object",
          properties: {
            key: { type: "string", enum: ["slippage", "volatility", "concentration", "authorityAge", "dispersion"] },
            label: { type: "string" },
            haircut: { ...num, description: "Fraction of value removed by this factor alone." },
            contribution: { ...num, description: "Share of the total haircut attributed to this factor; contributions sum to totalHaircut." },
            explanation: { type: "string" },
            usedDefault: { type: "boolean" },
          },
        },
        Assessment: {
          type: "object",
          properties: {
            sizeUsd: num,
            quotedValueUsd: num,
            realizableValueUsd: { ...num, description: "Proceeds from selling the position now across accepted pools." },
            priceImpact: num,
            totalHaircut: num,
            factors: { type: "array", items: { $ref: "#/components/schemas/Factor" } },
            tier: { type: "string", enum: ["A", "B", "C", "D", "E"] },
            maxLtv: num,
            liquidationThreshold: num,
            lendableValueUsd: num,
            confidence: { type: "string", enum: ["high", "medium", "low"] },
            confidenceReasons: { type: "array", items: { type: "object", properties: { severity: { type: "string" }, message: { type: "string" } } } },
            route: { type: "array", items: { type: "object", properties: { poolId: { type: "string" }, sizeUsd: num, proceedsUsd: num } } },
          },
        },
        RiskReport: {
          type: "object",
          properties: {
            apiVersion: { type: "string", const: "1" },
            mint: { type: "string" },
            generatedAt: { type: "string", format: "date-time" },
            sizeUsd: num,
            token: {
              type: "object",
              properties: { name: strOrNull, symbol: strOrNull, imageUrl: strOrNull, coingeckoId: strOrNull, priceUsd: numOrNull, marketCapUsd: numOrNull, fdvUsd: numOrNull, volume24hUsd: numOrNull, gtScore: numOrNull },
            },
            asOf: { type: "object", properties: { market: strOrNull, info: strOrNull, ohlcv: strOrNull, onchain: strOrNull } },
            stale: { type: "boolean" },
            sources: { type: "array", items: { type: "object", properties: { name: { type: "string" }, endpoint: { type: "string" }, provider: { type: "string" }, fetchedAt: { type: "string" }, stale: { type: "boolean" } } } },
            onchain: { type: "object", description: "Mint account read over Solana RPC: { ok, program, decimals, supply, mintAuthority, freezeAuthority, largestAccountsTop10Share, readAt } or { ok: false, message }." },
            holders: { type: "object", properties: { top10Share: numOrNull, count: numOrNull, source: strOrNull } },
            volatility: { type: ["object", "null"], properties: { sigmaDaily: num, returns: num } },
            pools: { type: "array", items: { type: "object" } },
            excludedPools: { type: "array", items: { type: "object" } },
            references: { type: "array", items: { type: "object", properties: { source: { type: "string" }, priceUsd: num } } },
            input: { type: "object", description: "The exact model input, so a client can recompute at any size with @haircut/model." },
            assessment: { oneOf: [{ $ref: "#/components/schemas/Assessment" }, { type: "null" }] },
            insufficient: { type: ["object", "null"], properties: { reason: { type: "string" }, message: { type: "string" } } },
            notes: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
  };
}
