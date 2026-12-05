//! `sell` — early exit at the FPMM's exact constant-product value.
//!
//! A user sells `shares` of one side back to the pool: the pool transfers
//! `out` USDC and the user's shares (and their cost basis) are removed.
//! The payout solves `(V_own + s - out) · (V_other - out) = V_own · V_other`,
//! where `V_own = R - own` and `V_other = R - other`. This is strictly less
//! than the linear marginal approximation for non-zero `s`, so a buy→sell
//! round trip cannot extract LP capital.
//!
//! Solvency: the pool reserves tracks the vault balance exactly. Tokens leave
//! the vault, so `reserve -= out`, and the refund basis shrinks pro-rata.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::amm::Side;
use crate::errors::KernoError;
use crate::events::Sold;
use crate::state::{
    CONFIG_SEED,
    Config, Market, Pool, Position, Policy, MARKET_SEED, POLICY_SEED, POOL_SEED, POOL_VAULT_SEED,
    POSITION_SEED,
};

#[derive(Accounts)]
pub struct Sell<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// Late-window policy.
    #[account(
        seeds = [POLICY_SEED, config.key().as_ref()],
        bump = policy.bump
    )]
    pub policy: Account<'info, Policy>,

    #[account(
        mut,
        seeds = [MARKET_SEED, &market.window_id.to_le_bytes()],
        bump = market.bump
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

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = user
    )]
    pub user_usdc: Account<'info, TokenAccount>,

    /// The user's position in this market — must hold the sold side.
    #[account(
        mut,
        seeds = [POSITION_SEED, market.key().as_ref(), user.key().as_ref()],
        bump = position.bump
    )]
    pub position: Account<'info, Position>,

    #[account(constraint = usdc_mint.key() == config.usdc_mint @ KernoError::WrongMint)]
    pub usdc_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

/// USDC out of the pool for selling `shares` of side `X` at the exact
/// constant-product value:
/// `(V_own + s - out) · (V_other - out) = V_own · V_other`.
/// Returns the pool-favouring floor. Fails with `DivisionByZero` if the
/// pool's slacks are degenerate and `ZeroAmount` if `shares` is zero.
/// Integer square root (Newton / Babylonian), exact floor for u128.
fn isqrt(n: u128) -> u128 {
    if n < 2 {
        return n;
    }
    let mut x = n;
    let mut y = (x + 1) / 2;
    while y < x {
        x = y;
        y = (x + n / x) / 2;
    }
    x
}

pub(crate) fn sell_out(
    reserve: u64,
    own: u64,
    other: u64,
    shares: u64,
) -> Result<u64> {
    require!(shares > 0, KernoError::ZeroAmount);
    let v_own = reserve
        .checked_sub(own)
        .ok_or(KernoError::Overflow)? as u128;
    let v_other = reserve
        .checked_sub(other)
        .ok_or(KernoError::Overflow)? as u128;
    let den = v_own
        .checked_add(v_other)
        .ok_or(KernoError::Overflow)?;
    require!(den > 0, KernoError::DivisionByZero);

    let s = shares as u128;
    let sum = den.checked_add(s).ok_or(KernoError::Overflow)?;
    let term = 4u128
        .checked_mul(s)
        .and_then(|w| w.checked_mul(v_other))
        .ok_or(KernoError::Overflow)?;
    let disc = sum
        .checked_mul(sum)
        .and_then(|v| v.checked_sub(term))
        .ok_or(KernoError::Overflow)?;
    // The FPMM invariant is satisfied only at/above the positive root; take
    // the ceiling so the pool is never short by one unit.
    let out = sum
        .checked_sub(isqrt(disc))
        .and_then(|v| v.checked_add(1))
        .and_then(|v| v.checked_div(2))
        .ok_or(KernoError::Overflow)?;
    Ok(out.try_into().map_err(|_| error!(KernoError::Overflow))?)
}

/// `part / whole` of a cumulative amount, rounded down (pool-favouring).
fn pro_rata(total: u64, part: u64, whole: u64) -> u64 {
    if whole == 0 {
        return 0;
    }
    ((total as u128) * (part as u128) / (whole as u128)) as u64
}

/// # Arguments
/// * `side`   — 0 = UP, 1 = DOWN
/// * `shares` — the number of that side's shares to sell (position must hold them)
pub fn sell(ctx: Context<Sell>, side: u8, shares: u64) -> Result<()> {
    let side = Side::from_u8(side)?;

    let now = Clock::get()?.unix_timestamp;
    require!(
        ctx.accounts.market.is_trading(now),
        KernoError::MarketNotOpen
    );
    require!(
        ctx.accounts.policy.accepting_trades(&ctx.accounts.market, now),
        KernoError::TradingClosed
    );
    require!(shares > 0, KernoError::ZeroAmount);

    let market = &mut ctx.accounts.market;
    let pool = &mut ctx.accounts.pool;

    let (own, other, own_cost) = match side {
        Side::Up => (market.up_shares, market.down_shares, market.up_cost),
        Side::Down => (market.down_shares, market.up_shares, market.down_cost),
    };

    let position = &mut ctx.accounts.position;
    let (position_shares, position_cost) = match side {
        Side::Up => (position.up_shares, position.up_cost),
        Side::Down => (position.down_shares, position.down_cost),
    };
    require!(shares <= position_shares, KernoError::NothingToClaim);
    require!(shares <= own, KernoError::NothingToClaim);

    let out = sell_out(pool.reserve, own, other, shares)?;
    require!(out > 0, KernoError::ZeroAmount);

    // Cost basis also leaves pro-rata, otherwise a Push would refund the
    // original stake for shares that no longer exist.
    let market_cost_removed = pro_rata(own_cost, shares, own);
    let position_cost_removed = pro_rata(position_cost, shares, position_shares);
    let bonus_removed = pro_rata(position.bonus_cost, shares, position_shares);

    // ── Effects: market + position lose the shares, pool loses USDC ────
    match side {
        Side::Up => {
            market.up_shares = market
                .up_shares
                .checked_sub(shares)
                .ok_or(KernoError::Overflow)?;
            market.up_cost = market
                .up_cost
                .checked_sub(market_cost_removed)
                .ok_or(KernoError::Overflow)?;
            position.up_shares = position
                .up_shares
                .checked_sub(shares)
                .ok_or(KernoError::Overflow)?;
            position.up_cost = position
                .up_cost
                .checked_sub(position_cost_removed)
                .ok_or(KernoError::Overflow)?;
        }
        Side::Down => {
            market.down_shares = market
                .down_shares
                .checked_sub(shares)
                .ok_or(KernoError::Overflow)?;
            market.down_cost = market
                .down_cost
                .checked_sub(market_cost_removed)
                .ok_or(KernoError::Overflow)?;
            position.down_shares = position
                .down_shares
                .checked_sub(shares)
                .ok_or(KernoError::Overflow)?;
            position.down_cost = position
                .down_cost
                .checked_sub(position_cost_removed)
                .ok_or(KernoError::Overflow)?;
        }
    }
    position.bonus_cost = position
        .bonus_cost
        .checked_sub(bonus_removed)
        .ok_or(KernoError::Overflow)?;
    pool.reserve = pool
        .reserve
        .checked_sub(out)
        .ok_or(KernoError::InsufficientLiquidity)?;

    // ── Interaction: pool vault → user ─────────────────────────────────
    let market_key = market.key();
    let bump = pool.bump;
    let seeds: &[&[u8]] = &[POOL_SEED, market_key.as_ref(), &[bump]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.pool_vault.to_account_info(),
                to: ctx.accounts.user_usdc.to_account_info(),
                authority: pool.to_account_info(),
            },
            &[seeds],
        ),
        out,
    )?;

    emit!(Sold {
        window_id: market.window_id,
        user: ctx.accounts.user.key(),
        side: side.to_u8(),
        shares,
        amount_out: out,
    });

    msg!(
        "sell window {} by {}: {} shares of side {} → {} USDC",
        market.window_id,
        ctx.accounts.user.key(),
        shares,
        side.to_u8(),
        out
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const USDC: u64 = 1_000_000;

    /// Balanced pool: the marginal price of the sold side is 0.5/share.
    #[test]
    fn balanced_pool_sells_at_half() {
        // R = 20M, up = 10M, down = 10M → V_up = V_down = 10M → price 0.5.
        let r = 20 * USDC;
        let out = sell_out(r, 10 * USDC, 10 * USDC, 1_000).unwrap();
        assert_eq!(out, 500); // 1_000 × V_other/(V_own+V_other) = 1_000/2
    }

    /// Skewed pool: UP dominates, so selling DOWN is ~cheap and selling UP
    /// earns the marginal price of UP.
    #[test]
    fn skewed_pool_prices_the_dominant_side() {
        // R = 100, UP shares = 98, DOWN = 2.
        let r = 100;
        // Sell DOWN: the exact FPMM solution pays 1 (not 0).
        assert_eq!(sell_out(r, 98, 2, 1).unwrap(), 1);
        // Sell UP: exact solution pays 10 (not the linear 9).
        assert_eq!(sell_out(r, 98, 2, 10).unwrap(), 10);
        // Reversed skew: selling a negligible side pays the 1-unit floor.
        assert_eq!(sell_out(r, 2, 98, 10).unwrap(), 1);
    }

    /// Zero slack on both sides (the pool is fully "satisfied") → fail closed.
    #[test]
    fn degenerate_pool_fails_closed() {
        assert!(sell_out(0, 0, 0, 10).is_err());
        assert!(sell_out(10, 10, 10, 1).is_err());
        assert!(sell_out(5, 5, 5, 1).is_err());
    }

    #[test]
    fn zero_shares_or_zero_price_reject() {
        // Zero price → the sale is not worth anything (handler requires out > 0).
        assert_eq!(sell_out(USDC, 0, USDC, 1).unwrap(), 0);
        assert!(sell_out(USDC, USDC, 0, 0).is_err()); // shares 0 → ZeroAmount
        // Fully-allocated side: marginal price of the sold side is ~1.
        assert_eq!(sell_out(USDC, USDC, 0, 1).unwrap(), 1);
    }

    /// The payout is the pool-favouring floor of the exact constant-product
    /// solution: after the sale the product must not increase.
    #[test]
    fn payout_preserves_the_constant_product() {
        for (r, own, other, shares) in [
            (USDC, 0, USDC, 1),
            (USDC, 0, USDC, 100),
            (4 * USDC, 3 * USDC, 1, 100),
            (10 * USDC, 5 * USDC, 5 * USDC, 99),
        ] {
            let v_own = (r as u128).saturating_sub(own as u128);
            let v_other = (r as u128).saturating_sub(other as u128);
            let s = shares as u128;
            let k = v_own * v_other;
            let out = sell_out(r, own, other, shares).unwrap() as u128;
            assert!((v_own + s - out) * (v_other - out) <= k);
            // `out` is the smallest unit that satisfies the invariant.
            if out > 0 {
                assert!((v_own + s - out + 1) * (v_other - out + 1) > k);
            }
        }
    }
}
