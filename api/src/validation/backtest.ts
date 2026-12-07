/**
 * Pure back-test helpers used by scripts/validate.mts. No I/O, so they are unit-tested directly.
 */

/** Complementary error function (Numerical Recipes erfcc, |error| < 1.2e-7). */
export function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}

/**
 * Kupiec proportion-of-failures test. H0: the true exceedance rate is p.
 * LR = -2 ln[(1-p)^(n-x) p^x] + 2 ln[(1-x/n)^(n-x) (x/n)^x], chi-squared with 1 degree of freedom.
 * Returns the p-value, or null when n is 0.
 */
export function kupiecPValue(n: number, x: number, p: number): number | null {
  if (n <= 0) return null;
  const phat = x / n;
  const ll0 = (n - x) * Math.log(1 - p) + x * Math.log(p);
  const ll1 = (x === n ? 0 : (n - x) * Math.log(1 - phat)) + (x === 0 ? 0 : x * Math.log(phat));
  const lr = Math.max(0, -2 * (ll0 - ll1));
  // Chi-squared(1) survival function: P(X > lr) = erfc(sqrt(lr / 2)).
  return erfc(Math.sqrt(lr / 2));
}

/**
 * Start indices of non-overlapping falls: day i where the lowest close in the next `window` days is at most
 * (1 - minFall) of close i. Each pick skips ahead by `window` days so episodes never overlap.
 * `minHistory` days of prior closes are required so the model can be reconstructed at i.
 */
export function findFalls(closes: number[], opts: { window: number; minFall: number; minHistory: number }): number[] {
  const out: number[] = [];
  for (let i = opts.minHistory; i + 1 < closes.length; i++) {
    const p0 = closes[i] as number;
    const ahead = closes.slice(i + 1, i + 1 + opts.window);
    if (ahead.length < opts.window) break;
    if (Math.min(...ahead) <= p0 * (1 - opts.minFall)) {
      out.push(i);
      i += opts.window;
    }
  }
  return out;
}

export type LoanOutcome = "declined" | "untouched" | "liquidated" | "breach";

export interface LoanPath {
  outcome: LoanOutcome;
  /** Offset in days from the start at which the liquidation threshold was crossed. */
  triggerDay: number | null;
  /** Proceeds of the liquidation divided by the loan. Below 1 means the lender lost money. */
  recovery: number | null;
  /** Largest fall from the start price over the window. */
  drawdown: number;
}

/**
 * A loan opened at maxLtv of the collateral's value on day 0, followed for `window` days of closes.
 * When a close puts LTV at or above the liquidation threshold, the collateral is sold at the NEXT close
 * (a one-day liquidation window) and loses `saleCost` of its value to price impact and fees.
 */
export function simulateLoan(
  path: number[],
  terms: { maxLtv: number; liquidationThreshold: number; saleCost: number },
  window: number,
): LoanPath {
  const p0 = path[0] as number;
  const ahead = path.slice(1, 1 + window);
  const drawdown = ahead.length ? Math.max(0, 1 - Math.min(...ahead) / p0) : 0;
  if (terms.maxLtv <= 0) return { outcome: "declined", triggerDay: null, recovery: null, drawdown };
  const triggerRatio = terms.maxLtv / terms.liquidationThreshold;
  for (let d = 1; d <= ahead.length; d++) {
    const ratio = (path[d] as number) / p0;
    if (ratio <= triggerRatio) {
      const sale = (path[Math.min(d + 1, path.length - 1)] as number) / p0;
      const recovery = (sale * (1 - terms.saleCost)) / terms.maxLtv;
      return { outcome: recovery >= 1 ? "liquidated" : "breach", triggerDay: d, recovery, drawdown };
    }
  }
  return { outcome: "untouched", triggerDay: null, recovery: null, drawdown };
}
