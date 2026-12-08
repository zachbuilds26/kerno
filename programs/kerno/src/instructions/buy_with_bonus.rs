//! `buy_with_bonus` — spend the one-time $100 signup **credit** on a market.
//!
//! Economically identical to `buy` for the AMM, LPs and the treasury: the
//! same `apply_fill` engine quotes the shares, takes the 1% fee and books the
//! pool. The only difference is the funding source — the tokens move
//! `BonusVault → pool_vault` (signed by the config PDA) instead of
//! `user_usdc → pool_vault`.
//!
//! This is what makes the bonus *bet-only*: the credit lives in the vault
//! until it is placed on a market, so it can never be withdrawn as cash.
//! Winnings from a bonus-funded position are ordinary cash (that is the
//! point of a free bet); a Push returns the stake to the vault, though the
//! wallet's credit record is not restored (see docs/audit-notes.md R1).

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::amm::Side;
use crate::errors::KernoError;
use crate::events::Bought;
use crate::state::{
    BonusCredit, Config, Market, Pool, Position, Policy, BONUS_SEED, BONUS_VAULT_SEED,
    CONFIG_SEED, MARKET_SEED, POLICY_SEED, POOL_SEED, POOL_VAULT_SEED, POSITION_SEED,
};

use super::buy::apply_fill;

#[derive(Accounts)]
pub struct BuyWithBonus<'info> {
    /// The credit owner — signs. May have zero SOL when the fee payer is the
    /// sponsor (S2); today it also pays the position's rent.
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// Late-window policy (S2): trading cutoff + time-ramped fee.
    /// (Bump: canonical, same derivation as `SetPolicy` — see `set_policy`.)
    #[account(
        seeds = [POLICY_SEED, config.key().as_ref()],
        bump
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
        has_one = market @ KernoError::MarketNotOpen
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

    /// The bonus treasury: `[b"bonus_vault", config]`, authority = config PDA.
    #[account(
        mut,
        seeds = [BONUS_VAULT_SEED, config.key().as_ref()],
        bump = config.bonus_vault_bump,
        token::mint = usdc_mint,
        token::authority = config
    )]
    pub bonus_vault: Account<'info, TokenAccount>,

    /// One per wallet, created by `claim_bonus`.
    #[account(
        mut,
        seeds = [BONUS_SEED, user.key().as_ref()],
        bump = bonus_credit.bump,
        constraint = bonus_credit.user == user.key() @ KernoError::BonusAccountMismatch
    )]
    pub bonus_credit: Account<'info, BonusCredit>,

    #[account(
        init_if_needed,
        payer = user,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), user.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,

    #[account(constraint = usdc_mint.key() == config.usdc_mint @ KernoError::WrongMint)]
    pub usdc_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// # Arguments
/// * `side`      — 0 = UP, 1 = DOWN
/// * `amount_in` — credit to spend (fee included), must be <= `remaining`
pub fn buy_with_bonus(ctx: Context<BuyWithBonus>, side: u8, amount_in: u64) -> Result<()> {
    let side = Side::from_u8(side)?;

    let now = Clock::get()?.unix_timestamp;
    require!(
        ctx.accounts.market.is_trading(now),
        KernoError::MarketNotOpen
    );
    require!(ctx.accounts.config.bonus_enabled, KernoError::BonusDisabled);
    require!(amount_in > 0, KernoError::ZeroAmount);
    require!(
        ctx.accounts.policy.accepting_trades(&ctx.accounts.market, now),
        KernoError::TradingClosed
    );
    require!(amount_in <= ctx.accounts.bonus_credit.remaining, KernoError::BonusCreditExceeded);
    let fee_bps = ctx.accounts.policy.effective_fee_bps(
        ctx.accounts.config.fee_bps,
        ctx.accounts.market.window_end.saturating_sub(now) as u64,
    )?;

    let market_key = ctx.accounts.market.key();
    let user_key = ctx.accounts.user.key();
    let fill = apply_fill(
        &ctx.accounts.config,
        &mut ctx.accounts.market,
        &mut ctx.accounts.pool,
        &mut ctx.accounts.position,
        market_key,
        user_key,
        ctx.bumps.position,
        side,
        amount_in,
        true,
        fee_bps,
    )?;

    // ── Effects: draw the credit down before moving any tokens ──────────
    let credit = &mut ctx.accounts.bonus_credit;
    credit.remaining = credit
        .remaining
        .checked_sub(amount_in)
        .ok_or(KernoError::BonusCreditExceeded)?;

    // ── Interaction: bonus vault → pool vault, signed by the config PDA ──
    let bump = ctx.accounts.config.bump;
    let seeds: &[&[u8]] = &[CONFIG_SEED, &[bump]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.bonus_vault.to_account_info(),
                to: ctx.accounts.pool_vault.to_account_info(),
                authority: ctx.accounts.config.to_account_info(),
            },
            &[seeds],
        ),
        amount_in,
    )?;

    let market = &ctx.accounts.market;
    emit!(Bought {
        window_id: market.window_id,
        user: user_key,
        side: side.to_u8(),
        amount_in,
        shares: fill.shares,
        fee_total: fill.fee_total,
        lp_fee: fill.lp_fee,
        treasury_fee: fill.treasury_fee,
        funded_by_bonus: true,
    });

    msg!(
        "buy_with_bonus {}x{}: {} credit -> {} shares ({} credit left)",
        market.window_id,
        side.to_u8(),
        amount_in,
        fill.shares,
        credit.remaining
    );
    Ok(())
}
