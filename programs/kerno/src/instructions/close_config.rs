//! `close_config` — admin-only: close the `Config` PDA.
//!
//! Devnet migration aid for the S2 layout change: the config account may
//! have been created by a program version whose `Config` predates the
//! late-window fields (`trade_cutoff_secs`, `fee_ramp_bps`,
//! `fee_ramp_window_secs`), so the current program cannot deserialize it and
//! `open_window` fails with `AccountDoesNotDeserialize`. Closing it lets
//! `initialize_config` recreate it with the new layout.
//!
//! Not needed on mainnet (the config is created fresh at launch, after the
//! program ships with the S2 layout).

use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::invoke,
    pubkey::Pubkey,
    system_program,
};

use crate::errors::KernoError;
use crate::state::CONFIG_SEED;

#[derive(Accounts)]
pub struct CloseConfig<'info> {
    /// Admin — must match the stored config authority.
    #[account(mut)]
    pub authority: Signer<'info>,

    /// CHECK: read raw (the stored layout may be pre-S2); verified manually —
    /// the account is the config PDA owned by this program, and its stored
    /// authority matches the signer — in the handler.
    #[account(mut)]
    pub config: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

/// Raw instruction data for `SystemInstruction::CloseAccount`
/// (bincode-serialized enum discriminant, u32 LE): `9`.
const CLOSE_ACCOUNT_DATA: &[u8] = &[9, 0, 0, 0];

pub fn close_config(ctx: Context<CloseConfig>) -> Result<()> {
    let key = Pubkey::find_program_address(&[CONFIG_SEED], &crate::ID).0;
    require!(ctx.accounts.config.key() == key, KernoError::NotAuthority);
    require!(
        *ctx.accounts.config.owner == crate::ID,
        KernoError::NotAuthority
    );
    // `Config::authority` is the first field in both the pre-S2 and S2
    // layouts — right after the 8-byte account discriminator.
    {
        let data = ctx.accounts.config.try_borrow_data()?;
        require!(data.len() >= 8 + 32, KernoError::NotAuthority);
        let stored: [u8; 32] =
            data[8..40].try_into().map_err(|_| KernoError::NotAuthority)?;
        require!(
            Pubkey::new_from_array(stored) == ctx.accounts.authority.key(),
            KernoError::NotAuthority
        );
    }

    let ix = Instruction::new_with_bytes(
        system_program::id(),
        CLOSE_ACCOUNT_DATA,
        vec![
            AccountMeta::new(key, false),
            AccountMeta::new(ctx.accounts.authority.key(), false),
            AccountMeta::new_readonly(ctx.accounts.authority.key(), true),
        ],
    );
    invoke(
        &ix,
        &[
            ctx.accounts.config.to_account_info(),
            ctx.accounts.authority.to_account_info(),
            ctx.accounts.authority.to_account_info(),
        ],
    )?;

    msg!("kerno config closed; re-initialize with initialize_config");
    Ok(())
}
