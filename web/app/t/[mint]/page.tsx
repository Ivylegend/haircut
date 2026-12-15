import { formatPct, formatUsd } from "@haircut/model";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApiErrorNote } from "@/components/ApiErrorNote";
import doc from "@/components/Doc.module.css";
import { Skeleton } from "@/components/Skeleton";
import { TokenView } from "@/components/token/TokenView";
import { serverApi } from "@/lib/server";
import { parseSize, tokenPath } from "@/lib/site";

/** Title and share card name the token and its numbers, so a shared link explains itself. */
export async function generateMetadata(props: PageProps<"/t/[mint]">): Promise<Metadata> {
  const [{ mint }, sp] = await Promise.all([props.params, props.searchParams]);
  const size = parseSize(sp.size);
  const res = await serverApi.risk(decodeURIComponent(mint), size);
  const image = `/t/${mint}/og?size=${Math.round(size)}`;
  if (!res.ok) return { title: "Token", openGraph: { images: [image] }, twitter: { card: "summary_large_image", images: [image] } };
  const r = res.data;
  const symbol = r.token.symbol ?? "Token";
  const a = r.assessment;
  const title = `${symbol} as collateral`;
  const description = a
    ? `${formatUsd(size)} of ${symbol} is quoted at ${formatUsd(a.quotedValueUsd)}. Haircut would lend ${formatUsd(a.lendableValueUsd)} against it (tier ${a.tier}, max LTV ${formatPct(a.maxLtv, 0)}).`
    : `Haircut could not find a lendable value for ${symbol}: ${r.insufficient?.message ?? "not enough data."}`;
  return {
    title,
    description,
    openGraph: { title: `${title} | Haircut`, description, images: [{ url: image, width: 1200, height: 630 }], url: tokenPath(mint, size) },
    twitter: { card: "summary_large_image", title: `${title} | Haircut`, description, images: [image] },
  };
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
