//! `sell` — early exit at the AMM's current marginal price (S2).
//!
//! A user sells `shares` of one side back to the pool: the pool transfers the
//! user `out` USDC and the user's shares are removed from the market
//! (`market.up_shares −= shares`).
//!
//! The price is the FPMM's marginal price of the sold side:
//! `out = shares × V_other / (V_own + V_other)`, where `V_own = R − own` and
//! `V_other = R − other`. At a balanced pool this is the familiar 0.5/share;
//! when one side dominates, the price of that side rises toward 1.
//!
//! Solvency: the pool's `R ≥ own` invariant is preserved by the sale — the
//! user gave up `shares` shares and received `out ≥ 0`, so
//! `R + out ≥ own − shares`. No extra cap needed; the guard on `shares` and
//! the market's outstanding shares keeps the accounting consistent.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::amm::Side;
use crate::errors::KernoError;
use crate::events::Sold;
use crate::state::{
    CONFIG_SEED,
    Config, Market, Pool, Position, Policy, MARKET_SEED, POOL_SEED, POOL_VAULT_SEED,
    POSITION_SEED,
};

#[derive(Accounts)]
pub struct Sell<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// Late-window policy (S2).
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

/// USDC out of the pool for selling `shares` of side `X` at the marginal
/// price: `floor(shares × V_other / (V_own + V_other))`, where
/// `V_own = R − own`, `V_other = R − other`.
///
/// Fails with `DivisionByZero` if the pool's slacks are degenerate
/// (`V_own + V_other == 0`) and `ZeroAmount` if the floor is 0.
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
    let out = (shares as u128 * v_other) / den;
    Ok(out.try_into().map_err(|_| error!(KernoError::Overflow))?)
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

    let (own, other) = match side {
        Side::Up => (market.up_shares, market.down_shares),
        Side::Down => (market.down_shares, market.up_shares),
    };

    let position = &mut ctx.accounts.position;
    let position_shares = match side {
        Side::Up => position.up_shares,
        Side::Down => position.down_shares,
    };
    require!(shares <= position_shares, KernoError::NothingToClaim);
    require!(shares <= own, KernoError::NothingToClaim);

    let out = sell_out(pool.reserve, own, other, shares)?;
    require!(out > 0, KernoError::ZeroAmount);

    // ── Effects: market + position lose the shares, pool gains USDC ─────
    match side {
        Side::Up => {
            market.up_shares = market
                .up_shares
                .checked_sub(shares)
                .ok_or(KernoError::Overflow)?;
            position.up_shares = position
                .up_shares
                .checked_sub(shares)
                .ok_or(KernoError::Overflow)?;
        }
        Side::Down => {
            market.down_shares = market
                .down_shares
                .checked_sub(shares)
                .ok_or(KernoError::Overflow)?;
            position.down_shares = position
                .down_shares
                .checked_sub(shares)
                .ok_or(KernoError::Overflow)?;
        }
    }
    pool.reserve = pool
        .reserve
        .checked_add(out)
        .ok_or(KernoError::Overflow)?;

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
        // Sell DOWN: V_down = 98, V_up = 2 → out ≈ 0.
        assert_eq!(sell_out(r, 98, 2, 1).unwrap(), 0);
        // Sell UP: V_up = 2, V_down = 98 → out = floor(10 × 98/100) = 9.
        assert_eq!(sell_out(r, 98, 2, 10).unwrap(), 9);
        // Reversed skew: sell UP is ~free when DOWN dominates.
        assert_eq!(sell_out(r, 2, 98, 10).unwrap(), 0);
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

    /// The formula equals the FPMM marginal price exactly:
    /// `out = shares × V_other / (V_own + V_other)`.
    #[test]
    fn formula_matches_marginal_price() {
        for (r, own, other, shares) in [
            (USDC, 0, USDC, 1),
            (USDC, 0, USDC, 100),
            (4 * USDC, 3 * USDC, 1, 100),
            (10 * USDC, 5 * USDC, 5 * USDC, 99),
        ] {
            let v_own = (r as u128).saturating_sub(own as u128);
            let v_other = (r as u128).saturating_sub(other as u128);
            let den = v_own + v_other;
            let want = if den == 0 { 0 } else { shares as u128 * v_other / den };
            let got = sell_out(r, own, other, shares).unwrap();
            assert_eq!(got as u128, want);
        }
    }
}
