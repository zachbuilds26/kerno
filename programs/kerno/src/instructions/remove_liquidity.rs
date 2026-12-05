//! `remove_liquidity` — LP withdraws USDC from a pool (S2).
//!
//! The pool's `reserve` must always cover its **outstanding** obligations:
//! unclaimed winner shares, unclaimed Push refunds, or (while a window is
//! still open) the full FPMM solvency floor. `pool.paid_out` is subtracted
//! because those dollars have already left the vault.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::errors::KernoError;
use crate::events::LiquidityRemoved;
use crate::state::{
    CONFIG_SEED,
    Config, LpPosition, Market, Outcome, Pool, LP_SEED, MARKET_SEED, POOL_SEED, POOL_VAULT_SEED,
};

#[derive(Accounts)]
pub struct RemoveLiquidity<'info> {
    #[account(mut)]
    pub lp: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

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
        associated_token::authority = lp
    )]
    pub lp_usdc: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [LP_SEED, pool.key().as_ref(), lp.key().as_ref()],
        bump = lp_position.bump,
        constraint = lp_position.pool == pool.key() && lp_position.user == lp.key() @ KernoError::NothingToClaim
    )]
    pub lp_position: Account<'info, LpPosition>,

    #[account(constraint = usdc_mint.key() == config.usdc_mint @ KernoError::WrongMint)]
    pub usdc_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

/// The minimum reserve that must remain after a withdrawal: outstanding
/// obligations only. `paid_out` is cumulative, so it must be subtracted —
/// keeping it as a floor would permanently lock the LP's residual funds.
fn withdrawal_floor(pool: &Pool, market: &Market) -> u64 {
    let paid = pool.paid_out;
    let refund_floor = market.up_cost.saturating_add(market.down_cost);
    match market.outcome {
        Outcome::Up => market.up_shares.saturating_sub(paid),
        Outcome::Down => market.down_shares.saturating_sub(paid),
        Outcome::Push => refund_floor.saturating_sub(paid),
        // An open window must still cover either side's shares and every
        // stake refunded on a Push.
        Outcome::Pending => market
            .up_shares
            .max(market.down_shares)
            .max(refund_floor),
    }
}

pub fn remove_liquidity(ctx: Context<RemoveLiquidity>, amount: u64) -> Result<()> {
    require!(amount > 0, KernoError::ZeroAmount);

    let lp_position = &ctx.accounts.lp_position;
    require!(
        amount <= lp_position.shares,
        KernoError::InsufficientLiquidity
    );

    let pool = &ctx.accounts.pool;
    let market = &ctx.accounts.market;
    let reserve_after = pool
        .reserve
        .checked_sub(amount)
        .ok_or(KernoError::InsufficientLiquidity)?;
    require!(
        reserve_after >= withdrawal_floor(pool, market),
        KernoError::InsufficientLiquidity
    );

    // ── Effects: pool loses USDC + LP shares, LP position loses shares ─
    let pool = &mut ctx.accounts.pool;
    pool.reserve = reserve_after;
    pool.lp_shares = pool
        .lp_shares
        .checked_sub(amount)
        .ok_or(KernoError::InsufficientLiquidity)?;
    let lp_position = &mut ctx.accounts.lp_position;
    lp_position.shares = lp_position
        .shares
        .checked_sub(amount)
        .ok_or(KernoError::InsufficientLiquidity)?;

    // ── Interaction: pool vault → LP ────────────────────────────────────
    let market_key = market.key();
    let bump = pool.bump;
    let seeds: &[&[u8]] = &[POOL_SEED, market_key.as_ref(), &[bump]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.pool_vault.to_account_info(),
                to: ctx.accounts.lp_usdc.to_account_info(),
                authority: pool.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )?;

    emit!(LiquidityRemoved {
        window_id: market.window_id,
        lp: ctx.accounts.lp.key(),
        amount,
        pool_reserve: pool.reserve,
    });

    msg!(
        "remove_liquidity: {} from window {} (reserve={})",
        amount,
        market.window_id,
        pool.reserve
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::MarketStatus;

    fn test_market(outcome: Outcome, up: u64, down: u64) -> Market {
        Market {
            window_id: 1,
            window_start: 0,
            window_end: 0,
            status: MarketStatus::Settled,
            outcome,
            open_price: 0,
            open_exp: 0,
            open_publish_time: 0,
            close_price: 0,
            close_exp: 0,
            close_publish_time: 0,
            up_shares: up,
            down_shares: down,
            up_cost: up,
            down_cost: down,
            bump: 0,
            pool_bump: 0,
        }
    }

    fn test_pool(reserve: u64, paid_out: u64) -> Pool {
        Pool {
            market: Pubkey::default(),
            reserve,
            lp_shares: reserve,
            lp_fees_accrued: 0,
            pending_treasury_fees: 0,
            paid_out,
            bump: 0,
        }
    }

    #[test]
    fn floor_tracks_outstanding_obligations_only() {
        let m = test_market(Outcome::Up, 600, 400);
        assert_eq!(withdrawal_floor(&test_pool(1_000, 0), &m), 600);
        assert_eq!(withdrawal_floor(&test_pool(1_000, 100), &m), 500);
        let m = test_market(Outcome::Down, 400, 600);
        assert_eq!(withdrawal_floor(&test_pool(1_000, 0), &m), 600);

        // Open windows must keep the full FPMM floor, not zero.
        let m = test_market(Outcome::Pending, 1_000, 900);
        assert_eq!(withdrawal_floor(&test_pool(2_000, 0), &m), 1_900);
        assert_eq!(withdrawal_floor(&test_pool(2_000, 700), &m), 1_900);

        // Push refunds are the remaining cash stake, not cumulative paid_out.
        let m = test_market(Outcome::Push, 500, 500);
        assert_eq!(withdrawal_floor(&test_pool(1_000, 0), &m), 1_000);
        assert_eq!(withdrawal_floor(&test_pool(1_000, 400), &m), 600);
    }

    #[test]
    fn withdrawal_ok_when_the_reserve_covers_the_floor() {
        let m = test_market(Outcome::Up, 600, 400);
        let pool = test_pool(1_000, 0);
        assert!(pool.reserve - 400 >= withdrawal_floor(&pool, &m));
        let pool = test_pool(1_100, 0);
        assert!(pool.reserve - 100 >= withdrawal_floor(&pool, &m));
    }
}
