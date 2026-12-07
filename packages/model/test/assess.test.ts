import { describe, expect, it } from "vitest";
import {
  assess,
  attribute,
  authorityAgeFactor,
  concentrationFactor,
  confidenceFor,
  DEFAULT_PARAMS as P,
  dispersionFactor,
  ltvFor,
  tierFor,
  type Assessment,
} from "../src/index.js";
import { alternatingCloses, baseInput, pool } from "./fixtures.js";

function ok(r: ReturnType<typeof assess>): Assessment {
  if (!r.ok) throw new Error(r.message);
  return r.assessment;
}

describe("assess: hand-computed example", () => {
  // One $1M pool, no fee, $10k sale, 5% alternating daily moves, top 10 hold 20%, no authorities, 400 days old.
  const a = ok(assess(baseInput(), 10_000));
  const slip = 1 - 1_000_000 / 1_010_000;
  const vol = 1 - Math.exp(-2.3263 * 0.05 * Math.sqrt(30 / 29));
  const conc = 0.08; // single pool holds 100% of depth, none locked
  const total = 1 - (1 - slip) * (1 - vol) * (1 - conc);

  it("computes realizable value with the constant-product formula", () => {
    expect(a.realizableValueUsd).toBeCloseTo((1_000_000 * 10_000) / 1_010_000, 6);
    expect(a.priceImpact).toBeCloseTo(slip, 12);
  });
  it("combines factors multiplicatively", () => {
    expect(a.totalHaircut).toBeCloseTo(total, 12);
    expect(a.totalHaircut).toBeCloseTo(0.19074, 4);
  });
  it("attributes the whole haircut to the factors", () => {
    const sum = a.factors.reduce((acc, f) => acc + f.contribution, 0);
    expect(sum).toBeCloseTo(a.totalHaircut, 12);
    expect(a.factors.find((f) => f.key === "authorityAge")!.contribution).toBe(0);
  });
  it("maps to tier B with the tier cap binding and LT above max LTV by the volatility buffer", () => {
    expect(a.tier).toBe("B");
    expect(a.maxLtv).toBeCloseTo(0.65, 12);
    expect(a.liquidationThreshold).toBeCloseTo(0.65 / (1 - vol), 12);
    expect(a.lendableValueUsd).toBeCloseTo(6500, 6);
  });
  it("is high confidence when every input is present", () => {
    expect(a.confidence).toBe("high");
    expect(a.confidenceReasons).toEqual([]);
  });
});

describe("assess: edge cases", () => {
  it("refuses a missing price, no pools, zero liquidity and a bad size", () => {
    expect(assess(baseInput({ priceUsd: null }), 1000)).toMatchObject({ ok: false, reason: "no_price" });
    expect(assess(baseInput({ pools: [] }), 1000)).toMatchObject({ ok: false, reason: "no_pools" });
    expect(assess(baseInput({ pools: [pool("z", 0)] }), 1000)).toMatchObject({ ok: false, reason: "no_depth" });
    expect(assess(baseInput(), 0)).toMatchObject({ ok: false, reason: "invalid_size" });
    expect(assess(baseInput(), Number.NaN)).toMatchObject({ ok: false, reason: "invalid_size" });
  });

  it("sends a huge position to tier E with zero LTV", () => {
    const a = ok(assess(baseInput(), 1e9));
    expect(a.priceImpact).toBeGreaterThan(0.99);
    expect(a.tier).toBe("E");
    expect(a.maxLtv).toBe(0);
    expect(a.liquidationThreshold).toBe(0);
    expect(a.lendableValueUsd).toBe(0);
  });

  it("handles one tiny pool", () => {
    const a = ok(assess(baseInput({ pools: [pool("tiny", 2_000)] }), 10_000));
    expect(a.realizableValueUsd).toBeCloseTo((2_000 * 10_000) / 12_000, 6);
    expect(a.tier).toBe("E");
  });

  it("falls back to a labelled default with missing volatility data and lowers confidence", () => {
    const a = ok(assess(baseInput({ dailyCloses: alternatingCloses(0.05, 5) }), 10_000));
    const v = a.factors.find((f) => f.key === "volatility")!;
    expect(v.haircut).toBe(P.volatility.defaultBuffer);
    expect(v.usedDefault).toBe(true);
    expect(a.confidenceReasons.some((r) => r.severity === "major")).toBe(true);
    expect(a.confidence).not.toBe("high");
  });

  it("lowers confidence for stale data, unknown authorities and missing references", () => {
    const a = ok(
      assess(
        baseInput({ dataAgeSeconds: 3600, mintAuthorityActive: null, referencePrices: [], top10HolderShare: null }),
        10_000,
      ),
    );
    expect(a.confidence).toBe("low");
    expect(a.confidenceReasons.length).toBeGreaterThanOrEqual(4);
  });

  it("notes assumed-balanced and concentrated pools", () => {
    const a = ok(assess(baseInput({ pools: [pool("c", 1e6, { concentrated: true, assumedBalanced: true })] }), 1000));
    expect(a.confidenceReasons.map((r) => r.message).join(" ")).toMatch(/50\/50/);
    expect(a.confidenceReasons.map((r) => r.message).join(" ")).toMatch(/concentrated/);
  });
});

describe("factors", () => {
  it("concentration ramps with top-10 share and is capped", () => {
    expect(concentrationFactor(baseInput({ top10HolderShare: 0.5, pools: [] }), P).haircut).toBeCloseTo(0.1, 12);
    expect(concentrationFactor(baseInput({ top10HolderShare: 1, pools: [pool("a", 1)] }), P).haircut).toBeCloseTo(0.25, 12);
    expect(concentrationFactor(baseInput({ top10HolderShare: null, pools: [] }), P)).toMatchObject({
      haircut: 0.1,
      usedDefault: true,
    });
  });
  it("locked liquidity reduces single-pool dependence", () => {
    const locked = concentrationFactor(baseInput({ pools: [pool("a", 100, { lockedShare: 0.75 })] }), P);
    expect(locked.haircut).toBeCloseTo(0.08 * 0.25, 12);
    const spread = concentrationFactor(baseInput({ pools: [pool("a", 50), pool("b", 50)] }), P);
    expect(spread.haircut).toBe(0);
  });
  it("authority and age penalties add up and cap", () => {
    expect(authorityAgeFactor(baseInput({ mintAuthorityActive: true }), P).haircut).toBeCloseTo(0.1, 12);
    expect(authorityAgeFactor(baseInput({ freezeAuthorityActive: true, ageDays: 20 }), P).haircut).toBeCloseTo(0.2, 12);
    expect(authorityAgeFactor(baseInput({ ageDays: 60 }), P).haircut).toBeCloseTo(0.04, 12);
    expect(
      authorityAgeFactor(baseInput({ mintAuthorityActive: true, freezeAuthorityActive: true, ageDays: 1 }), P).haircut,
    ).toBeCloseTo(0.35, 12);
    expect(
      authorityAgeFactor(baseInput({ mintAuthorityActive: null, freezeAuthorityActive: null, ageDays: null }), P),
    ).toMatchObject({ haircut: 0.2, usedDefault: true });
  });
  it("dispersion ignores small gaps, scales and caps", () => {
    const at = (ref: number) => dispersionFactor(baseInput({ referencePrices: [{ source: "x", priceUsd: ref }] }), P);
    expect(at(1.005).haircut).toBe(0);
    expect(at(1 / 1.06).haircut).toBeCloseTo(0.1, 9);
    expect(at(0.5).haircut).toBe(0.2);
    expect(dispersionFactor(baseInput({ referencePrices: [] }), P)).toMatchObject({ haircut: 0, gap: null });
    const worst = dispersionFactor(
      baseInput({ referencePrices: [{ source: "a", priceUsd: 1.02 }, { source: "b", priceUsd: 1 / 1.04 }] }),
      P,
    );
    expect(worst.gap).toBeCloseTo(0.04, 9);
    expect(worst.explanation).toMatch(/the b /);
  });
});

describe("attribution, tiers, LTV, confidence", () => {
  it("attribution is order-independent and exact", () => {
    const f = (key: "slippage" | "volatility", h: number) => ({ key, label: key, haircut: h, usedDefault: false, explanation: "" });
    const a = attribute([f("slippage", 0.1), f("volatility", 0.3)]);
    const b = attribute([f("volatility", 0.3), f("slippage", 0.1)]);
    expect(a.total).toBeCloseTo(1 - 0.9 * 0.7, 12);
    expect(a.factors[0]!.contribution).toBeCloseTo(b.factors[1]!.contribution, 12);
    expect(attribute([f("slippage", 0)]).factors[0]!.contribution).toBe(0);
  });
  it("tier boundaries", () => {
    expect(tierFor(0.15, 0, P)).toEqual({ tier: "A", cap: 0.8 });
    expect(tierFor(0.151, 0, P).tier).toBe("B");
    expect(tierFor(0.5, 0, P).tier).toBe("C");
    expect(tierFor(0.74, 0, P).tier).toBe("D");
    expect(tierFor(0.9, 0, P)).toEqual({ tier: "E", cap: 0 });
    expect(tierFor(0.1, 0.5, P).tier).toBe("E");
  });
  it("LTV formula when no cap binds", () => {
    const r = ltvFor(0.4, 0.2, 0.45, P);
    expect(r.maxLtv).toBeCloseTo(0.45, 12); // raw 0.57 capped
    const free = ltvFor(0.4, 0.2, 1, P);
    expect(free.maxLtv).toBeCloseTo(0.6 * 0.95, 12);
    expect(free.liquidationThreshold).toBeCloseTo((0.6 * 0.95) / 0.8, 12);
    expect(ltvFor(0, 0.9, 1, P).liquidationThreshold).toBe(0.95);
  });
  it("confidence scoring", () => {
    expect(confidenceFor([])).toBe("high");
    expect(confidenceFor([{ severity: "minor", message: "" }])).toBe("medium");
    expect(confidenceFor([{ severity: "major", message: "" }])).toBe("medium");
    expect(confidenceFor([{ severity: "major", message: "" }, { severity: "minor", message: "" }])).toBe("low");
  });
});
