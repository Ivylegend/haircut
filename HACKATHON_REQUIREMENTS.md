# Long Tail Hackathon — Trading & Financial Markets Track (Coingecko × Superteam)

Source listing: https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data
Collected: 2026-12-07

---

## 1. Key dates (all UTC)

| What | When |
|---|---|
| Build window | 1 Dec – 15 Dec 2026 |
| **Claim free Analyst API key (form)** | **by 12 Dec 2026, 23:59** → https://tally.so/r/4arjxO |
| **Submission deadline** | **15 Dec 2026, 23:59** |
| Winners announced | 22 Dec 2026 |
| Hackathon API key expires | 31 Dec 2026 |

## 2. Prizes (this track)

| Place | USDC | Plus |
|---|---|---|
| 1st | $3,000 | 1-yr Coingecko Lite plan ($5,988) |
| 2nd | $2,000 | 1-yr Lite plan |
| 3rd | $1,250 | 1-yr Lite plan |
| 4th | — | 1-yr Analyst plan ($1,548) |
| 5th | — | 1-yr Analyst plan |

Places can go unawarded if the bar isn't met. One prize per project.

## 3. Track brief

Build tools that help **traders, LPs and treasuries find, size, execute and manage positions on Solana**: trading bots, backtesters, risk dashboards, LP planners, execution tools. Coingecko also covers tokenized stocks, ETFs and commodities, so tools can span both.

> **Track lens: are the numbers right, and is the risk handled?** You do not need to show profits.

Example ideas given (prompts, not requirements): survivorship-bias-free DEX backtester, LP position planner (fees vs IL on Raydium/Orca/Meteora), funding & basis monitor, execution-quality/slippage report, tokenized-asset premium tracker.

## 4. Judging criteria

1. **Usefulness** — a real problem for a specific user; would someone use it next week?
2. **Coingecko data at work** — the data drives the product and is used well.
3. **Execution** — works end to end; **a judge can run it from the README**.
4. **Solana integration** — meaningful: onchain data, wallets, payments, programs, Actions or Blinks.
5. **Design & demo** — clear UX and a clear 3-minute story.
6. Track lens: numbers correct, risk visible.

## 5. Eligibility / hard rules

- [ ] Built during the hackathon (from 1 Dec). Existing projects only with a clearly separate new feature, described in README.
- [ ] Coingecko API data is a **core** part of the product (other APIs/infra welcome).
- [ ] Must use Solana: onchain data, wallet connect, signed tx, payment, or a program. Mainnet, devnet, or paper trading all OK.
- [ ] **Never commit API keys.** Leaked keys or fabricated results = disqualified.
- [ ] One project per track (same project can't enter two tracks).
- [ ] Computed scores/labels/decisions are ours, not Coingecko fields — **say so in the UI**.
- [ ] A real person must own the entry (AI tools allowed for building).

**Not considered for prizes:** slides/mockups/concept video without a working build; token mentions of Coingecko without meaningful API use; a template/starter/Builder Kit recipe reskinned; leaked keys; fabricated results.

## 6. Submission checklist

- [ ] Link to live app/demo (or repo if no UI)
- [ ] **Public GitHub repo**
- [ ] **Demo video ≤ 3 min** (YouTube / Loom / X), public-by-link
- [ ] README containing:
  - [ ] Setup steps (judge must be able to run it)
  - [ ] `.env.example` (no real keys)
  - [ ] "How Coingecko API is used" section
  - [ ] "How Solana is used" section
  - [ ] 2–4 screenshots or GIFs
  - [ ] (if existing project) what was built from 1 Dec
- [ ] Coingecko data **attributed wherever shown** (see §9)
- [ ] Extra docs/deck go in the repo
- [ ] Post progress on X tagging **@coingecko_api** and **@superteam**
- [ ] Submit via the track listing on Superteam Earn

## 7. API access & auth

- Base URL: `https://pro-api.coingecko.com/api/v3`
- Header: `x-cg-pro-api-key: <key>`
- Env var: `COINGECKO_API_KEY=`
- Solana network ID: `solana` (for every `/onchain/networks/{network}/…` path)
- Wrapped SOL: `So11111111111111111111111111111111111111112`; native SOL (wallet balances): `11111111111111111111111111111111`
- Analyst plan: 500k calls, 500 RPM, REST + WebSocket, deeper history, exclusive endpoints (megafilter, top traders, wallet data). Webhooks NOT included (email support@coingecko.com, subject "[Hackathon] Webhook access").
- **Browser apps: call the API from a server/proxy, never ship the key to the client** → backend proxies all Coingecko calls.
- SDKs: TS `@coingecko/coingecko-typescript` → `new Coingecko({ proAPIKey, environment: "pro" })`; Python `coingecko-sdk` → `Coingecko(pro_api_key=..., environment="pro")`. Check method names in each endpoint's docs page.

First call sanity check:
```bash
curl "https://pro-api.coingecko.com/api/v3/onchain/simple/networks/solana/token_price/So11111111111111111111111111111111111111112?include_24hr_price_change=true" \
  -H "x-cg-pro-api-key: $COINGECKO_API_KEY"
```

### Endpoints most Solana builds use

| Need | Endpoint | Plan |
|---|---|---|
| Token price / 24h / liquidity | `/onchain/simple/networks/{network}/token_price/{addresses}` | All |
| Token info (GT Score, mint/freeze authority, holders) | `/onchain/networks/{network}/tokens/{address}/info` | All |
| Token market data + top pools | `/onchain/networks/{network}/tokens/{address}?include=top_pools` | All |
| Trending / new pools | `/onchain/networks/{network}/trending_pools`, `/new_pools` | All |
| Pool screener | `/onchain/pools/megafilter` | Analyst+ |
| Pool OHLCV | `/onchain/networks/{network}/pools/{pool}/ohlcv/{timeframe}` | All |
| Recent token trades | `/onchain/networks/{network}/tokens/{address}/trades` | Paid |
| Top holders / holder history | `/tokens/{address}/top_holders`, `/holders_chart` | Analyst+ |
| Top traders | `/tokens/{address}/top_traders` (Beta; tokens after 1 Sep 2023, no stables) | Analyst+ |
| Wallet PnL | `/onchain/wallets/{address}/pnl?networks=solana` | Analyst+ |
| Wallet trades | `/onchain/networks/solana/wallets/{address}/trades` | Analyst+ |
| Wallet balances (top 50) | `/onchain/wallets/{address}/balances?networks=solana` | Analyst+ |
| Wallet transfers | `/onchain/networks/solana/wallets/{address}/transfers` | Analyst+ |
| Coin prices / markets | `/simple/price`, `/coins/markets`, `/coins/{id}` | All |
| Price history | `/coins/{id}/market_chart`, `/market_chart/range` | All |
| Trending / gainers-losers | `/search/trending`, `/coins/top_gainers_losers` | All / Paid |
| News & insights | `/news`, `/insights` | Analyst+ |
| RWAs (tokenized stocks/ETFs/commodities) | `/rwas/list`, `/rwas/{id}`, `/rwas/{id}/tickers`, `/rwas/{id}/market_chart`, `/rwas/issuers/…` | Varies |
| Category market caps | `/coins/categories` | All |

Notes: megafilter `no_honeypot` isn't supported on Solana — use `checks=good_gt_score` + token info `mint_authority`, `freeze_authority`, holder distribution.

## 8. AI tooling setup (Claude Code)

```bash
# Coingecko Agent Skill
npx skills add coingecko/skills -g -y
# Coingecko MCP (live data; run /mcp in Claude Code to authenticate with the key)
claude mcp add --transport http coingecko https://mcp.pro-api.coingecko.com/mcp
# Coingecko Docs MCP
claude mcp add --transport http coingecko-docs https://docs.coingecko.com/mcp
# Solana skill
npx skills add https://github.com/solana-foundation/solana-dev-skill
# Solana MCP (Solana + Anchor docs)
claude mcp add --transport http solana-mcp https://mcp.solana.com/mcp
# Verify
claude mcp list
```

Keyless fallback MCP: `https://mcp.api.coingecko.com/mcp`. Solana agent guide: https://solana.com/developers/docs/intro/agent-setup.md. Agent context file: https://faint-thicket-5vqq.here.now/KIT.md

## 9. Attribution rules (brand.coingecko.com/resources/attribution-guide)

- Price/market data: text such as "Data provided by Coingecko" / "Powered by Coingecko API", or the official Coingecko logo linked to https://www.coingecko.com/en/api with "Data powered by" next to it.
- Onchain (GeckoTerminal) data: "On-chain data provided by GeckoTerminal" / "Powered by Coingecko API", or GeckoTerminal logo linked to https://www.geckoterminal.com.
- Place it visibly, next to (above/below) the data. Use official logos from the Brand Kit, unmodified. Optional UTM: `?utm_source=<project>&utm_medium=referral`.
- Don't imply partnership/endorsement ("partnered with Coingecko", etc.). Don't overload pages with attributions.

## 10. Reference template (learn from, don't reskin)

- Trading recipe: "Screener with a decision log" — https://faint-thicket-5vqq.here.now/recipes/trading-screener/
  Megafilter → token info, top holders, top traders (+ their wallet PnL) → score (score.js, weights in config.json) → Buy/Watch/Avoid with reasons → `decisions.jsonl` + Telegram alert. Paper only.
- Source: https://github.com/cg-growth/content/tree/main/hackathon-kits/long-tail-builder-kit (each recipe has `xray.json` mapping UI elements → endpoints).

## 11. Resources & help

- Builder Kit: https://faint-thicket-5vqq.here.now/ · Resources: /resources/index.html
- Docs: https://docs.coingecko.com/ · Endpoints: https://docs.coingecko.com/reference/endpoint-overview
- Onchain guide: https://docs.coingecko.com/docs/querying-onchain-data · REST vs WebSocket: https://docs.coingecko.com/docs/data-delivery-methods · SDKs: https://docs.coingecko.com/docs/sdk
- Builders Telegram: https://t.me/+uEoXo_kXpe84NjM9 · API support: support@coingecko.com

## 12. Implications for our repo layout

```
depth-aware-lending-risk/        ← git root, pushed to GitHub (public)
├── frontend/                    ← UI; never holds the Coingecko key
├── backend/                     ← proxies Coingecko, computes risk numbers
├── .env.example files           ← per package, no real keys
├── .gitignore                   ← must ignore .env*
└── README.md                    ← setup, CG usage, Solana usage, screenshots
```
