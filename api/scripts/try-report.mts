/**
 * Developer tool: print a risk report summary for one or more mints, using the live APIs.
 *   npx tsx --env-file=.env scripts/try-report.mts <mint> [<mint> ...]
 */
import { loadConfig } from "../src/config.js";
import { createServices } from "../src/services.js";

const s = createServices(loadConfig());
for (const m of process.argv.slice(2)) {
  const t0 = Date.now();
  const r = await s.risk.report(m, 10_000);
  const a = r.assessment;
  console.log(r.token.symbol, `${Date.now() - t0}ms`, "price", r.token.priceUsd, "pools", r.pools.length, "excluded", r.excludedPools.length);
  console.log(
    "  top depth:",
    r.pools
      .slice(0, 4)
      .map((p) => `${p.dexName}/${p.counterSymbol} $${Math.round(p.depthUsd)} fee=${p.feeRate} lock=${p.lockedShare}`)
      .join(" | "),
  );
  console.log(
    "  onchain:",
    r.onchain.ok
      ? `mint=${r.onchain.mintAuthority ? "ACTIVE" : "none"} freeze=${r.onchain.freezeAuthority ? "ACTIVE" : "none"} largest10=${r.onchain.largestAccountsTop10Share}`
      : r.onchain.message,
  );
  console.log("  refs:", r.references, "closes:", r.input.dailyCloses.length, "ageDays:", r.input.ageDays?.toFixed(0), "top10:", r.holders.top10Share);
  if (a) {
    console.log(`  H=${a.totalHaircut.toFixed(4)} tier=${a.tier} LTV=${a.maxLtv.toFixed(3)} LT=${a.liquidationThreshold.toFixed(3)} realizable=${a.realizableValueUsd.toFixed(0)} conf=${a.confidence}`);
    for (const f of a.factors) console.log(`    ${f.key} ${f.haircut.toFixed(4)} ${f.explanation}`);
  } else console.log("  insufficient:", r.insufficient);
  console.log("  notes:", r.notes, "upstream calls in last minute:", s.limiter.used);
}
