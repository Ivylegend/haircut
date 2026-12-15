"use client";

import { WalletReadyState } from "@solana/wallet-adapter-base";
import { ConnectionProvider, useWallet, WalletProvider } from "@solana/wallet-adapter-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import type { WalletReport } from "@haircut/model";
import { ApiErrorNote } from "@/components/ApiErrorNote";
import { Skeleton } from "@/components/Skeleton";
import { api, type ApiResult } from "@/lib/api";
import { WalletReportView } from "./WalletReportView";
import s from "./wallet.module.css";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
// Only used by the adapter for signing, which this page never asks for. Holdings are read by the Haircut API.
export const ENDPOINT = "https://api.mainnet-beta.solana.com";

/** Wallet adapters are discovered through the Wallet Standard, so no adapter list is bundled. */
export function WalletClient({ initialAddress }: { initialAddress: string | null }) {
  return (
    <ConnectionProvider endpoint={ENDPOINT}>
      <WalletProvider wallets={[]} autoConnect={false}>
        <WalletInner initialAddress={initialAddress} />
      </WalletProvider>
    </ConnectionProvider>
  );
}

function WalletInner({ initialAddress }: { initialAddress: string | null }) {
  const router = useRouter();
  const { publicKey, disconnect, connected } = useWallet();
  const [pasted, setPasted] = useState<string | null>(initialAddress);
  const [result, setResult] = useState<{ address: string; res: ApiResult<WalletReport> } | null>(null);
  const [reload, setReload] = useState(0);

  const connectedAddress = publicKey?.toBase58() ?? null;
  const target = connectedAddress ?? pasted;

  useEffect(() => {
    if (!target) return;
    let live = true;
    api.wallet(target).then((res) => {
      if (live) setResult({ address: target, res });
    });
    return () => {
      live = false;
    };
  }, [target, reload]);

  const choose = (address: string | null) => {
    setPasted(address);
    router.replace(address ? `/wallet?address=${address}` : "/wallet", { scroll: false });
  };

  const current = result && result.address === target ? result.res : null;

  return (
    <>
      <div className={s.entry}>
        <section aria-labelledby="connect-title" className={s.entryCol}>
          <h2 id="connect-title" className={s.entryTitle}>
            Connect a wallet
          </h2>
          <p className={s.entryNote}>Read-only. This page asks for your address and never requests a signature.</p>
          {connected && connectedAddress ? (
            <div className={s.connected}>
              <p>
                Connected <code className={s.addr}>{short(connectedAddress)}</code>
              </p>
              <button type="button" className={s.textBtn} onClick={() => disconnect()}>
                Disconnect
              </button>
            </div>
          ) : (
            <WalletList />
          )}
        </section>
        <section aria-labelledby="paste-title" className={s.entryCol}>
          <h2 id="paste-title" className={s.entryTitle}>
            Or inspect any address
          </h2>
          <PasteForm initial={pasted} disabled={connected} onSubmit={choose} />
        </section>
      </div>

      <div className={s.report} aria-live="polite">
        {!target ? (
          <p className="muted">
            Connect a wallet or paste an address to see what its tokens are worth as collateral, holding by holding.
          </p>
        ) : !current ? (
          <Skeleton label={`Reading holdings for ${short(target)} and assessing each token`} />
        ) : current.ok ? (
          <WalletReportView report={current.data} />
        ) : (
          <>
            <ApiErrorNote failure={current} subject="this wallet" />
            <button type="button" className={s.textBtn} onClick={() => setReload((n) => n + 1)}>
              Try again
            </button>
          </>
        )}
      </div>
    </>
  );
}

/** Installed wallets, discovered through the Wallet Standard. Picking one connects it. */
export function WalletList({
  emptyNote = "No Solana wallet extension was found in this browser. Install one such as Phantom, Solflare or Backpack, or paste an address instead.",
}: { emptyNote?: string } = {}) {
  const { wallets, select, connect, wallet, connecting } = useWallet();
  const [error, setError] = useState<string | null>(null);
  const [wanted, setWanted] = useState(false);
  const available = wallets.filter(
    (w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable,
  );

  // select() only records the choice; connect once the provider has switched to it.
  useEffect(() => {
    if (!wanted || !wallet) return;
    connect()
      .catch((e: unknown) => setError(e instanceof Error && e.message ? e.message : "The wallet did not connect."))
      .finally(() => setWanted(false));
  }, [wanted, wallet, connect]);

  if (available.length === 0) {
    return (
      <p className={s.entryNote}>{emptyNote}</p>
    );
  }
  return (
    <>
      <ul className={s.wallets}>
        {available.map((w) => (
          <li key={w.adapter.name}>
            <button
              type="button"
              className={s.walletBtn}
              disabled={connecting}
              onClick={() => {
                setError(null);
                select(w.adapter.name);
                setWanted(true);
              }}
            >
              {/* Wallet icons are data URIs supplied by the extension itself. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={w.adapter.icon} alt="" width={20} height={20} />
              {w.adapter.name}
              {connecting && wallet?.adapter.name === w.adapter.name ? <span className="faint"> connecting</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {error ? (
        <p className={`${s.entryNote} risk`} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

function PasteForm({ initial, disabled, onSubmit }: { initial: string | null; disabled: boolean; onSubmit: (a: string | null) => void }) {
  const id = useId();
  const [value, setValue] = useState(initial ?? "");
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className={s.paste}
      onSubmit={(e) => {
        e.preventDefault();
        const v = value.trim();
        if (!v) return onSubmit(null);
        if (!ADDRESS.test(v)) {
          setError("That is not a Solana address. Addresses are 32 to 44 characters of base58, with no 0, O, I or l.");
          return;
        }
        setError(null);
        onSubmit(v);
      }}
    >
      <label htmlFor={`${id}-a`} className={s.entryNote}>
        Wallet address
      </label>
      <div className={s.pasteRow}>
        <input
          id={`${id}-a`}
          className={`${s.pasteInput} num`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-e` : undefined}
        />
        <button type="submit" className={s.submit} disabled={disabled}>
          Assess
        </button>
      </div>
      {disabled ? <p className={s.entryNote}>Disconnect to inspect a different address.</p> : null}
      {error ? (
        <p id={`${id}-e`} className={`${s.entryNote} risk`} role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function short(a: string): string {
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}
