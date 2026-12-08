//! `withdraw_treasury` — admin moves collected fees out of the Treasury vault.
//!
//! Fees reach the Treasury vault from `settle_window` / `collect_fees`; this is
//! the only path out, and it pays the admin's own USDC account.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::errors::KernoError;
use crate::events::TreasuryWithdrawn;
use crate::state::{Config, CONFIG_SEED, TREASURY_SEED};

#[derive(Accounts)]
pub struct WithdrawTreasury<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [TREASURY_SEED, config.key().as_ref()],
        bump = config.treasury_bump,
        token::mint = usdc_mint,
        token::authority = config
    )]
    pub treasury: Account<'info, TokenAccount>,

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = authority
    )]
    pub authority_usdc: Account<'info, TokenAccount>,

    #[account(constraint = usdc_mint.key() == config.usdc_mint @ KernoError::WrongMint)]
    pub usdc_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

/// # Arguments
/// * `amount` — USDC base units to move from the Treasury vault to the admin
pub fn withdraw_treasury(ctx: Context<WithdrawTreasury>, amount: u64) -> Result<()> {
    let config = &ctx.accounts.config;
    require!(
        config.authority == ctx.accounts.authority.key(),
        KernoError::NotAuthority
    );
    require!(amount > 0, KernoError::ZeroAmount);
    require!(
        ctx.accounts.treasury.amount >= amount,
        KernoError::InsufficientLiquidity
    );

    let bump = config.bump;
    let seeds: &[&[u8]] = &[CONFIG_SEED, &[bump]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.treasury.to_account_info(),
                to: ctx.accounts.authority_usdc.to_account_info(),
                authority: ctx.accounts.config.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )?;

    emit!(TreasuryWithdrawn {
        amount,
        to: ctx.accounts.authority_usdc.key(),
        authority: ctx.accounts.authority.key(),
    });

    msg!(
        "withdraw_treasury: {} -> {}",
        amount,
        ctx.accounts.authority_usdc.key()
    );
    Ok(())
}
