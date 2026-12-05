//! `collect_fees` — admin flushes the pending treasury slice to the platform
//! wallet early (S2).
//!
//! Where the sweep happens: on a decisive settle, `settle_window` moves the
//! pending treasury slice to the Treasury vault capped so the post-settle
//! solvency invariant survives; on a Push the slice stays in the pool (fee
//! reversal). `collect_fees` is the admin-triggered flush for the rest — it
//! uses the same `sweep_cap` so the solvency invariant holds on every path.
//! LP fees (`Pool.lp_fees_accrued`) are NOT flushed here: they stay in the
//! pool's reserve, and LPs get value from their LP shares, so there is no
//! separate vault for them.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::errors::KernoError;
use crate::events::FeesCollected;
use crate::instructions::settle_window::sweep_cap;
use crate::state::{
    CONFIG_SEED,
    Config, Market, MarketStatus, Pool, TREASURY_SEED, MARKET_SEED, POOL_SEED,
    POOL_VAULT_SEED,
};

#[derive(Accounts)]
pub struct CollectFees<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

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

pub fn collect_fees(ctx: Context<CollectFees>) -> Result<()> {
    let config = &ctx.accounts.config;
    require!(
        config.authority == ctx.accounts.authority.key(),
        KernoError::NotAuthority
    );
    let market = &ctx.accounts.market;
    require!(
        market.status == MarketStatus::Open,
        KernoError::MarketNotOpen
    );

    // Decisive-outcome winner outstanding: after settle, the pool must keep
    // covering the winner's shares (see `settle_window`).
    let winner_shares = market.up_shares.max(market.down_shares);

    let pool = &mut ctx.accounts.pool;
    let pending = pool.pending_treasury_fees;
    let sweep = sweep_cap(
        pool.reserve,
        pending,
        market.up_cost,
        market.down_cost,
        winner_shares,
    );
    pool.pending_treasury_fees = pending.saturating_sub(sweep);

    if sweep > 0 {
        pool.reserve = pool
            .reserve
            .checked_sub(sweep)
            .ok_or(KernoError::InsufficientLiquidity)?;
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

    emit!(FeesCollected {
        amount: sweep,
        to: ctx.accounts.treasury.key(),
        authority: ctx.accounts.authority.key(),
    });

    msg!(
        "collect_fees: flushed {} to the treasury (reserve={})",
        sweep,
        pool.reserve
    );
    Ok(())
}
