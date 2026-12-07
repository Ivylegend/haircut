import { routeSale, poolDepthUsd } from "./amm.js";
import { formatPct, formatUsd } from "./format.js";
import { DEFAULT_PARAMS, type ModelParams } from "./params.js";
import type {
  AssessResult,
  Confidence,
  ConfidenceReason,
  Factor,

  ModelInput,
  Tier,
} from "./types.js";
import { valueAtRisk } from "./volatility.js";

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const ramp = (x: number, start: number, full: number) => clamp01((x - start) / (full - start));

type RawFactor = Omit<Factor, "contribution">;

export function slippageFactor(proceeds: number, size: number, poolsUsed: number): RawFactor {
  const haircut = size > 0 ? clamp01(1 - proceeds / size) : 0;
  return {
    key: "slippage",
    label: "Slippage at this size",
    haircut,
    usedDefault: false,
    explanation: `Selling ${formatUsd(size)} across ${poolsUsed} pool${poolsUsed === 1 ? "" : "s"} returns ${formatUsd(proceeds)} after price impact and fees.`,
  };
}

export function volatilityFactor(closes: number[], p: ModelParams): RawFactor & { returns: number } {
  const v = valueAtRisk(closes, p.volatility);
  if (!v) {
    return {
      key: "volatility",
      label: "Volatility buffer",
      haircut: p.volatility.defaultBuffer,
      usedDefault: true,
      returns: Math.max(closes.length - 1, 0),
      explanation: `Only ${Math.max(closes.length - 1, 0)} daily returns available (need ${p.volatility.minReturns}); a conservative default buffer of ${formatPct(p.volatility.defaultBuffer, 0)} is used.`,
    };
  }
  return {
    key: "volatility",
    label: "Volatility buffer",
    haircut: v.valueAtRisk,
    usedDefault: false,
    returns: v.returns,
    explanation: `${v.returns}-day realised volatility of ${formatPct(v.sigmaDaily)} a day gives a ${p.volatility.horizonDays}-day 99% loss estimate of ${formatPct(v.valueAtRisk)}${v.zUsed > p.volatility.z + 1e-9 ? " (widened for fat tails)" : ""}.`,
  };
}

export function concentrationFactor(input: ModelInput, p: ModelParams): RawFactor {
  const c = p.concentration;
  const parts: string[] = [];
  let usedDefault = false;
  let holderPenalty = 0;
  if (input.top10HolderShare === null) {
    usedDefault = true;
    holderPenalty = c.top10Max / 2;
    parts.push(`holder data unavailable, half the maximum holder penalty applied`);
  } else {
    holderPenalty = c.top10Max * ramp(input.top10HolderShare, c.top10Start, c.top10Full);
    parts.push(`top 10 holders own ${formatPct(input.top10HolderShare)} of supply`);
  }

  const depths = input.pools.map(poolDepthUsd);
  const totalDepth = depths.reduce((a, b) => a + b, 0);
  let poolPenalty = 0;
  if (totalDepth > 0) {
    const maxIdx = depths.indexOf(Math.max(...depths));
    const share = (depths[maxIdx] ?? 0) / totalDepth;
    const top = input.pools[maxIdx];
    const unlocked = 1 - (top?.lockedShare ?? 0);
    poolPenalty = c.poolDependenceMax * ramp(share, c.poolShareStart, 1) * unlocked;
    parts.push(
      `the largest pool holds ${formatPct(share)} of depth${top?.lockedShare ? `, ${formatPct(top.lockedShare)} of it locked` : ", none of it reported locked"}`,
    );
  }
  const haircut = Math.min(holderPenalty + poolPenalty, c.cap);
  return {
    key: "concentration",
    label: "Concentration",
    haircut,
    usedDefault,
    explanation: capitalise(parts.join("; ")) + ".",
  };
}

export function authorityAgeFactor(input: ModelInput, p: ModelParams): RawFactor {
  const a = p.authorityAge;
  let h = 0;
  const parts: string[] = [];
  let usedDefault = false;

  if (input.mintAuthorityActive === null) {
    h += a.unknownAuthority;
    usedDefault = true;
    parts.push("mint authority could not be read");
  } else if (input.mintAuthorityActive) {
    h += a.mintAuthority;
    parts.push("mint authority is active, so supply can be increased");
  } else parts.push("mint authority revoked");

  if (input.freezeAuthorityActive === null) {
    h += a.unknownAuthority;
    usedDefault = true;
    parts.push("freeze authority could not be read");
  } else if (input.freezeAuthorityActive) {
    h += a.freezeAuthority;
    parts.push("freeze authority is active, so the issuer can freeze collateral");
  } else parts.push("freeze authority revoked");

  if (input.ageDays === null) {
    h += a.unknownAge;
    usedDefault = true;
    parts.push("pool age unknown");
  } else {
    const bracket = a.ageBrackets.find(([maxDays]) => (input.ageDays as number) < maxDays);
    if (bracket) h += bracket[1];
    parts.push(`oldest pool is ${Math.floor(input.ageDays)} days old`);
  }

  return {
    key: "authorityAge",
    label: "Authorities and age",
    haircut: Math.min(h, a.cap),
    usedDefault,
    explanation: capitalise(parts.join("; ")) + ".",
  };
}

export function dispersionFactor(input: ModelInput, p: ModelParams): RawFactor & { gap: number | null } {
  const d = p.dispersion;
  const price = input.priceUsd;
  const refs = input.referencePrices.filter((r) => r.priceUsd > 0);
  if (!price || refs.length === 0) {
    return {
      key: "dispersion",
      label: "Price dispersion",
      haircut: 0,
      gap: null,
      usedDefault: true,
      explanation: "No independent price to cross-check against; no penalty applied and confidence is reduced.",
    };
  }
  let worst = refs[0]!;
  let gap = 0;
  for (const r of refs) {
    const g = Math.abs(price / r.priceUsd - 1);
    if (g >= gap) {
      gap = g;
      worst = r;
    }
  }
  return {
    key: "dispersion",
    label: "Price dispersion",
    haircut: Math.min(Math.max(gap - d.tolerance, 0) * d.slope, d.cap),
    gap,
    usedDefault: false,
    explanation: `Quoted onchain price differs from the ${worst.source} by ${formatPct(gap, 2)}.`,
  };
}

/**
 * Splits the total haircut between factors in proportion to -ln(1 - h_i). Because the factors
 * combine multiplicatively, this split is exact (contributions sum to the total) and does not depend
 * on the order the factors are listed in.
 */
export function attribute(raw: RawFactor[]): { total: number; factors: Factor[] } {
  const survival = raw.reduce((acc, f) => acc * (1 - Math.min(f.haircut, 1)), 1);
  const total = 1 - survival;
  const logs = raw.map((f) => Math.max(0, -Math.log(Math.max(1 - f.haircut, 1e-12))));
  const logSum = logs.reduce((a, b) => a + b, 0);
  return {
    total,
    factors: raw.map((f, i) => ({ ...f, contribution: logSum > 0 ? (total * (logs[i] ?? 0)) / logSum : 0 })),
  };
}

export function tierFor(totalHaircut: number, slippage: number, p: ModelParams): { tier: Tier; cap: number } {
  if (slippage >= p.slippageGate) return { tier: "E", cap: 0 };
  for (const [max, tier, cap] of p.tiers) {
    if (totalHaircut <= max) return { tier, cap };
  }
  return { tier: "E", cap: 0 };
}

/**
 * maxLTV = min(tierCap, (1 - H) * (1 - bonus)).
 * The liquidation threshold sits above it by the volatility buffer: LT = maxLTV / (1 - VaR), so a
 * position opened at max LTV reaches the threshold only after a move larger than the 99% one-day loss.
 * Equivalently, LT = (1 - H_without_volatility) * (1 - bonus) when no cap binds.
 */
export function ltvFor(
  totalHaircut: number,
  volBuffer: number,
  tierCap: number,
  p: ModelParams,
): { maxLtv: number; liquidationThreshold: number } {
  if (tierCap <= 0) return { maxLtv: 0, liquidationThreshold: 0 };
  const raw = (1 - totalHaircut) * (1 - p.ltv.liquidationBonus);
  const maxLtv = Math.max(0, Math.min(tierCap, raw));
  const lt = Math.min(maxLtv / Math.max(1 - volBuffer, 1e-9), p.ltv.maxLiquidationThreshold);
  return { maxLtv, liquidationThreshold: Math.max(lt, maxLtv) };
}

export function confidenceFor(reasons: ConfidenceReason[]): Confidence {
  const score = reasons.reduce((acc, r) => acc + (r.severity === "major" ? 2 : 1), 0);
  if (score === 0) return "high";
  if (score <= 2) return "medium";
  return "low";
}

/** The whole model: one token, one position size. */
export function assess(input: ModelInput, sizeUsd: number, p: ModelParams = DEFAULT_PARAMS): AssessResult {
  if (!(sizeUsd > 0) || !Number.isFinite(sizeUsd)) {
    return { ok: false, reason: "invalid_size", message: "Position size must be a positive number of US dollars." };
  }
  if (!input.priceUsd || !(input.priceUsd > 0)) {
    return { ok: false, reason: "no_price", message: "No current price for this token, so its value cannot be measured." };
  }
  if (input.pools.length === 0) {
    return { ok: false, reason: "no_pools", message: "No trading pools found, so there is nowhere to sell the position." };
  }
  const totalDepth = input.pools.reduce((acc, pool) => acc + poolDepthUsd(pool), 0);
  if (!(totalDepth > 0)) {
    return { ok: false, reason: "no_depth", message: "Pools exist but report no liquidity on the receiving side." };
  }

  const { proceedsUsd, route } = routeSale(input.pools, sizeUsd, p.defaultFeeRate);
  const slip = slippageFactor(proceedsUsd, sizeUsd, route.length);
  const vol = volatilityFactor(
    input.dailyCloses.map((c) => c.close),
    p,
  );
  const conc = concentrationFactor(input, p);
  const auth = authorityAgeFactor(input, p);
  const disp = dispersionFactor(input, p);

  const raw: RawFactor[] = [slip, stripExtra(vol), conc, auth, stripExtra(disp)];
  const { total, factors } = attribute(raw);
  const { tier, cap } = tierFor(total, slip.haircut, p);
  const { maxLtv, liquidationThreshold } = ltvFor(total, vol.haircut, cap, p);

  const reasons: ConfidenceReason[] = [];
  if (vol.usedDefault) reasons.push({ severity: "major", message: vol.explanation });
  else if (vol.returns < p.volatility.preferredReturns)
    reasons.push({ severity: "minor", message: `Volatility estimated from only ${vol.returns} daily returns.` });
  if (input.mintAuthorityActive === null || input.freezeAuthorityActive === null)
    reasons.push({ severity: "major", message: "Mint or freeze authority could not be read from Solana." });
  if (input.top10HolderShare === null)
    reasons.push({ severity: "minor", message: "Holder concentration data unavailable." });
  if (disp.gap === null) reasons.push({ severity: "minor", message: "No independent reference price." });
  if (input.pools.some((pool) => pool.assumedBalanced))
    reasons.push({ severity: "minor", message: "Some pools report only total reserves; a 50/50 split was assumed." });
  if (input.dataAgeSeconds > p.confidence.staleAfterSeconds)
    reasons.push({
      severity: "major",
      message: `Market data is ${Math.round(input.dataAgeSeconds / 60)} minutes old.`,
    });
  const usedDepth = route.reduce((acc, r) => {
    const pool = input.pools.find((x) => x.id === r.poolId);
    return acc + (pool?.concentrated ? poolDepthUsd(pool) : 0);
  }, 0);
  if (usedDepth > 0.5 * totalDepth)
    reasons.push({
      severity: "minor",
      message: "Most depth sits in concentrated-liquidity pools, where the constant-product model is an approximation.",
    });

  const quoted = sizeUsd;
  return {
    ok: true,
    assessment: {
      sizeUsd,
      quotedValueUsd: quoted,
      realizableValueUsd: proceedsUsd,
      priceImpact: slip.haircut,
      totalHaircut: total,
      factors,
      tier,
      maxLtv,
      liquidationThreshold,
      lendableValueUsd: quoted * maxLtv,
      confidence: confidenceFor(reasons),
      confidenceReasons: reasons,
      route,
    },
  };
}

function stripExtra<T extends RawFactor>(f: T): RawFactor {
  return {
    key: f.key,
    label: f.label,
    haircut: f.haircut,
    usedDefault: f.usedDefault,
    explanation: f.explanation,
  };
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
