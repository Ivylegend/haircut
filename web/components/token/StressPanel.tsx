"use client";

import {
  DEFAULT_PARAMS,
  FLAT_TERMS,
  formatPct,
  formatUsd,
  STRESS_PRESETS,
  stressTest,
  type Assessment,
  type LoanUnderStress,
  type PoolDepth,
  type StressScenario,
} from "@haircut/model";
import { useId, useMemo, useState, type ReactNode } from "react";
import table from "@/components/Table.module.css";
import st from "./stress.module.css";
import s from "./token.module.css";

const OUTCOME_TEXT: Record<LoanUnderStress["outcome"], string> = {
  healthy: "Not liquidated",
  covered: "Liquidated, loan repaid",
  loss: "Liquidated, lender loses money",
};

function Slider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className={st.slider}>
      <label htmlFor={id} className={st.sliderLabel}>
        <span>{label}</span>
        <span className="num">{formatPct(value, 0)}</span>
      </label>
      <input
        id={id}
        className={s.range}
        type="range"
        min={0}
        max={95}
        step={5}
        value={Math.round(value * 100)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        aria-valuetext={formatPct(value, 0)}
      />
    </div>
  );
}

/** What a crash does to two loans on the same position: one at Haircut's terms, one at flat terms on the quoted price. */
export function StressPanel({ pools, a }: { pools: PoolDepth[]; a: Assessment }) {
  const [scenario, setScenario] = useState<StressScenario>(STRESS_PRESETS[1]!.scenario);
  const r = useMemo(() => stressTest(pools, a, scenario), [pools, a, scenario]);
  const same = (x: StressScenario) => x.priceDrop === scenario.priceDrop && x.depthLoss === scenario.depthLoss;

  const flatText = `A flat ${formatPct(FLAT_TERMS.ltv, 0)} loan loses the lender ${formatUsd(r.flat.shortfallUsd)}.`;
  const summary =
    r.flat.outcome !== "loss" && r.haircut.outcome !== "loss"
      ? "Neither loan loses money in this scenario."
      : r.haircut.outcome !== "loss"
        ? `${flatText} At Haircut's terms the loan is repaid.`
        : r.flat.outcome !== "loss"
          ? `At Haircut's terms the lender loses ${formatUsd(r.haircut.shortfallUsd)}; a flat ${formatPct(FLAT_TERMS.ltv, 0)} loan is repaid.`
          : `${flatText} At Haircut's terms the lender loses ${formatUsd(r.haircut.shortfallUsd)}.`;

  const rows: { label: string; cell: (l: LoanUnderStress) => ReactNode }[] = [
    { label: "Loan today", cell: (l) => formatUsd(l.loanUsd) },
    { label: "LTV, liquidation at", cell: (l) => `${formatPct(l.ltv, 0)} / ${formatPct(l.liquidationThreshold, 0)}` },
    {
      label: "LTV after the fall",
      cell: (l) => (l.loanUsd > 0 ? (Number.isFinite(l.ltvAfter) ? formatPct(l.ltvAfter, 0) : "no collateral left") : "no loan"),
    },
    { label: "Outcome", cell: (l) => <span className={l.outcome === "loss" ? "risk" : undefined}>{OUTCOME_TEXT[l.outcome]}</span> },
    { label: "Lender recovers", cell: (l) => (l.liquidated ? formatUsd(l.recoveredUsd) : "not needed") },
    {
      label: "Lender loses",
      cell: (l) => <strong className={l.shortfallUsd > 0 ? "risk" : undefined}>{formatUsd(l.shortfallUsd)}</strong>,
    },
  ];

  return (
    <div className={st.panel}>
      <div className={s.presets} role="group" aria-label="Crash scenarios">
        {STRESS_PRESETS.map((p) => (
          <button key={p.label} type="button" className={s.preset} aria-pressed={same(p.scenario)} onClick={() => setScenario(p.scenario)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className={st.sliders}>
        <Slider label="Price falls by" value={scenario.priceDrop} onChange={(v) => setScenario({ ...scenario, priceDrop: v })} />
        <Slider
          label="Liquidity withdrawn"
          value={scenario.depthLoss}
          onChange={(v) => setScenario({ ...scenario, depthLoss: v })}
        />
      </div>

      <p className={st.summary} aria-live="polite">
        {summary}
      </p>
      <p className={`${st.context} muted`}>
        After the fall the position is worth <span className="num">{formatUsd(r.collateralAfterUsd)}</span>; selling all of it into
        the thinner pools returns <span className="num">{formatUsd(r.saleProceedsUsd)}</span>, before the liquidator&rsquo;s{" "}
        {formatPct(DEFAULT_PARAMS.ltv.liquidationBonus, 0)} bonus.
      </p>

      <div className={table.wrap}>
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Measure</span>
              </th>
              <th scope="col" className={table.r}>
                Haircut&rsquo;s terms
              </th>
              <th scope="col" className={table.r}>
                Flat {formatPct(FLAT_TERMS.ltv, 0)} on the quoted price
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td className={`${table.r} num`}>{row.cell(r.haircut)}</td>
                <td className={`${table.r} num`}>{row.cell(r.flat)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={`${st.context} muted`}>
        The fall happens in one step, before a liquidator can act, and each pool&rsquo;s depth shrinks with the price as a
        constant-product pool&rsquo;s does, then by the share withdrawn. The flat terms ({formatPct(FLAT_TERMS.ltv, 0)} LTV,{" "}
        {formatPct(FLAT_TERMS.liquidationThreshold, 0)} threshold) are an illustration of lending against the quoted price, not
        any protocol&rsquo;s settings.
      </p>
    </div>
  );
}
