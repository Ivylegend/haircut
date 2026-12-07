/**
 * Back-test of the Haircut model against each token's own daily price history from CoinGecko.
 * Writes data/validation.json, which GET /v1/validation serves.
 *   npx tsx --env-file=.env scripts/validate.mts
 *
 * Two tests:
 *  1. Volatility buffer: every day, the 1-day 99% loss estimate from the previous 30 days against the next day's loss
 *     (Kupiec proportion-of-failures test, expected rate 1%).
 *  2. Falls: every non-overlapping fall of 40% or more within 30 days. The model is rebuilt on the day before the
 *     fall, a loan is opened at its max LTV, and the loan is followed close by close with a one-day liquidation window.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assess, DEFAULT_PARAMS, valueAtRisk, type ModelInput } from "@haircut/model";
import { loadConfig } from "../src/config.js";
import { createServices } from "../src/services.js";
import { findFalls, kupiecPValue, simulateLoan, type LoanOutcome } from "../src/validation/backtest.js";
import { WATCHLIST } from "../src/watchlist.js";

const SIZE = 10_000;
const LOOKBACK = DEFAULT_PARAMS.volatility.lookbackDays;
// Falls may start on a token's first day: with little history the model uses its default buffer and age haircut.
const FALL = { window: 30, minFall: 0.4, minHistory: 0 };
const MIN_CLOSES = 90;
const HISTORY_LIMIT = 1000;
const MAX_PAGES = 6; // the endpoint returns about 183 daily candles per call; page back with before_timestamp

/** Tokens known to have fallen hard, added so the sample is not only survivors. Mints checked via CoinGecko search on 7 Dec 2026. */
const FALLEN = [
  "Bo9jh3wsmcC2AjakLWzNmKJ3SgtZmXEcSaW7L2FAvUsU", // LIBRA (launched 14 Feb 2025)
  "FUAfBo2jgks6gB4Z4LfZkqSZgzNucisEHqnNebaRxM1P", // MELANIA
  "CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump", // GOAT
  "Df6yfrKC8kZE3KNkrHERKzAetSxbrWeniQfyJY4Jpump", // CHILLGUY
  "AxriehR6Xw3adzHopnvMn7GcpRFcD41ddpiTWMg6pump", // jailstool
  "A8C3xuqscfmyLrte3VmTqrAq8kgMASius9AFNANwpump", // FWOG
  "5mbK36SZ7J19An8jFochhQS4of8g6BwUjbeCSxBSoWdp", // michi
  "HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC", // ai16z
];

const services = createServices(loadConfig());
const { risk, data } = services;
const nowS = Date.now() / 1000;

interface Excluded {
  mint: string;
  symbol: string | null;
  reason: string;
}
const excluded: Excluded[] = [];
const perToken: { mint: string; symbol: string | null; observations: number; exceedances: number; firstDay: string; lastDay: string }[] = [];
const cases: unknown[] = [];
const tally: Record<LoanOutcome, number> = { declined: 0, untouched: 0, liquidated: 0, breach: 0 };

/** Pages back through the token's daily candles until the API returns nothing older. */
async function fullHistory(mint: string): Promise<{ t: number; close: number }[]> {
  const byT = new Map<number, number>();
  let before: number | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const got = (await data.dailyCloses(mint, before, HISTORY_LIMIT)).value;
    const fresh = got.filter((c) => !byT.has(c.t));
    if (!fresh.length) break;
    for (const c of fresh) byT.set(c.t, c.close);
    before = Math.min(...fresh.map((c) => c.t));
  }
  return [...byT].map(([t, close]) => ({ t, close })).sort((a, b) => a.t - b.t);
}

const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const mints = [...WATCHLIST.map((w) => w.mint), ...FALLEN];

for (const mint of mints) {
  let report;
  try {
    report = await risk.report(mint, SIZE);
  } catch (err) {
    excluded.push({ mint, symbol: null, reason: `Report failed: ${(err as Error).message}` });
    continue;
  }
  const symbol = report.token.symbol;
  if (!report.assessment) {
    excluded.push({ mint, symbol, reason: report.insufficient?.message ?? "No assessment today." });
    continue;
  }

  // Longest daily series: the token's most liquid pool, else its deepest accepted pool.
  let candles = await fullHistory(mint);
  const deepest = report.pools[0];
  if (candles.length < MIN_CLOSES && deepest) {
    const alt = (await data.poolDailyCloses(deepest.address, mint, HISTORY_LIMIT)).value;
    if (alt.length > candles.length) candles = alt;
  }
  if (candles.length < MIN_CLOSES) {
    excluded.push({ mint, symbol, reason: `Only ${candles.length} days of price history; at least ${MIN_CLOSES} are needed.` });
    continue;
  }
  const closes = candles.map((c) => c.close);

  // 1. Volatility buffer, every day.
  let obs = 0;
  let exc = 0;
  for (let t = LOOKBACK; t + 1 < closes.length; t++) {
    const v = valueAtRisk(closes.slice(t - LOOKBACK, t + 1), DEFAULT_PARAMS.volatility);
    if (!v) continue;
    obs++;
    if (1 - (closes[t + 1] as number) / (closes[t] as number) > v.valueAtRisk) exc++;
  }
  perToken.push({ mint, symbol, observations: obs, exceedances: exc, firstDay: day(candles[0]!.t), lastDay: day(candles.at(-1)!.t) });

  // 2. Falls of 40% or more.
  for (const i of findFalls(closes, FALL)) {
    const asOf = candles[i]!;
    const daysAgo = (nowS - asOf.t) / 86_400;
    const input: ModelInput = {
      ...report.input,
      priceUsd: asOf.close,
      dailyCloses: candles.slice(0, i + 1),
      referencePrices: [],
      ageDays: report.input.ageDays === null ? null : Math.max(0, report.input.ageDays - daysAgo),
      dataAgeSeconds: 0,
    };
    const r = assess(input, SIZE);
    if (!r.ok) continue;
    const a = r.assessment;
    const vol = a.factors.find((f) => f.key === "volatility")!;
    const slip = a.factors.find((f) => f.key === "slippage")!;
    const loan = simulateLoan(closes.slice(i, i + FALL.window + 2), { maxLtv: a.maxLtv, liquidationThreshold: a.liquidationThreshold, saleCost: slip.haircut }, FALL.window);
    tally[loan.outcome]++;
    cases.push({
      mint,
      symbol,
      name: report.token.name,
      asOf: day(asOf.t),
      priceAtAsOf: asOf.close,
      volBuffer: vol.haircut,
      totalHaircut: a.totalHaircut,
      tier: a.tier,
      maxLtv: a.maxLtv,
      liquidationThreshold: a.liquidationThreshold,
      drawdown30d: loan.drawdown,
      triggerDay: loan.triggerDay,
      recovery: loan.recovery,
      outcome: loan.outcome,
    });
  }
  console.log(`${symbol}: ${closes.length} closes, VaR ${exc}/${obs}, falls so far ${cases.length}, CG calls/min ${services.limiter.used}`);
}

const observations = perToken.reduce((a, t) => a + t.observations, 0);
const exceedances = perToken.reduce((a, t) => a + t.exceedances, 0);
const loansMade = tally.untouched + tally.liquidated + tally.breach;

const report = {
  generatedAt: new Date().toISOString(),
  sizeUsd: SIZE,
  method: [
    `Sample: the ${WATCHLIST.length} watchlist tokens plus ${FALLEN.length} tokens chosen because they fell hard. Daily closes come from the CoinGecko onchain OHLCV endpoints (the most liquid pool, paged back as far as the API goes, up to about three years).`,
    `Volatility buffer: on every day with ${LOOKBACK} prior days, the model's 1-day 99% loss estimate is compared with the next day's actual loss. A correct model is exceeded on about 1% of days. The Kupiec test asks whether the observed rate is consistent with 1%.`,
    `Falls: every non-overlapping case where the price fell ${FALL.minFall * 100}% or more within ${FALL.window} days of a close. The model is rebuilt on that close using only the price history up to it (falls in a token's first weeks use the model's default volatility buffer, as a live assessment would), a $${SIZE.toLocaleString("en-US")} loan is opened at its max LTV, and each later close is checked against the liquidation threshold. A triggered loan is sold at the next close, less the model's own slippage estimate.`,
    "Outcomes: declined (the model would not lend), untouched (threshold never reached in 30 days), liquidated (sold and the loan was covered), breach (the sale did not cover the loan, so the lender lost money).",
  ],
  sample: {
    considered: mints.length,
    included: perToken.length,
    excluded,
  },
  varBacktest: {
    observations,
    exceedances,
    expected: observations * 0.01,
    rate: observations ? exceedances / observations : 0,
    kupiecPValue: kupiecPValue(observations, exceedances, 0.01),
    perToken,
  },
  falls: {
    episodes: cases.length,
    loansMade,
    ...tally,
    breachRate: loansMade ? tally.breach / loansMade : null,
    cases,
  },
  caveats: [
    "Historical pool depth is not available from the API, so slippage, concentration and authority factors use today's values at every past date. For tokens that have since lost liquidity this overstates past slippage, which makes the model look more cautious than it was.",
    "Price history comes from the pool that is most liquid today, so it starts when that pool was created; for some older tokens this is only a few months.",
    "Days with no trades are missing from the daily series, so a few returns span more than one day.",
    "Price dispersion is left out of past reconstructions because historical cross-venue prices are not available.",
    "Daily closes hide moves within the day. A real liquidation could fill better or worse than the next close.",
    "The watchlist tokens are still trading today, which biases the sample towards survivors. The added fallen tokens offset this only partly.",
    "Falls within one token are not independent of each other or of falls in other tokens on the same days, so the counts overstate the effective sample size.",
    "Slippage is not checked against observed trades: the API's recent trades cannot separate a trade's own price impact from market moves, so any comparison would be noise.",
  ],
};

await writeFile(join(process.cwd(), "data", "validation.json"), JSON.stringify(report, null, 2) + "\n");
console.log(
  `\nVaR: ${exceedances}/${observations} (${((exceedances / Math.max(observations, 1)) * 100).toFixed(2)}%), Kupiec p=${report.varBacktest.kupiecPValue?.toExponential(2)}`,
);
console.log(`Falls: ${cases.length} episodes, ${loansMade} loans, outcomes`, tally, `excluded ${excluded.length}`);
