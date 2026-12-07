import type { ExcludedPool, PoolDepth, PoolView } from "@haircut/model";
import type { CgPool } from "../coingecko/schemas.js";
import { DEX_NAMES, NON_CPMM_DEXES, QUOTE_ASSETS } from "./quotes.js";

const mintOf = (id: string | undefined) => (id?.startsWith("solana_") ? id.slice(7) : (id ?? ""));

export interface MappedPools {
  depths: PoolDepth[];
  views: PoolView[];
  excluded: ExcludedPool[];
}

/**
 * Turn CoinGecko pools into model pools from the point of view of a seller of `mint`.
 * - The side the seller receives must be an accepted proceeds asset (QUOTE_ASSETS).
 * - With include_composition, each side's USD liquidity is used directly. Without it,
 *   reserve_in_usd is split 50/50 and the pool is flagged assumedBalanced.
 */
export function mapPools(mint: string, pools: CgPool[], composition: Map<string, CgPool>): MappedPools {
  const depths: PoolDepth[] = [];
  const views: PoolView[] = [];
  const excluded: ExcludedPool[] = [];

  for (const p of pools) {
    const a = p.attributes;
    const baseMint = mintOf(p.relationships.base_token?.data?.id);
    const quoteMint = mintOf(p.relationships.quote_token?.data?.id);
    const dex = p.relationships.dex?.data?.id ?? "unknown";
    const isBase = baseMint === mint;
    if (!isBase && quoteMint !== mint) continue;
    const counterMint = isBase ? quoteMint : baseMint;
    const counterSymbol = QUOTE_ASSETS[counterMint];
    if (!counterSymbol) {
      excluded.push({
        address: a.address,
        name: a.name,
        dex,
        reserveUsd: a.reserve_in_usd,
        reason: "Paired with another long-tail token; a sale here pays out in that token, not in SOL or a stablecoin.",
      });
      continue;
    }

    const comp = composition.get(a.address)?.attributes;
    const baseLiq = comp?.base_token_liquidity_usd ?? null;
    const quoteLiq = comp?.quote_token_liquidity_usd ?? null;
    let tokenSide: number;
    let receiveSide: number;
    let assumedBalanced = false;
    if (baseLiq !== null && quoteLiq !== null) {
      tokenSide = isBase ? baseLiq : quoteLiq;
      receiveSide = isBase ? quoteLiq : baseLiq;
    } else {
      const reserve = a.reserve_in_usd ?? 0;
      tokenSide = reserve / 2;
      receiveSide = reserve / 2;
      assumedBalanced = true;
    }
    if (!(receiveSide > 0)) {
      excluded.push({ address: a.address, name: a.name, dex, reserveUsd: a.reserve_in_usd, reason: "Reports no liquidity on the receiving side." });
      continue;
    }

    const feePct = comp?.pool_fee_percentage ?? a.pool_fee_percentage;
    const lockedPct = comp?.locked_liquidity_percentage ?? a.locked_liquidity_percentage;
    const createdAt = a.pool_created_at ? Date.parse(a.pool_created_at) / 1000 : null;
    const priceUsd = isBase ? a.base_token_price_usd : a.quote_token_price_usd;
    const concentrated = NON_CPMM_DEXES.has(dex);
    const feeRate = feePct !== null && feePct !== undefined ? feePct / 100 : null;
    const lockedShare = lockedPct !== null && lockedPct !== undefined ? Math.min(Math.max(lockedPct / 100, 0), 1) : null;

    depths.push({
      id: a.address,
      name: a.name,
      dex,
      tokenSideUsd: tokenSide,
      quoteSideUsd: receiveSide,
      feeRate,
      assumedBalanced,
      lockedShare,
      priceUsd,
      createdAt: Number.isFinite(createdAt) ? createdAt : null,
      concentrated,
    });
    views.push({
      address: a.address,
      name: a.name,
      dex,
      dexName: DEX_NAMES[dex] ?? dex,
      counterSymbol,
      depthUsd: receiveSide,
      tokenSideUsd: tokenSide,
      feeRate,
      lockedShare,
      concentrated,
      assumedBalanced,
      createdAt: a.pool_created_at ?? null,
      volume24hUsd: a.volume_usd?.h24 ?? null,
      priceUsd,
    });
  }

  views.sort((x, y) => y.depthUsd - x.depthUsd);
  depths.sort((x, y) => y.quoteSideUsd - x.quoteSideUsd);
  return { depths, views, excluded };
}
