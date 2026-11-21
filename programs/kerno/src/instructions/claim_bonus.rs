//! `claim_bonus` — open a wallet's one-time $100 **trading credit**.
//!
//! No tokens move here. The credit is a `BonusCredit` PDA whose funds stay in
//! the `BonusVault` until `buy_with_bonus` spends them straight into a market
//! pool. A wallet can therefore bet its $100 but can never withdraw it.
//!
//! One credit per wallet is enforced by `init`ing the PDA at `[b"bonus", user]`
//! — a second call fails with `AccountAlreadyInitialized`.

use anchor_lang::prelude::*;

use crate::errors::KernoError;
use crate::events::BonusClaimed;
use crate::state::{BonusCredit, Config, BONUS_SEED, CONFIG_SEED};

#[derive(Accounts)]
pub struct ClaimBonus<'info> {
    /// The wallet taking the credit — pays the tiny rent for its credit record.
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// One per wallet, forever: `init` (not `init_if_needed`) makes a second
    /// claim impossible rather than merely idempotent.
    #[account(
        init,
        payer = user,
        space = 8 + BonusCredit::INIT_SPACE,
        seeds = [BONUS_SEED, user.key().as_ref()],
        bump
    )]
    pub bonus_credit: Account<'info, BonusCredit>,

    pub system_program: Program<'info, System>,
}

pub fn claim_bonus(ctx: Context<ClaimBonus>) -> Result<()> {
    let config = &mut ctx.accounts.config;
    require!(config.bonus_enabled, KernoError::BonusDisabled);
    let amount = config.bonus_amount;
    require!(amount > 0, KernoError::BonusDisabled);

    let credit = &mut ctx.accounts.bonus_credit;
    credit.user = ctx.accounts.user.key();
    credit.granted = amount;
    credit.remaining = amount;
    credit.claimed_at = Clock::get()?.unix_timestamp;
    credit.bump = ctx.bumps.bonus_credit;

    config.bonus_claimed = config
        .bonus_claimed
        .checked_add(1)
        .ok_or(KernoError::Overflow)?;

    emit!(BonusClaimed {
        user: credit.user,
        amount,
        claimed_at: credit.claimed_at,
        total_claims: config.bonus_claimed,
    });

    msg!(
        "bonus credit: {} granted {} (claim #{}) — bet-only, never withdrawable",
        credit.user,
        amount,
        config.bonus_claimed
    );
    Ok(())
}
