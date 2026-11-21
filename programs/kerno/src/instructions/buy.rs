//! `buy` — open or increase a position in the current window.
//!
//! Flow (checks-effects-interactions):
//! 1. Guards: market Open, amount > 0, side valid
//! 2. Fee split (100 bps total → 50 pool / 50 treasury, held in the vault)
//! 3. FPMM quote → shares
//! 4. Effects on position / market / pool
//! 5. Transfer `amount_in` user → pool vault (single transfer; treasury's
//!    slice is swept at settlement so a Push can refund fees whole)
//!
//! The state side of steps 2–4 lives in `apply_fill`, shared with
//! `buy_with_bonus` (signup credit) so both funding sources are identical to
//! the AMM and cannot drift apart.

use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::amm::fpmm::Fpmm;
use crate::amm::{Amm, QuoteParams, Side};
use crate::errors::KernoError;
use crate::events::Bought;
use crate::state::{
    Config, Market, Pool, Position, BPS, MARKET_SEED, POOL_SEED, POOL_VAULT_SEED, POSITION_SEED,
};

#[derive(Accounts)]
pub struct Buy<'info> {
    /// Buyer — signs and pays; may have zero SOL when gas is sponsored
    /// (the sponsor is then the transaction's fee payer, not this signer).
    #[account(mut)]
    pub user: Signer<'info>,

    pub config: Account<'info, Config>,

    /// The current window's market — PDA re-derived from its own window_id
    /// so a forged market account can never satisfy the seeds constraint.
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

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = user
    )]
    pub user_usdc: Account<'info, TokenAccount>,

    /// Created on first buy, reused afterwards.
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), user.key().as_ref()],
        bump
    )]
    pub position: Account<'info, Position>,

    /// Must be THE configured collateral mint.
    #[account(constraint = usdc_mint.key() == config.usdc_mint @ KernoError::WrongMint)]
    pub usdc_mint: Account<'info, Mint>,

    pub associated_token_program: Program<'info, AssociatedToken>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

/// Outcome of the shared state transition (everything except the money leg).
pub(crate) struct FillResult {
    pub shares: u64,
    pub fee_total: u64,
    pub lp_fee: u64,
    pub treasury_fee: u64,
}

/// Shared fill engine for `buy` (user cash) and `buy_with_bonus` (credit).
///
/// Fee split, FPMM quote, position bookkeeping and pool accounting — no token
/// transfers. The caller then moves `amount_in` into the pool vault from its
/// own funding source, so a bonus-funded fill is economically identical to a
/// cash fill for the AMM, LPs and the treasury.
#[allow(clippy::too_many_arguments)]
pub(crate) fn apply_fill(
    config: &Config,
    market: &mut Market,
    pool: &mut Pool,
    position: &mut Position,
    market_key: Pubkey,
    user_key: Pubkey,
    position_bump: u8,
    side: Side,
    amount_in: u64,
    from_bonus: bool,
) -> Result<FillResult> {
    require!(amount_in > 0, KernoError::ZeroAmount);

    // ── Fee split (checked math; u128 intermediate) ────────────────────
    // Each slice floors independently, so the sum can land one unit below
    // floor(amount × fee_bps) (e.g. 9_999 in at 50/50). The slices are what
    // the pool actually accrues, so they define the fee actually taken.
    let lp_fee = mul_bps(amount_in, config.lp_bps)?;
    let treasury_fee = mul_bps(amount_in, config.treasury_bps)?;
    let fee_total = lp_fee
        .checked_add(treasury_fee)
        .ok_or(KernoError::Overflow)?;

    // ── AMM quote ──────────────────────────────────────────────────────
    let shares = Fpmm::quote(
        &QuoteParams {
            reserve: pool.reserve,
            up_shares: market.up_shares,
            down_shares: market.down_shares,
            amount_in,
        },
        side,
    )?;
    require!(shares > 0, KernoError::ZeroAmount);

    // ── Effects ────────────────────────────────────────────────────────
    if position.market == Pubkey::default() {
        // First touch: initialize (init_if_needed zero-fills the account).
        position.market = market_key;
        position.user = user_key;
        position.claimed = false;
        position.bump = position_bump;
    } else {
        // Reused position must belong to this user + market (seeds already
        // bind it, but fail loudly on any mismatch — cheap defense in depth).
        require!(
            position.market == market_key && position.user == user_key,
            KernoError::PoolMismatch
        );
        require!(!position.claimed, KernoError::AlreadyClaimed);
    }

    match side {
        Side::Up => {
            position.up_shares = position.up_shares.saturating_add(shares);
            market.up_shares = market.up_shares.saturating_add(shares);
            market.up_cost = market.up_cost.saturating_add(amount_in);
            if from_bonus {
                position.bonus_cost = position.bonus_cost.saturating_add(amount_in);
            } else {
                position.up_cost = position.up_cost.saturating_add(amount_in);
            }
        }
        Side::Down => {
            position.down_shares = position.down_shares.saturating_add(shares);
            market.down_shares = market.down_shares.saturating_add(shares);
            market.down_cost = market.down_cost.saturating_add(amount_in);
            if from_bonus {
                position.bonus_cost = position.bonus_cost.saturating_add(amount_in);
            } else {
                position.down_cost = position.down_cost.saturating_add(amount_in);
            }
        }
    }

    // Full amount enters the pool; the treasury slice stays pending here
    // until settlement (see settle_window for the sweep + solvency cap).
    pool.reserve = pool
        .reserve
        .checked_add(amount_in)
        .ok_or(KernoError::Overflow)?;
    pool.pending_treasury_fees = pool
        .pending_treasury_fees
        .checked_add(treasury_fee)
        .ok_or(KernoError::Overflow)?;
    pool.lp_fees_accrued = pool
        .lp_fees_accrued
        .checked_add(lp_fee)
        .ok_or(KernoError::Overflow)?;

    Ok(FillResult {
        shares,
        fee_total,
        lp_fee,
        treasury_fee,
    })
}

/// # Arguments
/// * `side`      — 0 = UP, 1 = DOWN
/// * `amount_in` — USDC base units to spend (fee included; full amount
///   lands in the pool, treasury slice swept at settlement)
pub fn buy(ctx: Context<Buy>, side: u8, amount_in: u64) -> Result<()> {
    let side = Side::from_u8(side)?;

    let now = Clock::get()?.unix_timestamp;
    require!(
        ctx.accounts.market.is_trading(now),
        KernoError::MarketNotOpen
    );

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
        false,
    )?;

    // ── Interaction: user → pool vault ─────────────────────────────────
    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.user_usdc.to_account_info(),
                to: ctx.accounts.pool_vault.to_account_info(),
                authority: ctx.accounts.user.to_account_info(),
            },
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
        funded_by_bonus: false,
    });

    msg!(
        "buy {}x{}: {} in -> {} shares (fee {})",
        market.window_id,
        side.to_u8(),
        amount_in,
        fill.shares,
        fill.fee_total
    );
    Ok(())
}

/// amount × bps / 10_000 with checked u128 math.
fn mul_bps(amount: u64, bps: u16) -> Result<u64> {
    let v = (amount as u128)
        .checked_mul(bps as u128)
        .ok_or(KernoError::Overflow)?
        .checked_div(BPS as u128)
        .ok_or(KernoError::DivisionByZero)?;
    u64::try_from(v).map_err(|_| error!(KernoError::Overflow))
}
