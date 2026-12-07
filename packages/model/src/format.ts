/** Formatting shared by the API (factor explanations) and the web app. */

export function formatUsd(v: number, opts: { compact?: boolean } = {}): string {
  if (!Number.isFinite(v)) return "n/a";
  const abs = Math.abs(v);
  if (opts.compact && abs >= 1000) {
    // Hand-rolled so server and browser render identical text (Intl compact output varies by runtime).
    const [div, unit] = abs >= 1e9 ? [1e9, "B"] : abs >= 1e6 ? [1e6, "M"] : [1e3, "K"];
    const n = abs / div;
    const text = (n >= 100 ? n.toFixed(0) : n.toFixed(1)).replace(/\.0$/, "");
    return `${v < 0 ? "-" : ""}$${text}${unit}`;
  }
  const digits = abs >= 100 ? 0 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v);
}

/** Token prices can be tiny; keep four significant figures. */
export function formatPrice(v: number): string {
  if (!Number.isFinite(v)) return "n/a";
  if (v >= 1) return formatUsd(v);
  if (v === 0) return "$0";
  return "$" + v.toPrecision(4).replace(/\.?0+e/, "e");
}

export function formatPct(fraction: number, digits = 1): string {
  if (!Number.isFinite(fraction)) return "n/a";
  return `${(fraction * 100).toFixed(digits)}%`;
}
