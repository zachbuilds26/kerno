//! `claim` — winner payout (or Push refund) for one position.
//!
//! Checks-effects-interactions: `claimed` is set and the reserve decremented
//! BEFORE the transfer, so a CPI re-entry can never double-pay (the account
//! is writable only once per tx anyway — belt and suspenders).
//!
//! Funding sources are accounted separately: `payout` is the wallet's cash
//! (winnings, or its own stake back on a Push) and `bonus_refund` is the slice
//! of the stake that came from the $100 signup credit. A Push sends the bonus
//! slice back to the `BonusVault` instead of the wallet — credit is bet-only,
//! so it can never round-trip into withdrawable cash.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::errors::KernoError;
use crate::events::Claimed;
use crate::state::{
    CONFIG_SEED,
    Config, Market, MarketStatus, Outcome, Pool, Position, BONUS_VAULT_SEED, MARKET_SEED,
    POOL_SEED, POOL_VAULT_SEED, POSITION_SEED,
};

#[derive(Accounts)]
pub struct Claim<'info> {
    /// The position owner — the only account that can claim.
    #[account(mut)]
    pub user: Signer<'info>,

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

    /// Signup-credit reserve; receives the bonus slice of a Push refund.
    #[account(
        mut,
        seeds = [BONUS_VAULT_SEED, config.key().as_ref()],
        bump = config.bonus_vault_bump,
        token::mint = usdc_mint,
        token::authority = config
    )]
    pub bonus_vault: Account<'info, TokenAccount>,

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

    // $1 per winning share; Push refunds the cash stake whole. The bonus slice
    // of the stake never appears in `up_cost`/`down_cost`, so a Push pays it
    // back to the vault rather than the wallet.
    let payout = position.payout(market.outcome);
    let bonus_refund = match market.outcome {
        Outcome::Push => position.bonus_cost,
        _ => 0,
    };
    require!(
        payout > 0 || bonus_refund > 0,
        KernoError::NothingToClaim
    );
    let total_out = payout
        .checked_add(bonus_refund)
        .ok_or(KernoError::Overflow)?;

    // ── Effects (before any transfer) ───────────────────────────────────
    let position = &mut ctx.accounts.position;
    position.claimed = true;

    let pool = &mut ctx.accounts.pool;
    pool.reserve = pool
        .reserve
        .checked_sub(total_out)
        .ok_or(KernoError::InsufficientLiquidity)?;
    // Everything that left the vault counts, including the Push bonus refund
    // (it went back to the BonusVault), so `remove_liquidity`'s floor tracks
    // the real outstanding obligation instead of over-reserving forever.
    pool.paid_out = pool.paid_out.saturating_add(total_out);

    let market_key = market.key();
    let bump = pool.bump;
    let seeds: &[&[u8]] = &[POOL_SEED, market_key.as_ref(), &[bump]];

    // ── Interaction 1: pool vault → user (cash) ─────────────────────────
    if payout > 0 {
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
    }

    // ── Interaction 2: pool vault → bonus vault (credit, Push only) ─────
    if bonus_refund > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.pool_vault.to_account_info(),
                    to: ctx.accounts.bonus_vault.to_account_info(),
                    authority: pool.to_account_info(),
                },
                &[seeds],
            ),
            bonus_refund,
        )?;
    }

    emit!(Claimed {
        window_id: market.window_id,
        user: ctx.accounts.user.key(),
        outcome: market.outcome,
        payout,
        bonus_refund,
        up_shares: position.up_shares,
        down_shares: position.down_shares,
    });

    msg!(
        "claim window {} by {}: {:?} payout={} bonus_refund={}",
        market.window_id,
        ctx.accounts.user.key(),
        market.outcome,
        payout,
        bonus_refund
    );
    Ok(())
}
