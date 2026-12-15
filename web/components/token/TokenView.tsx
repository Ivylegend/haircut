"use client";

import { assess, formatPct, formatPrice, formatUsd, type Assessment, type RiskReport } from "@haircut/model";
import { useCallback, useMemo, useState } from "react";
import { CoinGeckoCredit } from "@/components/CoinGeckoCredit";
import { StateNote } from "@/components/StateNote";
import { TokenMark } from "@/components/TokenMark";
import doc from "@/components/Doc.module.css";
import table from "@/components/Table.module.css";
import { relativeAge, useNow } from "@/lib/useNow";
import { ProceedsChart } from "./ProceedsChart";
import { RecordOnSolana } from "./RecordOnSolana";
import { ShareBar } from "./ShareBar";
import { SizeControl } from "./SizeControl";
import { StressPanel } from "./StressPanel";
import s from "./token.module.css";

const TIER_TEXT: Record<string, string> = {
  A: "Deep and stable. Accept with a standard haircut.",
  B: "Acceptable with a moderate haircut.",
  C: "Thin or risky. Accept only with a heavy haircut.",
  D: "Marginal. Small positions only.",
  E: "Do not lend against this position at this size.",
};

function shortAddr(a: string) {
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}

export function TokenView({ report }: { report: RiskReport }) {
  const [size, setSize] = useState(report.sizeUsd);
  const now = useNow();

  const onSize = useCallback((next: number) => {
    setSize(next);
    const url = new URL(window.location.href);
    url.searchParams.set("size", String(Math.round(next)));
    window.history.replaceState(null, "", url);
  }, []);

  // Same model package as the API, run in the browser: the slider never waits on the network.
  const result = useMemo(() => assess(report.input, size), [report.input, size]);
  const a: Assessment | null = result.ok ? result.assessment : null;
  const symbol = report.token.symbol ?? shortAddr(report.mint);
  const name = report.token.name ?? "Unknown token";

  return (
    <article className={doc.doc}>
      <header className={s.head}>
        <TokenMark imageUrl={report.token.imageUrl} symbol={report.token.symbol} size={44} />
        <div>
          <h1 className={s.name}>{name}</h1>
          <p className={s.sub}>
            <span>{symbol}</span>
            {report.token.priceUsd !== null ? <span className="num">{formatPrice(report.token.priceUsd)}</span> : null}
            <span className={`num ${s.mint}`} title={report.mint}>
              {shortAddr(report.mint)}
            </span>
          </p>
        </div>
        <ShareBar mint={report.mint} size={size} symbol={symbol} a={a} />
      </header>

      {!a ? (
        <Insufficient report={report} message={result.ok ? null : result.message} />
      ) : (
        <div className={doc.grid}>
          <div className={doc.main}>
            <Hero a={a} />
            <SizeControl value={size} onChange={onSize} />
            <Terms a={a} />

            <section className={doc.section} aria-labelledby="curve-h">
              <div className={doc.sectionHead}>
                <h2 id="curve-h">Proceeds against position size</h2>
                <CoinGeckoCredit onchain />
              </div>
              <ProceedsChart input={report.input} size={size} onPick={onSize} />
              <p className={`${s.caption} muted`}>
                Each point is the model run at that size. The shaded gap is value lost to selling into the pools listed below;
                the lower line is the recommended maximum loan, which also allows for volatility, concentration, authorities and
                price dispersion.
              </p>
            </section>

            <section className={doc.section} aria-labelledby="factors-h">
              <div className={doc.sectionHead}>
                <h2 id="factors-h">What drives the haircut</h2>
              </div>
              <FactorTable a={a} />
            </section>

            <section className={doc.section} aria-labelledby="stress-h">
              <div className={doc.sectionHead}>
                <h2 id="stress-h">If the price crashes</h2>
                <CoinGeckoCredit onchain />
              </div>
              <StressPanel pools={report.input.pools} a={a} />
            </section>

            <section className={doc.section} aria-labelledby="record-h">
              <div className={doc.sectionHead}>
                <h2 id="record-h">Record on Solana</h2>
              </div>
              <RecordOnSolana mint={report.mint} size={size} />
            </section>

            <section className={doc.section} aria-labelledby="pools-h">
              <div className={doc.sectionHead}>
                <h2 id="pools-h">Where it can be sold</h2>
                <CoinGeckoCredit onchain />
              </div>
              <PoolTable report={report} a={a} />
            </section>
          </div>

          <aside className={doc.aside} aria-label="Data quality and sources">
            <Margin report={report} a={a} now={now} />
          </aside>
        </div>
      )}
    </article>
  );
}

function Hero({ a }: { a: Assessment }) {
  const realizedShare = a.quotedValueUsd > 0 ? a.realizableValueUsd / a.quotedValueUsd : 0;
  return (
    <section className={s.hero} aria-label="Quoted versus lendable value">
      <p className={s.heroLine}>
        <span className={s.heroLabel}>Quoted</span>
        <span className={`figure ${s.heroFigure}`}>{formatUsd(a.quotedValueUsd)}</span>
      </p>
      <p className={s.heroLine}>
        <span className={s.heroLabel}>Lendable</span>
        <span className={`figure ${s.heroFigure} ${a.maxLtv === 0 ? "risk" : ""}`}>{formatUsd(a.lendableValueUsd)}</span>
      </p>
      <div
        className={s.cut}
        role="img"
        aria-label={`Of ${formatUsd(a.quotedValueUsd)} quoted, a sale now would realise ${formatUsd(a.realizableValueUsd)} and the recommended loan is ${formatUsd(a.lendableValueUsd)}.`}
      >
        <span className={s.cutLend} style={{ width: `${a.maxLtv * 100}%` }} />
        <span className={s.cutReal} style={{ left: `${realizedShare * 100}%` }} />
      </div>
      <p className={s.heroNote}>
        Selling now would realise <strong className="num">{formatUsd(a.realizableValueUsd)}</strong> ({formatPct(realizedShare)} of
        quoted). After every factor, the model removes <strong className="num risk">{formatPct(a.totalHaircut)}</strong> and
        recommends lending at most <strong className="num">{formatPct(a.maxLtv)}</strong> of quoted value.
      </p>
    </section>
  );
}

function Terms({ a }: { a: Assessment }) {
  return (
    <dl className={s.terms}>
      <div>
        <dt>Risk tier</dt>
        <dd>
          <span className={`figure ${s.tier} ${a.tier === "E" || a.tier === "D" ? "risk" : ""}`}>{a.tier}</span>
          <span className={s.tierText}>{TIER_TEXT[a.tier]}</span>
        </dd>
      </div>
      <div>
        <dt>Max loan to value</dt>
        <dd className={`figure ${s.term}`}>{formatPct(a.maxLtv)}</dd>
      </div>
      <div>
        <dt>Liquidation threshold</dt>
        <dd className={`figure ${s.term}`}>{formatPct(a.liquidationThreshold)}</dd>
      </div>
      <div>
        <dt>Confidence</dt>
        <dd className={`figure ${s.term} ${a.confidence === "low" ? "risk" : ""}`}>{a.confidence}</dd>
      </div>
    </dl>
  );
}

function FactorTable({ a }: { a: Assessment }) {
  const max = Math.max(...a.factors.map((f) => f.contribution), 1e-9);
  return (
    <div className={table.wrap}>
      <table className={table.table}>
        <caption className="faint">
          Factors combine multiplicatively: total = 1 − Π(1 − factor). Each factor&rsquo;s share of the total is proportional to
          −ln(1 − factor), so the shares add up exactly.
        </caption>
        <thead>
          <tr>
            <th scope="col">Factor</th>
            <th scope="col" className={table.r}>
              Alone
            </th>
            <th scope="col">Share of {formatPct(a.totalHaircut)}</th>
          </tr>
        </thead>
        <tbody>
          {a.factors.map((f) => (
            <tr key={f.key}>
              <th scope="row" className={s.factorName}>
                {f.label}
                <span className={s.factorWhy}>
                  {f.explanation}
                  {f.usedDefault ? " Uses a documented default." : ""}
                </span>
              </th>
              <td className={`${table.r} num`}>{formatPct(f.haircut)}</td>
              <td className={s.barCell}>
                <span className={s.bar} style={{ width: `${(f.contribution / max) * 100}%` }} />
                <span className="num">{formatPct(f.contribution)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PoolTable({ report, a }: { report: RiskReport; a: Assessment }) {
  const routed = new Map(a.route.map((r) => [r.poolId, r]));
  return (
    <>
      <div className={table.wrap}>
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">Pool</th>
              <th scope="col">Venue</th>
              <th scope="col" className={table.r}>
                Depth received
              </th>
              <th scope="col" className={table.r}>
                Routed here
              </th>
              <th scope="col" className={table.r}>
                24h volume
              </th>
            </tr>
          </thead>
          <tbody>
            {report.pools.map((p) => {
              const r = routed.get(p.address);
              return (
                <tr key={p.address}>
                  <td>
                    {p.name}
                    <span className={s.poolMeta}>
                      {p.concentrated ? "Concentrated or non-constant-product. " : ""}
                      {p.assumedBalanced ? "Reserves split 50/50 (assumed). " : ""}
                      {p.feeRate === null ? "Fee not reported; 0.25% assumed." : `Fee ${formatPct(p.feeRate, 2)}.`}
                    </span>
                  </td>
                  <td>{p.dexName}</td>
                  <td className={`${table.r} num`}>{formatUsd(p.depthUsd, { compact: true })}</td>
                  <td className={`${table.r} num`}>{r ? formatUsd(r.sizeUsd, { compact: true }) : "none"}</td>
                  <td className={`${table.r} num`}>{p.volume24hUsd !== null ? formatUsd(p.volume24hUsd, { compact: true }) : "n/a"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {report.excludedPools.length ? (
        <details className={s.excluded}>
          <summary>
            {report.excludedPools.length} pool{report.excludedPools.length === 1 ? "" : "s"} not counted
          </summary>
          <ul>
            {report.excludedPools.map((p) => (
              <li key={p.address}>
                {p.name} on {p.dex}
                {p.reserveUsd !== null ? `, ${formatUsd(p.reserveUsd, { compact: true })} reserve` : ""}. {p.reason}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}

function Margin({ report, a, now }: { report: RiskReport; a: Assessment | null; now: number | null }) {
  const onchain = report.onchain;
  return (
    <div className={s.margin}>
      <section>
        <h2 className={s.marginHead}>Data age</h2>
        <p>
          Market data {relativeAge(report.asOf.market, now)}. Holders {relativeAge(report.asOf.info, now)}. Price history{" "}
          {relativeAge(report.asOf.ohlcv, now)}.
          {report.stale ? <strong className="risk"> Some data is cached from before an upstream failure.</strong> : null}
        </p>
      </section>
      {a && a.confidenceReasons.length ? (
        <section>
          <h2 className={s.marginHead}>Why confidence is {a.confidence}</h2>
          <ul className={s.list}>
            {a.confidenceReasons.map((r) => (
              <li key={r.message} className={r.severity === "major" ? "risk" : undefined}>
                {r.message}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h2 className={s.marginHead}>Read from Solana</h2>
        {onchain.ok ? (
          <ul className={s.list}>
            <li>Mint authority: {onchain.mintAuthority ? <span className="risk">active ({shortAddr(onchain.mintAuthority)})</span> : "revoked"}</li>
            <li>
              Freeze authority: {onchain.freezeAuthority ? <span className="risk">active ({shortAddr(onchain.freezeAuthority)})</span> : "revoked"}
            </li>
            <li>
              Supply <span className="num">{new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(onchain.supply)}</span>,{" "}
              {onchain.program === "spl-token-2022" ? "Token-2022" : "SPL Token"} program
            </li>
            {onchain.largestAccountsTop10Share !== null ? (
              <li>10 largest token accounts hold {formatPct(onchain.largestAccountsTop10Share)} (includes pool vaults)</li>
            ) : null}
          </ul>
        ) : (
          <p className="risk">{onchain.message}</p>
        )}
      </section>
      {report.references.length ? (
        <section>
          <h2 className={s.marginHead}>Price cross-checks</h2>
          <ul className={s.list}>
            {report.references.map((r) => (
              <li key={r.source}>
                {r.source}: <span className="num">{formatPrice(r.priceUsd)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {report.notes.length ? (
        <section>
          <h2 className={s.marginHead}>Notes</h2>
          <ul className={s.list}>
            {report.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h2 className={s.marginHead}>Sources</h2>
        <ul className={s.list}>
          {report.sources.map((src) => (
            <li key={src.name}>
              {src.name}: {src.provider}, <code>{src.endpoint}</code>
            </li>
          ))}
        </ul>
        <CoinGeckoCredit />
      </section>
    </div>
  );
}

function Insufficient({ report, message }: { report: RiskReport; message: string | null }) {
  const reason = report.insufficient?.reason;
  const title = reason === "reference_asset" ? "Not modelled: a reference asset" : "Not enough data";
  return (
    <>
      <StateNote title={title} tone={reason === "reference_asset" ? "neutral" : "risk"} role="status">
        <p>{report.insufficient?.message ?? message}</p>
        {reason !== "reference_asset" ? (
          <p>Haircut does not estimate a number without the data behind it. Try another token, or check back once it trades.</p>
        ) : null}
      </StateNote>
      {report.notes.length ? (
        <ul className={s.list}>
          {report.notes.map((n) => (
            <li key={n} className="muted">
              {n}
            </li>
          ))}
        </ul>
      ) : null}
      <CoinGeckoCredit />
    </>
  );
}
