//! `claim` — winner payout (or Push refund) for one position.
//!
//! Checks-effects-interactions: `claimed` is set and the reserve decremented
//! BEFORE the transfer, so a CPI re-entry can never double-pay (the account
//! is writable only once per tx anyway — belt and suspenders).

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::errors::KernoError;
use crate::events::Claimed;
use crate::state::{
    Config, Market, MarketStatus, Outcome, Pool, Position, MARKET_SEED, POOL_SEED,
    POOL_VAULT_SEED, POSITION_SEED,
};

#[derive(Accounts)]
pub struct Claim<'info> {
    /// The position owner — the only account that can claim.
    #[account(mut)]
    pub user: Signer<'info>,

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
        seeds = [POSITION_SEED, market.key().as_ref(), user.key().as_ref()],
        bump = position.bump,
        constraint = position.user == user.key() @ KernoError::NothingToClaim,
        constraint = position.market == market.key() @ KernoError::NothingToClaim
    )]
    pub position: Account<'info, Position>,

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = user
    )]
    pub user_usdc: Account<'info, TokenAccount>,

    #[account(constraint = usdc_mint.key() == config.usdc_mint @ KernoError::WrongMint)]
    pub usdc_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

pub fn claim(ctx: Context<Claim>) -> Result<()> {
    let market = &ctx.accounts.market;
    require!(
        market.status == MarketStatus::Settled,
        KernoError::MarketNotSettled
    );

    let position = &ctx.accounts.position;
    require!(!position.claimed, KernoError::AlreadyClaimed);

    // $1 per winning share; Push refunds both costs whole.
    let payout = position.payout(market.outcome);
    require!(payout > 0, KernoError::NothingToClaim);

    // ── Effects (before any transfer) ───────────────────────────────────
    let position = &mut ctx.accounts.position;
    position.claimed = true;

    let pool = &mut ctx.accounts.pool;
    pool.reserve = pool
        .reserve
        .checked_sub(payout)
        .ok_or(KernoError::InsufficientLiquidity)?;
    pool.paid_out = pool.paid_out.saturating_add(payout);

    // ── Interaction: pool vault → user ──────────────────────────────────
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
        payout,
    )?;

    emit!(Claimed {
        window_id: market.window_id,
        user: ctx.accounts.user.key(),
        outcome: market.outcome,
        payout,
        up_shares: position.up_shares,
        down_shares: position.down_shares,
    });

    msg!(
        "claim window {} by {}: {:?} payout={}",
        market.window_id,
        ctx.accounts.user.key(),
        market.outcome,
        payout
    );
    Ok(())
}
