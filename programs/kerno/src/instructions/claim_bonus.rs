//! `claim_bonus` — a fresh wallet takes the $100 signup USDC **once**.
//!
//! Paid from the BonusVault PDA, which is funded from the platform's
//! collateral supply — never from an AMM `Pool.reserve`, whose balance must
//! keep backing every outstanding share (see `state::Pool`).
//!
//! One claim per wallet is enforced on chain by `init`ing a `BonusClaim` PDA
//! at `[b"bonus", user]`: the account cannot exist twice, so a second call
//! fails with `AccountAlreadyInitialized`. (Sybil resistance across *multiple*
//! wallets is a devnet-accepted limitation; the vault's balance is the hard
//! budget.)

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::errors::KernoError;
use crate::events::BonusClaimed;
use crate::state::{BonusClaim, Config, BONUS_SEED, BONUS_VAULT_SEED, CONFIG_SEED};

#[derive(Accounts)]
pub struct ClaimBonus<'info> {
    /// The wallet taking the bonus — pays the (tiny) rent for its claim record.
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// `[b"bonus_vault", config]`, authority = config PDA.
    #[account(
        mut,
        seeds = [BONUS_VAULT_SEED, config.key().as_ref()],
        bump = config.bonus_vault_bump,
        token::mint = config.usdc_mint,
        token::authority = config
    )]
    pub bonus_vault: Account<'info, TokenAccount>,

    /// The claimer's collateral account (create it first with the ATA program).
    #[account(
        mut,
        token::mint = config.usdc_mint,
        token::authority = user
    )]
    pub user_usdc: Account<'info, TokenAccount>,

    /// One per wallet, forever: `init` (not `init_if_needed`) makes a second
    /// claim impossible rather than merely idempotent.
    #[account(
        init,
        payer = user,
        space = 8 + BonusClaim::INIT_SPACE,
        seeds = [BONUS_SEED, user.key().as_ref()],
        bump
    )]
    pub bonus_claim: Account<'info, BonusClaim>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn claim_bonus(ctx: Context<ClaimBonus>) -> Result<()> {
    let config = &mut ctx.accounts.config;
    require!(config.bonus_enabled, KernoError::BonusDisabled);
    let amount = config.bonus_amount;
    require!(amount > 0, KernoError::BonusDisabled);

    // Effects first (CEI).
    let claim = &mut ctx.accounts.bonus_claim;
    claim.user = ctx.accounts.user.key();
    claim.amount = amount;
    claim.claimed_at = Clock::get()?.unix_timestamp;
    claim.bump = ctx.bumps.bonus_claim;
    config.bonus_claimed = config
        .bonus_claimed
        .checked_add(1)
        .ok_or(KernoError::Overflow)?;

    // Interaction: bonus vault → user, signed by the config PDA.
    let bump = config.bump;
    let seeds: &[&[u8]] = &[CONFIG_SEED, &[bump]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.bonus_vault.to_account_info(),
                to: ctx.accounts.user_usdc.to_account_info(),
                authority: config.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )?;

    emit!(BonusClaimed {
        user: claim.user,
        amount,
        claimed_at: claim.claimed_at,
        total_claims: config.bonus_claimed,
    });

    msg!(
        "bonus: {} claimed {} (claim #{})",
        claim.user,
        amount,
        config.bonus_claimed
    );
    Ok(())
}
