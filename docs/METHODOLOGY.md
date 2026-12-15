# Methodology

Haircut answers one question: **if a lender had to sell this position today, how much of its quoted value would come back, and how much should they lend against it?**

A token's quoted value is its size times its last traded price. Selling a large position moves the price, the price can fall while the lender waits to sell, and some tokens can be minted or frozen by their issuer. Haircut prices each of these as a separate factor, combines them into one haircut, and turns that into a maximum loan-to-value (LTV) and a liquidation threshold.

Every number on the site comes from the formulas below. Every tunable value is in [`packages/model/src/params.ts`](../packages/model/src/params.ts), and the model is pure functions with unit tests ([`packages/model`](../packages/model)). The API returns the exact model input with every report, so anyone can recompute it.

This is a risk model, not financial advice.

## Data

All market and onchain market data comes from the CoinGecko API, including its GeckoTerminal onchain endpoints. Token authorities and wallet holdings come from Solana RPC.

| Data | Source | Cached for |
| --- | --- | --- |
| Token price, FDV, market cap, volume | CoinGecko `onchain/networks/solana/tokens/{mint}` | 2 min |
| Pools for the token | CoinGecko `onchain/networks/solana/tokens/{mint}/pools` | 2 min |
| Each pool's liquidity on each side, fee, locked share | CoinGecko `onchain/networks/solana/pools/multi/{pools}?include_composition=true` | 2 min |
| Holder concentration, CoinGecko authority flags | CoinGecko `onchain/networks/solana/tokens/{mint}/info` | 30 min |
| Daily closes | CoinGecko `onchain/.../tokens/{mint}/ohlcv/day`, falling back to `onchain/.../pools/{pool}/ohlcv/day` | 60 min |
| Reference price (listed tokens) | CoinGecko `simple/price` | 2 min |
| Reference price (tokenized stocks) | CoinGecko `rwas/{id}` | 2 min |
| Mint and freeze authority, decimals, supply | Solana RPC `getAccountInfo` | per request |
| Wallet holdings | Solana RPC `getTokenAccountsByOwner`, `getBalance` | per request |

If CoinGecko fails, the last good copy is served for a limited time and the response is marked `stale`. Every response lists each source, the endpoint, and when it was fetched.

## Which pools count

A lender wants proceeds it can use, so a pool only counts towards depth when the seller would receive one of these **quote assets**: SOL, USDC, USDT, JitoSOL, mSOL, JupSOL, bSOL, USD1 or PYUSD. Selling into a pool paired with another long-tail token pays out in that token, which is just another risk. Those pools are listed as excluded, with the reason.

The quote assets themselves are **reference assets**. Haircut measures sale proceeds in them, so it does not haircut them. In a wallet they are shown at face value and kept out of borrowing power.

The top 30 pools by CoinGecko's default ranking are fetched with their composition. A pool missing composition data has its reserve split 50/50 between the two sides, which is exact for a constant-product pool. The report flags the pool, and confidence is lowered.

## Factor 1: slippage at this size

**Depth.** Each pool's depth `V` is the USD value of the side the seller receives, the quote side. In a constant-product pool both sides are equal, so this changes nothing. In a concentrated or unbalanced pool, the quote side is the hard limit: a seller can never receive more than the pool holds.

**One pool.** Selling `s` dollars of the token into a constant-product pool with depth `V` and fee `f`, with the fee taken on input (`g = 1 − f`):

```
proceeds = V · g·s / (V + g·s)
```

When a pool reports no fee, the model uses **0.25%**, the common Raydium constant-product tier.

**Many pools.** The sale is split so that every pool used ends at the same marginal price, which maximises total proceeds. For pool `i` the marginal proceeds are `V² g / (V + g s)²`. Setting this equal to a common level `λ` gives `s_i = V_i (√(g_i/λ) − 1) / g_i`, and `λ` is found by bisection so that the pieces add up to the position size.

```
slippage = 1 − total proceeds / position size
```

**Not every pool is constant-product.** Orca Whirlpools, Raydium CLMM, Meteora DLMM, oracle-priced proprietary AMMs and launchpad bonding curves follow other curves. Haircut models them as constant-product with depth equal to their quote-side reserve. This is an approximation:

- **Small sales:** concentrated liquidity near the price can fill a small sale better than the model assumes.
- **Large sales:** a large sale runs out of range sooner.

When most of the depth used sits in these pools, the report says so and confidence is lowered.

A sale is only routed through direct pools against a quote asset. Multi-hop routes through other tokens are not counted, which errs towards less depth.

## Factor 2: volatility buffer

A lender who triggers a liquidation still has to sell, and the price can keep falling in that time. The buffer is the loss not exceeded with 99% confidence over a **one-day liquidation window**.

1. Take the last 30 daily closes and their log returns `r_t = ln(P_t / P_{t−1})`. At least 14 returns are needed.
2. Daily volatility `σ` is the sample standard deviation of those returns.
3. Crypto returns have fat tails, so the lower-tail 1% normal quantile `z = −2.3263` is adjusted with the **Cornish-Fisher** expansion, using sample skew `S` and excess kurtosis `K`:

```
z_cf = z + (z² − 1)·S/6 + (z³ − 3z)·K/24 − (2z³ − 5z)·S²/36
```

   Negative skew and fat tails push `z_cf` further down. The loss multiplier `q = −z_cf` is clamped to `[2.3263, 4.5]`, so a noisy small sample cannot shrink the buffer below the normal case or blow it up.

4. The buffer is `1 − exp(−q · σ · √h)` with `h = 1` day.

With fewer than 14 returns, the model uses a **default buffer of 35%**. The report labels it as a default, and confidence is lowered sharply. Between 14 and 24 returns, confidence is lowered a little.

## Factor 3: concentration

Two things make a position harder to exit than the pool numbers suggest: a few large holders who can sell first, and depth that sits in one pool whose liquidity can be withdrawn.

- **Holders:** the top-10 holder share from CoinGecko token info. Below 20% there is no penalty. It rises linearly to **20%** at a top-10 share of 80% or more. If holder data is missing, half the maximum (10%) is applied and confidence is lowered.
- **Single pool:** when the largest pool holds more than half of all accepted depth, a penalty rises linearly to **8%** at 100%. It is scaled by the share of that pool's liquidity that is *not* locked, so locked or burned liquidity is not penalised.
- The factor is capped at **25%**.

The holder share counts every account, including pool vaults and exchange wallets. That overstates concentration for tokens held mostly in pools or on exchanges.

## Factor 4: authorities and age

- **Mint authority active: 10%.** The issuer can create new supply.
- **Freeze authority active: 10%.** The issuer can freeze the collateral account.
- If an authority cannot be read, it counts as **5%** and confidence is lowered.
- **Pool age:** under 7 days 20%, under 30 days 10%, under 90 days 4%. If no pool reports a creation date, the penalty is **10%**.
- The factor is capped at **35%**.

Authorities are read from the mint account over Solana RPC, which is authoritative. If RPC fails, the model falls back to CoinGecko's flags and says so.

Tokenized stocks usually keep both authorities active for regulatory reasons. That is a real risk to a lender, so they are penalised like any other token.

## Factor 5: price dispersion

If the onchain pool price differs from an independent price, one of them is wrong or the market is fragmented. The independent prices are:

- **Listed tokens:** CoinGecko's aggregated market price.
- **Tokenized stocks:** CoinGecko's price for the same stock across tokenized issuers.

```
gap = max over references of |pool price / reference − 1|
dispersion = min(max(gap − 1%, 0) × 2, 20%)
```

Gaps under 1% are treated as noise. With no reference price there is no penalty, and confidence is lowered.

## Combining the factors

The factors act on what is left after each other, so they combine multiplicatively:

```
H = 1 − (1 − slippage)(1 − volatility)(1 − concentration)(1 − authority)(1 − dispersion)
```

To show how much each factor contributed, the total is split in proportion to `−ln(1 − h_i)`. Because the factors multiply, these shares add up to `H` exactly and do not depend on the order the factors are listed in.

## Tier, max LTV and liquidation threshold

| Tier | Total haircut H | Max LTV cap |
| --- | --- | --- |
| A | up to 15% | 80% |
| B | up to 30% | 65% |
| C | up to 50% | 45% |
| D | up to 75% | 25% |
| E | above 75% | 0%, do not lend |

If slippage alone is 50% or more, the position is tier E whatever the other factors say.

```
max LTV = min(tier cap, (1 − H) × (1 − 5%))
liquidation threshold = min(max LTV / (1 − volatility buffer), 95%)
```

The 5% is a **liquidation bonus**: the margin a liquidator needs to be paid to close the position.

The threshold sits above max LTV by the volatility buffer. A loan opened at max LTV only reaches the threshold after a fall bigger than the one-day 99% loss. From there, the remaining gap to the loan value is what absorbs the move while the collateral is sold.

**Lendable value** is max LTV times quoted value.

## Worked example

This example uses round inputs, not live data. Take a $50,000 position:

- One pool with $500,000 of SOL on the receiving side and a 0.25% fee.
- Daily volatility of 6%, with no fat-tail widening.
- Concentration factor of 5%.
- Authorities revoked, a pool older than 90 days, and no price gap.

| Step | Value |
| --- | --- |
| Proceeds: 500,000 × 0.9975 × 50,000 / (500,000 + 0.9975 × 50,000) | $45,351 |
| Slippage | 9.30% |
| Volatility buffer: 1 − exp(−2.3263 × 0.06) | 13.03% |
| Concentration | 5.00% |
| H = 1 − 0.9070 × 0.8697 × 0.95 | 25.06% |
| Contributions (slippage, volatility, concentration) | 8.48%, 12.13%, 4.46% |
| Tier | B, cap 65% |
| (1 − H) × 0.95 | 71.19%, so the cap binds |
| Max LTV | 65% |
| Liquidation threshold: 0.65 / (1 − 0.1303) | 74.74% |
| Lendable value | $32,500 |

The model's unit tests pin cases like this one ([`assess.test.ts`](../packages/model/test/assess.test.ts)).

## Confidence

Every report says how much to trust it. Each issue scores 1 (minor) or 2 (major). A total of 0 is **high**, 1 to 2 is **medium**, and 3 or more is **low**.

| Issue | Severity |
| --- | --- |
| Under 14 daily returns, default volatility buffer used | major |
| Mint or freeze authority unreadable | major |
| Market data older than 15 minutes | major |
| 14 to 24 daily returns | minor |
| No holder data | minor |
| No independent reference price | minor |
| A pool's 50/50 split was assumed | minor |
| Most of the depth used is in concentrated-liquidity pools | minor |

## When there is no number

The model gives no assessment, and says why, when:

- the token has no price;
- it has no pools paired with a quote asset;
- its pools report no liquidity on the receiving side;
- it is itself a reference asset.

A wallet lists these holdings with the reason instead of hiding them.

## Crash simulator

The token page's **If the price crashes** panel asks what a fast crash does to two loans on the same position: one at Haircut's max LTV and liquidation threshold, and one at flat terms against the quoted price (75% LTV, 85% threshold). The flat terms are an illustration of lending at face value, not any protocol's settings. The code is [`stress.ts`](../packages/model/src/stress.ts).

A scenario has two numbers: how far the price falls, *d*, and the share of the remaining liquidity that providers withdraw, *w*.

- **Pools shrink with the price.** When other sellers push a constant-product pool's price down by *d*, both reserves fall in USD by √(1 − *d*), because the receivable side is √(*k* · price). Withdrawals then remove *w* of what is left. Each pool's depth becomes *V* · √(1 − *d*) · (1 − *w*).
- **The fall is a gap.** It happens before a liquidator can act, so the whole position is sold at the new price into the stressed pools, with the same optimal routing as Factor 1. This is the case the one-day buffer is meant to cover, and the worst one for the lender.
- **Liquidation.** A loan is liquidated when loan ÷ (quoted value × (1 − *d*)) reaches its threshold. The liquidator keeps the 5% bonus; the lender recovers the rest of the sale proceeds, up to the loan. Anything short is the lender's loss.

The presets are a bad day (−25% price, −20% liquidity), a crash (−50%, −50%) and a collapse (−80%, −80%). The simulator does not change the haircut: it shows how the recommended terms hold up when the model's assumptions are broken on purpose.

## Recording an assessment on Solana

Each token has a [Solana Action](https://solana.com/docs/advanced/actions) at `/api/actions/t/{mint}?size={usd}`, mapped from token pages by `/actions.json`, so a Blink client can unfurl a shared link. Its transaction holds one instruction, a Memo signed by the user's wallet, carrying the assessment in a fixed format:

```
haircut:v1 mint=... sym=POPCAT size=50000 quoted=50000 sale=47772 lendable=22500 ltv=0.4500 lt=0.5720 tier=C conf=high at=2026-12-15T08:11:20Z
```

The token page's **Record on Solana** section runs the same Action with a connected wallet. It moves no funds; the cost is the network fee. A lender can point to the memo as a timestamped record of the terms it relied on. [`memo.ts`](../packages/model/src/memo.ts) writes and parses the format.

## Validation

[`api/scripts/validate.mts`](../api/scripts/validate.mts) back-tests the model against each token's own daily history from CoinGecko. The [validation page](/validation) shows the current results and the full method. At the last run:

- **Falls:** every non-overlapping fall of 40% or more within 30 days was found, 229 in all. The model was rebuilt on the close before each fall and a loan opened at its max LTV. 3 of 227 loans lost the lender money, and the model declined to lend in 2 cases.
- **Volatility buffer:** the one-day buffer was exceeded on 1.75% of 17,442 token-days, against 1% expected. The Kupiec test rejects a 1% rate.

The second result is the model's weakest assumption. On its own, the volatility buffer is too thin in the tails. Losses on loans stayed rare because the other factors and the liquidation bonus sit on top of it.

Historical pool depth is not available, so past assessments use today's slippage, concentration and authority factors. The validation page lists this and the other caveats.

## Limits

- **Parameters are judgment calls.** Penalty sizes, tier bands and caps were set by reasoning about what each risk could cost a lender. They were not fitted to data, and they are not tuned to the validation results.
- **Liquidity is measured now.** In a crash, other holders sell at the same time and liquidity providers withdraw. The haircut does not include either, so slippage at the worst moment can be larger than shown. The crash simulator lets you see how much.
- **One position at a time.** A wallet's holdings are each assessed at their own size, as if each were the only collateral being sold. Selling several at once into shared SOL and stablecoin pools would do somewhat worse.
- **One-day liquidation window.** A slower liquidation needs a bigger buffer: roughly √h times larger for a window of h days.
- **Daily data.** Moves within the day are not seen, and days with no trades are missing from the daily series.
- **Holder data includes pools and exchanges,** which can overstate concentration.

## Changes

- **7 Dec 2026, v1:** first published version.
- **15 Dec 2026:** added the crash simulator and the onchain assessment record. The haircut itself is unchanged.
