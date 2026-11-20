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
        // Each side mints between a and 2a shares (price ∈ [0.5, 1.0]),
        // and the pool keeps the rounding dust.
        assert!((a..a * 2 + 1).contains(&up), "up={up}");
        assert!((a..a * 2 + 1).contains(&down), "down={down}");
        // $1 of each side ≈ one complete set ≈ $1 of inventory, never more.
        assert!(up + down <= 4 * a, "set too cheap: {}", up + down);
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
        let a = 10 * USDC; // small vs the $1M pool → close to the marginal price
        let up = quote_fpmm(r, u, d, a, Side::Up).unwrap();
        let down = quote_fpmm(r, u, d, a, Side::Down).unwrap();
        // price = cost per share → p_up + p_down must sit at ~1.00 (no
        // free-money complete set), allowing 0.1% for pool-favored rounding.
        let lhs = (a as u128) * ((up + down) as u128); // a/up + a/down, scaled
        let den = (up as u128) * (down as u128);
        assert!(
            lhs * 1000 >= den * 999 && lhs * 1000 <= den * 1001,
            "prices do not sum to ~1: up={up} down={down} (lhs={lhs} den={den})"
        );
    }

    #[test]
    fn solvency_invariant_holds_across_alternating_buys() {
        let (mut r, mut u, mut d) = fresh();
        let mut up_cost: u64 = 0;
        let mut down_cost: u64 = 0;
        let buys = [
            (Side::Up, 5 * USDC),
            (Side::Down, 250 * USDC),
            (Side::Up, 1_000 * USDC),
            (Side::Down, 33 * USDC),
            (Side::Up, 777 * USDC),
            (Side::Down, 4_000 * USDC),
        ];
        for (i, (side, a)) in buys.iter().enumerate() {
            let delta = quote_fpmm(r, u, d, *a, *side).unwrap();
            r += a;
            match side {
                Side::Up => {
                    u += delta;
                    up_cost += a;
                }
                Side::Down => {
                    d += delta;
                    down_cost += a;
                }
            }
            // The full documented invariant, after every single buy.
            assert!(r >= u, "reserve < up_shares after buy {i}");
            assert!(r >= d, "reserve < down_shares after buy {i}");
            assert!(r >= up_cost + down_cost, "reserve < refund floor after buy {i}");
        }
        // Either decisive outcome must be payable from the reserve…
        assert!(r >= u.max(d));
        // …and a Push must refund every dollar in.
        assert!(r >= up_cost + down_cost);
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

    // ── Property tests (added after the pre-deploy audit) ─────────────────

    /// Independent re-implementation of the design formula:
    ///   Δ = V_own + a − ceil(V_own·V_other / (V_other + a))
    fn design_delta(r: u64, own: u64, other: u64, a: u64) -> u128 {
        let v_own = r as u128 - own as u128;
        let v_other = r as u128 - other as u128;
        let k = v_own * v_other;
        let den = v_other + a as u128;
        let q = k / den;
        let q_ceil = if k % den == 0 { q } else { q + 1 };
        v_own + a as u128 - q_ceil
    }

    fn grid() -> Vec<(u64, u64, u64, u64)> {
        let mut out = Vec::new();
        for r in [USDC, 5 * USDC, 1_000 * USDC, 1_000_000 * USDC] {
            for frac in [0u64, 1, 2, 3] {
                let own = r / 4 * frac;
                for frac2 in [0u64, 1, 2, 3] {
                    let other = r / 4 * frac2;
                    for a in [1u64, 1_000, 100_000, r / 3] {
                        if a > 0 {
                            out.push((r, own, other, a));
                        }
                    }
                }
            }
        }
        out
    }

    #[test]
    fn quote_matches_the_design_formula() {
        for (r, own, other, a) in grid() {
            let side = Side::Up;
            let got = quote_fpmm(r, own, other, a, side).unwrap();
            let want = design_delta(r, own, other, a);
            // Either the formula, or the hard cap — never more than either.
            assert_eq!(got as u128, want.min(
                r as u128 + a as u128 - own as u128
            ), "r={r} own={own} other={other} a={a}");
        }
    }

    #[test]
    fn rounding_favours_the_pool() {
        for (r, own, other, a) in grid() {
            let got = quote_fpmm(r, own, other, a, Side::Up).unwrap() as u128;
            let want = design_delta(r, own, other, a);
            assert!(got <= want, "minted above the ceil formula: r={r} a={a}");
            assert!(got + 1 >= want, "overshot rounding by more than 1");
            // Never mint less than the deposit — price never exceeds $1.
            assert!(got >= a as u128, "price above $1: a={a} got={got}");
        }
    }

    #[test]
    fn shares_are_monotonic_in_amount_in() {
        for (r, own, other, _) in grid().into_iter().take(40) {
            let mut prev = 0u128;
            for a in [1u64, 2, 10, 100, 1_000, 10_000, 100_000] {
                if a > r * 4 {
                    continue;
                }
                let d = quote_fpmm(r, own, other, a, Side::Up).unwrap() as u128;
                assert!(d >= prev, "not monotonic: r={r} a={a} d={d} prev={prev}");
                prev = d;
            }
        }
    }

    #[test]
    fn negative_slack_is_rejected_not_panicked() {
        // reserve below a side's outstanding shares → fail closed.
        assert!(quote_fpmm(5, 10, 0, 1, Side::Up).is_err());
        assert!(quote_fpmm(5, 0, 10, 1, Side::Down).is_err());
    }

    #[test]
    fn extreme_inputs_fail_closed() {
        // Δ_curve > u64::MAX → Err (no wrap); tiny trade on a huge pool → Ok(1).
        assert!(quote_fpmm(u64::MAX, 0, 0, u64::MAX, Side::Up).is_err());
        assert_eq!(quote_fpmm(u64::MAX, 0, 0, 1, Side::Up).unwrap(), 1);
        // Empty side: buyer mints exactly the deposit at $1.
        assert_eq!(quote_fpmm(USDC, USDC, 0, USDC, Side::Up).unwrap(), USDC);
    }
}
