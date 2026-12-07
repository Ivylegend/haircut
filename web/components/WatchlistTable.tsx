"use client";

import { formatPct, formatPrice, formatUsd, type WatchlistRow } from "@haircut/model";
import Link from "next/link";
import { useMemo, useState } from "react";
import { TokenMark } from "./TokenMark";
import table from "./Table.module.css";
import s from "./WatchlistTable.module.css";

type Key = "symbol" | "priceUsd" | "depthUsd" | "totalHaircut" | "haircutChange" | "maxLtv";
const COLUMNS: { key: Key; label: string; numeric: boolean }[] = [
  { key: "symbol", label: "Token", numeric: false },
  { key: "priceUsd", label: "Price", numeric: true },
  { key: "depthUsd", label: "Pool depth", numeric: true },
  { key: "totalHaircut", label: "Haircut", numeric: true },
  { key: "haircutChange", label: "Change", numeric: true },
  { key: "maxLtv", label: "Max LTV", numeric: true },
];

function compare(a: WatchlistRow, b: WatchlistRow, key: Key): number {
  if (key === "symbol") return (a.symbol ?? "").localeCompare(b.symbol ?? "");
  return (a[key] ?? 0) - (b[key] ?? 0);
}

/** Sortable watchlist. Rows without a number always sit at the bottom, whatever the sort. */
export function WatchlistTable({ rows, sizeUsd, limit }: { rows: WatchlistRow[]; sizeUsd: number; limit?: number }) {
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "totalHaircut", dir: 1 });

  const sorted = useMemo(() => {
    const scored = rows.filter((r) => r.totalHaircut !== null);
    const unscored = rows.filter((r) => r.totalHaircut === null);
    scored.sort((a, b) => compare(a, b, sort.key) * sort.dir);
    return [...scored, ...unscored].slice(0, limit ?? rows.length);
  }, [rows, sort, limit]);

  const toggle = (key: Key) =>
    setSort((cur) => (cur.key === key ? { key, dir: cur.dir === 1 ? -1 : 1 } : { key, dir: key === "maxLtv" || key === "depthUsd" ? -1 : 1 }));

  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <caption className="visually-hidden">
          Collateral risk for a {formatUsd(sizeUsd)} position in each token. Select a column heading to sort.
        </caption>
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={[c.numeric ? table.r : "", c.key === "priceUsd" ? s.narrowHide : ""].join(" ").trim() || undefined}
                aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
              >
                <button type="button" className={s.sortBtn} onClick={() => toggle(c.key)}>
                  {c.label}
                  <span aria-hidden="true" className={s.arrow}>
                    {sort.key === c.key ? (sort.dir === 1 ? "↑" : "↓") : ""}
                  </span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.mint}>
              <th scope="row">
                <Link href={`/t/${r.mint}?size=${sizeUsd}`} className={s.token}>
                  <TokenMark imageUrl={r.imageUrl} symbol={r.symbol} size={24} />
                  <span>
                    <span className={s.sym}>{r.symbol ?? "Unknown"}</span>
                    <span className={s.name}>
                      {r.name}
                      {r.kind === "tokenized" ? " (tokenized stock)" : ""}
                    </span>
                  </span>
                </Link>
              </th>
              <td className={`${table.r} ${s.narrowHide} num`}>{r.priceUsd === null ? "n/a" : formatPrice(r.priceUsd)}</td>
              <td className={`${table.r} num`}>{r.depthUsd === null ? "n/a" : formatUsd(r.depthUsd, { compact: true })}</td>
              {r.totalHaircut === null ? (
                <td colSpan={3} className={`${s.insufficient} muted`}>
                  {r.insufficient ?? "Not enough data for a number."}
                </td>
              ) : (
                <>
                  <td className={`${table.r} num`}>{formatPct(r.totalHaircut)}</td>
                  <td className={`${table.r} num`}>
                    <Change value={r.haircutChange} />
                  </td>
                  <td className={`${table.r} ${s.ltvCell}`}>
                    <span className="num">{r.maxLtv === null ? "n/a" : formatPct(r.maxLtv, 0)}</span>
                    {r.tier ? (
                      <span className={`figure ${s.tier} ${r.tier === "D" || r.tier === "E" ? "risk" : ""}`}>
                        <span className="visually-hidden">tier </span>
                        {r.tier}
                      </span>
                    ) : null}
                    {r.confidence && r.confidence !== "high" ? <span className={s.conf}>{r.confidence} confidence</span> : null}
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="faint">new</span>;
  const pts = value * 100;
  if (Math.abs(pts) < 0.05) return <span className="faint">0.0</span>;
  // A higher haircut is worse for a borrower, so increases read as risk.
  return (
    <span className={pts > 0 ? "risk" : "safe"}>
      {pts > 0 ? "+" : "−"}
      {Math.abs(pts).toFixed(1)}
      <span className="visually-hidden"> percentage points since the previous fetch</span>
    </span>
  );
}
