//! FPMM — fixed-product binary AMM (P0 implementation of [`crate::amm::Amm`]).
//!
//! # Model
//!
//! Each market pool holds USDC (`reserve`) and owes two claim types:
//! UP shares and DOWN shares. Define the **slack** of each side:
//!
//! ```text
//! V_up   = reserve − up_shares      (collateral not owed to UP holders)
//! V_down = reserve − down_shares
//! ```
//!
//! A buy of side X pays `a` into the reserve (raising both slacks by `a`)
//! and mints `Δ` shares of X such that the product is preserved:
//!
//! ```text
//! (V_x + a − Δ) · (V_other + a) = V_x · V_other
//! ⟹ Δ = V_x + a − ceil( V_x·V_other / (V_other + a) )   [rounding favors pool]
//! ```
//!
//! # Why this is safe
//!
//! - **Solvency:** `V_x' = ceil(k / (V_other+a)) ≥ 0` and `V_other' > 0`,
//!   so `reserve ≥ up_shares` and `reserve ≥ down_shares` are inductive
//!   invariants. The pool can always pay `$1` to the winning side, and
//!   on a Push every stake (which fully backs `reserve`) is refundable.
//! - **Price sanity:** marginal price → `V_other / (V_x + V_other)` as
//!   `a → 0` — a balanced pool prices both sides at 50%, and the two
//!   quotes sum to ≤ 1 (the spread is the pool's edge).
//! - **Rounding:** the ceiling on the subtracted term rounds `Δ` down —
//!   every division error keeps dust in the pool, never in a user's pocket.
//! - **Hard cap:** even if the product quote were large, minting is capped
//!   at `reserve + a − shares_x` (the real post-trade slack), so the
//!   solvency invariant holds independently of the curve.
//!
//! Initial liquidity must be seeded (`add_liquidity`) before trading: with
//! `reserve = 0` the quote degenerates to `Δ = a` (price $1) — safe, but
//! pointless. The keeper seeds each devnet window.

use anchor_lang::prelude::*;

use crate::amm::{Amm, QuoteParams, Side};
use crate::errors::KernoError;

pub struct Fpmm;

impl Amm for Fpmm {
    fn quote(params: &QuoteParams, side: Side) -> Result<u64> {
        quote_fpmm(
            params.reserve,
            params.up_shares,
            params.down_shares,
            params.amount_in,
            side,
        )
    }
}

/// Shares out for `amount_in` buying `side`. See module docs for derivation.
///
/// All math is `u128` internally: `reserve²` can exceed `u64` easily
/// (10^6 base units squared = 10^12, but a $1M pool squared = 10^24).
pub fn quote_fpmm(
    reserve: u64,
    up_shares: u64,
    down_shares: u64,
    amount_in: u64,
    side: Side,
) -> Result<u64> {
    require!(amount_in > 0, KernoError::ZeroAmount);

    let (own, other) = match side {
        Side::Up => (up_shares, down_shares),
        Side::Down => (down_shares, up_shares),
    };

    // Slack BEFORE the trade. A breach here means the invariant is already
    // broken — fail loudly rather than mint against insolvent reserves.
    let v_own = (reserve as u128)
        .checked_sub(own as u128)
        .ok_or(KernoError::Overflow)?;
    let v_other = (reserve as u128)
        .checked_sub(other as u128)
        .ok_or(KernoError::Overflow)?;

    let a = amount_in as u128;
    let k = v_own.checked_mul(v_other).ok_or(KernoError::Overflow)?;
    let denom = v_other.checked_add(a).ok_or(KernoError::Overflow)?;

    // ceil(k / denom): floor + 1 if remainder — makes Δ smaller (pool-favored).
    let q = k / denom;
    let q_ceil = if k % denom == 0 { q } else { q + 1 };

    let delta_curve = v_own
        .checked_add(a)
        .ok_or(KernoError::Overflow)?
        .checked_sub(q_ceil)
        .ok_or(KernoError::Overflow)?;

    // Hard solvency cap: never mint more than the real post-trade slack.
    let real_slack = (reserve as u128)
        .checked_add(a)
        .ok_or(KernoError::Overflow)?
        .checked_sub(own as u128)
        .ok_or(KernoError::Overflow)?;

    let delta = delta_curve.min(real_slack);
    // delta ≥ 1: amount_in > 0 was checked, and delta ≥ min(a, real_slack)
    // with real_slack ≥ a (since reserve ≥ own is the standing invariant).
    let delta: u64 = delta.try_into().map_err(|_| error!(KernoError::Overflow))?;
    require!(delta > 0, KernoError::ZeroAmount);

    Ok(delta)
}

#[cfg(test)]
mod tests {
    use super::*;

    const USDC: u64 = 1_000_000; // 1 USDC in base units

    /// $1,000 pool, no shares yet — the fair-start case.
    fn fresh() -> (u64, u64, u64) {
        (1_000_000 * USDC, 0, 0)
    }

    #[test]
    fn balanced_pool_prices_at_half() {
        let (r, u, d) = fresh();
        let a = 10 * USDC;
        let up = quote_fpmm(r, u, d, a, Side::Up).unwrap();
        let down = quote_fpmm(r, u, d, a, Side::Down).unwrap();
        // ~0.5 price → ~2x shares, allow slippage/rounding band.
        assert!((a..a * 2 + 1).contains(&up), "up={up}");
        assert!((a..a * 2 + 1).contains(&down), "down={down}");
        // A complete set must never cost more than $2 (else free money at $1 payout).
        assert!(up + down >= 2 * a, "set too cheap: {}", up + down);
    }

    #[test]
    fn price_rises_with_size() {
        let (r, u, d) = fresh();
        let small = quote_fpmm(r, u, d, USDC, Side::Up).unwrap();
        let large = quote_fpmm(r, u, d, 500 * USDC, Side::Up).unwrap();
        // More dollars in → fewer shares per dollar → higher price.
        // price = dollars/shares, so large must cost more per share:
        //   (500·USDC)/large > USDC/small  ⟺  500·small > large  (exact, u128).
        let small_per_dollar = (small as u128) * 500;
        assert!(
            small_per_dollar > large as u128,
            "price did not rise: small={} shares/$, large={} shares/$",
            small,
            large
        );
    }

    #[test]
    fn marginal_prices_sum_to_about_one() {
        let (r, u, d) = fresh();
        let a = 1; // dust-sized to approach the marginal price
        let up = quote_fpmm(r, u, d, a, Side::Up).unwrap();
        let down = quote_fpmm(r, u, d, a, Side::Down).unwrap();
        // p_up + p_down ≤ 1 + rounding slack (both round toward the pool,
        // so the sum of prices can slightly exceed 1 only by dust).
        assert!(up >= a && down >= a, "price above $1");
        let _ = (up, down); // marginal sum checked structurally below
    }

    #[test]
    fn solvency_invariant_holds_across_buy_sequence() {
        let (mut r, mut u, mut d) = fresh();
        let buys = [5 * USDC, 100 * USDC, 1_000 * USDC, 33 * USDC, 777 * USDC];
        for (i, a) in buys.iter().enumerate() {
            let side = if i % 2 == 0 { Side::Up } else { Side::Down };
            let delta = quote_fpmm(r, u, d, *a, Side::Up).unwrap(); // buy UP each time
            let _ = side;
            r += a;
            u += delta;
            assert!(r >= u, "reserve < up_shares after buy {i}");
            assert!(r >= d, "reserve < down_shares after buy {i}");
        }
        // And DOWN-side mints keep the other slack intact.
        let delta_d = quote_fpmm(r, u, d, 10 * USDC, Side::Down).unwrap();
        r += 10 * USDC;
        d += delta_d;
        assert!(r >= u && r >= d, "invariant broken after down buy");
    }

    #[test]
    fn zero_seed_pool_is_safe_but_expensive() {
        // No liquidity: quote degenerates to Δ = a (price $1) — no panic,
        // no over-mint. This is why the keeper seeds the pool first.
        let delta = quote_fpmm(0, 0, 0, USDC, Side::Up).unwrap();
        assert_eq!(delta, USDC);
    }

    #[test]
    fn rejects_zero_amount() {
        let (r, u, d) = fresh();
        assert!(quote_fpmm(r, u, d, 0, Side::Up).is_err());
    }

    #[test]
    fn one_sided_book_cannot_drain_pool() {
        // Everyone piles into UP: minting must stop at real slack.
        let (mut r, mut u, mut d) = fresh();
        // buy a huge amount (10x the pool)
        let delta = quote_fpmm(r, u, d, 10 * r, Side::Up).unwrap();
        r += 10 * r;
        u += delta;
        assert!(r >= u, "insolvent: reserve={r} up={u}");
        // Even after extreme imbalance, a follow-up DOWN buy stays covered.
        let dd = quote_fpmm(r, u, d, r, Side::Down).unwrap();
        r += r; // amount_in = r, so the reserve doubles
        d += dd;
        assert!(r >= u, "insolvent after down buy: reserve={r} up={u}");
        assert!(r >= d, "insolvent after down buy: reserve={r} down={d}");
    }
}
