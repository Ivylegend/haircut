import { formatPct, formatUsd, type WalletHolding, type WalletReport } from "@haircut/model";
import Link from "next/link";
import { CoinGeckoCredit } from "@/components/CoinGeckoCredit";
import table from "@/components/Table.module.css";
import { TokenMark } from "@/components/TokenMark";
import s from "./wallet.module.css";

function amount(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return n.toLocaleString("en-US", { maximumSignificantDigits: 4 });
}

function shortMint(m: string): string {
  return `${m.slice(0, 4)}…${m.slice(-4)}`;
}

export function WalletReportView({ report }: { report: WalletReport }) {
  const { totals } = report;
  const assessed = report.holdings.filter((h) => h.lendableUsd !== null);
  const reference = report.holdings.filter((h) => h.lendableUsd === null && h.notAssessed?.startsWith("Reference asset"));
  const other = report.holdings.filter((h) => h.lendableUsd === null && !h.notAssessed?.startsWith("Reference asset"));
  const cut = totals.headlineUsd > 0 ? 1 - totals.lendableUsd / totals.headlineUsd : 0;

  return (
    <>
      <div className={s.totals}>
        <p className={s.totalLine}>
          <span className={s.totalLabel}>Headline value</span>
          <span className={`figure ${s.totalFigure}`}>{formatUsd(totals.headlineUsd)}</span>
        </p>
        <p className={s.totalLine}>
          <span className={s.totalLabel}>Borrowing power</span>
          <span className={`figure ${s.totalFigure}`}>{formatUsd(totals.lendableUsd)}</span>
        </p>
        <p className={s.totalNote}>
          {totals.assessedCount === 0
            ? "None of the holdings in this wallet could be assessed. Each one is listed below with the reason."
            : `Across ${totals.assessedCount} assessed holding${totals.assessedCount === 1 ? "" : "s"}, a lender would discount ${formatPct(cut)} of the headline value.`}
          {totals.referenceUsd > 0
            ? ` A further ${formatUsd(totals.referenceUsd)} sits in SOL, liquid-staked SOL and stablecoins, shown at face value and not included above.`
            : ""}
        </p>
      </div>

      {assessed.length ? (
        <section className={s.block} aria-labelledby="assessed-title">
          <h2 id="assessed-title" className={s.blockTitle}>
            Assessed holdings
          </h2>
          <div className={table.wrap}>
            <table className={table.table}>
              <caption className="visually-hidden">Each holding valued at its full size, then haircut for a forced sale.</caption>
              <thead>
                <tr>
                  <th scope="col">Token</th>
                  <th scope="col" className={table.r}>
                    Amount
                  </th>
                  <th scope="col" className={table.r}>
                    Headline
                  </th>
                  <th scope="col" className={table.r}>
                    Haircut
                  </th>
                  <th scope="col" className={table.r}>
                    Lendable
                  </th>
                  <th scope="col">Tier</th>
                </tr>
              </thead>
              <tbody>
                {assessed.map((h) => (
                  <tr key={h.mint}>
                    <th scope="row">
                      <TokenCell h={h} />
                    </th>
                    <td className={`${table.r} num`}>{amount(h.amount)}</td>
                    <td className={`${table.r} num`}>{formatUsd(h.valueUsd ?? 0)}</td>
                    <td className={`${table.r} num`}>{formatPct(h.totalHaircut ?? 0)}</td>
                    <td className={`${table.r} num`}>{h.lendableUsd ? formatUsd(h.lendableUsd) : <span className="risk">none</span>}</td>
                    <td>
                      <span className={`figure ${s.tier} ${h.tier === "D" || h.tier === "E" ? "risk" : ""}`}>{h.tier}</span>
                      {h.confidence && h.confidence !== "high" ? <span className={s.conf}>{h.confidence} confidence</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={s.fine}>
            Each holding is assessed at its own full size, as if it were the only collateral being liquidated.
          </p>
        </section>
      ) : null}

      {reference.length ? (
        <section className={s.block} aria-labelledby="ref-title">
          <h2 id="ref-title" className={s.blockTitle}>
            Reference assets at face value
          </h2>
          <HoldingList items={reference} showReason={false} />
          <p className={s.fine}>
            Haircut measures what a sale returns in these assets, so it does not haircut them. A lender would still apply its own
            terms.
          </p>
        </section>
      ) : null}

      {other.length ? (
        <section className={s.block} aria-labelledby="other-title">
          <h2 id="other-title" className={s.blockTitle}>
            Not assessed
          </h2>
          <HoldingList items={other} showReason />
        </section>
      ) : null}

      {report.notes.length ? (
        <ul className={s.notes}>
          {report.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}
      <p className={s.fine}>
        Holdings read from Solana RPC at {new Date(report.generatedAt).toUTCString().replace("GMT", "UTC")}.
      </p>
      <CoinGeckoCredit onchain />
    </>
  );
}

function TokenCell({ h }: { h: WalletHolding }) {
  return (
    <Link href={`/t/${h.mint}${h.valueUsd ? `?size=${Math.round(h.valueUsd)}` : ""}`} className={s.token}>
      <TokenMark imageUrl={h.imageUrl} symbol={h.symbol} size={24} />
      <span>
        <span className={s.sym}>{h.symbol ?? shortMint(h.mint)}</span>
        {h.name ? <span className={s.name}>{h.name}</span> : null}
      </span>
    </Link>
  );
}

function HoldingList({ items, showReason }: { items: WalletHolding[]; showReason: boolean }) {
  return (
    <ul className={s.list}>
      {items.map((h) => (
        <li key={h.mint} className={s.listRow}>
          <TokenCell h={h} />
          <span className={`${s.listAmt} num`}>{amount(h.amount)}</span>
          <span className={`${s.listVal} num`}>{h.valueUsd === null ? "no price" : formatUsd(h.valueUsd)}</span>
          {showReason ? <span className={s.reason}>{h.notAssessed}</span> : null}
        </li>
      ))}
    </ul>
  );
}
