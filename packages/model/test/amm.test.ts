import { describe, expect, it } from "vitest";
import { cpmmPriceImpact, cpmmProceeds, geometricSizes, proceedsCurve, routeSale } from "../src/index.js";
import { pool } from "./fixtures.js";

describe("cpmmProceeds", () => {
  it("matches V*s/(V+s) by hand: V=100k, s=10k gives 9,090.91", () => {
    expect(cpmmProceeds(100_000, 10_000)).toBeCloseTo(9090.909090909, 6);
  });
  it("takes the fee on input: f=0.3% gives 100000*9970/109970 = 9,066.11", () => {
    expect(cpmmProceeds(100_000, 10_000, 0.003)).toBeCloseTo(9066.10893880149, 6);
  });
  it("returns zero for zero depth or zero size", () => {
    expect(cpmmProceeds(0, 1000)).toBe(0);
    expect(cpmmProceeds(1000, 0)).toBe(0);
    expect(cpmmProceeds(-5, 1000)).toBe(0);
  });
  it("never exceeds the depth however large the sale", () => {
    expect(cpmmProceeds(50_000, 1e15)).toBeLessThan(50_000);
    expect(cpmmProceeds(50_000, 1e15)).toBeGreaterThan(49_999.99);
  });
});

describe("cpmmPriceImpact", () => {
  it("is s/(V+s)", () => {
    expect(cpmmPriceImpact(90, 10)).toBeCloseTo(0.1, 12);
  });
  it("is total with no depth and zero with no sale", () => {
    expect(cpmmPriceImpact(0, 10)).toBe(1);
    expect(cpmmPriceImpact(100, 0)).toBe(0);
  });
});

describe("routeSale", () => {
  it("with equal fees behaves like one pool with the summed depth", () => {
    const r = routeSale([pool("a", 60_000), pool("b", 40_000)], 10_000, 0);
    expect(r.proceedsUsd).toBeCloseTo(9090.909090909, 4);
    const a = r.route.find((x) => x.poolId === "a")!;
    const b = r.route.find((x) => x.poolId === "b")!;
    expect(a.sizeUsd).toBeCloseTo(6000, 4);
    expect(b.sizeUsd).toBeCloseTo(4000, 4);
  });

  it("equalises marginal price across used pools when fees differ", () => {
    const pools = [pool("a", 80_000, { feeRate: 0.0025 }), pool("b", 30_000, { feeRate: 0.01 })];
    const r = routeSale(pools, 20_000, 0);
    expect(r.route.reduce((acc, x) => acc + x.sizeUsd, 0)).toBeCloseTo(20_000, 6);
    const marginal = (V: number, f: number, s: number) => (V * V * (1 - f)) / (V + (1 - f) * s) ** 2;
    const ma = marginal(80_000, 0.0025, r.route.find((x) => x.poolId === "a")!.sizeUsd);
    const mb = marginal(30_000, 0.01, r.route.find((x) => x.poolId === "b")!.sizeUsd);
    expect(ma).toBeCloseTo(mb, 8);
  });

  it("beats every other split of the same sale", () => {
    const pools = [pool("a", 80_000, { feeRate: 0.0025 }), pool("b", 30_000, { feeRate: 0.01 }), pool("c", 5_000, { feeRate: 0.003 })];
    const best = routeSale(pools, 25_000, 0).proceedsUsd;
    for (let i = 0; i <= 20; i++) {
      for (let j = 0; j <= 20 - i; j++) {
        const sa = (25_000 * i) / 20;
        const sb = (25_000 * j) / 20;
        const sc = 25_000 - sa - sb;
        const alt = cpmmProceeds(80_000, sa, 0.0025) + cpmmProceeds(30_000, sb, 0.01) + cpmmProceeds(5_000, sc, 0.003);
        expect(best).toBeGreaterThanOrEqual(alt - 1e-6);
      }
    }
  });

  it("skips a pool whose fee makes it worse than the marginal price elsewhere", () => {
    const r = routeSale([pool("deep", 10_000_000, { feeRate: 0.0025 }), pool("pricey", 1_000, { feeRate: 0.5 })], 1_000, 0);
    expect(r.route.map((x) => x.poolId)).toEqual(["deep"]);
  });

  it("uses the default fee when a pool reports none", () => {
    const r = routeSale([pool("a", 100_000, { feeRate: null })], 10_000, 0.003);
    expect(r.proceedsUsd).toBeCloseTo(9066.10893880149, 4);
  });

  it("handles one pool, empty input, zero-depth pools and zero size", () => {
    expect(routeSale([pool("a", 100_000)], 10_000, 0).proceedsUsd).toBeCloseTo(9090.909, 3);
    expect(routeSale([], 10_000, 0)).toEqual({ proceedsUsd: 0, route: [] });
    expect(routeSale([pool("z", 0)], 10_000, 0)).toEqual({ proceedsUsd: 0, route: [] });
    expect(routeSale([pool("a", 100)], 0, 0)).toEqual({ proceedsUsd: 0, route: [] });
  });

  it("stays bounded for a huge position", () => {
    const r = routeSale([pool("a", 10_000), pool("b", 5_000)], 1e12, 0.0025);
    expect(r.proceedsUsd).toBeLessThan(15_000);
    expect(r.proceedsUsd).toBeGreaterThan(14_900);
  });

  it("uses the quote side as depth for unbalanced pools", () => {
    const r = routeSale([pool("a", 0, { tokenSideUsd: 200_000, quoteSideUsd: 100_000 })], 10_000, 0);
    expect(r.proceedsUsd).toBeCloseTo(9090.909, 3);
  });
});

describe("proceedsCurve and geometricSizes", () => {
  it("produces a monotone, concave proceeds curve", () => {
    const sizes = geometricSizes(100, 1_000_000, 9);
    expect(sizes[0]).toBeCloseTo(100, 9);
    expect(sizes[8]).toBeCloseTo(1_000_000, 3);
    const curve = proceedsCurve([pool("a", 200_000)], sizes, 0);
    for (let i = 1; i < curve.length; i++) {
      expect(curve[i]!.proceedsUsd).toBeGreaterThan(curve[i - 1]!.proceedsUsd);
      expect(curve[i]!.slippage).toBeGreaterThan(curve[i - 1]!.slippage);
    }
  });
  it("degenerates safely", () => {
    expect(geometricSizes(100, 50, 5)).toEqual([100]);
    expect(proceedsCurve([], [0], 0)).toEqual([{ sizeUsd: 0, proceedsUsd: 0, slippage: 0 }]);
  });
});
