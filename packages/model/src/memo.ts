import type { Assessment } from "./types";

/** Solana's Memo program accepts up to 566 bytes; stay well inside it. */
export const MEMO_MAX_BYTES = 400;

/**
 * One assessment as a compact, machine-readable memo, recorded onchain by the Solana Action:
 * `haircut:v1 mint=... sym=... size=50000 quoted=50000 sale=47772 lendable=22500 ltv=0.4500 lt=0.5720 tier=C conf=high at=...`
 * USD amounts are rounded to whole dollars; ratios keep four decimals.
 */
export function assessmentMemo(
  x: { mint: string; symbol: string | null; generatedAt: string },
  a: Assessment,
): string {
  const usd = (v: number) => String(Math.round(v));
  const sym = (x.symbol ?? "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 16) || "unknown";
  const memo = [
    "haircut:v1",
    `mint=${x.mint}`,
    `sym=${sym}`,
    `size=${usd(a.sizeUsd)}`,
    `quoted=${usd(a.quotedValueUsd)}`,
    `sale=${usd(a.realizableValueUsd)}`,
    `lendable=${usd(a.lendableValueUsd)}`,
    `ltv=${a.maxLtv.toFixed(4)}`,
    `lt=${a.liquidationThreshold.toFixed(4)}`,
    `tier=${a.tier}`,
    `conf=${a.confidence}`,
    `at=${x.generatedAt.replace(/\.\d+Z$/, "Z")}`,
  ].join(" ");
  if (new TextEncoder().encode(memo).byteLength > MEMO_MAX_BYTES) throw new Error("Memo too long.");
  return memo;
}

/** Reads a memo written by assessmentMemo back into its fields, or null if it is not one. */
export function parseAssessmentMemo(memo: string): Record<string, string> | null {
  const parts = memo.trim().split(/\s+/);
  if (parts[0] !== "haircut:v1") return null;
  const out: Record<string, string> = {};
  for (const p of parts.slice(1)) {
    const i = p.indexOf("=");
    if (i > 0) out[p.slice(0, i)] = p.slice(i + 1);
  }
  return out;
}
