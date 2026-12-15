/* eslint-disable @next/next/no-img-element -- next/og renders plain <img>; next/image does not apply */
import { formatPct, formatUsd, type RiskReport } from "@haircut/model";
import { ImageResponse } from "next/og";
import { api } from "@/lib/api";
import { CACHE_HEADERS, coinDataUrl, logoDataUrl, OG, ogFonts } from "@/lib/og";
import { parseSize, SITE_URL } from "@/lib/site";

/**
 * Share card for one token at one size, 1200x630: what links to /t/{mint} unfurl as on X and elsewhere.
 * Every figure comes from the same API report as the page.
 */
export async function GET(req: Request, ctx: RouteContext<"/t/[mint]/og">) {
  const { mint } = await ctx.params;
  const size = parseSize(new URL(req.url).searchParams.get("size"));
  const [res, fonts, coin] = await Promise.all([api.risk(decodeURIComponent(mint), size), ogFonts(), coinDataUrl()]);
  const report = res.ok ? res.data : null;
  const logo = await logoDataUrl(report?.token.imageUrl ?? null);
  return new ImageResponse(<Card report={report} size={size} logo={logo} coin={coin} />, {
    width: OG.width,
    height: OG.height,
    fonts,
    headers: res.ok ? CACHE_HEADERS : { "cache-control": "public, max-age=60" },
  });
}

function Card({ report, size, logo, coin }: { report: RiskReport | null; size: number; logo: string | null; coin: string }) {
  const a = report?.assessment ?? null;
  const symbol = report?.token.symbol ?? "Token";
  const lendShare = a && a.quotedValueUsd > 0 ? a.lendableValueUsd / a.quotedValueUsd : 0;
  const saleShare = a && a.quotedValueUsd > 0 ? a.realizableValueUsd / a.quotedValueUsd : 0;
  const BAR = 1056;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: OG.paper, padding: "56px 72px", fontFamily: "Sans", color: OG.ink }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <img src={coin} width={44} height={44} alt="" />
          <span style={{ fontFamily: "Serif", fontSize: 40 }}>Haircut</span>
        </div>
        <span style={{ fontSize: 22, color: OG.ink3 }}>What Solana collateral is really worth</span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 44 }}>
        {logo ? (
          <img src={logo} width={64} height={64} style={{ borderRadius: 32 }} alt="" />
        ) : (
          <div style={{ width: 64, height: 64, borderRadius: 32, background: OG.paperSunk, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Serif", fontSize: 30 }}>
            {symbol.slice(0, 2)}
          </div>
        )}
        <span style={{ fontFamily: "Serif", fontSize: 60, lineHeight: 1 }}>{report?.token.name ?? "Unknown token"}</span>
        {symbol.toLowerCase() !== (report?.token.name ?? "").toLowerCase() ? (
          <span style={{ fontFamily: "Mono", fontSize: 24, color: OG.ink3, marginTop: 14 }}>{symbol}</span>
        ) : null}
      </div>

      {a ? (
        <div style={{ display: "flex", flexDirection: "column", marginTop: 36 }}>
          <div style={{ display: "flex", gap: 72, alignItems: "flex-end" }}>
            <Figure label="Quoted" value={formatUsd(a.quotedValueUsd)} />
            <Figure label="Lendable" value={formatUsd(a.lendableValueUsd)} color={a.lendableValueUsd > 0 ? OG.ink : OG.signal} />
          </div>
          <div style={{ display: "flex", width: BAR, height: 16, marginTop: 24, background: OG.signalWash, position: "relative" }}>
            <div style={{ width: Math.max(2, BAR * lendShare), height: 16, background: OG.ink }} />
            <div style={{ position: "absolute", left: Math.min(BAR - 3, BAR * saleShare), top: -6, width: 3, height: 28, background: OG.signalFill }} />
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", marginTop: 48 }}>
          <span style={{ fontFamily: "Serif", fontSize: 72, color: OG.signal }}>No lendable value</span>
          <span style={{ fontSize: 26, color: OG.ink2, marginTop: 12, maxWidth: 900 }}>
            {report?.insufficient?.message ?? "The report could not be built for this token right now."}
          </span>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto" }}>
        {a ? (
          <div style={{ display: "flex", gap: 40 }}>
            <Fact label="Position" value={formatUsd(size, { compact: true })} />
            <Fact label="Risk tier" value={a.tier} />
            <Fact label="Max LTV" value={formatPct(a.maxLtv, 0)} />
            <Fact label="Sale now" value={formatPct(saleShare, 1)} />
          </div>
        ) : (
          <div style={{ display: "flex" }} />
        )}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", fontSize: 20, color: OG.ink3 }}>
          <span>{SITE_URL.replace(/^https?:\/\//, "")}</span>
          <span>Data provided by CoinGecko</span>
        </div>
      </div>
    </div>
  );
}

function Figure({ label, value, color = OG.ink }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <span style={{ fontSize: 24, color: OG.ink2 }}>{label}</span>
      <span style={{ fontFamily: "Serif", fontSize: 112, lineHeight: 1, letterSpacing: -2, color }}>{value}</span>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <span style={{ fontSize: 18, color: OG.ink3 }}>{label}</span>
      <span style={{ fontFamily: "Mono", fontSize: 30, marginTop: 4 }}>{value}</span>
    </div>
  );
}