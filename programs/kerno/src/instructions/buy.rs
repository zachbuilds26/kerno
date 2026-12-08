//! `buy` — open or increase a position in the current window.
//!
//! Flow (checks-effects-interactions):
//! 1. Guards: market Open, fill accepted (before the settlement cutoff,
//!    `now < window_end - trade_cutoff_secs`), amount > 0, side valid
//! 2. Effective fee (flat + time-ramp) — see `Policy::effective_fee_bps`
//! 3. Fee split (lp_bps / treasury_bps of the base fee; treasury = total − LP)
//! 4. FPMM quote → shares
//! 5. Effects on position / market / pool
//! 6. Transfer `amount_in` user → pool vault (single transfer; treasury's
//!    slice is swept at settlement so a Push can refund fees whole)
//!
//! The state side of steps 3–5 lives in `apply_fill`, shared with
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
    CONFIG_SEED,
    Config, Market, Pool, Position, Policy, BPS, MARKET_SEED, MAX_FEE_BPS, POLICY_SEED, POOL_SEED,
    POOL_VAULT_SEED, POSITION_SEED,
};

#[derive(Accounts)]
pub struct Buy<'info> {
    /// Buyer — signs and pays; may have zero SOL when gas is sponsored
    /// (the sponsor is then the transaction's fee payer, not this signer).
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// Late-window policy (S2): trading cutoff + time-ramped fee.
    #[account(
        seeds = [POLICY_SEED, config.key().as_ref()],
        bump
    )]
    pub policy: Account<'info, Policy>,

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
    fee_bps: u16,
) -> Result<FillResult> {
    require!(amount_in > 0, KernoError::ZeroAmount);
    require!(fee_bps <= MAX_FEE_BPS, KernoError::InvalidFeeSplit);

    // ── Fee split (checked math; u128 intermediate) ────────────────────
    // `fee_bps` is the *effective* fee (flat or time-ramped). `lp_bps` is the
    // LP's fraction of the base fee, scaled up to the effective fee; the
    // treasury takes the remainder (`lp + treasury == fee_bps` at init), so
    // the split always sums to `fee_total` exactly. The fee is the trader's:
    // shares are priced on `amount_in - fee_total`, so the pool never loses
    // value for it.
    let (fee_total, net_in) = fee_and_net(amount_in, fee_bps)?;
    let (lp_fee, treasury_fee) = split_fee(fee_total, config.lp_bps, config.fee_bps)?;

    // ── AMM quote ──────────────────────────────────────────────────────
    let shares = Fpmm::quote(
        &QuoteParams {
            reserve: pool.reserve,
            up_shares: market.up_shares,
            down_shares: market.down_shares,
            amount_in: net_in,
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

    // Only the net amount enters the AMM reserve: the fee is carved out of
    // the trader's payment first. The treasury slice stays pending here
    // until settlement (see settle_window for the sweep + solvency cap).
    pool.reserve = pool
        .reserve
        .checked_add(net_in)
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
/// * `amount_in` — USDC base units to spend. The platform fee is deducted
///   first, so only the net amount buys shares; the treasury slice is swept
///   at settlement.
pub fn buy(ctx: Context<Buy>, side: u8, amount_in: u64) -> Result<()> {
    let side = Side::from_u8(side)?;

    let now = Clock::get()?.unix_timestamp;
    require!(
        ctx.accounts.market.is_trading(now),
        KernoError::MarketNotOpen
    );
    // Trading closes `trade_cutoff_secs` after `window_end`: nobody trades a
    // window that is about to be decided (see docs/trading-window-policy.md).
    require!(
        ctx.accounts.policy.accepting_trades(&ctx.accounts.market, now),
        KernoError::TradingClosed
    );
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
        false,
        fee_bps,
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

/// Splits a trader's payment into the platform fee and the amount that
/// actually buys shares. The fee rounds down, so the trader never pays more
/// than `fee_bps`.
fn fee_and_net(amount: u64, fee_bps: u16) -> Result<(u64, u64)> {
    let fee = mul_bps(amount, fee_bps)?;
    let net = amount.checked_sub(fee).ok_or(KernoError::Overflow)?;
    require!(net > 0, KernoError::ZeroAmount);
    Ok((fee, net))
}

/// `amount × bps / 10_000` with checked u128 math.
fn mul_bps(amount: u64, bps: u16) -> Result<u64> {
    let v = (amount as u128)
        .checked_mul(bps as u128)
        .ok_or(KernoError::Overflow)?
        .checked_div(BPS as u128)
        .ok_or(KernoError::DivisionByZero)?;
    u64::try_from(v).map_err(|_| error!(KernoError::Overflow))
}

/// Splits `fee_total` into its LP and treasury slices. `lp_bps` is the LP's
/// fraction of the *base* fee (`config.fee_bps`); the treasury gets the
/// remainder, so `lp + treasury == fee_total` holds exactly. Two independent
/// floor divisions can sum one unit short and would revert valid fills.
fn split_fee(fee_total: u64, lp_bps: u16, base_bps: u16) -> Result<(u64, u64)> {
    let lp_fee = mul_bps_scaled(fee_total, lp_bps, base_bps)?;
    let treasury_fee = fee_total
        .checked_sub(lp_fee)
        .ok_or(KernoError::InvalidFeeSplit)?;
    Ok((lp_fee, treasury_fee))
}

/// The LP slice of a fill: `amount × frac / base_bps`, i.e. `frac` is the
/// fraction of the *base* fee (`config.fee_bps`) that `apply_fill` pays.
/// `fee_total` is the effective fee; scaling from the base keeps the split
/// proportional when the fee is time-ramped.
fn mul_bps_scaled(amount: u64, frac: u16, base_bps: u16) -> Result<u64> {
    let v = (amount as u128)
        .checked_mul(frac as u128)
        .ok_or(KernoError::Overflow)?
        .checked_div(base_bps as u128)
        .ok_or(KernoError::DivisionByZero)?;
    u64::try_from(v).map_err(|_| error!(KernoError::Overflow))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fee_is_carved_out_of_the_traders_payment() {
        // 1% of 10 USDC is 0.10, leaving 9.90 to buy shares.
        assert_eq!(fee_and_net(10_000_000, 100).unwrap(), (100_000, 9_900_000));
        // Floor rounding keeps the fee on the trader's side of the split.
        assert_eq!(fee_and_net(9_999, 100).unwrap(), (99, 9_900));
        assert_eq!(fee_and_net(100, 0).unwrap(), (0, 100));
        // A payment smaller than the fee denominator still buys something,
        // and the fee can never exceed the payment (fee_bps <= 10%).
        assert_eq!(fee_and_net(150, 600).unwrap(), (9, 141));
        assert_eq!(fee_and_net(1, 1_000).unwrap(), (0, 1));
    }

    #[test]
    fn fee_split_sums_to_the_total() {
        // The old two-floor split reverted when the floors summed one short
        // (e.g. 9_999 in at 1% → fee_total 99 → 49 + 49 != 99).
        for fee_total in [0u64, 1, 2, 3, 99, 101, 1_000_001] {
            let (lp, treasury) = split_fee(fee_total, 50, 100).unwrap();
            assert_eq!(lp + treasury, fee_total);
            assert!(treasury >= lp, "remainder goes to the treasury");
        }
        assert_eq!(split_fee(99, 50, 100).unwrap(), (49, 50));
        // Edge slices: all to one side.
        assert_eq!(split_fee(99, 0, 100).unwrap(), (0, 99));
        assert_eq!(split_fee(99, 100, 100).unwrap(), (99, 0));
    }
}
