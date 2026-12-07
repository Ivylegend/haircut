"use client";

import { assess, formatPct, formatUsd, geometricSizes, type ModelInput } from "@haircut/model";
import { useMemo, useRef } from "react";
import { MAX_SIZE, MIN_SIZE } from "./SizeControl";
import s from "./token.module.css";

const W = 720;
const H = 300;
const M = { top: 16, right: 92, bottom: 34, left: 44 };
const IW = W - M.left - M.right;
const IH = H - M.top - M.bottom;
const X_TICKS = [100, 1_000, 10_000, 100_000, 1_000_000];
const Y_TICKS = [0, 0.25, 0.5, 0.75, 1];

const x = (v: number) => M.left + (Math.log(v / MIN_SIZE) / Math.log(MAX_SIZE / MIN_SIZE)) * IW;
const y = (f: number) => M.top + (1 - Math.min(Math.max(f, 0), 1)) * IH;

/**
 * Custom SVG: realizable value and recommended max loan, each as a share of quoted value, against
 * position size on a log axis. Lines are labelled directly at their right ends; no legend.
 */
export function ProceedsChart({ input, size, onPick }: { input: ModelInput; size: number; onPick: (v: number) => void }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const points = useMemo(
    () =>
      geometricSizes(MIN_SIZE, MAX_SIZE, 72).map((sz) => {
        const r = assess(input, sz);
        return r.ok
          ? { sz, real: r.assessment.realizableValueUsd / sz, ltv: r.assessment.maxLtv }
          : { sz, real: 0, ltv: 0 };
      }),
    [input],
  );
  const here = useMemo(() => {
    const r = assess(input, size);
    return r.ok ? { real: r.assessment.realizableValueUsd / size, ltv: r.assessment.maxLtv } : null;
  }, [input, size]);

  const realPath = points.map((p, i) => `${i ? "L" : "M"}${x(p.sz).toFixed(1)},${y(p.real).toFixed(1)}`).join("");
  const gapPath = `${realPath}L${x(MAX_SIZE)},${y(1)}L${x(MIN_SIZE)},${y(1)}Z`;
  const ltvPath = points
    .map((p, i) => {
      const px = x(p.sz).toFixed(1);
      // Tier caps make the max-loan line step, so draw it as steps: horizontal, then vertical.
      return i === 0 ? `M${px},${y(p.ltv).toFixed(1)}` : `H${px}V${y(p.ltv).toFixed(1)}`;
    })
    .join("");
  const last = points[points.length - 1];
  const clampedSize = Math.min(Math.max(size, MIN_SIZE), MAX_SIZE);
  const hx = x(clampedSize);

  const pick = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    const t = Math.min(Math.max((px - M.left) / IW, 0), 1);
    const raw = MIN_SIZE * Math.pow(MAX_SIZE / MIN_SIZE, t);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)) - 1);
    onPick(Math.round(raw / mag) * mag);
  };

  const summary = here
    ? `At ${formatUsd(size)}, a sale realises ${formatPct(here.real)} of quoted value and the recommended loan is ${formatPct(here.ltv)}. At ${formatUsd(MAX_SIZE, { compact: true })}, a sale realises ${formatPct(last?.real ?? 0)}.`
    : "No data.";

  return (
    <figure className={s.chart}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Chart of proceeds against position size. ${summary}`}
        onClick={(e) => pick(e.clientX)}
      >
        {Y_TICKS.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={M.left + IW} y1={y(t)} y2={y(t)} className={t === 1 ? s.gridStrong : s.grid} />
            <text x={M.left - 8} y={y(t)} className={s.axis} textAnchor="end" dominantBaseline="middle">
              {t * 100}%
            </text>
          </g>
        ))}
        {X_TICKS.map((t) => (
          <text key={t} x={x(t)} y={H - 10} className={s.axis} textAnchor="middle">
            {formatUsd(t, { compact: true })}
          </text>
        ))}
        <path d={gapPath} className={s.gap} />
        <path d={realPath} className={s.lineReal} />
        <path d={ltvPath} className={s.lineLtv} />
        {last ? (
          <>
            <text x={M.left + IW + 8} y={y(last.real)} className={s.lineLabel} dominantBaseline="middle">
              Sale proceeds
            </text>
            <text x={M.left + IW + 8} y={Math.min(y(last.ltv), H - M.bottom - 4)} className={`${s.lineLabel} ${s.ltvLabel}`} dominantBaseline="middle">
              Max loan
            </text>
          </>
        ) : null}
        {here ? (
          <g className={s.here}>
            <line x1={hx} x2={hx} y1={M.top} y2={M.top + IH} className={s.hereLine} />
            <circle cx={hx} cy={y(here.real)} r={4} className={s.dotReal} />
            <circle cx={hx} cy={y(here.ltv)} r={4} className={s.dotLtv} />
            <text x={hx + (hx > W - 220 ? -8 : 8)} y={y(here.real) - 10} textAnchor={hx > W - 220 ? "end" : "start"} className={s.hereText}>
              {formatPct(here.real)}
            </text>
            <text x={hx + (hx > W - 220 ? -8 : 8)} y={y(here.ltv) + 18} textAnchor={hx > W - 220 ? "end" : "start"} className={`${s.hereText} ${s.ltvLabel}`}>
              {formatPct(here.ltv)}
            </text>
          </g>
        ) : null}
      </svg>
      <figcaption className="visually-hidden">{summary}</figcaption>
    </figure>
  );
}
