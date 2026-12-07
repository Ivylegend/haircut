# Demo video script (under 3 minutes)

Record at 1440 × 900 in a browser with a Solana wallet extension installed, so the Connect list is populated. Use the live app.

Numbers change with the market, so read them from the screen rather than from this script. The figures in brackets are what the app showed on 7 Dec 2026.

| Time | Screen | Say |
| --- | --- | --- |
| 0:00–0:20 | Home page, headline in view | "Lending protocols value collateral at its quoted price. For long-tail Solana tokens that price is not what a lender gets back when they have to sell. Haircut measures the gap, using live CoinGecko onchain data and reads from Solana." |
| 0:20–0:45 | Scroll to **Worked example, live** | "Here is $50,000 of BONK, live. Selling it now across every usable pool loses about [$7,000] to slippage. The volatility buffer covers how far it can fall during a liquidation. Concentration, and a margin for the liquidator. Tier C caps it at 45%, so a lender should lend [$22,500], not $50,000. Every line is a formula in the methodology." |
| 0:45–1:20 | Type "popcat" in search, open the token page | "Any Solana token. The hero is quoted against lendable." Drag the **size slider** from $10K to $1M. "Watch the haircut grow with size: deeper pools carry big positions, thin ones don't." Point to the proceeds chart. "The curve is what a sale returns; the dashed line is the most you could borrow." Scroll to the factor table. "Each factor shows its share of the haircut." Point to the margin. "Mint and freeze authority are read from Solana, and the data age is shown. Pools paired with other long-tail tokens are left out, with the reason." |
| 1:20–1:45 | Open **Wallet**, click your wallet in the list | "Connect a wallet. Read-only, no signature. Each holding gets a headline and a lendable value, adding up to borrowing power. SOL and stablecoins are shown at face value. Anything the model can't assess is listed with the reason, not hidden." |
| 1:45–2:05 | Open **API**, then run the risk curl in a terminal | "Everything is also a risk feed: one call returns the assessment, every source and its timestamp, and the exact model input, so a protocol can recompute any size itself." |
| 2:05–2:40 | Open **Validation** | "Does it protect a lender? We replayed every fall of 40% or more in 29 tokens' histories, including LIBRA and MELANIA. [3] of [227] loans opened at our max LTV lost money. We also show where it is weak: the one-day volatility buffer is exceeded on [1.75%] of days against 1% expected, and we say so." |
| 2:40–2:55 | Open **Methodology** | "Every formula, default and limit is documented, and every number on screen comes from one of them." |
| 2:55–3:00 | Footer, CoinGecko credit | "Haircut. Data provided by CoinGecko." |

## Before recording

- Open the home page and the watchlist once, so the caches are warm and nothing shows a loading state on camera.
- Have the curl from `/docs/api` ready in a terminal.
- Hide bookmarks and extensions other than the wallet.
