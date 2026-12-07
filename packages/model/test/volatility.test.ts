import { describe, expect, it } from "vitest";
import { cornishFisherZ, logReturns, moments, stdev, valueAtRisk } from "../src/index.js";
import { alternatingCloses } from "./fixtures.js";

const opts = { lookbackDays: 30, minReturns: 14, horizonDays: 1, z: 2.3263, zCap: 4.5 };

describe("returns and moments", () => {
  it("computes log returns and skips bad closes", () => {
    expect(logReturns([1, Math.E, 0, 5])).toEqual([1]);
    expect(logReturns([2])).toEqual([]);
  });
  it("matches the closed form for alternating returns", () => {
    const rets = logReturns(alternatingCloses(0.05).map((c) => c.close));
    expect(rets).toHaveLength(30);
    expect(stdev(rets)).toBeCloseTo(0.05 * Math.sqrt(30 / 29), 12);
    const m = moments(rets);
    expect(m.skew).toBeCloseTo(0, 9);
    expect(m.exKurt).toBeCloseTo(-2, 9);
  });
  it("handles degenerate samples", () => {
    expect(stdev([1])).toBe(0);
    expect(moments([1, 2])).toEqual({ skew: 0, exKurt: 0 });
    expect(moments([3, 3, 3, 3])).toEqual({ skew: 0, exKurt: 0 });
  });
});

describe("cornishFisherZ", () => {
  it("never narrows the normal quantile (thin tails clamp to z)", () => {
    expect(cornishFisherZ(2.3263, 0, -2, 4.5)).toBe(2.3263);
  });
  it("widens for fat tails and negative skew", () => {
    expect(cornishFisherZ(2.3263, -0.5, 4, 4.5)).toBeGreaterThan(2.3263);
  });
  it("is capped", () => {
    expect(cornishFisherZ(2.3263, -3, 40, 4.5)).toBe(4.5);
  });
});

describe("valueAtRisk", () => {
  it("hand example: a = 5% alternating gives 1 - exp(-2.3263 * 0.050855) = 11.16%", () => {
    const v = valueAtRisk(alternatingCloses(0.05).map((c) => c.close), opts)!;
    const sigma = 0.05 * Math.sqrt(30 / 29);
    expect(v.valueAtRisk).toBeCloseTo(1 - Math.exp(-2.3263 * sigma), 12);
    expect(v.valueAtRisk).toBeCloseTo(0.11158, 4);
    expect(v.sigmaAnnual).toBeCloseTo(sigma * Math.sqrt(365), 12);
  });
  it("is zero for a constant price", () => {
    expect(valueAtRisk(Array(31).fill(2), opts)!.valueAtRisk).toBe(0);
  });
  it("returns null when history is too short (missing volatility data)", () => {
    expect(valueAtRisk([1, 1.1, 1.2], opts)).toBeNull();
    expect(valueAtRisk([], opts)).toBeNull();
  });
  it("only uses the lookback window", () => {
    const calm = alternatingCloses(0.01, 31).map((c) => c.close);
    const wild = alternatingCloses(0.3, 40).map((c) => c.close);
    const v = valueAtRisk([...wild, ...calm.map((x) => x * wild[wild.length - 1]!)], opts)!;
    expect(v.returns).toBe(30);
    expect(v.sigmaDaily).toBeCloseTo(0.01 * Math.sqrt(30 / 29), 9);
  });
  it("scales with the square root of the horizon", () => {
    const closes = alternatingCloses(0.05).map((c) => c.close);
    const v4 = valueAtRisk(closes, { ...opts, horizonDays: 4 })!;
    const sigma = 0.05 * Math.sqrt(30 / 29);
    expect(v4.valueAtRisk).toBeCloseTo(1 - Math.exp(-2.3263 * sigma * 2), 12);
  });
});
