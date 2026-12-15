"use client";

import { formatPct, formatUsd, type Assessment } from "@haircut/model";
import { useState } from "react";
import st from "./share.module.css";
import s from "./token.module.css";

/**
 * Share the current view: a post on X (the link unfurls as the token's share card), the link itself, and the same
 * assessment as a Solana Action link for a Blink client.
 */
export function ShareBar({ mint, size, symbol, a }: { mint: string; size: number; symbol: string; a: Assessment | null }) {
  const [copied, setCopied] = useState(false);
  const [actionCopied, setActionCopied] = useState(false);
  const pageUrl = () => `${window.location.origin}/t/${mint}?size=${Math.round(size)}`;

  const shareOnX = () => {
    const text = a
      ? `${formatUsd(size)} of $${symbol} is quoted at ${formatUsd(a.quotedValueUsd)}. Selling it now would realise ${formatUsd(a.realizableValueUsd)}, and Haircut would lend ${formatUsd(a.lendableValueUsd)} against it (max LTV ${formatPct(a.maxLtv, 0)}).`
      : `Haircut finds no lendable value in $${symbol} at ${formatUsd(size)}.`;
    const url = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(pageUrl())}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", pageUrl());
    }
  };

  /** The Action as a solana-action: URL, which any Blink client (wallet extensions, blink viewers) can open. */
  const copyAction = async () => {
    const action = `solana-action:${window.location.origin}/api/actions/t/${mint}?size=${Math.round(size)}`;
    try {
      await navigator.clipboard.writeText(action);
      setActionCopied(true);
      setTimeout(() => setActionCopied(false), 2000);
    } catch {
      window.prompt("Copy this Solana Action link", action);
    }
  };

  return (
    <div className={st.bar} role="group" aria-label="Share or record this assessment">
      <a href="#record" className={`${s.preset} ${st.record}`}>
        Record on Solana
      </a>
      <button type="button" className={s.preset} onClick={shareOnX}>
        Share on X
      </button>
      <button type="button" className={s.preset} onClick={copy} aria-live="polite">
        {copied ? "Link copied" : "Copy link"}
      </button>
      <button type="button" className={s.preset} onClick={copyAction} title="Copy this assessment as a Solana Action link for a Blink client">
        {actionCopied ? "Action link copied" : "Copy Blink link"}
      </button>
    </div>
  );
}
