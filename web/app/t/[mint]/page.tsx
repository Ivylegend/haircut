import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApiErrorNote } from "@/components/ApiErrorNote";
import doc from "@/components/Doc.module.css";
import { Skeleton } from "@/components/Skeleton";
import { TokenView } from "@/components/token/TokenView";
import { serverApi } from "@/lib/server";

export const metadata: Metadata = { title: "Token" };

function parseSize(raw: string | string[] | undefined): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(n) && n > 0 && n <= 1_000_000_000 ? n : 10_000;
}

async function TokenLoader({
  params,
  searchParams,
}: {
  params: Promise<{ mint: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ mint }, sp] = await Promise.all([params, searchParams]);
  const size = parseSize(sp.size);
  const res = await serverApi.risk(decodeURIComponent(mint), size);
  if (!res.ok) {
    return (
      <div className={doc.doc}>
        <ApiErrorNote failure={res} subject="this token" />
        <p>
          <Link href="/">Search for another token</Link>
        </p>
      </div>
    );
  }
  return <TokenView report={res.data} />;
}

export default function TokenPage(props: PageProps<"/t/[mint]">) {
  return (
    <Suspense fallback={<Skeleton label="Reading pools, price history and the mint account" />}>
      <TokenLoader params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
