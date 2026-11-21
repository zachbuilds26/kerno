# Trading-window policy: late-window adverse selection (proposal, S2)

Status: **proposed** — not implemented. Decision needed before the app page wires
`buy` (changing `Config` afterwards means re-initializing the devnet config).

## 1. The problem

A 15-minute BTC up/down market converges to certainty near expiry. With 30
seconds left and BTC up $80, the fair price of UP is ~0.98–0.99. Anyone can buy
UP at the pool's price and collect the remaining cents risk-free.

In a market with an order book, that trade is fine: a seller is voluntarily
offering 0.97 for 30 seconds of risk. In an AMM, **the pool is that seller**,
and it has no idea what BTC is doing. Kerno's FPMM prices purely from its own
inventory:

    p_up = down_shares / (up_shares + down_shares)

So with no late flow, UP still trades near $0.50 thirty seconds before a window
that is already decided. The arbitrage is therefore not "a small profit" — it is
up to ~100% per window, paid by LPs. This is adverse selection / LVR, and it is
the standard way an AMM-style prediction market bleeds out.

Reference: Paradigm's **pm-AMM** (the design this project is named after) exists
specifically to compensate LPs for this flow. Its main lever is not an oracle —
it is **dynamic fees that grow as expiry approaches**.

## 2. Chosen policy (proposal)

Two independent, cheap guards. Both are config-driven so they can be tuned or
switched off without a redeploy.

### 2.1 Trading cutoff

Stop accepting fills `trade_cutoff_secs` (default **45 s**) before `window_end`.

- One extra condition in `Market::is_trading` / `apply_fill`.
- `settle_window` is unaffected (it already needs `now >= window_end`).
- Kills the "already decided" window outright: after the cutoff, the only
  thing that can happen is settlement.

### 2.2 Time-ramped fee

The fee rises as time-to-expiry shrinks, so late flow pays for the risk it
takes from the pool.

    ttes   = window_end - now                     (seconds)
    ramp   = clamp(fee_ramp_window_secs - ttes, 0, fee_ramp_window_secs)
    fee    = base_fee_bps + ramp_bps * ramp / fee_ramp_window_secs

Defaults: `base_fee_bps = 100` (1%), `ramp_bps = 500` (up to +5%),
`fee_ramp_window_secs = 180` (last 3 minutes).

Example (fee on notional):

| time left | fee |
|---|---|
| 15:00 – 3:00 | 1.0% |
| 2:00 | ~2.7% |
| 1:00 | ~4.3% |
| 0:45 (cutoff) | 5.5% |

The ramp is integer math (`u128` intermediate) and is applied **before** the
LP/treasury split, so the split stays exactly 50/50 of whatever is taken.
`lp_bps + treasury_bps == fee_bps` is preserved by construction: the split is
computed from the *effective* fee, not the base.

### 2.3 Bounds and safety

- `fee ≤ MAX_FEE_BPS` (1000 = 10%) enforced at init and in the ramp math; the
  fee can never eat a whole ticket by accident.
- Fee ramp never applies to `claim` or `settle` (settlement is free; the keeper
  must never be priced out).
- Cutting trading early reduces the pool's *expected* payout exposure for the
  same seed: the LP's worst case is unchanged (shares outstanding are still
  fully backed), only the flow that can hurt it is filtered.

## 3. What this does NOT fix

- A trader who buys at T-3:00 with a real edge still gets a good price. That is
  correct — the pool should sell risk, just not free money.
- Windows that open *late* (crank downtime) still start at 50/50 even if spot
  has already moved. Mitigation (not proposed for S2): seed with an
  oracle-skewed inventory, or refuse to open a window that is already > N
  seconds into its life.
- Matched betting on the $100 signup credit (bounded per wallet; see
  `docs/audit-notes.md` §4.6).

## 4. Implementation sketch

`state.rs`

```rust
pub const DEFAULT_TRADE_CUTOFF_SECS: u16 = 45;
pub const DEFAULT_FEE_RAMP_BPS: u16 = 500;
pub const DEFAULT_FEE_RAMP_WINDOW_SECS: u16 = 180;
pub const MAX_FEE_BPS: u16 = 1_000;

// Config gains (pre-deploy: free; post-deploy: needs re-init on devnet)
pub trade_cutoff_secs: u16,
pub fee_ramp_bps: u16,
pub fee_ramp_window_secs: u16,
```

`buy.rs` / `buy_with_bonus.rs`

```rust
let fee_bps = config.effective_fee_bps(market.window_end - now, config.fee_bps)?;
// apply_fill(..., fee_bps) — replaces config.lp_bps/treasury_bps reads
// lp_bps / treasury_bps scale proportionally: lp = fee * lp_bps / base_bps
```

`errors.rs` — `TradingClosed` (new variant; appended, so existing codes stay).

Order of work:

1. `is_trading` cutoff + `TradingClosed` + tests (no config change needed: default
   can be a constant first, config field in the same PR).
2. Fee ramp in `apply_fill` + unit tests (monotonic, bounded, split preserves
   `lp + treasury == fee`).
3. e2e: attempt a fill `cutoff - 10 s` before expiry and assert it fails with
   `TradingClosed`; assert the fee charged at T-1:00 > fee at T-10:00 via the
   `Bought` event.
4. UI copy: show "trading closes in mm:ss" and the live fee, so the ramp is a
   feature ("late entries pay a wider spread") rather than a surprise.
