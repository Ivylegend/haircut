/**
 * Assets a lender can accept as sale proceeds. A pool only counts towards depth if the other side
 * is one of these: selling into a pool paired with another long-tail token pays out in that token.
 * Each mint was checked against CoinGecko onchain token data on 7 Dec 2026.
 */
export const QUOTE_ASSETS: Record<string, string> = {
  So11111111111111111111111111111111111111112: "SOL",
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: "JitoSOL",
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: "mSOL",
  jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v: "JupSOL",
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: "bSOL",
  USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB: "USD1",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": "PYUSD",
};

/**
 * DEXes whose pools are not constant-product: concentrated liquidity, dynamic liquidity bins,
 * oracle-priced proprietary AMMs and launchpad bonding curves. The model still applies, but as an
 * approximation, and the confidence notes say so.
 */
export const NON_CPMM_DEXES = new Set([
  "orca",
  "raydium-clmm",
  "meteora",
  "meteora-dlmm-pro",
  "saros-dlmm",
  "pancakeswap-v3-solana",
  "byreal",
  "defituna",
  "humidifi",
  "zerofi",
  "manifest",
  "pump-fun",
  "meteora-dbc",
  "raydium-launchlab",
  "letsbonk-fun",
  "boop-fun",
  "moonshot",
  "moonit",
  "bags-fm",
  "heaven",
  "token-mill",
]);

export const DEX_NAMES: Record<string, string> = {
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  orca: "Orca",
  meteora: "Meteora DLMM",
  "meteora-damm-v2": "Meteora DAMM v2",
  "meteora-dlmm-pro": "Meteora DLMM Pro",
  "meteora-dbc": "Meteora DBC",
  pumpswap: "PumpSwap",
  "pump-fun": "Pump.fun",
  zerofi: "ZeroFi",
  humidifi: "HumidiFi",
  fluxbeam: "FluxBeam",
  "saros-amm": "Saros",
  "saros-dlmm": "Saros DLMM",
  "pancakeswap-v3-solana": "PancakeSwap v3",
  "raydium-launchlab": "Raydium LaunchLab",
  "letsbonk-fun": "letsbonk.fun",
  manifest: "Manifest",
  byreal: "Byreal",
  defituna: "DefiTuna",
};
