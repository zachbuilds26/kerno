# Kerno

> **BTC settles every 15 minutes. Now you can prove it.**
> A self-custodial 15-minute BTC up/down prediction market on Solana.

[Live app](#) · [Landing](#) · [Pitch video](#) · [Tech video](#)

## The problem

Traditional 15-minute binary options run on custody and trust: the house holds your funds, sets the odds, and settles behind closed doors. Latency and counterparty risk make short-horizon price markets worse on almost every chain.

## How Kerno works

1. **Pick a window** — markets run every 15 minutes, 96 times a day, aligned to the clock (`:00 / :15 / :30 / :45` UTC)
2. **Choose UP or DOWN** — buy shares with USDC, priced by pm-AMM
3. **Claim $1/share** — settlement compares **Pyth's on-chain verified** BTC price at window open vs. close. No house, no oracle trust, no discretion

- `close > open` → **UP** wins · `close < open` → **DOWN** wins · equal → **PUSH** (full refund)

## Why Solana

| Property | Why it matters here |
|---|---|
| ~400ms finality | 15-min settlement is actually viable |
| Pyth pull oracle | Price proofs verified **on-chain** — resolution is replayable and tamper-proof |
| Programmable money | Program-owned vault: only the rules move funds |
| Cheap + sponsored gas | **Users pay $0 SOL** — Kerno sponsors every bet; you only need USDC |

## Economics (transparent)

- **1% fee on every fill** → **0.5% to LPs** (stays in pool) + **0.5% to Treasury**
- Treasury also funds gas sponsorship for users
- LPs earn swap fees + the 50bps fill slice; risk profile shaped by pm-AMM's uniform-liquidity design

## Architecture

```
Market PDA  = [ "market", window_id ]      window_id = unix_ts / 900
Position    = [ "position", market, user ]
Config      = [ "config" ]                 fee_bps / pyth feed / mints
Treasury    = [ "treasury", config ]

State: Uninitialized → Open/Trading → Settled(Up|Down|Push) → Claimed
```

- **Crankevents** are permissionless — anyone can open/settle a window (keeper does it automatically)
- All state changes emit events → indexer feeds the history/leaderboard UI

## Tech stack

- **Program:** Anchor (Rust) · **Oracle:** Pyth pull oracle (BTC/USD) · **Collateral:** USDC (devnet)
- **AMM:** PREDICTSpark pm-AMM (Paradigm's uniform AMM) · FPMM fallback
- **App:** Next.js + Tailwind + wallet-adapter + lightweight-charts
- **Ops:** keeper (window cranks) · indexer (event → SQLite)
- **Design:** Verity template (Framer) — Onest / Inter / Fragment Mono

## Security

See [`docs/audit-notes.md`](docs/audit-notes.md) for the threat model and audit checklist: signer/PDA validation, checked math, time-window guards, idempotent cranks, double-settle/double-claim impossibility, vault-drain analysis.

## Development

```bash
# Backend
anchor build && anchor test
scripts/e2e.ts            # full lifecycle on devnet

# Ops
scripts/keeper.ts         # opens/settles windows on the clock
scripts/indexer.ts        # events → SQLite for history UI

# App
cd app && pnpm dev
```

Config lives in `.env.local` — see [`.env.example`](.env.example).

## License

MIT
