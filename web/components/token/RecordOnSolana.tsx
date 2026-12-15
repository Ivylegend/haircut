"use client";

import { formatUsd } from "@haircut/model";
import { ConnectionProvider, useConnection, useWallet, WalletProvider } from "@solana/wallet-adapter-react";
import { Transaction } from "@solana/web3.js";
import { useState } from "react";
import { WalletList } from "@/components/wallet/WalletClient";
import w from "@/components/wallet/wallet.module.css";
import st from "./stress.module.css";

/**
 * Records the assessment on Solana through this app's own Solana Action: the server builds a transaction with one
 * Memo, the connected wallet signs and sends it. Nothing happens until the user presses the button and approves.
 */
/** Sends go through this app's relay (/api/rpc): public RPC endpoints often refuse requests from browsers. */
const relay = () => (typeof window === "undefined" ? "http://localhost/api/rpc" : `${window.location.origin}/api/rpc`);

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

function Recorder({ mint, size }: { mint: string; size: number }) {
  const { publicKey, connected, sendTransaction, disconnect } = useWallet();
  const { connection } = useConnection();
  const [state, setState] = useState<State>({ kind: "idle" });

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
      setState({ kind: "busy", step: "Waiting for your wallet" });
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

  return (
    <div className={st.panel}>
      <p className={`${st.context} muted`}>
        Sign a memo with your wallet that writes this assessment onchain: the size, quoted, sale and lendable values, max LTV, tier
        and time. It moves no funds and costs only the network fee. A lender can point to it as the terms a loan relied on.
      </p>
      {!connected || !publicKey ? (
        <WalletList emptyNote="Connect a Solana wallet to record it. No wallet extension was found in this browser; install one such as Phantom, Solflare or Backpack." />
      ) : (
        <div className={w.connected}>
          <button type="button" className={w.submit} onClick={record} disabled={state.kind === "busy"}>
            {state.kind === "busy" ? state.step : `Sign and record at ${formatUsd(size, { compact: true })}`}
          </button>
          <button type="button" className={w.textBtn} onClick={() => disconnect()}>
            Disconnect
          </button>
        </div>
      )}
      <div aria-live="polite">
        {state.kind === "done" ? (
          <p className={st.context}>
            Sent to Solana. Transaction{" "}
            <a href={`https://solscan.io/tx/${state.signature}`} target="_blank" rel="noreferrer">
              <code>{`${state.signature.slice(0, 8)}…${state.signature.slice(-8)}`}</code>
            </a>{" "}
            on Solscan.
          </p>
        ) : null}
        {state.kind === "error" ? (
          <p className={`${st.context} risk`} role="alert">
            {state.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
