//! `initialize_config` — one-time platform setup (admin only).

use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::errors::KernoError;
use crate::events::ConfigInitialized;
use crate::state::{
    Config, ADMIN, BONUS_VAULT_SEED, CONFIG_SEED, SPONSOR_SEED, TREASURY_SEED,
};

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    /// Admin — pays rent and is recorded as `config.authority`.
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, Config>,

    /// Accepted collateral — devnet Circle USDC.
    pub usdc_mint: Account<'info, Mint>,

    /// Platform fee vault: `[b"treasury", config]`, authority = config PDA.
    #[account(
        init,
        payer = authority,
        seeds = [TREASURY_SEED, config.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = config
    )]
    pub treasury: Account<'info, TokenAccount>,

    /// Gas-sponsorship reserve: `[b"sponsor", config]`, authority = config PDA.
    #[account(
        init,
        payer = authority,
        seeds = [SPONSOR_SEED, config.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = config
    )]
    pub sponsor_vault: Account<'info, TokenAccount>,

    /// Signup-bonus reserve: `[b"bonus_vault", config]`, authority = config PDA.
    /// Funded from the platform's collateral supply — deliberately NOT the
    /// AMM pool, whose `reserve` must keep backing outstanding shares.
    #[account(
        init,
        payer = authority,
        seeds = [BONUS_VAULT_SEED, config.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = config
    )]
    pub bonus_vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// # Arguments
/// * `fee_bps`       — base fee on every fill (100 = 1%)
/// * `lp_bps`        — slice of the base fee kept in the pool for LPs (50)
/// * `treasury_bps`  — slice of the base fee sent to the Treasury (50)
/// * `pyth_feed_id`  — 32-byte Pyth BTC/USD feed id (the ONLY trusted feed)
/// * `pm_amm_program` — reserved program slot (pass the default pubkey)
/// * `gas_sponsor`   — whether the sponsor co-signs user transactions
/// * `bonus_amount`  — USDC a fresh wallet may claim once ($100 = 100_000_000)
///
/// The S2 late-window policy lives in its own PDA — `set_policy` (admin).
pub fn initialize_config(
    ctx: Context<InitializeConfig>,
    fee_bps: u16,
    lp_bps: u16,
    treasury_bps: u16,
    pyth_feed_id: [u8; 32],
    pm_amm_program: Pubkey,
    gas_sponsor: bool,
    bonus_amount: u64,
) -> Result<()> {
    // One-time setup: only the platform admin may create the config, so a
    // fresh deployment cannot be front-run.
    require!(
        ctx.accounts.authority.key() == ADMIN,
        KernoError::NotAuthority
    );
    require!(fee_bps > 0, KernoError::ZeroFee);
    require!(
        fee_bps <= crate::state::MAX_FEE_BPS
            && (lp_bps as u64) + (treasury_bps as u64) == fee_bps as u64,
        KernoError::InvalidFeeSplit
    );
    // Feed id must not be all zeros — a zeroed feed can never verify.
    require!(
        pyth_feed_id != [0u8; 32],
        KernoError::WrongFeedId
    );

    let config = &mut ctx.accounts.config;
    config.authority = ctx.accounts.authority.key();
    config.usdc_mint = ctx.accounts.usdc_mint.key();
    config.pyth_feed_id = pyth_feed_id;
    config.pm_amm_program = pm_amm_program;
    config.fee_bps = fee_bps;
    config.lp_bps = lp_bps;
    config.treasury_bps = treasury_bps;
    config.gas_sponsor = gas_sponsor;
    config.bonus_amount = bonus_amount;
    config.bonus_enabled = bonus_amount > 0;
    config.bonus_claimed = 0;
    config.bump = ctx.bumps.config;
    config.treasury_bump = ctx.bumps.treasury;
    config.sponsor_bump = ctx.bumps.sponsor_vault;
    config.bonus_vault_bump = ctx.bumps.bonus_vault;
    config.windows_opened = 0;

    // Defensive: the stored split must satisfy the invariant checked above.
    // (Must run AFTER the fields are written — a fresh `init` account is zeroed.)
    require!(config.fees_valid(), KernoError::InvalidFeeSplit);

    emit!(ConfigInitialized {
        authority: config.authority,
        usdc_mint: config.usdc_mint,
        pyth_feed_id: config.pyth_feed_id,
        fee_bps: config.fee_bps,
        lp_bps: config.lp_bps,
        treasury_bps: config.treasury_bps,
    });

    msg!(
        "kerno config initialized: fee={}bps (lp={} treasury={}) feed=0x{}",
        fee_bps,
        lp_bps,
        treasury_bps,
        hex(&pyth_feed_id[..4])
    );
    Ok(())
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}
