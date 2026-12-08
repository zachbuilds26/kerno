# Kerno

> **BTC settles every 15 minutes. Now you can prove it.**
> A self-custodial 15-minute BTC up/down prediction market on Solana.

Submission links (live demo and videos) are added on the hackathon form before the deadline.

## The problem

Traditional 15-minute binary options run on custody and trust: the house holds your funds, sets the odds, and settles behind closed doors. Latency and counterparty risk make short-horizon price markets worse on almost every chain.

## How Kerno works

1. **Pick a window** — markets run every 15 minutes, 96 times a day, aligned to the clock (`:00 / :15 / :30 / :45` UTC)
2. **Choose UP or DOWN** — buy shares with USDC, priced by Kerno's fixed-product AMM
3. **Claim $1/share** — settlement compares **Pyth's on-chain verified** BTC price at window open vs. close. No house, no oracle trust, no discretion

- `close > open` → **UP** wins · `close < open` → **DOWN** wins · equal → **PUSH** (full refund)

## Why Solana

| Property | Why it matters here |
|---|---|
| ~400ms finality | 15-min settlement is actually viable |
| Pyth pull oracle | Price proofs verified **on-chain** — resolution is replayable and tamper-proof |
| Programmable money | Program-owned vault: only the rules move funds |
| Welcome funds | New wallets get **$100 devnet USDC + 0.02 SOL** on first connect, so they can trade right away |

## Economics (transparent)

- **1% fee on every fill** → **0.5% stays in the pool** + **0.5% to Treasury**
- Treasury funds operations and development
- The pool is **protocol-seeded** by the keeper; there are no external LP deposits. The 0.5% that stays in the pool deepens protocol-owned liquidity, and the curve's risk sits with the protocol, not with depositors.

## Architecture

```
Market PDA  = [ "market", window_id ]      window_id = unix_ts / 900
Pool        = [ "pool", market ]            vault = [ "pool_vault", market ]
Position    = [ "position", market, user ]
Config      = [ "config" ]                 fee_bps / pyth feed / mints
Policy      = [ "policy", config ]         trade cutoff / fee ramp
Treasury    = [ "treasury", config ]

Market:   Open → Settled(Up|Down|Push)      one-way, permissionless cranks
Position: open → claimed                    claim is per wallet per market
```

- **Cranks** are permissionless — anyone can open/settle a window (the keeper does it automatically)
- All state changes emit events; the UI reads market and position accounts directly from devnet

## App routes

- `/markets` — live 15-minute window, chart, Higher/Lower panel, round results
- `/portfolio` — net worth, assets, activity, 24h PnL
- `/positions` — open positions, settled winners, claim
- `/docs` — product docs: rounds, pricing, payouts, claims, oracle, contracts
- `/trade` and `/landing` — legacy redirects to `/markets` and `/`

## Tech stack

- **Program:** Anchor (Rust) · **Oracle:** Pyth pull oracle (BTC/USD) · **Collateral:** USDC (devnet)
- **AMM:** custom fixed-product AMM (Rust + TypeScript quote parity, checked math and solvency cap)
- **App:** Next.js App Router · injected Solana wallets (Phantom, Solflare, Backpack, Magic Eden) · lightweight-charts
- **Ops:** keeper (open/seed/settle) + supervisor · Pyth pull oracle
- **Design:** custom dark editorial UI — self-hosted Fraunces, Josefin Sans for headings, Onest for body

## Security

See [`docs/audit-notes.md`](docs/audit-notes.md) for the threat model and audit checklist: signer/PDA validation, checked math, time-window guards, idempotent cranks, double-settle/double-claim impossibility, vault-drain analysis.

## Operations

- **Keeper** (`scripts/keeper.ts`) opens and seeds the current window, then settles expired ones. `scripts/keeper-supervisor.ts` restarts it if it exits; `railway.toml` runs the supervisor.
- **Build/deploy:** `scripts/ci-build.ps1` pulls the SBF build from GitHub Actions; `scripts/deploy.ps1` deploys it to devnet.
- **Runbook:** [`docs/keeper-runbook.md`](docs/keeper-runbook.md) · **RPC notes:** [`docs/rpc-providers.md`](docs/rpc-providers.md) · **Sponsorship:** [`docs/sponsorship.md`](docs/sponsorship.md)

## Development

```bash
# Backend
npm test                                      # 31 Rust unit tests (cargo test)
anchor build                                  # SBF program + IDL
npx tsc --noEmit                               # type-check scripts (root tsconfig)
npx tsx --env-file=.env scripts/e2e.ts         # full lifecycle on devnet

# Ops (supervisor restarts the keeper if the RPC drops it)
npx tsx scripts/keeper-supervisor.ts
npx tsx --env-file=.env scripts/verify-live.ts     # live buy → settle → claim check
npx tsx --env-file=.env scripts/verify-sponsor.ts  # browser /api/sponsor co-sign check
npx tsx scripts/frontend-smoke.ts                  # read-only client smoke test

# App
cd frontend && npm install && npm run dev
```

Devnet wallet roles, faucet links and per-round rent: [`docs/devnet-wallets.md`](docs/devnet-wallets.md).

Config lives in `.env` — see [`.env.example`](.env.example).

### Verified end to end

- `cargo test` — **31/31** unit tests pass (fee ramp, payout math, state guards).
- Scripts — `npx tsc --noEmit` (root `tsconfig.json`) is clean.
- Frontend — `tsc --noEmit` and `next build` are clean.
- Devnet, live round `1995873` — `scripts/verify-live.ts` bought both sides with the sponsored demo wallet, waited for the keeper to settle, then claimed the winning side and asserted the USDC balance increased:

  | step | result |
  | --- | --- |
  | buys | Higher $1 `41Xu4hFE…`, Lower $1 `5nZSxcqy…` |
  | settlement | `down` at $56,047 |
  | claim | 2.000499 USDC · [`oonqkhQt…`](https://explorer.solana.com/tx/oonqkhQtkz98rG171QboiCDJ1ZsGRJt6BLMP8pHmuYsEPSDb8FQeYCW5Tet34o4EZWnkxy2J4ronhqizN151v7x?cluster=devnet) |

- Server co-sign path — `scripts/verify-sponsor.ts` sent a buy through `/api/sponsor`, the server co-signed as fee payer, and the user-signed transaction landed with `+1,998,501` up shares: [`Vy6FYKKFa…`](https://explorer.solana.com/tx/Vy6FYKKFaN18MEfsyvNp1zoyo4BhjkiZdsxDQNjM9BkeamcYJAi375ioB54eg5inwhewdMLRPk3rNX1cBQDbewd?cluster=devnet).
- Full lifecycle — `scripts/e2e.ts` **PASSED**: policy setup, bonus credit, cash + credit buys, gas sponsorship, sell, liquidity, fee collection, settlement, and claim.

## License

MIT
