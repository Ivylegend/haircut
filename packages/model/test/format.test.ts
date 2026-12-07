import { describe, expect, it } from "vitest";
import { formatPct, formatPrice, formatUsd } from "../src/index";

describe("format", () => {
  it("formats USD", () => {
    expect(formatUsd(1234.5)).toBe("$1,235");
    expect(formatUsd(12.345)).toBe("$12.35");
    expect(formatUsd(0.5)).toBe("$0.50");
    expect(formatUsd(1_250_000, { compact: true })).toBe("$1.3M");
    expect(formatUsd(999, { compact: true })).toBe("$999");
    expect(formatUsd(1000, { compact: true })).toBe("$1K");
    expect(formatUsd(250_000, { compact: true })).toBe("$250K");
    expect(formatUsd(2_340_000_000, { compact: true })).toBe("$2.3B");
    expect(formatUsd(-1500, { compact: true })).toBe("-$1.5K");
    expect(formatUsd(Number.NaN)).toBe("n/a");
  });
  it("formats tiny prices with four significant figures", () => {
    expect(formatPrice(0.00000195454)).toBe("$0.000001955");
    expect(formatPrice(2.5)).toBe("$2.50");
    expect(formatPrice(0)).toBe("$0");
    expect(formatPrice(Infinity)).toBe("n/a");
  });
  it("formats percentages", () => {
    expect(formatPct(0.1234)).toBe("12.3%");
    expect(formatPct(0.1234, 2)).toBe("12.34%");
    expect(formatPct(Number.NaN)).toBe("n/a");
  });
});
