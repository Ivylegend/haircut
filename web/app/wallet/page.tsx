import type { Metadata } from "next";
import { Suspense } from "react";
import doc from "@/components/Doc.module.css";
import { WalletClient } from "@/components/wallet/WalletClient";

export const metadata: Metadata = { title: "Wallet" };

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function Loader({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).address;
  const address = typeof raw === "string" && ADDRESS.test(raw) ? raw : null;
  return <WalletClient initialAddress={address} />;
}

export default function WalletPage(props: PageProps<"/wallet">) {
  return (
    <div className={doc.doc}>
      <h1>Borrowing power</h1>
      <p className={doc.lede}>
        What a wallet&rsquo;s tokens are worth to a lender, not what a portfolio tracker shows. Each holding is priced as if it had
        to be sold today.
      </p>
      <div style={{ marginTop: "var(--s-6)" }}>
        <Suspense fallback={null}>
          <Loader searchParams={props.searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
