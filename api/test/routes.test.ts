import type { RiskReport, WalletReport } from "@haircut/model";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import type { FetchLike } from "../src/coingecko/client.js";
import { loadConfig } from "../src/config.js";
import { createServices } from "../src/services.js";
import type { SolanaReader } from "../src/solana/rpc.js";
import { FakeSolana, fixtureFetch } from "./helpers.js";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const TSLAX = "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB";
const UNKNOWN = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function makeApp(opts: { env?: Record<string, string>; fetch?: FetchLike; failRpc?: boolean; holdings?: { mint: string; amount: number; decimals: number }[]; sol?: number } = {}) {
  const config = loadConfig({
    COINGECKO_API_KEY: "test-key-not-real",
    CORS_ORIGINS: "https://haircut.example,http://localhost:3000",
    LOG_LEVEL: "silent",
    ...opts.env,
  });
  const solana = (await FakeSolana.load({ failRpc: opts.failRpc, holdings: opts.holdings, sol: opts.sol })) as unknown as SolanaReader;
  const services = createServices(config, { fetch: opts.fetch ?? fixtureFetch(), solana });
  app = await buildApp({ config, services, logger: false });
  return app;
}

describe("health and docs", () => {
  it("reports health", async () => {
    const a = await makeApp();
    const res = await a.inject("/health");
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: "ok" });
  });
  it("serves an OpenAPI document listing the v1 routes", async () => {
    const a = await makeApp();
    const doc = (await a.inject("/openapi.json")).json() as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(["/v1/risk/{mint}", "/v1/risk/batch", "/v1/wallet/{owner}"]));
  });
});

describe("GET /v1/risk/:mint", () => {
  it("returns a full report from recorded data", async () => {
    const a = await makeApp();
    const res = await a.inject(`/v1/risk/${BONK}?size=25000`);
    expect(res.statusCode).toBe(200);
    const r = res.json() as RiskReport;
    expect(r.apiVersion).toBe("1");
    expect(r.sizeUsd).toBe(25000);
    expect(r.token.symbol).toBe("Bonk");
    expect(r.pools.length).toBeGreaterThan(0);
    expect(r.pools.every((p) => ["SOL", "USDC", "USDT", "JitoSOL", "mSOL", "JupSOL", "bSOL", "USD1", "PYUSD"].includes(p.counterSymbol))).toBe(true);
    expect(r.asOf.market).toBeTruthy();
    expect(r.sources.map((s) => s.provider)).toEqual(expect.arrayContaining(["Solana RPC", "GeckoTerminal via CoinGecko", "CoinGecko"]));
    expect(r.onchain).toMatchObject({ ok: true, mintAuthority: null, freezeAuthority: null });
    const a1 = r.assessment!;
    expect(a1.realizableValueUsd).toBeLessThan(25000);
    expect(a1.factors.reduce((s, f) => s + f.contribution, 0)).toBeCloseTo(a1.totalHaircut, 9);
    expect(a1.lendableValueUsd).toBeCloseTo(25000 * a1.maxLtv, 6);
    expect(r.input.pools.length).toBe(r.pools.length);
  });

  it("uses the RWA reference price for tokenized stocks", async () => {
    const a = await makeApp();
    const r = (await a.inject(`/v1/risk/${TSLAX}`)).json() as RiskReport;
    expect(r.references.some((x) => x.source.includes("Tesla"))).toBe(true);
    expect(r.onchain).toMatchObject({ ok: true });
  });

  it("rejects a malformed address and a bad size", async () => {
    const a = await makeApp();
    expect((await a.inject("/v1/risk/not-a-mint")).json()).toMatchObject({ error: "invalid_input" });
    const bad = await a.inject(`/v1/risk/${BONK}?size=abc`);
    expect(bad.statusCode).toBe(400);
    expect((await a.inject(`/v1/risk/${BONK}?size=0`)).statusCode).toBe(400);
  });

  it("returns 404 for an address that is neither a mint nor known to CoinGecko", async () => {
    const a = await makeApp();
    const res = await a.inject(`/v1/risk/${UNKNOWN}`);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: "not_found" });
  });

  it("degrades to CoinGecko authority flags when the RPC fails, and says so", async () => {
    const a = await makeApp({ failRpc: true });
    const r = (await a.inject(`/v1/risk/${BONK}`)).json() as RiskReport;
    expect(r.onchain.ok).toBe(false);
    expect(r.notes.join(" ")).toMatch(/RPC did not respond/);
    expect(r.input.mintAuthorityActive).toBe(false);
    expect(r.assessment).not.toBeNull();
  });

  it("maps a CoinGecko outage to 502 upstream_unavailable", async () => {
    const a = await makeApp({ fetch: async () => new Response("oops", { status: 500 }) });
    const res = await a.inject(`/v1/risk/${BONK}`);
    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ error: "upstream_unavailable" });
  }, 15_000);
});

describe("POST /v1/risk/batch", () => {
  it("returns per-item results without failing the batch", async () => {
    const a = await makeApp();
    const res = await a.inject({ method: "POST", url: "/v1/risk/batch", payload: { items: [{ mint: BONK, size: 5000 }, { mint: UNKNOWN }] } });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { results: { ok: boolean; error?: { error: string } }[] };
    expect(body.results[0]!.ok).toBe(true);
    expect(body.results[1]).toMatchObject({ ok: false, error: { error: "not_found" } });
  });
  it("validates the body", async () => {
    const a = await makeApp();
    expect((await a.inject({ method: "POST", url: "/v1/risk/batch", payload: { items: [] } })).statusCode).toBe(400);
    const many = Array.from({ length: 21 }, () => ({ mint: BONK }));
    expect((await a.inject({ method: "POST", url: "/v1/risk/batch", payload: { items: many } })).statusCode).toBe(400);
  });
});

describe("search and wallet", () => {
  it("finds tokens by symbol", async () => {
    const a = await makeApp();
    const body = (await a.inject("/v1/search?q=bonk")).json() as { results: { mint: string }[] };
    expect(body.results.map((r) => r.mint)).toContain(BONK);
    expect((await a.inject("/v1/search?q=")).statusCode).toBe(400);
  });

  describe("ranks copycats below the real token", () => {
    const WSOL = "So11111111111111111111111111111111111111112";
    const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const REAL = "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr";
    const FAKE = "6RLhPtPZGED9sdiwCKzhug6rej2tsL69rcPh4JHKK7cY";
    const OTHER = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
    const pool = (addr: string, base: string, quote: string, reserve: number, quoteLiq?: number) => ({
      id: `solana_${addr}`,
      type: "pool",
      attributes: {
        address: addr,
        name: "pool",
        reserve_in_usd: String(reserve),
        ...(quoteLiq === undefined ? {} : { quote_token_liquidity_usd: String(quoteLiq), base_token_liquidity_usd: String(reserve - quoteLiq) }),
      },
      relationships: { base_token: { data: { id: `solana_${base}`, type: "token" } }, quote_token: { data: { id: `solana_${quote}`, type: "token" } } },
    });
    const token = (address: string) => ({ id: `solana_${address}`, type: "token", attributes: { address, name: "POPCAT", symbol: "POPCAT" } });
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    const search = async (searchPools: unknown[], multiPools: unknown[] | null) => {
      const fetch: FetchLike = async (url) =>
        url.includes("/search/pools")
          ? json({ data: searchPools, included: [token(FAKE), token(REAL)] })
          : multiPools
            ? json({ data: multiPools })
            : new Response("{}", { status: 500 });
      const a = await makeApp({ fetch });
      return (await a.inject("/v1/search?q=popcat")).json() as { results: { mint: string; liquidityUsd: number }[] };
    };

    it("counts only the receivable side of a pool, so an inflated reserve does not rank", async () => {
      // The live case: a POPCAT/USDC pool reporting $212M, nearly all of it the copycat token.
      const res = await search(
        [pool("P1", FAKE, USDC, 212_000_000), pool("P2", REAL, WSOL, 2_500_000)],
        [pool("P1", FAKE, USDC, 212_000_000, 40), pool("P2", REAL, WSOL, 2_500_000, 1_240_000)],
      );
      expect(res.results.map((r) => r.mint)).toEqual([REAL, FAKE]);
      expect(res.results[0]?.liquidityUsd).toBe(1_240_000);
      expect(res.results[1]?.liquidityUsd).toBe(40);
    });

    it("gives no depth to a pool against another long-tail token", async () => {
      const res = await search([pool("P1", FAKE, OTHER, 212_000_000), pool("P2", REAL, WSOL, 2_500_000)], null);
      expect(res.results.map((r) => r.mint)).toEqual([REAL, FAKE]);
      expect(res.results[1]?.liquidityUsd).toBe(0);
      // Without composition data, half the reserve stands in for the receivable side.
      expect(res.results[0]?.liquidityUsd).toBe(1_250_000);
    });
  });

  it("assesses holdings and lists SOL as a reference asset", async () => {
    const a = await makeApp({ holdings: [{ mint: BONK, amount: 1_000_000_000, decimals: 5 }], sol: 2 });
    const w = (await a.inject(`/v1/wallet/${UNKNOWN}`)).json() as WalletReport;
    const bonk = w.holdings.find((h) => h.mint === BONK)!;
    expect(bonk.lendableUsd).toBeGreaterThan(0);
    expect(bonk.lendableUsd!).toBeLessThan(bonk.valueUsd!);
    const sol = w.holdings.find((h) => h.symbol === "SOL")!;
    expect(sol.notAssessed).toMatch(/Reference asset/);
    expect(w.totals.assessedCount).toBe(1);
    expect(w.totals.referenceUsd).toBeGreaterThan(0);
  });

  it("returns 503 when the RPC is down for a wallet", async () => {
    const a = await makeApp({ failRpc: true });
    const res = await a.inject(`/v1/wallet/${UNKNOWN}`);
    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ error: "rpc_unavailable" });
  });
});

describe("CORS and rate limiting", () => {
  it("allows only configured origins", async () => {
    const a = await makeApp();
    const ok = await a.inject({ url: "/health", headers: { origin: "https://haircut.example" } });
    expect(ok.headers["access-control-allow-origin"]).toBe("https://haircut.example");
    const no = await a.inject({ url: "/health", headers: { origin: "https://evil.example" } });
    expect(no.headers["access-control-allow-origin"]).toBeUndefined();
  });
  it("limits requests per IP", async () => {
    const a = await makeApp({ env: { PUBLIC_RPM: "2" } });
    await a.inject("/v1/search?q=bonk");
    await a.inject("/v1/search?q=bonk");
    const third = await a.inject("/v1/search?q=bonk");
    expect(third.statusCode).toBe(429);
    expect(third.json()).toMatchObject({ error: "rate_limited" });
  });
});
