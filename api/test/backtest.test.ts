import { describe, expect, it } from "vitest";
import { erfc, findFalls, kupiecPValue, simulateLoan } from "../src/validation/backtest.js";

describe("erfc", () => {
  it("matches known values", () => {
    expect(erfc(0)).toBeCloseTo(1, 6);
    expect(erfc(1)).toBeCloseTo(0.157299, 5);
    expect(erfc(-1)).toBeCloseTo(1.842701, 5);
  });
});

describe("kupiecPValue", () => {
  it("is 1 when the observed rate equals the expected rate", () => {
    expect(kupiecPValue(1000, 10, 0.01)).toBeCloseTo(1, 6);
  });
  it("rejects a rate far above expectation", () => {
    // 30 exceedances in 1000 at p = 1%: LR ≈ 26.9, p-value ≈ 2e-7.
    expect(kupiecPValue(1000, 30, 0.01)!).toBeLessThan(1e-5);
  });
  it("handles zero exceedances and empty samples", () => {
    // LR = -2 * 500 * ln(0.99) ≈ 10.05, p ≈ 0.0015.
    expect(kupiecPValue(500, 0, 0.01)!).toBeCloseTo(0.00152, 4);
    expect(kupiecPValue(0, 0, 0.01)).toBeNull();
  });
});

describe("findFalls", () => {
  it("finds non-overlapping falls with enough prior history", () => {
    const flat = Array.from({ length: 40 }, () => 100);
    const closes = [...flat, 100, 90, 70, 50, 55, ...flat.map(() => 55), 55, 30, ...flat.map(() => 30)];
    const picks = findFalls(closes, { window: 5, minFall: 0.4, minHistory: 30 });
    // First pick is the earliest day whose next five closes include 60 or less.
    expect(picks[0]).toBe(38);
    expect(picks.length).toBe(2);
    expect(picks[1]! - picks[0]!).toBeGreaterThan(5);
  });
  it("ignores falls without enough history before them", () => {
    expect(findFalls([100, 40, 40, 40, 40, 40], { window: 3, minFall: 0.4, minHistory: 3 })).toEqual([]);
  });
});

describe("simulateLoan", () => {
  const terms = { maxLtv: 0.5, liquidationThreshold: 0.625, saleCost: 0.02 };
  it("declines when max LTV is zero", () => {
    expect(simulateLoan([1, 0.1], { ...terms, maxLtv: 0 }, 1).outcome).toBe("declined");
  });
  it("leaves a loan untouched when the threshold is never crossed", () => {
    const r = simulateLoan([1, 0.95, 0.9, 1.1], terms, 3);
    expect(r.outcome).toBe("untouched");
    expect(r.drawdown).toBeCloseTo(0.1, 9);
  });
  it("liquidates at the next close and recovers the loan when the gap is small", () => {
    // Trigger when price ≤ 0.5 / 0.625 = 0.8 of start. Sale at 0.78 less 2% = 0.7644, loan 0.5: recovery 1.5288.
    const r = simulateLoan([1, 0.9, 0.8, 0.78, 0.5], terms, 4);
    expect(r).toMatchObject({ outcome: "liquidated", triggerDay: 2 });
    expect(r.recovery).toBeCloseTo(1.5288, 4);
  });
  it("reports a breach when the price gaps through the loan before the sale", () => {
    // Trigger at 0.79; next close 0.4 less 2% = 0.392 < 0.5 loan.
    const r = simulateLoan([1, 0.79, 0.4], terms, 2);
    expect(r.outcome).toBe("breach");
    expect(r.recovery).toBeCloseTo(0.784, 4);
  });
});
