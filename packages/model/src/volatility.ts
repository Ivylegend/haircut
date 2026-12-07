/** Daily log returns from closes in ascending time order. Non-positive closes are skipped. */
export function logReturns(closes: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const a = closes[i - 1];
    const b = closes[i];
    if (a !== undefined && b !== undefined && a > 0 && b > 0) out.push(Math.log(b / a));
  }
  return out;
}

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** Sample standard deviation (n - 1). */
export function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((acc, x) => acc + (x - m) ** 2, 0) / (xs.length - 1));
}

/** Sample skewness and excess kurtosis (population moments). Zero for fewer than 4 points. */
export function moments(xs: number[]): { skew: number; exKurt: number } {
  const n = xs.length;
  if (n < 4) return { skew: 0, exKurt: 0 };
  const m = mean(xs);
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (const x of xs) {
    const d = x - m;
    m2 += d * d;
    m3 += d * d * d;
    m4 += d * d * d * d;
  }
  m2 /= n;
  m3 /= n;
  m4 /= n;
  if (m2 === 0) return { skew: 0, exKurt: 0 };
  return { skew: m3 / m2 ** 1.5, exKurt: m4 / (m2 * m2) - 3 };
}

/**
 * Cornish-Fisher adjusted quantile for the LEFT tail, returned as a positive multiple of sigma.
 * z_cf = z + (z^2 - 1)S/6 + (z^3 - 3z)K/24 - (2z^3 - 5z)S^2/36 evaluated at z = -z99,
 * then negated and clamped to [z99, zCap] so heavy tails can only widen the buffer and a noisy
 * 30-point sample cannot blow it up.
 */
export function cornishFisherZ(z99: number, skew: number, exKurt: number, zCap: number): number {
  const z = -z99;
  const zcf = z + ((z * z - 1) * skew) / 6 + ((z ** 3 - 3 * z) * exKurt) / 24 - ((2 * z ** 3 - 5 * z) * skew * skew) / 36;
  return Math.min(Math.max(-zcf, z99), zCap);
}

export interface VolatilityEstimate {
  /** Daily realised volatility of log returns. */
  sigmaDaily: number;
  /** Annualised (365-day) for display. */
  sigmaAnnual: number;
  returns: number;
  zUsed: number;
  /** Loss fraction not exceeded with 99% confidence over the horizon. */
  valueAtRisk: number;
}

/**
 * One-sided 99% value-at-risk of the price over `horizonDays`, from the last `lookbackDays` of closes.
 * VaR = 1 - exp(-z_cf * sigma * sqrt(h)). Drift is ignored (set to zero), which is conservative for
 * tokens in an uptrend and neutral otherwise. Returns null when there are fewer than minReturns.
 */
export function valueAtRisk(
  closes: number[],
  opts: { lookbackDays: number; minReturns: number; horizonDays: number; z: number; zCap: number },
): VolatilityEstimate | null {
  const window = closes.slice(-(opts.lookbackDays + 1));
  const rets = logReturns(window);
  if (rets.length < opts.minReturns) return null;
  const sigma = stdev(rets);
  const { skew, exKurt } = moments(rets);
  const zUsed = cornishFisherZ(opts.z, skew, exKurt, opts.zCap);
  const valueAtRisk = 1 - Math.exp(-zUsed * sigma * Math.sqrt(opts.horizonDays));
  return { sigmaDaily: sigma, sigmaAnnual: sigma * Math.sqrt(365), returns: rets.length, zUsed, valueAtRisk };
}
