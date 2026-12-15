import { describe, expect, it } from "vitest";
import { assess, FLAT_TERMS, STRESS_PRESETS, stressPools, stressTest, type Assessment } from "../src/index";
import { baseInput, pool } from "./fixtures";

/** A real assessment of $100k against one fee-free 1M pool, with the loan terms pinned so the numbers are hand-checkable. */
function position(maxLtv: number, liquidationThreshold: number): Assessment {
  const r = assess(baseInput(), 100_000);
  if (!r.ok) throw new Error(r.message);
  return { ...r.assessment, quotedValueUsd: 100_000, maxLtv, liquidationThreshold };
}

describe("stressPools", () => {
  it("scales both sides by sqrt(1 - drop) and then by (1 - depthLoss): drop 75%, loss 50% leaves a quarter", () => {
    const [p] = stressPools([pool("p", 1_000_000)], { priceDrop: 0.75, depthLoss: 0.5 });
    expect(p?.quoteSideUsd).toBeCloseTo(250_000, 6);
    expect(p?.tokenSideUsd).toBeCloseTo(250_000, 6);
    expect(p?.priceUsd).toBeCloseTo(0.25, 12);
  });
  it("clamps scenarios outside 0..1", () => {
    const [p] = stressPools([pool("p", 1_000)], { priceDrop: -1, depthLoss: 2 });
    expect(p?.quoteSideUsd).toBe(0);
  });
});

describe("stressTest", () => {
  const pools = [pool("p1", 1_000_000)];

  it("50% gap, no withdrawals: sells $50k into sqrt(0.5) x 1M of depth", () => {
    const r = stressTest(pools, position(0.5, 0.6), { priceDrop: 0.5, depthLoss: 0 });
    const v = 1_000_000 * Math.SQRT1_2;
    const proceeds = (v * 50_000) / (v + 50_000); // 46,697.86, fee-free pool
    expect(r.collateralAfterUsd).toBeCloseTo(50_000, 6);
    expect(r.saleProceedsUsd).toBeCloseTo(proceeds, 4);
    // A $50k loan against $50k of collateral is liquidated; the lender gets proceeds less the 5% bonus.
    expect(r.haircut.liquidated).toBe(true);
    expect(r.haircut.ltvAfter).toBeCloseTo(1, 12);
    expect(r.haircut.recoveredUsd).toBeCloseTo(proceeds * 0.95, 4);
    expect(r.haircut.shortfallUsd).toBeCloseTo(50_000 - proceeds * 0.95, 4);
    expect(r.haircut.outcome).toBe("loss");
    // The flat 75% loan loses more on the same sale.
    expect(r.flat.loanUsd).toBeCloseTo(75_000, 6);
    expect(r.flat.shortfallUsd).toBeCloseTo(75_000 - proceeds * 0.95, 4);
  });

  it("is covered when the sale returns more than the loan", () => {
    const r = stressTest(pools, position(0.3, 0.5), { priceDrop: 0.5, depthLoss: 0 });
    expect(r.haircut.liquidated).toBe(true);
    expect(r.haircut.recoveredUsd).toBeCloseTo(30_000, 6);
    expect(r.haircut.shortfallUsd).toBe(0);
    expect(r.haircut.outcome).toBe("covered");
  });

  it("stays healthy when the fall does not reach the threshold", () => {
    const r = stressTest(pools, position(0.5, 0.6), { priceDrop: 0.1, depthLoss: 0.5 });
    expect(r.haircut.ltvAfter).toBeCloseTo(50_000 / 90_000, 12);
    expect(r.haircut.liquidated).toBe(false);
    expect(r.haircut.outcome).toBe("healthy");
    expect(r.haircut.recoveredUsd).toBe(0);
  });

  it("treats a 100% fall as a total loss for any loan", () => {
    const r = stressTest(pools, position(0.5, 0.6), { priceDrop: 1, depthLoss: 0 });
    expect(r.saleProceedsUsd).toBe(0);
    expect(r.haircut.shortfallUsd).toBeCloseTo(50_000, 6);
    expect(r.flat.shortfallUsd).toBeCloseTo(75_000, 6);
  });

  it("never lends nothing into a loss: a zero-LTV position is healthy in every scenario", () => {
    const r = stressTest(pools, position(0, 0), { priceDrop: 0.9, depthLoss: 0.9 });
    expect(r.haircut.loanUsd).toBe(0);
    expect(r.haircut.outcome).toBe("healthy");
  });

  it("uses flat terms of 75% LTV and an 85% threshold, and presets inside 0..1", () => {
    expect(FLAT_TERMS).toEqual({ ltv: 0.75, liquidationThreshold: 0.85 });
    for (const { scenario } of STRESS_PRESETS) {
      expect(scenario.priceDrop).toBeGreaterThan(0);
      expect(scenario.priceDrop).toBeLessThan(1);
      expect(scenario.depthLoss).toBeGreaterThanOrEqual(0);
      expect(scenario.depthLoss).toBeLessThan(1);
    }
  });
});
