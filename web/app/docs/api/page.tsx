import type { Metadata } from "next";
import { CoinGeckoCredit } from "@/components/CoinGeckoCredit";
import doc from "@/components/Doc.module.css";
import table from "@/components/Table.module.css";
import { API_URL } from "@/lib/api";
import s from "./apidocs.module.css";

export const metadata: Metadata = { title: "Risk feed API" };

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

const ENDPOINTS: { id: string; method: string; path: string; summary: string; curl: string; notes: string[] }[] = [
  {
    id: "risk",
    method: "GET",
    path: "/v1/risk/{mint}?size={usd}",
    summary: "Full collateral assessment of one token at one position size.",
    curl: `curl "${API_URL}/v1/risk/${BONK}?size=50000"`,
    notes: [
      "size is the position in US dollars, 1 to 1,000,000,000. Default 10,000.",
      "assessment is null and insufficient explains why when there is not enough data for a number. The status is still 200.",
      "input is exactly what the model was given. Run the open-source model on it to recompute at any other size without calling the API again.",
    ],
  },
  {
    id: "batch",
    method: "POST",
    path: "/v1/risk/batch",
    summary: "Up to 20 assessments in one call. One failure does not fail the batch.",
    curl: `curl -X POST "${API_URL}/v1/risk/batch" \\
  -H "content-type: application/json" \\
  -d '{"items":[{"mint":"${BONK}","size":10000},{"mint":"JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN","size":10000}]}'`,
    notes: ["Each result is either { ok: true, report } or { ok: false, error: { error, message } }."],
  },
  {
    id: "search",
    method: "GET",
    path: "/v1/search?q={text}",
    summary: "Find Solana tokens by name, symbol or mint address.",
    curl: `curl "${API_URL}/v1/search?q=bonk"`,
    notes: ["Results are ranked by liquidity in pools paired with SOL, liquid-staked SOL or a stablecoin."],
  },
  {
    id: "wallet",
    method: "GET",
    path: "/v1/wallet/{owner}",
    summary: "Holdings of a wallet, each valued at its headline price and its lendable value.",
    curl: `curl "${API_URL}/v1/wallet/{owner}"`,
    notes: [
      "Holdings are read from Solana RPC. Only the 12 largest holdings worth $1 or more are assessed per request; the rest are listed with the reason.",
      "SOL, liquid-staked SOL and stablecoins are reference assets: listed at face value and not haircut.",
    ],
  },
  {
    id: "watchlist",
    method: "GET",
    path: "/v1/watchlist?size={usd}",
    summary: "The watchlist tokens assessed at one size, with the change since the previous build.",
    curl: `curl "${API_URL}/v1/watchlist?size=10000"`,
    notes: ["size must be one of 1000, 10000, 50000, 100000 or 250000. The list is rebuilt at most every five minutes."],
  },
  {
    id: "validation",
    method: "GET",
    path: "/v1/validation",
    summary: "The latest back-test report: sample, hits, misses and exclusions.",
    curl: `curl "${API_URL}/v1/validation"`,
    notes: [],
  },
];

const ERRORS: [number, string, string][] = [
  [400, "invalid_input", "A parameter failed validation. The message names the field."],
  [404, "not_found", "Neither CoinGecko nor Solana RPC knows this mint."],
  [429, "rate_limited", "More than 60 requests in a minute from your IP. Wait and retry."],
  [502, "upstream_unavailable", "CoinGecko did not answer and no cached copy was available."],
  [503, "upstream_rate_limited", "Haircut is at its own CoinGecko budget. Retry in a minute."],
  [503, "rpc_unavailable", "Solana RPC did not answer for a wallet read."],
  [500, "internal", "Unexpected error. Please report it."],
];

const FIELDS: [string, string][] = [
  ["assessment.realizableValueUsd", "What the position would fetch if sold now across the accepted pools, after price impact and fees."],
  ["assessment.totalHaircut", "Fraction of quoted value removed after every factor: 1 − Π(1 − factor)."],
  ["assessment.factors[]", "Each factor's own haircut, its share of the total, a one-sentence explanation, and whether it used a default."],
  ["assessment.maxLtv", "Recommended maximum loan as a fraction of quoted value."],
  ["assessment.liquidationThreshold", "Loan-to-value at which the position should be liquidated."],
  ["assessment.tier", "A to E. E means do not lend against it."],
  ["assessment.confidence", "high, medium or low, with confidenceReasons explaining every downgrade."],
  ["pools[] / excludedPools[]", "Every pool used, and every pool left out with the reason."],
  ["asOf", "Fetch time of the oldest market, info, price history and onchain data used."],
  ["sources[]", "Every upstream call behind the response: what, which endpoint, when, and whether it came from cache after a failure."],
  ["stale", "True when any source was served from cache because the upstream failed."],
];

export default function ApiDocsPage() {
  return (
    <div className={doc.doc}>
      <div className={doc.grid}>
        <div className={doc.main}>
          <h1>Risk feed API</h1>
          <p className={doc.lede}>
            The numbers behind every page, as JSON. Free to use, no key, CORS-restricted to this site for browsers, open to servers.
          </p>
          <dl className={s.facts}>
            <dt>Base URL</dt>
            <dd>
              <code>{API_URL}</code>
            </dd>
            <dt>Schema</dt>
            <dd>
              <a href={`${API_URL}/openapi.json`}>OpenAPI 3.1 document</a>
            </dd>
            <dt>Rate limit</dt>
            <dd>60 requests per minute per IP</dd>
          </dl>

          {ENDPOINTS.map((e) => (
            <section key={e.id} id={e.id} className={doc.section} aria-labelledby={`${e.id}-h`}>
              <h2 id={`${e.id}-h`} className={s.endpoint}>
                <span className={s.method}>{e.method}</span> <code>{e.path}</code>
              </h2>
              <p>{e.summary}</p>
              <pre className={s.pre} tabIndex={0} aria-label={`Example request for ${e.path}`}>
                <code>{e.curl}</code>
              </pre>
              {e.notes.length ? (
                <ul className={s.notes}>
                  {e.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}

          <section id="fields" className={doc.section} aria-labelledby="fields-h">
            <div className={doc.sectionHead}>
              <h2 id="fields-h">Fields that matter</h2>
            </div>
            <div className={table.wrap}>
              <table className={table.table}>
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">Meaning</th>
                  </tr>
                </thead>
                <tbody>
                  {FIELDS.map(([f, m]) => (
                    <tr key={f}>
                      <th scope="row">
                        <code>{f}</code>
                      </th>
                      <td>{m}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="errors" className={doc.section} aria-labelledby="errors-h">
            <div className={doc.sectionHead}>
              <h2 id="errors-h">Errors</h2>
            </div>
            <p>
              Every error has the body <code>{`{ "error": "<code>", "message": "<plain words>" }`}</code>.
            </p>
            <div className={table.wrap}>
              <table className={table.table}>
                <thead>
                  <tr>
                    <th scope="col" className={table.r}>
                      Status
                    </th>
                    <th scope="col">Code</th>
                    <th scope="col">When</th>
                  </tr>
                </thead>
                <tbody>
                  {ERRORS.map(([status, code, when]) => (
                    <tr key={code}>
                      <td className={`${table.r} num`}>{status}</td>
                      <th scope="row">
                        <code>{code}</code>
                      </th>
                      <td>{when}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="versioning" className={doc.section} aria-labelledby="versioning-h">
            <div className={doc.sectionHead}>
              <h2 id="versioning-h">Versioning and freshness</h2>
            </div>
            <p>
              The version is in the path and in every body as <code>apiVersion</code>. Within v1, fields are only added, never
              renamed or removed. Model parameters can change; when they do, the methodology page records it.
            </p>
            <p>
              Market data is cached for two minutes, token info for thirty, and daily price history for an hour. If CoinGecko fails,
              the last good copy is served for a limited time and the response says <code>stale: true</code>.
            </p>
          </section>

          <section id="attribution" className={doc.section} aria-labelledby="attribution-h">
            <div className={doc.sectionHead}>
              <h2 id="attribution-h">Attribution</h2>
            </div>
            <p>
              Market and onchain data come from the CoinGecko API, including GeckoTerminal onchain data. If you display numbers from
              this feed, credit CoinGecko next to them. Nothing here is financial advice.
            </p>
            <CoinGeckoCredit onchain />
          </section>
        </div>
        <aside className={doc.aside} aria-label="On this page">
          <nav className={s.toc}>
            <p className={s.tocTitle}>On this page</p>
            <ul>
              {ENDPOINTS.map((e) => (
                <li key={e.id}>
                  <a href={`#${e.id}`}>
                    {e.method} {e.path.split("?")[0]}
                  </a>
                </li>
              ))}
              <li>
                <a href="#fields">Fields</a>
              </li>
              <li>
                <a href="#errors">Errors</a>
              </li>
              <li>
                <a href="#versioning">Versioning</a>
              </li>
            </ul>
          </nav>
        </aside>
      </div>
    </div>
  );
}
