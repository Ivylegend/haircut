/**
 * Every tunable number in the model, in one place. docs/METHODOLOGY.md explains each one.
 * Changing a value here changes the model; the tests pin the current values.
 */
export const DEFAULT_PARAMS = {
  /** Fee assumed when a pool does not report one (0.25%, the common Raydium CPMM tier). */
  defaultFeeRate: 0.0025,

  volatility: {
    /** Days in the lookback window for realised volatility. */
    lookbackDays: 30,
    /** Minimum daily returns needed to estimate volatility at all. */
    minReturns: 14,
    /** Below this many returns, confidence drops (major). */
    preferredReturns: 25,
    /** Liquidation window: days a lender may need to sell after the trigger. */
    horizonDays: 1,
    /** One-sided normal quantile for 99%. */
    z: 2.3263,
    /** Cornish-Fisher adjusted quantile is clamped to [z, zCap] to stop noisy small samples exploding. */
    zCap: 4.5,
    /** Haircut used when history is too short. Conservative, labelled as a default. */
    defaultBuffer: 0.35,
  },

  concentration: {
    /** Top-10 holder share at which the penalty starts and where it reaches its maximum. */
    top10Start: 0.2,
    top10Full: 0.8,
    top10Max: 0.2,
    /** Largest pool's share of depth at which the single-pool penalty starts. */
    poolShareStart: 0.5,
    poolDependenceMax: 0.08,
    /** Cap on the combined concentration factor. */
    cap: 0.25,
  },

  authorityAge: {
    mintAuthority: 0.1,
    freezeAuthority: 0.1,
    /** [maxAgeDays, penalty]: first bracket whose age is under maxAgeDays applies. */
    ageBrackets: [
      [7, 0.2],
      [30, 0.1],
      [90, 0.04],
    ] as ReadonlyArray<readonly [number, number]>,
    /** Penalty when authority state is unknown (treated as possibly active). */
    unknownAuthority: 0.05,
    unknownAge: 0.1,
    cap: 0.35,
  },

  dispersion: {
    /** Price gaps under this are treated as noise. */
    tolerance: 0.01,
    slope: 2,
    cap: 0.2,
  },

  ltv: {
    /** Liquidation incentive paid to the liquidator, taken out of recoverable value. */
    liquidationBonus: 0.05,
    maxLiquidationThreshold: 0.95,
  },

  /** [maxHaircut, tier, ltvCap]. Tier is the first row whose maxHaircut is not exceeded. */
  tiers: [
    [0.15, "A", 0.8],
    [0.3, "B", 0.65],
    [0.5, "C", 0.45],
    [0.75, "D", 0.25],
    [1, "E", 0],
  ] as ReadonlyArray<readonly [number, "A" | "B" | "C" | "D" | "E", number]>,

  /** Slippage at or above this sends the position straight to tier E. */
  slippageGate: 0.5,

  confidence: {
    staleAfterSeconds: 15 * 60,
  },
} as const;

export type ModelParams = typeof DEFAULT_PARAMS;
