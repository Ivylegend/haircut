import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { FetchLike } from "../src/coingecko/client.js";
import type { Holding, LargestAccounts, MintReading } from "../src/solana/rpc.js";
import { ApiError } from "../src/lib/errors.js";

/** Stable file name for a request URL: host stripped, path and sorted query hashed. */
export function fixtureName(url: string): string {
  const u = new URL(url);
  const params = [...u.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  const key = `${u.pathname.replace(/^\/api\/v3/, "")}?${new URLSearchParams(params)}`;
  const slug = u.pathname.split("/").filter(Boolean).slice(-2).join("_").slice(0, 40).replace(/[^A-Za-z0-9_]/g, "");
  return `${slug}-${createHash("sha1").update(key).digest("hex").slice(0, 10)}.json`;
}

export const FIXTURES = join(import.meta.dirname, "fixtures");

/** Serves recorded CoinGecko responses; anything not recorded is a 404, like an unknown token. */
export function fixtureFetch(calls: string[] = []): FetchLike {
  return async (url) => {
    calls.push(url);
    try {
      const body = await readFile(join(FIXTURES, "cg", fixtureName(url)), "utf8");
      return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
    } catch {
      return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
    }
  };
}

type Mints = Record<string, MintReading | null>;

/** Stands in for SolanaReader with recorded mint reads. */
export class FakeSolana {
  constructor(
    private readonly mints: Mints,
    private readonly opts: { failRpc?: boolean; holdings?: Holding[]; sol?: number } = {},
  ) {}

  static async load(opts?: { failRpc?: boolean; holdings?: Holding[]; sol?: number }) {
    const mints = JSON.parse(await readFile(join(FIXTURES, "mints.json"), "utf8")) as Mints;
    return new FakeSolana(mints, opts);
  }

  private fail(): never {
    throw new ApiError(503, "rpc_unavailable", "The Solana RPC endpoint did not respond. Onchain checks are unavailable.");
  }

  async getMint(mint: string): Promise<MintReading | null> {
    if (this.opts.failRpc) this.fail();
    return this.mints[mint] ?? null;
  }

  async getLargestAccounts(): Promise<LargestAccounts> {
    return this.fail();
  }

  async getHoldings(): Promise<Holding[]> {
    if (this.opts.failRpc) this.fail();
    return this.opts.holdings ?? [];
  }

  async getSolBalance(): Promise<number> {
    if (this.opts.failRpc) this.fail();
    return this.opts.sol ?? 0;
  }
}
