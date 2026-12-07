import { formatUsd } from "@haircut/model";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApiErrorNote } from "@/components/ApiErrorNote";
import { CoinGeckoCredit } from "@/components/CoinGeckoCredit";
import doc from "@/components/Doc.module.css";
import { Skeleton } from "@/components/Skeleton";
import { WatchlistTable } from "@/components/WatchlistTable";
import { serverApi } from "@/lib/server";
import s from "./watchlist.module.css";

export const metadata: Metadata = { title: "Watchlist" };

const SIZES = [1_000, 10_000, 50_000, 100_000, 250_000];

function parseSize(raw: string | string[] | undefined): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return SIZES.includes(n) ? n : 10_000;
}

async function Loader({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const size = parseSize((await searchParams).size);
  const res = await serverApi.watchlist(size);
  return (
    <>
      <nav className={s.sizes} aria-label="Position size">
        <span className="muted">Position size</span>
        {SIZES.map((v) => (
          <Link key={v} href={`/watchlist?size=${v}`} className={s.size} aria-current={v === size ? "page" : undefined}>
            {formatUsd(v, { compact: true })}
          </Link>
        ))}
      </nav>
      {res.ok ? (
        <>
          <WatchlistTable rows={res.data.rows} sizeUsd={size} />
          <p className={`${s.meta} faint`}>
            Built {new Date(res.data.builtAt).toUTCString().replace("GMT", "UTC")}.{" "}
            {res.data.previousBuiltAt
              ? `Change compares with the build at ${new Date(res.data.previousBuiltAt).toUTCString().replace("GMT", "UTC")}, in percentage points of haircut.`
              : "Change appears once the list has been rebuilt; it rebuilds at most every five minutes."}
          </p>
          <CoinGeckoCredit onchain className={s.credit} />
        </>
      ) : (
        <ApiErrorNote failure={res} subject="the watchlist" />
      )}
    </>
  );
}

export default function WatchlistPage(props: PageProps<"/watchlist">) {
  return (
    <div className={doc.doc}>
      <h1>Watchlist</h1>
      <p className={doc.lede}>
        Long-tail Solana tokens and tokenized stocks, ranked by how much of their quoted value a lender should discount. Lower is
        safer collateral.
      </p>
      <div className={s.body}>
        <Suspense fallback={<Skeleton label="Assessing every token on the watchlist" />}>
          <Loader searchParams={props.searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
