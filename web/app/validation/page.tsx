import { formatPct, formatPrice, formatUsd } from "@haircut/model";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ApiErrorNote } from "@/components/ApiErrorNote";
import { CoinGeckoCredit } from "@/components/CoinGeckoCredit";
import doc from "@/components/Doc.module.css";
import { Skeleton } from "@/components/Skeleton";
import table from "@/components/Table.module.css";
import { API_URL, type ValidationCase, type ValidationReport } from "@/lib/api";
import { serverApi } from "@/lib/server";
import s from "./validation.module.css";

export const metadata: Metadata = { title: "Validation" };

const REPO_SCRIPT = "https://github.com/Ivylegend/haircut/blob/main/api/scripts/validate.mts";

const OUTCOME_TEXT: Record<ValidationCase["outcome"], string> = {
  liquidated: "Liquidated, loan covered",
  untouched: "Never reached the threshold",
  breach: "Lender lost money",
  declined: "Model declined to lend",
};

export default function ValidationPage() {
  return (
    <div className={doc.doc}>
      <h1>Validation</h1>
      <p className={doc.lede}>
        Would a lender following these numbers have been repaid? Tested against each token&rsquo;s own price history, including the
        falls.
      </p>
      <Suspense fallback={<Skeleton label="Loading the latest back-test" />}>
        <Loader />
      </Suspense>
    </div>
  );
}

async function Loader() {
  const res = await serverApi.validation();
  if (!res.ok) return <ApiErrorNote failure={res} subject="the validation report" />;
  return <Report v={res.data} />;
}

function pValue(p: number | null): string {
  if (p === null) return "n/a";
  return p < 0.001 ? "p < 0.001" : `p = ${p.toFixed(3)}`;
}

function Report({ v }: { v: ValidationReport }) {
  const f = v.falls;
  const vb = v.varBacktest;
  const rejects = vb.kupiecPValue !== null && vb.kupiecPValue < 0.05;
  const breaches = f.cases.filter((c) => c.outcome === "breach");
  const segments: { key: ValidationCase["outcome"]; n: number }[] = [
    { key: "liquidated", n: f.liquidated },
    { key: "untouched", n: f.untouched },
    { key: "breach", n: f.breach },
    { key: "declined", n: f.declined },
  ];

  return (
    <>
      <p className={`${s.meta} faint`}>
        Run on {new Date(v.generatedAt).toUTCString().replace("GMT", "UTC")} over {v.sample.included} of {v.sample.considered} tokens,{" "}
        {formatUsd(v.sizeUsd)} positions.
      </p>

      <section className={doc.section} aria-labelledby="falls-h">
        <div className={doc.sectionHead}>
          <h2 id="falls-h">Loans through falls of 40% or more</h2>
        </div>
        <p className={s.headline}>
          <span className={`figure ${s.big} ${f.breach ? "risk" : ""}`}>{f.breach}</span>
          <span className={s.headlineText}>
            of {f.loansMade} loans lost the lender money ({formatPct(f.breachRate ?? 0)}), across {f.episodes} falls. The model
            declined to lend in {f.declined} more.
          </span>
        </p>
        <OutcomeBar segments={segments} total={f.episodes} />
        {breaches.length ? (
          <>
            <h3 className={s.h3}>Every loss</h3>
            <CaseTable cases={breaches} caption="Falls in which the liquidation did not cover the loan." />
          </>
        ) : null}
        <details className={s.details}>
          <summary>All {f.episodes} falls</summary>
          <CaseTable cases={f.cases} caption="Every fall in the sample, oldest token first." />
        </details>
      </section>

      <section className={doc.section} aria-labelledby="var-h">
        <div className={doc.sectionHead}>
          <h2 id="var-h">Volatility buffer, day by day</h2>
        </div>
        <p className={s.headline}>
          <span className={`figure ${s.big} ${rejects ? "risk" : ""}`}>{formatPct(vb.rate, 2)}</span>
          <span className={s.headlineText}>
            of {vb.observations.toLocaleString("en-US")} token-days lost more than the 1-day 99% buffer, against 1% expected (
            {vb.exceedances} against {Math.round(vb.expected)}). Kupiec test {pValue(vb.kupiecPValue)}.
          </span>
        </p>
        <p className={s.verdict}>
          {rejects
            ? "The test rejects a 1% rate: on its own, the one-day buffer is too thin in the tails. Losses on loans stayed rare because the buffer is only one of several factors, and the liquidation margin sits on top of it. This is the model's weakest assumption, and the methodology says so."
            : "The test does not reject a 1% rate: the buffer is exceeded about as often as it should be."}
        </p>
        <div className={table.wrap}>
          <table className={table.table}>
            <caption className="visually-hidden">Days the buffer was exceeded, by token.</caption>
            <thead>
              <tr>
                <th scope="col">Token</th>
                <th scope="col">History from</th>
                <th scope="col" className={table.r}>
                  Days tested
                </th>
                <th scope="col" className={table.r}>
                  Exceeded
                </th>
                <th scope="col" className={table.r}>
                  Rate
                </th>
              </tr>
            </thead>
            <tbody>
              {vb.perToken.map((t) => (
                <tr key={t.mint}>
                  <th scope="row">{t.symbol ?? t.mint.slice(0, 6)}</th>
                  <td className="num">{t.firstDay}</td>
                  <td className={`${table.r} num`}>{t.observations}</td>
                  <td className={`${table.r} num`}>{t.exceedances}</td>
                  <td className={`${table.r} num ${t.exceedances / Math.max(t.observations, 1) > 0.02 ? "risk" : ""}`}>
                    {formatPct(t.exceedances / Math.max(t.observations, 1), 1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={doc.section} aria-labelledby="method-h">
        <div className={doc.sectionHead}>
          <h2 id="method-h">Method</h2>
        </div>
        <ol className={s.list}>
          {v.method.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ol>
        <p>
          Reproduce it with <a href={REPO_SCRIPT}>api/scripts/validate.mts</a>. Raw results:{" "}
          <a href={`${API_URL}/v1/validation`}>/v1/validation</a>.
        </p>
      </section>

      <section className={doc.section} aria-labelledby="caveats-h">
        <div className={doc.sectionHead}>
          <h2 id="caveats-h">What this does not show</h2>
        </div>
        <ul className={s.list}>
          {v.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <h3 className={s.h3}>Excluded tokens</h3>
        {v.sample.excluded.length ? (
          <ul className={s.list}>
            {v.sample.excluded.map((e) => (
              <li key={e.mint}>
                <strong>{e.symbol ?? e.mint}</strong>: {e.reason}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">None. Every token in the sample had at least 90 days of price history and a current assessment.</p>
        )}
      </section>
      <CoinGeckoCredit onchain className={s.credit} />
    </>
  );
}

function OutcomeBar({ segments, total }: { segments: { key: ValidationCase["outcome"]; n: number }[]; total: number }) {
  const shown = segments.filter((x) => x.n > 0);
  return (
    <figure className={s.bar}>
      <div className={s.barTrack} aria-hidden="true">
        {shown.map((x) => (
          <span key={x.key} className={`${s.seg} ${s[x.key]}`} style={{ flexGrow: x.n }} />
        ))}
      </div>
      <figcaption>
        <ul className={s.legend}>
          {shown.map((x) => (
            <li key={x.key}>
              <span className={`${s.swatch} ${s[x.key]}`} aria-hidden="true" />
              <span className="num">{x.n}</span> {OUTCOME_TEXT[x.key].toLowerCase()} ({formatPct(x.n / Math.max(total, 1), 0)})
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

function CaseTable({ cases, caption }: { cases: ValidationCase[]; caption: string }) {
  return (
    <div className={table.wrap}>
      <table className={`${table.table} ${s.cases}`}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Token</th>
            <th scope="col">Rebuilt on</th>
            <th scope="col" className={table.r}>
              Price
            </th>
            <th scope="col" className={table.r}>
              Tier, max LTV
            </th>
            <th scope="col" className={table.r}>
              Fall in 30 days
            </th>
            <th scope="col" className={table.r}>
              Recovered of loan
            </th>
            <th scope="col">Outcome</th>
          </tr>
        </thead>
        <tbody>
          {cases.map((c) => (
            <tr key={`${c.mint}-${c.asOf}`}>
              <th scope="row">{c.symbol ?? c.mint.slice(0, 6)}</th>
              <td className="num">{c.asOf}</td>
              <td className={`${table.r} num`}>{formatPrice(c.priceAtAsOf)}</td>
              <td className={`${table.r} num`}>
                {c.tier}, {formatPct(c.maxLtv, 0)}
              </td>
              <td className={`${table.r} num`}>{formatPct(c.drawdown30d, 0)}</td>
              <td className={`${table.r} num ${c.recovery !== null && c.recovery < 1 ? "risk" : ""}`}>
                {c.recovery === null ? "n/a" : formatPct(c.recovery, 0)}
              </td>
              <td className={c.outcome === "breach" ? "risk" : undefined}>{OUTCOME_TEXT[c.outcome]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
