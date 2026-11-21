# Trading-window policy (implemented in S2)

Problem and reference: see the §1 background in the file's original form
(LVR / late-window adverse selection; Paradigm's pm-AMM as the design
reference). This doc is the shipped implementation.

## 2. Chosen policy

Two independent, cheap guards. Both are config-driven.

### 2.1 Trading cutoff

No `buy` / `buy_with_bonus` once the window is within
`trade_cutoff_secs` of `window_end` (rejects with `TradingClosed`):

    window_end - now > trade_cutoff_secs

- Default `trade_cutoff_secs = 45`. Init requires `0 < cutoff < 900`.
- `settle_window` is unaffected — the keeper closes windows on time.
- Invariant: `trading is allowed while ttes > cutoff` (verified by unit tests).

### 2.2 Time-ramped fee

`Config::effective_fee_bps(seconds_left)`: the fee of a fill that starts
`seconds_left` seconds before `window_end`:

    fee_bps = base_fee_bps + ramp_bps * used / ramp_window_secs
    where used = clamp(elapsed - (900 - ramp_window_secs), 0, ramp_window_secs)
          elapsed = 900 - seconds_left

Defaults: `base_fee_bps = 100` (1%), `fee_ramp_bps = 500` (up to +5%),
`fee_ramp_window_secs = 180` — the fee ramps from the base to the full
extra over the final 180 seconds of the window.

Example table (base 1%, +5% ramp, span 180):

| time left | fee |
|---|---|
| 15:00 | 1.0% |
| 600s | 1.0% (ramp not started) |
| 180s | 1.0% |
| 179s | 1.0% + 2 = 2.0% |
| 45s | 1.0% + 3.75 = 4.75% |
| 0s | 6.0% |

The fee is integer math (`u128`, floor). `MAX_FEE_BPS = 1000` bounds it and
is enforced at init and in the computation.

### 2.3 Fee split under the ramp

`apply_fill(..., fee_bps)` now takes the *effective* fee:

    fee_total  = amount_in × fee_bps / 10_000
    lp_fee     = fee_total × lp_bps / fee_bps(base)
    treasury_fee = fee_total - lp_fee

`lp_bps`/`treasury_bps` stay the fractions of the *base* fee, so the split
scales with the effective fee (the LP slice grows during the ramp, e.g.
2% of notional at 4.75% fee) and `lp_fee + treasury_fee == fee_total` holds
exactly by construction (treasury = total − LP).

### 2.4 Residual, accepted

- A trader with a real edge still gets a good price early in the window —
  correct.
- Exact ties (BTC up by 0.000001 or down by the same) still push risk to the
  LP; the tree can't price that.
- Matched betting on the $100 signup credit (bounded per wallet; see
  `docs/audit-notes.md` §4.6).

### 2.5 Implementation sketch (as built)

`state.rs`

```rust
pub const MAX_FEE_BPS: u16 = 1_000;
pub const DEFAULT_TRADE_CUTOFF_SECS: u16 = 45;
pub const DEFAULT_FEE_RAMP_BPS: u16 = 500;
pub const DEFAULT_FEE_RAMP_WINDOW_SECS: u16 = 180;

// Config gains:
pub trade_cutoff_secs: u16,
pub fee_ramp_bps: u16,
pub fee_ramp_window_secs: u16,

impl Config {
    pub fn ramp_valid(&self) -> bool;          // init invariants
    pub fn accepting_trades(&self, market, now) -> bool;  // cutoff
    pub fn effective_fee_bps(&self, seconds_left) -> Result<u16>; // the ramp
}
```

`buy.rs` / `buy_with_bonus.rs`

```rust
// both handlers:
require!(config.accepting_trades(&market, now), KernoError::TradingClosed);
let fee_bps = config.effective_fee_bps(market.window_end - now)?;
apply_fill(..., fee_bps);
```

`errors.rs` — appended `TradingClosed` + `InvalidCutoff`.
`initialize_config.rs` — validates `ramp_valid()` and the new args.

Unit tests (`state.rs`, 8 new): flat fee, ramp starts after `900 - span`,
linear growth, monotonic over the window, cap at `MAX_FEE_BPS`, cutoff
boundaries (`window_end - now > cutoff`), zero-cutoff.

e2e: `initializeConfig` passes `45, 500, 180`; the e2e gains a
`KERNO_TEST_VAA` escape hatch (see `docs/pyth-integration.md`) because the
free Hermes API is now gated.
