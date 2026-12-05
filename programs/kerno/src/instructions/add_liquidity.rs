//! `add_liquidity` — seed an open window's pool (permissionless).
//!
//! S1 ships the deposit side only: the keeper/dev seeds each devnet window
//! so the FPMM has a real reserve to price against (a zero-seed pool quotes
//! $1/share — safe but useless). `remove_liquidity` lands in S2 with the
//! payout-obligation guard (`Pool.paid_out` is tracked from day one for it).

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::errors::KernoError;
use crate::events::LiquidityAdded;
use crate::state::{
    CONFIG_SEED,
    Config, LpPosition, Market, Pool, LP_SEED, MARKET_SEED, POOL_SEED,
    POOL_VAULT_SEED,
};

#[derive(Accounts)]
pub struct AddLiquidity<'info> {
    #[account(mut)]
    pub lp: Signer<'info>,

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
        associated_token::mint = usdc_mint,
        associated_token::authority = lp
    )]
    pub lp_usdc: Account<'info, TokenAccount>,

    /// LP's share balance in THIS pool: `[b"lp", pool, lp]`.
    #[account(
        init_if_needed,
        payer = lp,
        space = 8 + LpPosition::INIT_SPACE,
        seeds = [LP_SEED, pool.key().as_ref(), lp.key().as_ref()],
        bump
    )]
    pub lp_position: Account<'info, LpPosition>,

    #[account(constraint = usdc_mint.key() == config.usdc_mint @ KernoError::WrongMint)]
    pub usdc_mint: Account<'info, Mint>,

    pub associated_token_program: Program<'info, AssociatedToken>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// # Arguments
/// * `amount` — USDC base units to deposit (1:1 LP shares in S1)
pub fn add_liquidity(ctx: Context<AddLiquidity>, amount: u64) -> Result<()> {
    require!(amount > 0, KernoError::ZeroAmount);
    // Liquidity only makes sense while the window is actually trading —
    // `status == Open` stays true after `window_end` until a crank settles.
    let now = Clock::get()?.unix_timestamp;
    require!(
        ctx.accounts.market.is_trading(now),
        KernoError::MarketNotOpen
    );

    let pool = &mut ctx.accounts.pool;
    pool.reserve = pool
        .reserve
        .checked_add(amount)
        .ok_or(KernoError::Overflow)?;
    pool.lp_shares = pool
        .lp_shares
        .checked_add(amount)
        .ok_or(KernoError::Overflow)?;

    let lp_position = &mut ctx.accounts.lp_position;
    if lp_position.pool == Pubkey::default() {
        lp_position.pool = pool.key();
        lp_position.user = ctx.accounts.lp.key();
        lp_position.shares = 0;
        lp_position.bump = ctx.bumps.lp_position;
    } else {
        require!(
            lp_position.pool == pool.key() && lp_position.user == ctx.accounts.lp.key(),
            KernoError::NothingToClaim
        );
    }
    lp_position.shares = lp_position
        .shares
        .checked_add(amount)
        .ok_or(KernoError::Overflow)?;

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.lp_usdc.to_account_info(),
                to: ctx.accounts.pool_vault.to_account_info(),
                authority: ctx.accounts.lp.to_account_info(),
            },
        ),
        amount,
    )?;

    emit!(LiquidityAdded {
        window_id: ctx.accounts.market.window_id,
        lp: ctx.accounts.lp.key(),
        amount,
        pool_reserve: pool.reserve,
        lp_shares: pool.lp_shares,
    });

    msg!(
        "liquidity +{} into window {} (reserve={})",
        amount,
        ctx.accounts.market.window_id,
        pool.reserve
    );
    Ok(())
}
