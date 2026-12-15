import { ImageResponse } from "next/og";
import { coinDataUrl, OG, ogFonts } from "@/lib/og";

export const alt = "Haircut: a quoted price is not what a lender can recover.";
export const size = { width: OG.width, height: OG.height };
export const contentType = "image/png";

/** Site-wide share card. Token pages replace it with their own figures. */
export default async function Image() {
  const [fonts, coin] = await Promise.all([ogFonts(), coinDataUrl()]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: OG.paper, padding: "64px 80px", fontFamily: "Sans", color: OG.ink }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <img src={coin} width={56} height={56} alt="" />
          <span style={{ fontFamily: "Serif", fontSize: 48 }}>Haircut</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 56 }}>
          <span style={{ fontFamily: "Serif", fontSize: 92, lineHeight: 1.02, letterSpacing: -1.5, maxWidth: 940 }}>
            A quoted price is not what a lender can recover.
          </span>
          <div style={{ width: 140, height: 5, background: OG.signalFill, marginTop: 36 }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto", fontSize: 24, color: OG.ink2 }}>
          <span style={{ maxWidth: 720 }}>Realizable value, haircuts and loan-to-value for long-tail Solana tokens, from live pool depth.</span>
          <span style={{ color: OG.ink3, fontSize: 20 }}>Data provided by CoinGecko</span>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}