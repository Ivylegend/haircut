/**
 * Records live CoinGecko responses and Solana mint reads into test/fixtures so the integration tests
 * run offline. Responses never contain the API key; the key only travels in a request header.
 *   npx tsx --env-file=.env scripts/record-fixtures.mts
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadConfig } from "../src/config.js";
import { createServices } from "../src/services.js";
import { SolanaReader } from "../src/solana/rpc.js";
import { fixtureName } from "../test/helpers.js";

const MINTS = ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB"];
const dir = join(import.meta.dirname, "..", "test", "fixtures");
await mkdir(join(dir, "cg"), { recursive: true });

const config = loadConfig();
const recorded: string[] = [];
const recordingFetch = async (url: string, init?: RequestInit) => {
  const res = await fetch(url, init);
  const body = await res.clone().text();
  if (res.ok) {
    const name = fixtureName(url);
    await writeFile(join(dir, "cg", name), body);
    recorded.push(name);
  }
  return res;
};

const solana = new SolanaReader(config.SOLANA_RPC_URL);
const services = createServices(config, { fetch: recordingFetch, solana });
const mints: Record<string, unknown> = {};
for (const mint of MINTS) {
  await services.risk.report(mint, 10_000);
  mints[mint] = await solana.getMint(mint);
}
await services.data.searchPools("bonk");
// Wallet test: one BONK holding plus native SOL.
await services.data.tokenPrices([MINTS[0] as string, "So11111111111111111111111111111111111111112"]);
await writeFile(join(dir, "mints.json"), JSON.stringify(mints, null, 2));
await writeFile(join(dir, "recorded-at.json"), JSON.stringify({ recordedAt: new Date().toISOString() }));
console.log(`recorded ${recorded.length} responses`);
