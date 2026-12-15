# Demo video script (under 3 minutes)

The recorded video follows this script. It is captioned and has an original soundtrack. Re-record it from the live site with:

```bash
npx tsx web/scripts/demo-video.mts
```

It writes `demo/haircut-demo.mp4` (1920 × 1080, H.264, 30 fps, about -16 LUFS). The submitted cut was made with `STILL=demo/solscan-top.png`, which inserts the Solscan page of a real signed memo after the Record scene; `CLIP=` can add a screen recording of the signing too. Numbers change with the market, so the captions avoid quoting live figures; read them from the screen.

| Time | Screen | Caption |
| --- | --- | --- |
| 0:00–0:05 | Title card | Haircut: what a long-tail Solana token is really worth as collateral. |
| 0:05–0:10 | Home page headline | A quoted price is not what a lender gets back. |
| 0:10–0:20 | **Worked example, live** | $50,000 of BONK, priced live: slippage, a volatility buffer, concentration and a liquidator margin, each a formula from the methodology. |
| 0:20–0:30 | Search "popcat", open the real token | Search any Solana token. Results rank by usable depth, so copycats with inflated pools fall to the bottom. |
| 0:30–0:45 | Token page, size presets | Quoted against lendable value; bigger positions sell deeper into the pools, so the haircut grows. |
| 0:45–0:55 | Proceeds curve, factor table | The proceeds curve and every factor's share of the haircut. |
| 0:55–1:10 | **If the price crashes** | Collapse, then Crash: a flat 75% loan on the quoted price loses money where Haircut's terms barely do. |
| 1:10–1:15 | **Record this assessment on Solana** panel | Sign a memo with your wallet that records the assessment onchain; the same Solana Action works in any Blink client. |
| 1:15–1:20 | Solscan page of a real signed memo | Success, finalized. Instruction 3 is the assessment memo; the wallet added its own fee and safety checks. |
| 1:20–1:30 | Margin, share bar | Mint and freeze authority read from Solana; every link unfurls as a card with the token's figures. |
| 1:30–1:40 | Watchlist | Long-tail tokens and tokenized stocks, ranked by haircut. |
| 1:40–1:45 | Wallet | A wallet's real borrowing power, read-only. |
| 1:45–1:52 | API docs | The same numbers as a JSON risk feed. |
| 1:52–2:02 | Validation | Back-tested on 229 crashes: 3 of 227 loans lost money; the one-day buffer's misses are published too. |
| 2:02–2:05 | Methodology | Every formula, default and limit is documented. Scores are Haircut's, not CoinGecko's. |
| 2:05–2:08 | Theme toggle | The app has a dark theme; the toggle remembers your choice. |
| 2:08–2:10 | Closing card | Live link, repository, "Data provided by CoinGecko". |

## To show a real signature

The recorder runs headless with no wallet. To show the memo being signed, record a short clip yourself on a token page: connect your wallet under **Record on Solana**, press **Sign and record**, approve in the wallet, and open the Solscan link. It costs only the network fee (about 0.000005 SOL).
