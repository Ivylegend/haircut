"use client";

import { formatUsd } from "@haircut/model";
import { ConnectionProvider, useConnection, useWallet, WalletProvider } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import { useState } from "react";
import { WalletList } from "@/components/wallet/WalletClient";
import r from "./record.module.css";

/** Sends go through this app's relay (/api/rpc): public RPC endpoints often refuse requests from browsers. */
const relay = () => (typeof window === "undefined" ? "http://localhost/api/rpc" : `${window.location.origin}/api/rpc`);

/**
 * Records the assessment on Solana through this app's own Solana Action: the server builds a transaction with one
 * Memo, the connected wallet signs and sends it. Nothing happens until the user presses the button and approves.
 */
export function RecordOnSolana({ mint, size }: { mint: string; size: number }) {
  return (
    <ConnectionProvider endpoint={relay()}>
      <WalletProvider wallets={[]} autoConnect={false}>
        <Recorder mint={mint} size={size} />
      </WalletProvider>
    </ConnectionProvider>
  );
}

type State = { kind: "idle" } | { kind: "busy"; step: string } | { kind: "done"; signature: string } | { kind: "error"; message: string };

function base64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

function Recorder({ mint, size }: { mint: string; size: number }) {
  const { publicKey, connected, sendTransaction, disconnect } = useWallet();
  const { connection } = useConnection();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [choosing, setChoosing] = useState(false);

  const record = async () => {
    if (!publicKey) return;
    try {
      setState({ kind: "busy", step: "Building the transaction" });
      const res = await fetch(`/api/actions/t/${mint}?size=${Math.round(size)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ account: publicKey.toBase58() }),
      });
      const body = (await res.json()) as { transaction?: string; message?: string };
      if (!res.ok || !body.transaction) throw new Error(body.message ?? `The action returned status ${res.status}.`);
      setState({ kind: "busy", step: "Approve in your wallet" });
      const signature = await sendTransaction(Transaction.from(base64ToBytes(body.transaction)), connection);
      setState({ kind: "done", signature });
    } catch (e) {
      const message = e instanceof Error && e.message ? e.message : "The transaction was not sent.";
      setState({
        kind: "error",
        message: /reject|cancel|declin/i.test(message)
          ? "You cancelled in your wallet. Nothing was recorded."
          : /insufficient|AccountNotFound|no record of a prior credit|debit an account/i.test(message)
            ? "The wallet has no SOL for the network fee. Add a little SOL and try again."
            : `Solana did not accept the transaction: ${message}`,
      });
    }
  };

  const ready = connected && publicKey;
  return (
    <section id="record" className={r.panel} aria-labelledby="record-h">
      <div className={r.text}>
        <h2 id="record-h" className={r.title}>
          Record this assessment on Solana
        </h2>
        <p className={r.note}>
          Your wallet signs a memo with these figures at {formatUsd(size)}: sale value, lendable value, max LTV, tier and time. No
          funds move; it costs only the network fee.
        </p>
      </div>

      <div className={r.actions}>
        {ready ? (
          <>
            <button type="button" className={r.primary} onClick={record} disabled={state.kind === "busy"}>
              {state.kind === "busy" ? state.step : `Sign and record at ${formatUsd(size, { compact: true })}`}
            </button>
            <p className={r.meta}>
              Connected <code>{short(publicKey.toBase58())}</code>{" "}
              <button type="button" className={r.link} onClick={() => disconnect()}>
                Disconnect
              </button>
            </p>
          </>
        ) : (
          <button type="button" className={r.primary} onClick={() => setChoosing((v) => !v)} aria-expanded={choosing}>
            Connect wallet
          </button>
        )}
      </div>

      {!ready && choosing ? (
        <div className={r.wallets}>
          <WalletList emptyNote="No Solana wallet extension was found in this browser. Install one such as Phantom, Solflare or Backpack, then reload." />
        </div>
      ) : null}

      <div className={r.status} aria-live="polite">
        {state.kind === "done" ? (
          <p>
            Recorded. Transaction{" "}
            <a href={`https://solscan.io/tx/${state.signature}`} target="_blank" rel="noreferrer">
              <code>{short(state.signature)}</code>
            </a>{" "}
            on Solscan.
          </p>
        ) : null}
        {state.kind === "error" ? (
          <p className="risk" role="alert">
            {state.message}
          </p>
        ) : null}
      </div>
    </section>
  );
}
