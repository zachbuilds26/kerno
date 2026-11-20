# Kerno — Threat model & audit notes

**Status:** template created S0 · to be completed at **S3 gate (Nov 27–28)** · code freeze after sign-off

Program: `kerno` · Cluster: devnet · Reviewer(s): ___

---

## 1. Assets to protect

| Asset | Where it lives | Attacker goal |
|---|---|---|
| User stakes (USDC) | `Pool` PDA token account | Drain vault, steal others' stakes |
| Platform fees | `Treasury` PDA token account | Unauthorized withdrawal |
| Gas sponsorship reserve | `SponsorVault` PDA | Drain via spam txs |
| Market integrity | `Market` PDA prices/result | Manipulate resolution, double-settle |
| User positions | `Position` PDAs | Claim more than owed, claim twice |
| Config authority | `Config.admin` | Hijack fee/fee-payer/oracle settings |

## 2. Trust assumptions

- Pyth BTC/USD feed is honest (signed updates verified on-chain)
- Devnet is not production — mainnet assumptions listed for later
- Users are adversarial; keepers are honest-but-cranky (permissionless = assume anyone calls it)
- Sponsor keypair is hot (signs user txs) — must be rate-limited

## 3. Checklist (complete at S3)

### Access control
- [ ] Every admin instruction requires `admin` signer, checked against `Config.admin`
- [ ] CPI signers use PDA seeds; no arbitrary `signer` accounts accepted
- [ ] Token accounts: `owner == program`, correct mint, correct vault PDA
- [ ] No instruction lets an outsider mutate `Config` fields

### Arithmetic
- [ ] All math `checked_*` / `checked_*_const`; no `+ - *` on untrusted input
- [ ] Fee math: `lp_bps + treasury_bps <= fee_bps <= 10_000` enforced at init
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

### Gas sponsorship
- [ ] Sponsor only pays for txs with `amount_in > 0`
- [ ] Per-wallet rate cap enforced (count or timestamp in `Position`/`Config`)
- [ ] Sponsor can be paused (`gas_sponsor` flag) without breaking bets (user can self-pay)

### Idempotency / ops
- [ ] Re-running cranks is a clean error, never corrupts state
- [ ] Keeper crash mid-window: next crank recovers correctly
- [ ] Indexer never trusts client data — reads only on-chain state/events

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
| F3 | INFO | Weak/tautological FPMM tests; dead `is_settleable`, `status_u8`, `FeesCollected` | **Fixed** (7 new property tests); dead code left for S2 |

Verified-safe highlights: every PDA is seed-pinned (`init`/`init_if_needed`
reuse paths re-check owner + market), Pyth accounts are owner-checked by
Anchor and feed-id-checked by the SDK with `VerificationLevel::Full` and a
30 s freshness bound at both open and settle, the state machine is one-way
(`Open → Settled`, terminal), claims are one-shot with effects before
transfer, and all value math is `u128`-checked with rounding favoring the pool.

## 5. Sign-off

- [ ] Full test suite green (`anchor test` + devnet e2e)
- [ ] clippy + fmt clean
- [ ] 24h keeper soak passed
- [ ] All checklist items checked or risk-accepted (documented above)
- **Code frozen:** ____ (date)
