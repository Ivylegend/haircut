# Haircut

**A quoted price is not what a lender can recover.** Haircut tells a lender, a lending protocol or a borrower what a long-tail Solana token is really worth as collateral.

It answers three questions:
- **Selling now:** what would a position of a given size fetch, after price impact across every usable pool?
- **Selling later:** how much more could be lost while a liquidation goes through?
- **The loan:** what maximum loan-to-value and liquidation threshold follow from that?

The inputs are live CoinGecko onchain data (pool depth, fees, locked liquidity, holder concentration, daily prices) and Solana RPC reads (mint and freeze authority). The result is one haircut, split by cause, a risk tier, and a confidence rating that says what it is unsure of.

Built for the CoinGecko × Superteam Long Tail hackathon, Trading and Financial Markets track.

- **Live app:** https://haircut-liart.vercel.app
- **Risk feed API:** `https://haircut-api.189.105.50.11.sslip.io` ([docs](https://haircut-api.189.105.50.11.sslip.io/openapi.json))
- **Methodology:** [docs/METHODOLOGY.md](docs/METHODOLOGY.md)
- **Demo script:** [docs/DEMO.md](docs/DEMO.md)

| Token page | Worked example on the home page |
| --- | --- |
| ![Token page: POPCAT quoted at $50,000 against $22,500 lendable, tier C](docs/screenshots/1-token-page.png) | ![Home page ledger walking $50,000 of BONK down to $22,500 lendable](docs/screenshots/2-home-worked-example.png) |
| **Crash simulator** | **Validation** |
| ![Crash simulator: in a 50% crash with half the liquidity gone, a flat 75% loan loses about $15,000 and Haircut's terms about $200](docs/screenshots/3-crash-simulator.png) | ![Validation: 3 of 227 loans lost money across 229 falls](docs/screenshots/4-validation.png) |

## What it does

- **Token page** (`/t/{mint}`):
  - Quoted, realizable and lendable value at any position size, with a slider from $100 to $5M.
  - A proceeds curve and the haircut split by factor.
  - Max LTV, liquidation threshold, tier A to E and confidence.
  - Every pool used and every pool left out, with the reason.
  - Data age, and the authorities read from Solana.
  - **Crash simulator:** pick a bad day, a crash or a collapse, or set the price fall and liquidity withdrawal yourself. It shows what happens to a loan at Haircut's terms next to a flat 75% loan on the quoted price: liquidated or not, what the lender recovers, and what it loses.
  - **Share:** every token link unfurls as a card with its own figures (quoted, lendable, tier, max LTV), and there is a Share on X button.
- **Record on Solana, as a Solana Action and Blink** (`/api/actions/t/{mint}`): sign a Memo that records the assessment onchain, a timestamped record of the terms a lender relied on. It works from the token page with a connected wallet, or from any Blink client; `/actions.json` maps token pages to it.
- **Wallet** (`/wallet`):
  - Connect a wallet (read-only, never asks for a signature) or paste any address.
  - Each holding shows its headline value against its lendable value, plus total borrowing power.
  - SOL and stablecoins are listed at face value. Holdings that could not be assessed are listed with the reason, not hidden.
- **Watchlist** (`/watchlist`): 17 long-tail tokens and 4 tokenized stocks, sortable, with the change since the last build.
- **Risk feed API**: the same numbers as JSON, documented at `/docs/api`.
- **Validation** (`/validation`): a back-test against each token's own price history, with the misses shown.
- **Methodology** (`/methodology`): every formula, default and limit, rendered from [docs/METHODOLOGY.md](docs/METHODOLOGY.md).
- **Light and dark themes:** follows the system setting, with a toggle in the header that remembers your choice.

## Quick start

Requirements: Node 22 or later and a CoinGecko API key on a paid plan (see the next section).

```bash
git clone https://github.com/Ivylegend/haircut.git
cd haircut
npm install
cp api/.env.example api/.env
cp web/.env.example web/.env.local
# put your key in api/.env: COINGECKO_API_KEY=...
npm run dev
```

Open http://localhost:3000. The API runs on http://localhost:4000.

| Command | What it does |
| --- | --- |
| `npm run dev` | API and web app together, with reload |
| `npm test` | Model unit tests (with coverage) and API integration tests on recorded fixtures |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint across all workspaces |
| `npm run build` | Production builds of the API and the web app |
| `npm run validate -w api` | Re-run the back-test and rewrite `api/data/validation.json` |

The API key is read only by `/api`, sent only in the `x-cg-pro-api-key` header to `pro-api.coingecko.com`, and never reaches the browser. The web app only knows the public API URL.

### Getting a CoinGecko key

1. Create an account at [coingecko.com/en/api](https://www.coingecko.com/en/api) and choose a paid plan. Haircut uses the Pro base URL and the onchain OHLCV endpoints.
2. In the [developer dashboard](https://www.coingecko.com/en/developers/dashboard), create a key and paste it into `api/.env`.

Haircut stays well inside the rate limit. Every upstream call goes through a cache with request de-duplication and a sliding-window limiter, set by `CG_MAX_RPM` (250 a minute by default).

## How the CoinGecko API is used

CoinGecko data drives every number. All of these endpoints were checked against the live API before use.

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/networks/solana/tokens/{mint}` | Price, FDV, market cap, volume and logo on the token page; the price behind quoted value |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Finding every pool the token trades in |
| `GET /onchain/networks/solana/pools/multi/{pools}?include_composition=true` | USD liquidity on each side of each pool, the fee and the locked share: the depth the slippage model sells into |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Top-10 holder share for the concentration factor; CoinGecko's authority flags as a fallback |
| `GET /onchain/networks/solana/tokens/{mint}/ohlcv/day` | Daily closes for the volatility buffer, and the full history for the back-test |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/day` | Fallback price history when the token series is short |
| `GET /onchain/simple/networks/solana/token_price/{mints}` | Pricing every holding in a wallet in one call |
| `GET /onchain/search/pools` | Search by name or symbol on the home page |
| `GET /simple/price` | Independent aggregated market price for the dispersion check |
| `GET /rwas/{id}?tokenized_market_data=true` | Cross-issuer price of the stock behind a tokenized stock (TSLAx, NVDAx, AAPLx, COINx) |

Data is attributed wherever it appears: in every footer, and next to every table and chart built from it. Haircuts, tiers, LTVs and confidence ratings are computed by Haircut, not provided by CoinGecko, and the UI says so.

## How Solana is used

- **Onchain reads** through `@solana/kit` over Solana RPC:
  - `getAccountInfo` (jsonParsed) on every mint gives the live mint authority, freeze authority, supply, decimals and token program, for both SPL Token and Token-2022. These feed the authorities factor directly.
  - `getTokenAccountsByOwner` (both token programs) and `getBalance` read a wallet's holdings.
  - `getTokenLargestAccounts` is used when the RPC allows it. The public endpoint usually refuses it, and the report notes that.
- **Wallet connection** through the Solana wallet adapter, discovering installed wallets with the Wallet Standard (Phantom, Solflare, Backpack and others). The connection is read-only: the wallet page uses only the public key and never requests a signature or a transaction.
- **Solana Action (Blink)** at `/api/actions/t/{mint}?size={usd}`, following the Actions spec (CORS headers, `X-Action-Version`, `X-Blockchain-Ids`, and `/actions.json` rules for token pages):
  - `GET` describes the assessment: title, figures, an icon (the token's share card) and buttons to record it at this size or another.
  - `POST` takes the signer's `account` and returns an unsigned transaction with one instruction: an SPL Memo, signed by that account, holding the assessment as `haircut:v1 mint=... size=... lendable=... ltv=... tier=... at=...`. No funds move; the cost is the network fee.
  - **Record on Solana** on each token page runs the same Action in the app: connect a wallet, sign, and the memo is sent through a same-origin RPC relay (`/api/rpc`, a few allow-listed methods), since public RPC endpoints often refuse browsers. The transaction links to Solscan.
  - **Copy Blink link** copies the `solana-action:` URL for any Blink client.

## The model in brief

A position is assessed at its size. Five factors each take a share of the quoted value:

| Factor | What it measures |
| --- | --- |
| Slippage | Proceeds from selling the whole position now, split optimally across every pool paired with SOL, liquid-staked SOL or a stablecoin. Each pool is modelled as constant-product, with depth equal to the side the seller receives. |
| Volatility buffer | One-day 99% loss from the last 30 daily returns, widened for fat tails with Cornish-Fisher. This is how far the price can fall during a liquidation. |
| Concentration | Top-10 holder share, and dependence on a single unlocked pool |
| Authorities and age | Active mint or freeze authority, and very young pools |
| Price dispersion | Gap between the pool price and an independent CoinGecko price |

They combine multiplicatively, `H = 1 − Π(1 − hᵢ)`. Then:
- **Tier:** A to E, from H.
- **Max LTV:** `min(tier cap, (1 − H) × 0.95)`.
- **Liquidation threshold:** `max LTV / (1 − volatility buffer)`.

Every default is labelled where it is used and lowers the confidence rating. Read the full [methodology](docs/METHODOLOGY.md).

## Validation

`npm run validate -w api` back-tests the model on 29 tokens, using up to three years of daily history each from CoinGecko. The sample is the watchlist plus 8 tokens picked because they collapsed, such as LIBRA, MELANIA and GOAT. Latest run:

- **Loans through falls.** The test finds every fall of 40% or more within 30 days: 229 in all. For each, the model is rebuilt on the close before the fall, a loan is opened at the model's max LTV, and the loan is followed close by close.
  - 218 loans were liquidated and covered.
  - 6 never reached the threshold.
  - **3 lost the lender money (1.3% of 227 loans).**
  - The model declined to lend in 2 cases.
- **Volatility buffer.** Exceeded on **1.75% of 17,442 token-days**, against 1% expected. The Kupiec test rejects a 1% rate, so the one-day buffer on its own is too thin in the tails. This is the model's weakest assumption, and the methodology says so.
- **Limits.** Historical pool depth is not available, so past assessments use today's slippage, concentration and authority factors. Daily closes hide moves within a day. The sample leans towards tokens that survived. The validation page in the app lists every caveat.

## API usage

No key is needed. Each IP may make 60 requests a minute. Every response carries `asOf`, `sources` and `stale`.

```bash
# One token at one size
curl "https://haircut-api.189.105.50.11.sslip.io/v1/risk/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263?size=50000"

# Up to 20 at once
curl -X POST "https://haircut-api.189.105.50.11.sslip.io/v1/risk/batch" -H "content-type: application/json" \
  -d '{"items":[{"mint":"DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263","size":10000}]}'

# A wallet's borrowing power
curl "https://haircut-api.189.105.50.11.sslip.io/v1/wallet/{owner}"
```

Other routes:
- `GET /v1/search?q=` and `GET /v1/watchlist?size=`.
- `GET /v1/validation`.
- `GET /openapi.json`, an OpenAPI 3.1 document.
- `GET /health`.

Each risk report includes the exact model input, so a client can recompute any other size with [`@haircut/model`](packages/model) without another call.

## Known limits

- **Pool shapes.** Concentrated-liquidity and oracle-priced pools are approximated as constant-product, and the report says when most of the depth is in them.
- **Routing.** Only direct pools against SOL, liquid-staked SOL and stablecoins count. Multi-hop routes are ignored, which errs on the side of less depth.
- **Liquidity in a crash.** Liquidity is measured now. In a crash it thins out as others sell, so slippage at the worst moment can be larger.
- **Wallet assessment.** Holdings are assessed one at a time, and only the 12 largest per request.
- **Holder data.** It counts pool vaults and exchange wallets, which can overstate concentration.
- **Public RPC.** The public Solana RPC is rate-limited and refuses `getTokenLargestAccounts`. The deployed API uses a private endpoint; set `SOLANA_RPC_URL` in `api/.env` to do the same locally.
- **Parameters.** Penalty sizes and tier bands are judgment calls, documented in [`params.ts`](packages/model/src/params.ts). They are not fitted to data.

## Project layout

```
web/              Next.js App Router front end (deploys to Vercel)
api/              Fastify + Zod risk API (deploys to Dokploy with api/Dockerfile)
packages/model/   Pure model functions with unit tests, shared by api and web
docs/             METHODOLOGY.md, DEMO.md, DEPLOY-DOKPLOY.md, screenshots/
```

Deployment steps are in [docs/DEPLOY-DOKPLOY.md](docs/DEPLOY-DOKPLOY.md).

## Built during the hackathon

Everything in this repository was written from 1 December 2026 for this hackathon. It is not based on a template or a Builder Kit recipe, and the git history starts with the scaffold.

## Attribution

Market and onchain data provided by [CoinGecko](https://www.coingecko.com), including onchain data from [GeckoTerminal](https://www.geckoterminal.com). Haircut is an independent project and is not affiliated with or endorsed by CoinGecko. Nothing here is financial advice.

## Licence

[MIT](LICENSE)
