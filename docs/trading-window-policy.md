# Trading-window policy (S2) — `Policy` PDA

Problem: a 15-minute BTC up/down market converges to certainty near expiry.
With 30 seconds left and BTC up $80, the fair price of UP is ~0.98–0.99.
Anyone can buy UP and collect the remaining cents risk-free. In a market with
an order book, a seller is voluntarily offering 0.97 for 30 seconds of risk.
In an AMM, **the pool is that seller**, and it has no idea what BTC is doing.

On Kerno's FPMM the price is `p_up = down_shares / (up_shares + down_shares)`
— it prices only what people have bought, not live spot. So with a decided
race, UP still trades near $0.50 until someone buys it up. That turns the
"small profit" into an up-to-100% profit paid by the LP pool (LVR — classic
adverse selection). Reference: Paradigm's pm-AMM (its headline mechanism is
exactly dynamic fees at expiry to compensate LPs).

## 2. The policy, as shipped

Two independent, cheap guards. The policy lives in its own PDA so `Config`
keeps its layout (see §3.3).

### 2.1 Trading cutoff

No `buy` / `buy_with_bonus` once the window is within
`trade_cutoff_secs` of `window_end` (rejects with `TradingClosed`):

    window_end - now > trade_cutoff_secs

- Default `trade_cutoff_secs = 45`. `set_policy` requires it < 900.
- Invariant, unit-tested: `trading is allowed while ttes > cutoff`.
- `settle_window` is unaffected — the keeper closes windows on time.

### 2.2 Time-ramped fee

`Policy::effective_fee_bps(base_fee_bps, seconds_left)` — the fee of a fill
that starts `seconds_left` before `window_end`:

    fee = base + ramp * used / span
    used = clamp(elapsed - (900 - span), 0, span)
    elapsed = 900 - seconds_left

Defaults: `base = 100` (1%), `fee_ramp_bps = 500` (up to +5%),
`fee_ramp_window_secs = 180` — the fee ramps from the base to the full extra
over the final 180 seconds of the window.

Example table (base 1%, +5% ramp, span 180; units are basis points):

| time left | fee |
|---|---|
| 900s (just opened) | 1.0% |
| 601s (mid-window) | 1.0% |
| 181s (ramp not started) | 1.0% |
| 180s | 1.0% |
| 179s | 1.0% + 2 = 2.0% |
| 45s (typical cutoff) | 1.0% + 375 = 4.75% |
| 0s | 6.0% |

### 2.3 Fee split under the ramp

`apply_fill(..., fee_bps)` now takes the *effective* fee:

    fee_total    = amount_in × fee_bps / 10_000
    lp_fee       = fee_total × lp_bps / fee_bps(base)
    treasury_fee = fee_total − lp_fee

`lp_bps`/`treasury_bps` stay the fractions of the *base* fee, so the split
scales with the effective fee — e.g. for a $1 buy: LP slice = fee_bps ×
lp_bps/100, so at the base fee it's 50 bps (0.5%), at the 4.75% expiry fee
it's 237.5 bps (2.375%) — and `lp_fee + treasury_fee == fee_total` holds by
construction.

### 2.4 Residual, accepted

- A trader with a real edge still gets a good price early in the window —
  correct.
- Exact ties (BTC up by 0.000001 or down by the same) still push risk to the
  LP; the tree can't price that.
- Matched betting on the $100 signup credit (bounded per wallet; see
  `docs/audit-notes.md` §4.6).
- **LVR gap remains reduced but not eliminated**: the cutoff + fee ramp bound
  the arbitrage (see §3.4 for the S3 exposure caps that bound worst-case LP
  loss further).

## 3.4 Exposure caps (S3, implemented)

`Config.exposure_cap_per_side: u64` (new field on `Config`, set at
`initialize_config`; 0 = disabled). `apply_fill` checks, for every buy
(`buy` and `buy_with_bonus`):

```rust
// exposure_ok: cap == 0 disables; else side_shares + shares <= cap
require!(exposure_ok(config, side_shares, shares), KernoError::ExposureCapExceeded);
```

Semantics: `market.up_shares`/`down_shares` are per-window (each window is a
new market), so the cap is effectively per-window: worst-case LP exposure of
one side is hard-capped at `exposure_cap_per_side`. Unit tests cover 0=off,
accept at cap, reject over cap (`exposure_cap_rejects_over` in `buy.rs`).

Devnet note: the on-chain `Config` created by the pre-S3 program can't
change (the layout is frozen — same `AccountDoesNotDeserialize` problem as
with the Policy PDA), so on devnet the cap is 0 (disabled) and it activates
at `initialize_config` on mainnet. On devnet the e2e exercises `exposure_ok`
via the unit tests.

Devnet also still runs the **S2 binary**: deploying the S3 build against the
live `Config` made every instruction fail with `AccountDidNotDeserialize`
(3003), so the deploy was rolled back. The S3 code is on `HEAD` and builds in
CI; it ships to devnet only behind a fresh `Config`, i.e. on mainnet launch.

## 3.3 Why the policy is a PDA, not `Config` fields

`Config` is created once, early, and its layout is now **frozen for
compatibility**: accounts on devnet (and future mainnet) were created by the
programs that shipped without the late-window fields. The S2 program rejects
such accounts with `AccountDoesNotDeserialize`, so the policy was moved to a
separate PDA:

```
Policy: [b"policy", config] — trade_cutoff_secs, fee_ramp_bps,
        fee_ramp_window_secs, bump
```

- `buy` / `buy_with_bonus` read `Account<'info, Policy>` (seeds-derived).
- `set_policy` (admin) creates or updates it (`init_if_needed`).
- Zero migration needed, no redeploy-time state fixup on mainnet.

## 3.4 Implementation sketch (as built)

`state.rs`

```rust
pub const POLICY_SEED: &[u8] = b"policy";

#[account]
#[derive(InitSpace)]
pub struct Policy { trade_cutoff_secs, fee_ramp_bps, fee_ramp_window_secs, bump }

impl Policy {
    pub fn valid(&self, config: &Config) -> bool;
    pub fn accepting_trades(&self, market: &Market, now: i64) -> bool;
    pub fn effective_fee_bps(&self, base_fee_bps: u16, seconds_left: u64) -> Result<u16>;
}
```

`buy.rs` / `buy_with_bonus.rs` — `accounts` gains `policy: Account<'info, Policy>`;
handler:

```rust
require!(policy.accepting_trades(&market, now), KernoError::TradingClosed);
let fee_bps = policy.effective_fee_bps(config.fee_bps, market.window_end - now)?;
```

`set_policy.rs` (new) — admin; validates (`InvalidCutoff`/`InvalidFeeSplit`);
emits `PolicySet`.

`errors.rs` — appended `TradingClosed` + `InvalidCutoff`.

Unit tests (`state.rs`, 9 new): flat fee, ramp zero until span start, linear
growth, monotonic, cap, pair/cutoff validation, cutoff boundaries.

e2e: `setPolicy(45, 500, 180)` after init; `buy`/`buy_with_bonus` pass the
`policy` account.
