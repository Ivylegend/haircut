"use client";

import { formatUsd } from "@haircut/model";
import { useId, useState } from "react";
import s from "./token.module.css";

export const MIN_SIZE = 100;
export const MAX_SIZE = 5_000_000;
const STEPS = 1000;
const PRESETS = [1_000, 10_000, 50_000, 250_000, 1_000_000];

const toStep = (v: number) => Math.round((Math.log(v / MIN_SIZE) / Math.log(MAX_SIZE / MIN_SIZE)) * STEPS);
const fromStep = (t: number) => {
  const raw = MIN_SIZE * Math.pow(MAX_SIZE / MIN_SIZE, t / STEPS);
  // Round to two significant figures so the slider lands on readable amounts.
  const mag = Math.pow(10, Math.floor(Math.log10(raw)) - 1);
  return Math.round(raw / mag) * mag;
};

export function SizeControl({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const id = useId();
  const [text, setText] = useState(String(Math.round(value)));
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(value);
  // Keep the text box in step when the slider, a preset or the chart changes the value.
  if (shown !== value) {
    setShown(value);
    setText(String(Math.round(value)));
  }

  const commit = (raw: string) => {
    const n = Number(raw.replace(/[$,\s]/g, "").replace(/k$/i, "e3").replace(/m$/i, "e6"));
    if (!Number.isFinite(n) || n <= 0) {
      setError("Enter a position size in US dollars, for example 25000 or 25k.");
      return;
    }
    if (n > 1_000_000_000) {
      setError("The model accepts sizes up to $1,000,000,000.");
      return;
    }
    setError(null);
    onChange(n);
  };

  return (
    <div className={s.size}>
      <label htmlFor={`${id}-range`} className={s.sizeLabel}>
        Position size
      </label>
      <div className={s.sizeRow}>
        <input
          id={`${id}-range`}
          className={s.range}
          type="range"
          min={0}
          max={STEPS}
          value={Math.min(Math.max(toStep(value), 0), STEPS)}
          onChange={(e) => onChange(fromStep(Number(e.target.value)))}
          aria-valuetext={formatUsd(value)}
        />
        <div className={s.sizeInputWrap}>
          <label htmlFor={`${id}-num`} className="visually-hidden">
            Position size in US dollars
          </label>
          <span aria-hidden="true">$</span>
          <input
            id={`${id}-num`}
            className={`${s.sizeInput} num`}
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-err` : undefined}
          />
        </div>
      </div>
      <div className={s.presets} role="group" aria-label="Common sizes">
        {PRESETS.map((p) => (
          <button key={p} type="button" className={s.preset} aria-pressed={Math.round(value) === p} onClick={() => onChange(p)}>
            {formatUsd(p, { compact: true })}
          </button>
        ))}
      </div>
      {error ? (
        <p id={`${id}-err`} className={`${s.sizeError} risk`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
