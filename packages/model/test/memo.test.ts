import { describe, expect, it } from "vitest";
import { assess, assessmentMemo, MEMO_MAX_BYTES, parseAssessmentMemo } from "../src/index";
import { baseInput } from "./fixtures";

const MINT = "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr";

function assessment() {
  const r = assess(baseInput(), 50_000);
  if (!r.ok) throw new Error(r.message);
  return r.assessment;
}

describe("assessmentMemo", () => {
  it("writes every figure as key=value and reads back the same values", () => {
    const a = assessment();
    const memo = assessmentMemo({ mint: MINT, symbol: "POPCAT", generatedAt: "2026-12-15T08:00:00.123Z" }, a);
    expect(memo.startsWith("haircut:v1 ")).toBe(true);
    const f = parseAssessmentMemo(memo)!;
    expect(f.mint).toBe(MINT);
    expect(f.sym).toBe("POPCAT");
    expect(Number(f.size)).toBe(50_000);
    expect(Number(f.lendable)).toBe(Math.round(a.lendableValueUsd));
    expect(Number(f.sale)).toBe(Math.round(a.realizableValueUsd));
    expect(Number(f.ltv)).toBeCloseTo(a.maxLtv, 4);
    expect(Number(f.lt)).toBeCloseTo(a.liquidationThreshold, 4);
    expect(f.tier).toBe(a.tier);
    expect(f.conf).toBe(a.confidence);
    expect(f.at).toBe("2026-12-15T08:00:00Z");
  });

  it("keeps symbols to safe characters and stays inside the memo limit", () => {
    const memo = assessmentMemo({ mint: MINT, symbol: "$W I F 🐶 with a very long name indeed", generatedAt: "2026-12-15T08:00:00Z" }, assessment());
    expect(parseAssessmentMemo(memo)?.sym).toBe("WIFwithaverylong");
    expect(new TextEncoder().encode(memo).byteLength).toBeLessThanOrEqual(MEMO_MAX_BYTES);
    expect(parseAssessmentMemo(assessmentMemo({ mint: MINT, symbol: null, generatedAt: "x" }, assessment()))?.sym).toBe("unknown");
  });

  it("rejects text that is not a Haircut memo", () => {
    expect(parseAssessmentMemo("hello world")).toBeNull();
  });
});
