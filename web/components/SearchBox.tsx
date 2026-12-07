"use client";

import { formatUsd, type SearchResult } from "@haircut/model";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/api";
import { TokenMark } from "./TokenMark";
import styles from "./SearchBox.module.css";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "results"; results: SearchResult[] }
  | { kind: "empty" }
  | { kind: "error"; message: string };

/** Combobox search: token name, symbol or mint. Arrow keys move, Enter opens, Escape closes. */
export function SearchBox({ autoFocus = false }: { autoFocus?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [q, setQ] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      setState({ kind: "loading" });
      const res = await api.search(query);
      if (mine !== seq.current) return;
      if (!res.ok) setState({ kind: "error", message: res.message });
      else if (res.data.results.length === 0) setState({ kind: "empty" });
      else setState({ kind: "results", results: res.data.results });
      setActive(-1);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const results = state.kind === "results" ? state.results : [];
  const go = (mint: string) => {
    setOpen(false);
    router.push(`/t/${mint}`);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = results[active >= 0 ? active : 0];
      if (pick) go(pick.mint);
      else if (ADDRESS.test(q.trim())) go(q.trim());
    }
  };

  const showList = open && q.trim().length >= 2 && state.kind !== "idle";

  return (
    <div className={styles.wrap}>
      <label htmlFor={`${id}-q`} className={styles.label}>
        Token name, symbol or mint address
      </label>
      <input
        id={`${id}-q`}
        className={styles.input}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder="BONK, JUP, or a mint address"
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          if (e.target.value.trim().length < 2) setState({ kind: "idle" });
        }}
        onKeyDown={onKey}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {showList ? (
        <div className={styles.panel}>
          {state.kind === "loading" ? (
            <p className={styles.status} role="status">
              Searching Solana pools
            </p>
          ) : null}
          {state.kind === "empty" ? (
            <p className={styles.status} role="status">
              No Solana token matches &ldquo;{q.trim()}&rdquo;. Try the symbol without a dollar sign, or paste the mint address.
            </p>
          ) : null}
          {state.kind === "error" ? (
            <p className={`${styles.status} risk`} role="alert">
              {state.message}
            </p>
          ) : null}
          {results.length ? (
            <ul id={`${id}-list`} role="listbox" className={styles.list} aria-label="Matching tokens">
              {results.map((r, i) => (
                <li
                  key={r.mint}
                  id={`${id}-opt-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={styles.option}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    go(r.mint);
                  }}
                  onMouseEnter={() => setActive(i)}
                >
                  <TokenMark imageUrl={r.imageUrl} symbol={r.symbol} size={28} />
                  <span className={styles.optName}>
                    <strong>{r.symbol ?? "Unknown"}</strong>
                    <span className="muted"> {r.name}</span>
                  </span>
                  <span className={`${styles.optLiq} num`}>{formatUsd(r.liquidityUsd, { compact: true })} in usable pools</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
