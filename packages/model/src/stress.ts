import { routeSale } from "./amm";
import { DEFAULT_PARAMS, type ModelParams } from "./params";
import type { Assessment, PoolDepth } from "./types";

/**
 * Crash simulator: what happens to a loan if the price gaps down and liquidity leaves before a liquidator can act.
 *
 * - Price falls by `priceDrop`. In a constant-product pool pushed down by other sellers, both reserves move by
 *   sqrt(1 - drop) in USD (y' = sqrt(k * p')), so every pool's depth shrinks by that factor.
 * - Liquidity providers then withdraw `depthLoss` of what is left.
 * - The fall happens in one step (a gap), so the liquidator sells the whole position at the new price into the
 *   stressed pools. That is the conservative case the one-day volatility buffer is meant to cover.
 * - The liquidator keeps the liquidation bonus out of the proceeds; the lender recovers the rest, up to the loan.
 */
export interface StressScenario {
  /** Fall in the token's price, 0..1. */
  priceDrop: number;
  /** Share of the remaining pool depth withdrawn by liquidity providers, 0..1. */
  depthLoss: number;
}

export interface LoanTerms {
  ltv: number;
  liquidationThreshold: number;
}

export type LoanOutcome = "healthy" | "covered" | "loss";

export interface LoanUnderStress extends LoanTerms {
  loanUsd: number;
  /** Loan divided by the collateral's value at the new price. */
  ltvAfter: number;
  /** True when ltvAfter reaches the liquidation threshold. */
  liquidated: boolean;
  /** What the lender gets back from the liquidation sale, capped at the loan. 0 when not liquidated. */
  recoveredUsd: number;
  /** Loan minus what the lender recovered, when liquidated. */
  shortfallUsd: number;
  outcome: LoanOutcome;
}

export interface StressResult {
  scenario: StressScenario;
  /** The position marked at the new price. */
  collateralAfterUsd: number;
  /** What selling the whole position into the stressed pools returns. */
  saleProceedsUsd: number;
  /** A loan at Haircut's max LTV and liquidation threshold. */
  haircut: LoanUnderStress;
  /** A loan made against the quoted price at flat terms, for comparison. */
  flat: LoanUnderStress;
}

/**
 * Terms a lender might use if they took the quoted price at face value. Illustrative only: a flat 75% LTV with an
 * 85% liquidation threshold, in the range lending markets use for liquid collateral.
 */
export const FLAT_TERMS: LoanTerms = { ltv: 0.75, liquidationThreshold: 0.85 };

export const STRESS_PRESETS: ReadonlyArray<{ label: string; scenario: StressScenario }> = [
  { label: "Bad day", scenario: { priceDrop: 0.25, depthLoss: 0.2 } },
  { label: "Crash", scenario: { priceDrop: 0.5, depthLoss: 0.5 } },
  { label: "Collapse", scenario: { priceDrop: 0.8, depthLoss: 0.8 } },
];

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(Math.max(x, 0), 1) : 0);

/** Pools after the scenario: each side scaled by sqrt(1 - drop) and then by (1 - depthLoss). */
export function stressPools(pools: PoolDepth[], scenario: StressScenario): PoolDepth[] {
  const k = Math.sqrt(1 - clamp01(scenario.priceDrop)) * (1 - clamp01(scenario.depthLoss));
  return pools.map((p) => ({
    ...p,
    tokenSideUsd: p.tokenSideUsd * k,
    quoteSideUsd: p.quoteSideUsd * k,
    priceUsd: p.priceUsd === null ? null : p.priceUsd * (1 - clamp01(scenario.priceDrop)),
  }));
}

function loanUnder(
  terms: LoanTerms,
  quotedUsd: number,
  collateralAfterUsd: number,
  saleProceedsUsd: number,
  bonus: number,
): LoanUnderStress {
  const loanUsd = quotedUsd * terms.ltv;
  const ltvAfter = collateralAfterUsd > 0 ? loanUsd / collateralAfterUsd : Number.POSITIVE_INFINITY;
  const liquidated = loanUsd > 0 && ltvAfter >= terms.liquidationThreshold;
  const recoveredUsd = liquidated ? Math.min(loanUsd, saleProceedsUsd * (1 - bonus)) : 0;
  const shortfallUsd = liquidated ? Math.max(0, loanUsd - recoveredUsd) : 0;
  const outcome: LoanOutcome = !liquidated ? "healthy" : shortfallUsd > 0.005 ? "loss" : "covered";
  return { ...terms, loanUsd, ltvAfter, liquidated, recoveredUsd, shortfallUsd, outcome };
}

/** Runs one scenario against a position already assessed at its size. */
export function stressTest(
  pools: PoolDepth[],
  assessment: Assessment,
  scenario: StressScenario,
  flat: LoanTerms = FLAT_TERMS,
  p: ModelParams = DEFAULT_PARAMS,
): StressResult {
  const s = { priceDrop: clamp01(scenario.priceDrop), depthLoss: clamp01(scenario.depthLoss) };
  const quoted = assessment.quotedValueUsd;
  const collateralAfterUsd = quoted * (1 - s.priceDrop);
  const { proceedsUsd } = routeSale(stressPools(pools, s), collateralAfterUsd, p.defaultFeeRate);
  const bonus = p.ltv.liquidationBonus;
  return {
    scenario: s,
    collateralAfterUsd,
    saleProceedsUsd: proceedsUsd,
    haircut: loanUnder(
      { ltv: assessment.maxLtv, liquidationThreshold: assessment.liquidationThreshold },
      quoted,
      collateralAfterUsd,
      proceedsUsd,
      bonus,
    ),
    flat: loanUnder(flat, quoted, collateralAfterUsd, proceedsUsd, bonus),
  };
}
