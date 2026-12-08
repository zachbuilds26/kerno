# Kerno — Threat model & audit notes

**Status:** threat model and findings recorded · three independent pre-deployment audits completed 2026-11-20 · sign-off checklist (§5) still open

Program: `kerno` · Cluster: devnet · Reviewer(s): three independent internal audit passes

---

## 1. Assets to protect

| Asset | Where it lives | Attacker goal |
|---|---|---|
| User stakes (USDC) | `PoolVault` token account (authority = `Pool` PDA) | Drain vault, steal others' stakes |
| Platform fees | `Treasury` PDA token account | Unauthorized withdrawal |
| Gas sponsorship budget | sponsor keypair (server-side); `SponsorVault` PDA reserved | Drain via spam txs |
| Market integrity | `Market` PDA prices/result | Manipulate resolution, double-settle |
| User positions | `Position` PDAs | Claim more than owed, claim twice |
| Config authority | `Config.authority` | Hijack fee/fee-payer/oracle settings |

## 2. Trust assumptions

- Pyth BTC/USD feed is honest (signed updates verified on-chain)
- Devnet is not production — mainnet assumptions listed for later
- Users are adversarial; keepers are honest-but-cranky (permissionless = assume anyone calls it)
- Sponsor keypair is hot (signs user txs) — must be rate-limited

## 3. Checklist (complete at S3)

### Access control
- [ ] Every admin instruction requires the `authority` signer, checked against `Config.authority`
- [ ] CPI signers use PDA seeds; no arbitrary `signer` accounts accepted
- [ ] Token accounts: `owner == program`, correct mint, correct vault PDA
- [ ] No instruction lets an outsider mutate `Config` fields

### Arithmetic
- [ ] All math `checked_*` / `checked_*_const`; no `+ - *` on untrusted input
- [ ] Fee math: `fee_bps > 0`, `fee_bps <= 1_000` and `lp_bps + treasury_bps == fee_bps` enforced at init
- [ ] Share/payout rounding favors the pool (never users) — round down user payouts
- [ ] No precision loss on Pyth `expo` scaling (i64 × 10^expo handled with i128 or careful bounds)

### Time / state machine
- [ ] `buy` only when `window_start <= now < window_start + 900`
- [ ] `open_window` fails if already open; `settle_window` fails if not settled-eligible (`now >= end`)
- [ ] `window_id` in instruction matches `Clock` derivation — no spoofed windows
- [ ] Settle exactly once: state transition is one-way; second settle fails cleanly
- [ ] Claim exactly once: `claimed` flag set before transfer (CEI)

### Resolution integrity
- [ ] Open price captured at crank time, immutable afterwards
- [ ] Close price only accepted at/after window end
- [ ] Pyth update signature verified by receiver program — no raw price spoofing
- [ ] Push (`close == open`) refunds full stake including fees (treasury reverses)

### Vault drain scenarios (write a test for each)
- [ ] Claim when pool has less than owed → impossible by invariant (write the invariant)
- [ ] One-sided book (all bets one side) → pool cannot be drained beyond stakes
- [ ] LP remove during open window with pending claims → blocked or provably safe
- [ ] Reentrancy-style: claim → CPI back into program → double-pay (Solana single-threaded but CPI reentry still checked)
- [ ] Rounding attack: 1-lamport bets repeated to drain via round-down
- [ ] Fee bypass: alternate instruction paths that move USDC without fee

### Gas sponsorship (server-side co-signer, see `docs/sponsorship.md`)
- [x] Sponsor only co-signs txs whose fee payer is the sponsor key
- [x] Instruction allowlist (Kerno program, compute budget, idempotent USDC ATA creation) + 4 KiB transaction cap
- [x] Per-IP rate cap (12/min) in `/api/sponsor`
- [ ] Pause switch: unsetting the sponsor key disables sponsorship, but the UI has no self-pay fallback yet

### Idempotency / ops
- [ ] Re-running cranks is a clean error, never corrupts state
- [ ] Keeper crash mid-window: next crank recovers correctly
- [ ] UI never trusts server-provided market data — reads only on-chain state/events

## 4. Findings log

Three independent pre-deployment audits were run on the S1 program on
2026-11-20 (FPMM math/solvency · accounts/authz/fees · lifecycle/oracle +
e2e cross-check). No CRITICAL or HIGH findings. All actionable items are
fixed and regression-tested.

| # | Severity | Description | Status |
|---|---|---|---|
| M1 | MEDIUM | `open_window` did not pin `usdc_mint` to `config.usdc_mint` — an attacker-supplied mint could brick the window and trap LP deposits until S2 withdrawals | **Fixed** (`constraint = usdc_mint.key() == config.usdc_mint @ WrongMint`) |
| L1 | LOW | `buy` required `lp_fee + treasury_fee == floor(amount × fee_bps)`; floor division makes the sum one unit short for ~half of all amounts (e.g. 9 999 in at 50/50), reverting valid buys | **Fixed** (fee = the two slices; `checked_add`) |
| F1 | LOW | Treasury sweep could leave `reserve < losing_shares`, breaking the documented "at all times" invariant (payouts were always safe) | **Fixed** + regression test (`sweep_cap`), invariant restated per phase in `state.rs` |
| L2 | LOW | All Pyth SDK errors were flattened to `PriceTooOld`, hiding `MismatchedFeedId` / unverified updates | **Fixed** (`MismatchedFeedId → WrongFeedId`) |
| F1b | MEDIUM (by design) | Settle requires a Pyth update published **at/after** `window_end`; a quiet feed stalls settlement until the next publish | **Documented** in `docs/keeper-runbook.md` (fail-closed by design; keeper retries) |
| F2 | INFO | `quote_fpmm` returns `Err(Overflow)` instead of clamping on `u64::MAX`-scale pools | Accepted (unreachable size, fails closed) |
| F3 | INFO | Weak/tautological FPMM tests; dead `is_settleable`, `status_u8`, `FeesCollected` | **Partially fixed**: 7 new property tests, `FeesCollected` is used by `collect_fees`; `is_settleable` and `status_u8` are still unused (harmless) |

Verified-safe highlights: every PDA is seed-pinned (`init`/`init_if_needed`
reuse paths re-check owner + market), Pyth accounts are owner-checked by
Anchor and feed-id-checked by the SDK with `VerificationLevel::Full` and a
30 s freshness bound at both open and settle, the state machine is one-way
(`Open → Settled`, terminal), claims are one-shot with effects before
transfer, and all value math is `u128`-checked with rounding favoring the pool.

## 4.6 Signup-credit review (post-audit change, 2026-11-21)

The $100 signup bonus was changed from "transfer USDC to the wallet" to a
**bet-only credit** after the audits. The change is additive (two new
instructions) but it touches value flow, so the invariants were re-checked:

| Property | How it holds |
|---|---|
| Credit can never be withdrawn as cash | No instruction moves `BonusVault → user` tokens. The only outflow is `buy_with_bonus`, which transfers `BonusVault (config PDA) → pool_vault`. |
| One grant per wallet, forever | `claim_bonus` uses `init` (not `init_if_needed`) on `[b"bonus", user]`; a replay fails with `AccountAlreadyInitialized` (asserted in e2e). |
| Bonus never debits a market's `reserve` | `claim_bonus` moves no tokens at all; the pool only ever *receives* bonus tokens, exactly like cash. Pool solvency math is unchanged. |
| Same AMM/fee treatment as cash | `buy` and `buy_with_bonus` both call `apply_fill` — one quote/fee/accounting path, impossible to drift. |
| No overdraw | `remaining` is decremented with `checked_sub` before the transfer, and the SPL transfer would fail anyway; the vault balance is the global budget. |
| Push cannot launder credit | `Position.bonus_cost` tracks the credit slice; on Push `claim` sends it to the `BonusVault`, and `payout()` only refunds `up_cost`/`down_cost` to the wallet. |
| Winnings remain payable | A winning bonus-funded position pays `$1/share` as ordinary cash (intended free-bet semantics); the payout is funded by the pool like any other win. |

Residual, accepted:

- **R1 (INFO)** On a Push the bonus slice returns to the vault but the
  wallet's `remaining` is *not* restored — restoring it needs the
  `BonusCredit` account in `claim`, and the Push case (exact open == close)
  is measure-zero. Users keep their other credit; nothing can be lost to a
  third party.
- **R2 (INFO)** `claim` requires the wallet's USDC ATA to exist because a
  cash payout may be due. The frontend creates it at onboarding; S2 sponsors
  the dust SOL for it on brand-new wallets.
- **R3 (INFO)** Sybil resistance across multiple wallets is out of scope
  (devnet). The vault's 5,000 × $100 budget is the hard cap.

### 4.6.1 (2026-11-21) S2 — late-window policy (decision recorded, implemented)

Near-expiry prices drift to ~0.97+ (the "small profit for sure" the user
described). On Kerno that turns into a *large* profit paid by the LP pool
(LVR). Shipped to cut it:

| Mechanism | Value | Location |
|---|---|---|
| Trading cutoff | buys rejected for `window_end - now <= 45s` (`TradingClosed`) | `buy` / `buy_with_bonus` (`Policy::accepting_trades`) |
| Fee ramp | implemented but **disabled** (`fee_ramp_bps = 0`, span `0`), so every fill pays a flat 1%; if enabled, `lp`/`treasury` scale with the effective fee and `lp + treasury == fee_total` | `Policy::effective_fee_bps`, `apply_fill` |
| `set_policy` | admin: create/update cutoff + ramp (`InvalidCutoff` / `InvalidFeeSplit`) | new instruction; emits `PolicySet` |
| Errors | `TradingClosed`, `InvalidCutoff`, `PolicySet` event | `errors.rs`, `events.rs` |

**Design change 2026-11-21:** the policy lives in a new `Policy` PDA
(`[b"policy", config]`) instead of extra `Config` fields. A raw
`CloseConfig` migration had no verifiable close-instruction discriminant
(removed from `solana-system-interface`/`solana-program` in the
Agave 4.x toolchain), so the PDA approach keeps `Config`'s deployed layout —
nothing to migrate, nothing to re-deploy.

Design note: dynamic fees near expiry compensate LPs for late adverse selection.
Full write-up, residual risks, and tests: `docs/trading-window-policy.md`.

### 4.7 (2026-11-21) S2 — late-window economics: cutoff + fee ramp + sell/remove_liquidity/collect_fees

Shipped with the S2 build (`d710a25`):

| Mechanism | Value | Location |
|---|---|---|
| Trading cutoff | buys rejected for `window_end - now <= 45s` (`TradingClosed`) — applies to `buy` and `buy_with_bonus`; settling unaffected | `Policy::accepting_trades` |
| Fee ramp | implemented but **disabled** (`fee_ramp_bps = 0`, span `0`), so every fill pays a flat 1%; if enabled, `lp`/`treasury` scale with the effective fee and `lp + treasury == fee_total` | `Policy::effective_fee_bps`, `apply_fill` |
| `sell(side, shares)` | user sells shares at the FPMM marginal price (`sell_out`); pool gains `out` USDC, user loses the shares (`Sold` event) | `sell.rs` |
| `remove_liquidity(amount)` | LP withdraws USDC; guard: `reserve_after >= max(winner_shares, paid_out)` (`InsufficientLiquidity`) — keeps the outstanding-payout obligation covered | `remove_liquidity.rs` |
| `collect_fees()` | admin flushes `pool.pending_treasury_fees` to the Treasury vault via the shared `sweep_cap`; on Push the slice stays in the pool | `collect_fees.rs` |
| Errors | `TradingClosed`, `InvalidCutoff` (appended) | `errors.rs` |

Verified: devnet S2 lifecycle (sell, remove_liquidity, collect_fees exercised in
the e2e; Rust unit suite 31/31).

## 4.8 (2026-12-08) Post-audit hardening

| Item | Change | File |
|---|---|---|
| Fee charged to the trader | Shares are quoted on `amount_in - fee_total`; only the net enters the reserve | `instructions/buy.rs` |
| Settlement pinned to the round | Open price must be published at/after window start; close within 120s of window end (admin may settle later after a 10-minute grace) | `open_window.rs`, `settle_window.rs` |
| Treasury withdrawal | New admin-only `withdraw_treasury` moves fees from the Treasury vault to the admin wallet | `instructions/withdraw_treasury.rs` |
| LP floor | `remove_liquidity` protects the pending treasury slice | `remove_liquidity.rs` |
| LP redemption | Pro-rata of pool value (reserve + accrued LP fees − pending), not 1:1 | `remove_liquidity.rs` |
| Gift is cash | Bonus-funded fills book like wallet-funded buys (no separate credit basis) | `buy_with_bonus.rs` |
| Init authority | `initialize_config` requires the hardcoded `ADMIN` key | `initialize_config.rs`, `state.rs` |

Verified: Rust unit suite 35/35; the full devnet e2e lifecycle passed after
the program upgrade (window 1996402).

## 5. Sign-off

- [ ] Full test suite green (`anchor test` + devnet e2e)
- [ ] clippy + fmt clean
- [ ] 24h keeper soak passed
- [ ] All checklist items checked or risk-accepted (documented above)
- **Code frozen:** ____ (date)
