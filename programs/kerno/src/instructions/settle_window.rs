//! `settle_window` — permissionless crank that closes a window and
//! captures the Pyth **CLOSE** price.
//!
//! Rules enforced here (audit items):
//! - market must be `Open` and `now >= window_end` (one-way transition)
//! - close update must be OUR feed, fresh, and published AT/AFTER window_end
//! - open/close exponents are aligned with checked `i128` math before compare
//! - treasury sweep only on a decisive outcome, capped so
//!   `reserve >= max(up_cost + down_cost, winner_shares)` always survives it
//! - on a Push the pending treasury slice stays in the pool → fee reversal

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use pyth_solana_receiver_sdk::error::GetPriceError;
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

use crate::errors::KernoError;
use crate::events::Settled;
use crate::state::{
    CONFIG_SEED,
    Config, Market, MarketStatus, Outcome, Pool, MAX_PRICE_AGE_SECONDS, MARKET_SEED, POOL_SEED,
    POOL_VAULT_SEED, TREASURY_SEED,
};

/// How late after `window_end` the close price may be published on the normal
/// path. Pyth updates roughly once a second, so two minutes is ample.
const CLOSE_PRICE_TOLERANCE_SECS: i64 = 120;
/// After this much delay the admin may settle with a later price (fallback).
const LATE_SETTLE_GRACE_SECS: i64 = 600;

#[derive(Accounts)]
#[instruction(window_id: u64)]
pub struct SettleWindow<'info> {
    /// Anyone may crank.
    #[account(mut)]
    pub crank: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// Pyth verified close-price update, posted earlier in this tx.
    pub price_update: Account<'info, PriceUpdateV2>,

    #[account(
        mut,
        seeds = [MARKET_SEED, &window_id.to_le_bytes()],
        bump = market.bump,
        constraint = market.window_id == window_id @ KernoError::InvalidWindowId
    )]
    pub market: Account<'info, Market>,

    #[account(
        mut,
        seeds = [POOL_SEED, market.key().as_ref()],
        bump = pool.bump,
        has_one = market @ KernoError::PoolMismatch
    )]
    pub pool: Account<'info, Pool>,

    #[account(
        mut,
        seeds = [POOL_VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = pool
    )]
    pub pool_vault: Account<'info, TokenAccount>,

    /// Platform fee vault — receives the sweep.
    #[account(
        mut,
        seeds = [TREASURY_SEED, config.key().as_ref()],
        bump = config.treasury_bump,
        token::mint = usdc_mint,
        token::authority = config
    )]
    pub treasury: Account<'info, TokenAccount>,

    #[account(constraint = usdc_mint.key() == config.usdc_mint @ KernoError::WrongMint)]
    pub usdc_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

pub fn settle_window(ctx: Context<SettleWindow>, window_id: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    // ── State machine: Open → Settled, exactly once, only after expiry ──
    {
        let market = &ctx.accounts.market;
        require!(
            market.status == MarketStatus::Open,
            KernoError::MarketAlreadySettled
        );
        require!(now >= market.window_end, KernoError::WindowNotEnded);
    }

    // ── Oracle: fresh, our feed, published at/after window end ──────────
    let feed_id = &ctx.accounts.config.pyth_feed_id;
    let clock = Clock::get()?;
    let price = ctx
        .accounts
        .price_update
        .get_price_no_older_than(&clock, MAX_PRICE_AGE_SECONDS, feed_id)
        .map_err(|e| {
            msg!("pyth close price rejected: {}", e);
            match e {
                GetPriceError::MismatchedFeedId => error!(KernoError::WrongFeedId),
                _ => error!(KernoError::PriceTooOld),
            }
        })?;
    require!(
        price.publish_time >= ctx.accounts.market.window_end,
        KernoError::ClosePriceTooEarly
    );
    // The close must be the price from right after the whistle, not one from
    // minutes later. If the round has been stuck past the grace period (keeper
    // outage), the admin may settle with a later price so it can never freeze.
    let is_admin = ctx.accounts.crank.key() == ctx.accounts.config.authority;
    let stuck = now >= ctx
        .accounts
        .market
        .window_end
        .saturating_add(LATE_SETTLE_GRACE_SECS);
    if !(is_admin && stuck) {
        require!(
            price.publish_time
                <= ctx
                    .accounts
                    .market
                    .window_end
                    .saturating_add(CLOSE_PRICE_TOLERANCE_SECS),
            KernoError::ClosePriceTooLate
        );
    }
    require!(price.price > 0, KernoError::InvalidPrice);
    require!(
        (price.conf as u128) <= (price.price as u128) * 100,
        KernoError::InvalidPrice
    );

    // ── Outcome (exponent-safe compare) ─────────────────────────────────
    let outcome = classify(
        ctx.accounts.market.open_price,
        ctx.accounts.market.open_exp,
        price.price,
        price.exponent,
    )?;

    // ── Effects on the market ───────────────────────────────────────────
    let market = &mut ctx.accounts.market;
    market.status = MarketStatus::Settled;
    market.outcome = outcome;
    market.close_price = price.price;
    market.close_exp = price.exponent;
    market.close_publish_time = price.publish_time;

    // ── Treasury sweep (decisive outcomes only, solvency-capped) ────────
    let pool = &mut ctx.accounts.pool;
    let mut sweep: u64 = 0;
    let pending = pool.pending_treasury_fees;
    if outcome != Outcome::Push {
        sweep = sweep_cap(
            pool.reserve,
            pending,
            market.up_cost,
            market.down_cost,
            match outcome {
                Outcome::Up => market.up_shares,
                Outcome::Down => market.down_shares,
                _ => 0,
            },
        );
        pool.reserve = pool.reserve.saturating_sub(sweep);
        // The capped remainder stays in the pool and accrues to LPs.
        pool.pending_treasury_fees = pending.saturating_sub(sweep);
    } else {
        // On Push the pending slice is absorbed back into the pool so the
        // refund is whole; nothing is owed to the treasury.
        pool.pending_treasury_fees = 0;
    }

    // Interaction (after all effects): pool vault → treasury.
    if sweep > 0 {
        let market_key = market.key();
        let bump = pool.bump;
        let seeds: &[&[u8]] = &[POOL_SEED, market_key.as_ref(), &[bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.pool_vault.to_account_info(),
                    to: ctx.accounts.treasury.to_account_info(),
                    authority: pool.to_account_info(),
                },
                &[seeds],
            ),
            sweep,
        )?;
    }

    emit!(Settled {
        window_id,
        outcome,
        close_price: market.close_price,
        close_exp: market.close_exp,
        close_publish_time: market.close_publish_time,
        open_price: market.open_price,
        open_exp: market.open_exp,
        crank: ctx.accounts.crank.key(),
    });

    msg!(
        "window {} settled: {:?} (close={}e{}) sweep={}",
        window_id,
        outcome,
        market.close_price,
        market.close_exp,
        sweep
    );
    Ok(())
}

/// Treasury sweep for a decisive settle: take as much of the pending fee as
/// possible while leaving `reserve >= max(up_cost + down_cost, winner_shares)`
/// behind. Saturating headroom yields 0 in a (should-be-impossible) broken
/// state, so settlement still succeeds and simply sweeps nothing.
///
/// Shared with `collect_fees` (admin, S2) so both paths agree on how much can
/// be swept without breaking the solvency invariant.
pub(crate) fn sweep_cap(
    reserve: u64,
    pending: u64,
    up_cost: u64,
    down_cost: u64,
    winner_shares: u64,
) -> u64 {
    let refund_floor = up_cost.saturating_add(down_cost);
    let floor = winner_shares.max(refund_floor);
    pending.min(reserve.saturating_sub(floor))
}

/// Compares two Pyth prices at different exponents using checked `i128`
/// scaling. Returns `Up` if close > open, `Down` if close < open, `Push`
/// if exactly equal. Exponent delta is bounded to keep `i128` safe.
fn classify(open_price: i64, open_exp: i32, close_price: i64, close_exp: i32) -> Result<Outcome> {
    let target_exp = open_exp.min(close_exp); // more precision wins
    let o = scale(open_price, open_exp, target_exp)?;
    let c = scale(close_price, close_exp, target_exp)?;
    Ok(if c > o {
        Outcome::Up
    } else if c < o {
        Outcome::Down
    } else {
        Outcome::Push
    })
}

/// Multiply `price` by 10^(exp − target_exp). `exp >= target_exp` by
/// construction (target is the min), so the exponent is non-negative.
fn scale(price: i64, exp: i32, target_exp: i32) -> Result<i128> {
    let diff = exp
        .checked_sub(target_exp)
        .ok_or(KernoError::Overflow)?;
    // Bound: BTC/USD prices are ~1e13 at 8 decimals; 10^18 headroom in i128.
    require!(diff <= 18, KernoError::Overflow);
    let factor = 10i128
        .checked_pow(diff as u32)
        .ok_or(KernoError::Overflow)?;
    (price as i128)
        .checked_mul(factor)
        .ok_or_else(|| error!(KernoError::Overflow))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn up_when_close_above_open() {
        // Same exponent (Pyth BTC/USD is always -8).
        assert_eq!(
            classify(100_00000000, -8, 100_00000001, -8).unwrap(),
            Outcome::Up
        );
        assert_eq!(
            classify(100_00000000, -8, 99_99999999, -8).unwrap(),
            Outcome::Down
        );
        assert_eq!(
            classify(100_00000000, -8, 100_00000000, -8).unwrap(),
            Outcome::Push
        );
    }

    #[test]
    fn differing_exponents_compare_correctly() {
        // 100.0 (expo -2) vs 100.00000001 (expo -8): close > open → Up.
        assert_eq!(
            classify(10_000, -2, 10_000_000_001, -8).unwrap(),
            Outcome::Up
        );
        // Exactly equal after scaling → Push.
        assert_eq!(
            classify(10_000, -2, 10_000_000_000, -8).unwrap(),
            Outcome::Push
        );
        // 100.00000001 open vs 100.00 close → Down.
        assert_eq!(
            classify(10_000_000_001, -8, 10_000, -2).unwrap(),
            Outcome::Down
        );
    }

    #[test]
    fn absurd_exponent_gap_is_rejected() {
        assert!(classify(1, 0, 1, -30).is_err());
    }

    #[test]
    fn sweep_never_breaks_the_post_settle_invariant() {
        // Audit F1 state: reserve 3.0M, UP 1.5M, DOWN 2.333M, 1.0M cost/side,
        // 666_668 pending treasury fees. Up wins.
        let (reserve, up, _down, cost) = (3_000_000u64, 1_500_000u64, 2_333_333u64, 1_000_000u64);
        let pending = 666_668;
        let sweep = sweep_cap(reserve, pending, cost, cost, up);
        assert_eq!(sweep, pending, "whole pending slice fits");
        let after = reserve - sweep;
        assert!(after >= up, "winner must stay covered");
        assert!(after >= cost + cost, "refund floor must stay covered");

        // Pending larger than the headroom → sweep only the headroom.
        let big = 5_000_000;
        let sweep = sweep_cap(reserve, big, cost, cost, up);
        assert_eq!(sweep, reserve - (cost + cost));
        assert_eq!(reserve - sweep, cost + cost, "floor left exactly intact");

        // Winner side larger than the refund floor → winner is the binding cap.
        let sweep = sweep_cap(reserve, big, 0, 0, 2_900_000);
        assert_eq!(sweep, 100_000);
        assert_eq!(reserve - sweep, 2_900_000);

        // Already-broken state → sweep nothing, still settle.
        assert_eq!(sweep_cap(1_000, 1_000, 2_000, 0, 0), 0);
    }
}
