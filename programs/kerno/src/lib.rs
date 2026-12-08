use anchor_lang::prelude::*;

pub mod amm;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m");

/// Kerno — 15-minute BTC up/down prediction market on Solana.
///
/// State machine: Uninitialized -> Open/Trading -> Settled(Up|Down|Push) -> Claimed
/// Window id: `unix_ts / 900` (15-minute windows aligned to the clock).
///
/// S1 core loop: initialize_config, open_window, buy, settle_window, claim,
/// add_liquidity (seed), claim_bonus ($100 signup). S2 adds sell,
/// remove_liquidity, collect_fees, sponsorship, and the late-window policy
/// (trade cutoff + time-ramped fee).
#[program]
pub mod kerno {
    use super::*;

    /// One-time platform setup: fee split, Pyth feed, USDC mint, PDAs,
    /// signup bonus. The S2 late-window policy lives in `set_policy`
    /// (admin) — see `docs/trading-window-policy.md`.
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
        instructions::initialize_config::initialize_config(
            ctx,
            fee_bps,
            lp_bps,
            treasury_bps,
            pyth_feed_id,
            pm_amm_program,
            gas_sponsor,
            bonus_amount,
        )
    }

    /// S2: admin — set or update the late-window policy (cutoff + fee ramp).
    pub fn set_policy(
        ctx: Context<SetPolicy>,
        trade_cutoff_secs: u16,
        fee_ramp_bps: u16,
        fee_ramp_window_secs: u16,
    ) -> Result<()> {
        instructions::set_policy::set_policy(
            ctx,
            trade_cutoff_secs,
            fee_ramp_bps,
            fee_ramp_window_secs,
        )
    }

    /// S2: user — sell shares back to the pool at the AMM marginal price.
    pub fn sell(ctx: Context<Sell>, side: u8, shares: u64) -> Result<()> {
        instructions::sell::sell(ctx, side, shares)
    }

    /// S2: LP — withdraw USDC from the pool (behind the payout obligation).
    pub fn remove_liquidity(ctx: Context<RemoveLiquidity>, amount: u64) -> Result<()> {
        instructions::remove_liquidity::remove_liquidity(ctx, amount)
    }

    /// S2: admin — flush the pending treasury slice to the Treasury vault.
    pub fn collect_fees(ctx: Context<CollectFees>) -> Result<()> {
        instructions::collect_fees::collect_fees(ctx)
    }

    /// Admin: move collected fees from the Treasury vault to the admin wallet.
    pub fn withdraw_treasury(ctx: Context<WithdrawTreasury>, amount: u64) -> Result<()> {
        instructions::withdraw_treasury::withdraw_treasury(ctx, amount)
    }

    /// Permissionless crank: open the current 15-min window + capture Pyth OPEN.
    pub fn open_window(ctx: Context<OpenWindow>, window_id: u64) -> Result<()> {
        instructions::open_window::open_window(ctx, window_id)
    }

    /// Buy UP (side=0) or DOWN (side=1) shares in the open window.
    pub fn buy(ctx: Context<Buy>, side: u8, amount_in: u64) -> Result<()> {
        instructions::buy::buy(ctx, side, amount_in)
    }

    /// Buy UP (side=0) or DOWN (side=1) shares with the $100 signup credit.
    pub fn buy_with_bonus(ctx: Context<BuyWithBonus>, side: u8, amount_in: u64) -> Result<()> {
        instructions::buy_with_bonus::buy_with_bonus(ctx, side, amount_in)
    }

    /// Permissionless crank: settle after window end + capture Pyth CLOSE.
    pub fn settle_window(ctx: Context<SettleWindow>, window_id: u64) -> Result<()> {
        instructions::settle_window::settle_window(ctx, window_id)
    }

    /// Winner payout ($1/share) or Push refund for one position.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        instructions::claim::claim(ctx)
    }

    /// Seed an open window's pool with USDC (1:1 LP shares in S1).
    pub fn add_liquidity(ctx: Context<AddLiquidity>, amount: u64) -> Result<()> {
        instructions::add_liquidity::add_liquidity(ctx, amount)
    }

    /// One-time $100 signup **credit** (bet-only; never withdrawable).
    pub fn claim_bonus(ctx: Context<ClaimBonus>) -> Result<()> {
        instructions::claim_bonus::claim_bonus(ctx)
    }
}
