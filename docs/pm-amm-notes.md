# pm-AMM research notes

**Goal:** satisfy the PREDICTSpark sponsor bounty — "Best use of the pm-AMM" — $1,000.

## What pm-AMM is

- **Paper:** "pm-AMM: A Uniform AMM for Prediction Markets" (Paradigm) — https://www.paradigm.xyz/writing/pm-amm
- Binary-outcome AMM: trades two assets — a share that pays **$1 if event occurs, $0 otherwise**, and its complement.
- **Uniform AMM** property: expected LVR (loss vs. reverts) is a *constant fraction of pool value* regardless of price → LP risk is stable and modelable.
- **Gaussian score dynamics:** token price = probability the underlying score finishes above threshold at expiry (analogous to Black-Scholes for binary options). Ideal for price-threshold markets — **exactly our BTC up/down use case**.
- Liquidity concentrates around **50% probability**, thins near 0%/100% (rational: prediction markets are most volatile near 50/50 and near expiry).
- **Dynamic variant:** pool reserves scale down as expiry approaches → constant LVR over the market's life. Our 15-min windows have fast-approaching expiry → dynamic variant is the natural fit.

## Why we want it
1. $1,000 sponsor bounty (separate from $100K main track)
2. Better LP story than vanilla FPMM: uniform risk → easier to pitch liquidity provision
3. Early-exit pricing for users (sell before window close)
4. Judges love seeing an actual Paradigm-paper implementation used in the wild

## Integration plan
- Wrap behind `trait Amm { quote(); swap(); add(); remove(); }` in `programs/kerno/src/amm/`
- P0 ships with FPMM (works day 3) → P1 swaps in pm-AMM adapter as one module
- **Task #1 (S0): find PREDICTSpark's on-chain program:**
  - [x] **FOUND (probable match): `EwanSpark/pmAMM`** — https://github.com/EwanSpark/pmAMM
    - "Prediction Market AMM (pm-AMM) on Solana — Paradigm research implementation"
    - **Program ID: `EvWE8LGzzyZRDASKLnLBy9qZRuL8iaJYiPf2mRZh75yV`** (live on devnet)
    - Frontend: https://pm-amm.vercel.app
    - Anchor v0.31+ / Solana CLI v3.0+ (we're on Anchor 0.32.3 / Agave 4.3.2 ✅)
    - **⚠️ VERIFY this is the PREDICTSpark bounty program** — check bounty page details / their Discord before submitting the track. Repo author "EwanSpark" vs sponsor "PREDICTSpark" — plausibly the same team, not yet confirmed.
  - [ ] Bounty page on hackathons.solana.com → sponsor details / links
  - [ ] Their Discord
- Deliverable: IDL + program ID + example CPI → note it here

### What pmAMM gives us (instruction inventory)
| Instruction | Use for Kerno |
|---|---|
| `initialize_pool` / `create_market` | per-window pool setup (or one shared market — see design note) |
| `buy_outcome_tokens` (1 USDG → 1 YES + 1 NO complete set) | open position |
| `sell_outcome_tokens` (merge back) | early exit |
| `swap` YES ↔ NO (Gaussian invariant, Newton-Raphson) | price discovery between UP/DOWN |
| `add_liquidity` / `remove_liquidity` | LP flow (50bps fee slice) |
| `resolve_market` + `redeem` (pro-rata winning payout) | settlement |

### ⚠️ Design note (S1 decision)
Their collateral is **USDG Token-2022** (`4F6PM96JJxngmHnZLBh9n58RH4aTVNWvDs2nuwrT5BP7`), ours is **USDC**. Two options:
1. **CPI into their program** using their USDG collateral → converts our USDC → USDG (or we just adopt USDG for pool legs) — true "use of pm-AMM", strongest for bounty
2. **Port their math** (Gaussian invariant in `math/gaussian.rs`, `invariant.rs`, `fixed_point.rs` — MIT licensed) into our `amm/pm_amm.rs` using USDC directly — full control, but weaker "use" claim
→ Decide at S1 after reading their code; prefer (1) if collateral bridge is simple.

## Fallback (if docs never surface)
- Ship FPMM, still select the bounty track if any partial use is possible (read their code even if not integrating on-chain)
- Main track unaffected either way

## Status
- [x] Docs/IDL located — `EwanSpark/pmAMM` repo (probable PREDICTSpark match — verify)
- [x] Program ID confirmed — `EvWE8LGzzyZRDASKLnLBy9qZRuL8iaJYiPf2mRZh75yV` (devnet)
- [ ] Bounty-track affiliation verified with sponsors
- [ ] Collateral decision (CPI w/ USDG vs port math to USDC) — S1
- [ ] Adapter implemented
- [ ] Integration test passing
