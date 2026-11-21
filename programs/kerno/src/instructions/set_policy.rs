//! `set_policy` — admin-only: set or update the S2 late-window policy
//! (trading cutoff + time-ramped fee).
//!
//! The policy lives in its own PDA (`[b"policy", config]`) so `Config`
//! keeps the layout of accounts created by earlier program versions —
//! changing the policy needs no migration.

use anchor_lang::prelude::*;

use crate::errors::KernoError;
use crate::events::PolicySet;
use crate::state::{
    Config, Policy, CONFIG_SEED, MAX_FEE_BPS, POLICY_SEED, WINDOW_SECS,
};

#[derive(Accounts)]
pub struct SetPolicy<'info> {
    /// Admin — sole signer, must be the config authority.
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// Created by the first `set_policy` call, updated afterwards.
    #[account(
        init_if_needed,
        payer = authority,
        seeds = [POLICY_SEED, config.key().as_ref()],
        bump,
        space = 8 + Policy::INIT_SPACE
    )]
    pub policy: Account<'info, Policy>,

    pub system_program: Program<'info, System>,
}

/// # Arguments
/// * `trade_cutoff_secs` — no buys once `window_end - now <= this` (0 = never)
/// * `fee_ramp_bps` — extra fee (bps of the base fee) at the end of the
///   window; 0 = flat fee
/// * `fee_ramp_window_secs` — the fee ramps from the base to the full
///   `fee_ramp_bps` over the last this many seconds of the window
pub fn set_policy(
    ctx: Context<SetPolicy>,
    trade_cutoff_secs: u16,
    fee_ramp_bps: u16,
    fee_ramp_window_secs: u16,
) -> Result<()> {
    let config = &ctx.accounts.config;
    require!(
        ctx.accounts.authority.key() == config.authority,
        KernoError::NotAuthority
    );
    if trade_cutoff_secs >= WINDOW_SECS as u16 || fee_ramp_window_secs > WINDOW_SECS as u16 {
        return Err(KernoError::InvalidCutoff.into());
    }
    if (fee_ramp_bps == 0) != (fee_ramp_window_secs == 0) {
        return Err(KernoError::InvalidFeeSplit.into());
    }
    if fee_ramp_bps as u64 + config.fee_bps as u64 > MAX_FEE_BPS as u64 {
        return Err(KernoError::InvalidFeeSplit.into());
    }

    let policy = &mut ctx.accounts.policy;
    policy.trade_cutoff_secs = trade_cutoff_secs;
    policy.fee_ramp_bps = fee_ramp_bps;
    policy.fee_ramp_window_secs = fee_ramp_window_secs;
    // `init_if_needed` creates a new account zero-filled, so write the
    // canonical PDA bump (Bare `bump` in the accounts constraints derives
    // the same canonical address, so the seeds checks agree).
    let (_, canonical_bump) =
        Pubkey::find_program_address(&[POLICY_SEED, ctx.accounts.config.key().as_ref()], &crate::ID);
    policy.bump = canonical_bump;

    emit!(PolicySet {
        trade_cutoff_secs: policy.trade_cutoff_secs,
        fee_ramp_bps: policy.fee_ramp_bps,
        fee_ramp_window_secs: policy.fee_ramp_window_secs,
        policy_bump: policy.bump,
    });

    msg!(
        "kerno policy set: cutoff={}s ramp=+{}bps/{}s (base fee={}bps)",
        policy.trade_cutoff_secs,
        policy.fee_ramp_bps,
        policy.fee_ramp_window_secs,
        config.fee_bps
    );
    Ok(())
}
