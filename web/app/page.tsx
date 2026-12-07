import { DEFAULT_PARAMS, formatPct, formatUsd, type Assessment, type RiskReport } from "@haircut/model";
import Link from "next/link";
import { Suspense } from "react";
import { ApiErrorNote } from "@/components/ApiErrorNote";
import { CoinGeckoCredit } from "@/components/CoinGeckoCredit";
import doc from "@/components/Doc.module.css";
import { SearchBox } from "@/components/SearchBox";
import { Skeleton } from "@/components/Skeleton";
import { WatchlistTable } from "@/components/WatchlistTable";
import { serverApi } from "@/lib/server";
import s from "./home.module.css";

const EXAMPLE_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // BONK
const EXAMPLE_SIZE = 50_000;

export default function Home() {
  return (
    <div className={doc.doc}>
      <section className={s.hero} aria-labelledby="hero-title">
        <h1 id="hero-title" className={s.title}>
          A quoted price is not what a lender can recover.
        </h1>
        <p className={doc.lede}>
          Haircut measures how much of a Solana token position would survive a forced sale, using live pool depth, volatility,
          holder concentration and token authorities. It turns that into a loan-to-value a lender could defend.
        </p>
        <div className={s.search}>
          <SearchBox />
        </div>
      </section>

      <section className={doc.section} aria-labelledby="example-title">
        <div className={doc.sectionHead}>
          <h2 id="example-title">Worked example, live</h2>
          <span className="faint">{formatUsd(EXAMPLE_SIZE)} of BONK</span>
        </div>
        <Suspense fallback={<Skeleton label="Pricing a live example" />}>
          <WorkedExample />
        </Suspense>
      </section>

      <section className={doc.section} aria-labelledby="ranked-title">
        <div className={doc.sectionHead}>
          <h2 id="ranked-title">Safest collateral first</h2>
          <Link href="/watchlist">Full watchlist</Link>
        </div>
        <Suspense fallback={<Skeleton label="Assessing the watchlist" />}>
          <Ranked />
        </Suspense>
      </section>
    </div>
  );
}

async function WorkedExample() {
  const res = await serverApi.risk(EXAMPLE_MINT, EXAMPLE_SIZE);
  if (!res.ok) return <ApiErrorNote failure={res} subject="the worked example" />;
  if (!res.data.assessment) return <p className="muted">{res.data.insufficient?.message ?? "Not enough data for this example right now."}</p>;
  return <Ledger report={res.data} a={res.data.assessment} />;
}

/** Walks from quoted value to lendable value one step at a time, so every number on the page is accounted for. */
function Ledger({ report, a }: { report: RiskReport; a: Assessment }) {
  const bonus = DEFAULT_PARAMS.ltv.liquidationBonus;
  const steps: { label: string; why: string; removed: number; after: number }[] = [];
  for (const f of a.factors.filter((x) => x.haircut > 0)) {
    const before = steps.at(-1)?.after ?? a.quotedValueUsd;
    steps.push({ label: f.label, why: f.explanation, removed: before * f.haircut, after: before * (1 - f.haircut) });
  }
  const running = steps.at(-1)?.after ?? a.quotedValueUsd;
  const afterBonus = running * (1 - bonus);
  const capped = a.lendableValueUsd < afterBonus - 0.5;

  return (
    <>
      <ol className={s.ledger}>
        <li className={s.row}>
          <span className={s.what}>Quoted value at {formatUsdPrice(report)}</span>
          <span className={`${s.amt} num`} />
          <span className={`${s.run} num`}>{formatUsd(a.quotedValueUsd)}</span>
        </li>
        {steps.map((st) => (
          <li key={st.label} className={s.row}>
            <span className={s.what}>
              {st.label}
              <span className={s.why}>{st.why}</span>
            </span>
            <span className={`${s.amt} num risk`}>−{formatUsd(st.removed)}</span>
            <span className={`${s.run} num`}>{formatUsd(st.after)}</span>
          </li>
        ))}
        <li className={s.row}>
          <span className={s.what}>
            Room for the liquidator
            <span className={s.why}>
              A {formatPct(bonus, 0)} margin so a liquidator is paid to close the position before the lender loses money.
            </span>
          </span>
          <span className={`${s.amt} num risk`}>−{formatUsd(running - afterBonus)}</span>
          <span className={`${s.run} num`}>{formatUsd(afterBonus)}</span>
        </li>
        {capped ? (
          <li className={s.row}>
            <span className={s.what}>
              Tier {a.tier} cap
              <span className={s.why}>Tier {a.tier} collateral is capped at {formatPct(a.maxLtv, 0)} loan-to-value.</span>
            </span>
            <span className={`${s.amt} num risk`}>−{formatUsd(afterBonus - a.lendableValueUsd)}</span>
            <span className={`${s.run} num`}>{formatUsd(a.lendableValueUsd)}</span>
          </li>
        ) : null}
        <li className={`${s.row} ${s.total}`}>
          <span className={s.what}>Lendable</span>
          <span className={`${s.amt} num`}>{formatPct(a.maxLtv, 0)} max LTV</span>
          <span className={`${s.run} figure`}>{formatUsd(a.lendableValueUsd)}</span>
        </li>
      </ol>
      <p className={`${s.after} muted`}>
        <Link href={`/t/${report.mint}?size=${EXAMPLE_SIZE}`}>Open BONK</Link> to change the size and see each pool.
      </p>
      <CoinGeckoCredit onchain />
    </>
  );
}

function formatUsdPrice(report: RiskReport): string {
  const p = report.token.priceUsd;
  return p === null ? "the pool price" : `$${p.toPrecision(4)} per token`;
}

async function Ranked() {
  const res = await serverApi.watchlist(10_000);
  if (!res.ok) return <ApiErrorNote failure={res} subject="the watchlist" />;
  return (
    <>
      <p className="muted">Haircut on a {formatUsd(10_000)} position. Select a column heading to sort.</p>
      <WatchlistTable rows={res.data.rows} sizeUsd={10_000} limit={8} />
      <CoinGeckoCredit onchain className={s.credit} />
    </>
  );
}
