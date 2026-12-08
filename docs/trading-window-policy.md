# Trading-window policy (S2) — `Policy` PDA

## 1. The problem

A 15-minute BTC up/down market converges to certainty near expiry.
With 30 seconds left and BTC up $80, the fair price of UP is ~0.98–0.99.
Anyone can buy UP and collect the remaining cents risk-free. In a market with
an order book, a seller is voluntarily offering 0.97 for 30 seconds of risk.
In an AMM, **the pool is that seller**, and it has no idea what BTC is doing.

On Kerno's FPMM the price is `p_up = down_shares / (up_shares + down_shares)`
— it prices only what people have bought, not live spot. So with a decided
race, UP still trades near $0.50 until someone buys it up. That turns the
"small profit" into an up-to-100% profit paid by the LP pool (LVR - classic
adverse selection). The standard remedy is a dynamic fee near expiry that
compensates LPs for carrying that risk.

## 2. The policy, as shipped

Two independent, cheap guards. The policy lives in its own PDA so `Config`
keeps its layout (see §3.1).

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

**Shipped state: disabled.** `fee_ramp_bps = 0` and
`fee_ramp_window_secs = 0` (program defaults and the live devnet policy), so
every fill pays the flat `base = 100` (1%). The ramp is kept as a tunable
guard: enabling it (e.g. `set_policy(45, 500, 180)`) would ramp the fee from
1% up to 6% over the final 180 seconds.

Example table for the enabled case (base 1%, +5% ramp, span 180; units are
basis points):

| time left | fee |
|---|---|
| 900s (just opened) | 1.0% |
| 601s (mid-window) | 1.0% |
| 181s (ramp not started) | 1.0% |
| 180s | 1.0% |
| 179s | 1.0% + 0.02% = 1.02% |
| 45s (typical cutoff) | 1.0% + 3.75% = 4.75% |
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

The fee is the trader's: shares are quoted on `net_in = amount_in −
fee_total`, and only `net_in` enters the pool reserve. The trader still pays
`amount_in`, so the fee never comes out of LP capital.

### 2.4 Residual, accepted

- A trader with a real edge still gets a good price early in the window —
  correct.
- Exact ties (BTC up by 0.000001 or down by the same) still push risk to the
  LP; the tree can't price that.
- Matched betting on the $100 signup credit (bounded per wallet; see
  `docs/audit-notes.md` §4.6).
- **LVR gap remains reduced but not eliminated**: the cutoff + fee ramp bound
  the arbitrage (see §3.2 for the S3 exposure caps that bound worst-case LP
  loss further).

## 3.1 Why the policy is a PDA, not `Config` fields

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

## 3.2 Exposure caps (deferred to mainnet)

Exposure caps were designed as `Config.exposure_cap_per_side`, but adding a
field to `Config` changes its Borsh layout. The devnet `Config` was created by
the S2 binary and is already live, so a binary that expects the extra field
fails with `AccountDidNotDeserialize` (3003) on **every** instruction — the
keeper stops opening and settling rounds. The field and its checks were
therefore removed from the devnet build; the `Config` layout is frozen at S2.

Exposure caps can be reintroduced only alongside a fresh `Config` (mainnet
launch), where `initialize_config` can set the cap at creation time.

## 3.3 Implementation sketch (as built)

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

Unit tests (`state.rs`, 8 new): flat fee, ramp zero until span start, linear
growth, monotonic, cap, pair/cutoff validation, cutoff boundaries.

e2e: `setPolicy(45, 0, 0)` after init (cutoff on, ramp disabled);
`buy`/`buy_with_bonus` pass the `policy` account.
