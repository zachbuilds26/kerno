//! `open_window` — permissionless crank that starts a 15-minute market
//! and captures the Pyth **OPEN** price.
//!
//! Transaction shape (keeper):
//! `[pyth receiver: post_update] + [kerno: open_window] + [close update account]`

use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};
use pyth_solana_receiver_sdk::error::GetPriceError;
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

use crate::errors::KernoError;
use crate::events::WindowOpened;
use crate::state::{
    Config, Market, MarketStatus, Outcome, Pool, CONFIG_SEED, MAX_PRICE_AGE_SECONDS, MARKET_SEED,
    POOL_SEED, POOL_VAULT_SEED, WINDOW_SECS,
};

#[derive(Accounts)]
#[instruction(window_id: u64)]
pub struct OpenWindow<'info> {
    /// Anyone may crank — the keeper runs this on the clock, but so can you.
    #[account(mut)]
    pub crank: Signer<'info>,

    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// Pyth verified price update, posted earlier in this same transaction
    /// by the Pyth receiver program. Anchor checks its owner automatically.
    pub price_update: Account<'info, PriceUpdateV2>,

    /// One market per window: `[b"market", window_id LE]`.
    #[account(
        init,
        payer = crank,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, &window_id.to_le_bytes()],
        bump
    )]
    pub market: Account<'info, Market>,

    /// AMM pool state: `[b"pool", market]`.
    #[account(
        init,
        payer = crank,
        space = 8 + Pool::INIT_SPACE,
        seeds = [POOL_SEED, market.key().as_ref()],
        bump
    )]
    pub pool: Account<'info, Pool>,

    /// Pool USDC vault — created empty here, funded via `add_liquidity`.
    #[account(
        init,
        payer = crank,
        seeds = [POOL_VAULT_SEED, market.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = pool
    )]
    pub pool_vault: Account<'info, TokenAccount>,

    /// Must be THE configured collateral mint — otherwise the pool vault
    /// would be denominated in an attacker-chosen token and the window
    /// would be untradeable (LP funds trapped until S2 withdrawals).
    #[account(constraint = usdc_mint.key() == config.usdc_mint @ KernoError::WrongMint)]
    pub usdc_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn open_window(ctx: Context<OpenWindow>, window_id: u64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;

    // The window must be the CURRENT clock window: start <= now < start + 900.
    let window_start = Market::window_start_of(window_id);
    let window_end = window_start
        .checked_add(WINDOW_SECS)
        .ok_or(KernoError::Overflow)?;
    require!(
        now >= window_start && now < window_end,
        KernoError::InvalidWindowId
    );

    // Oracle: fresh update for OUR configured feed (never caller-supplied).
    let feed_id = &ctx.accounts.config.pyth_feed_id;
    let clock = Clock::get()?;
    let price = ctx
        .accounts
        .price_update
        .get_price_no_older_than(&clock, MAX_PRICE_AGE_SECONDS, feed_id)
        .map_err(|e| {
            msg!("pyth open price rejected: {}", e);
            match e {
                GetPriceError::MismatchedFeedId => error!(KernoError::WrongFeedId),
                _ => error!(KernoError::PriceTooOld),
            }
        })?;
    require!(price.price > 0, KernoError::InvalidPrice);
    require!(
        (price.conf as u128) <= (price.price as u128) * 100,
        KernoError::InvalidPrice
    );
    // Pin the open price to this round: an update older than the window start
    // belongs to a previous round and must not set this one's strike.
    require!(
        price.publish_time >= window_start,
        KernoError::OpenPriceTooEarly
    );

    // Effects — market record (immutable oracle fields from here on).
    let market = &mut ctx.accounts.market;
    market.window_id = window_id;
    market.window_start = window_start;
    market.window_end = window_end;
    market.status = MarketStatus::Open;
    market.outcome = Outcome::Pending;
    market.open_price = price.price;
    market.open_exp = price.exponent;
    market.open_publish_time = price.publish_time;
    market.bump = ctx.bumps.market;
    market.pool_bump = ctx.bumps.pool;

    let pool = &mut ctx.accounts.pool;
    pool.market = market.key();
    pool.reserve = 0;
    pool.lp_shares = 0;
    pool.lp_fees_accrued = 0;
    pool.pending_treasury_fees = 0;
    pool.paid_out = 0;
    pool.bump = ctx.bumps.pool;

    ctx.accounts.config.windows_opened = ctx.accounts.config.windows_opened.saturating_add(1);

    emit!(WindowOpened {
        window_id,
        window_start,
        window_end,
        open_price: market.open_price,
        open_exp: market.open_exp,
        open_publish_time: market.open_publish_time,
        crank: ctx.accounts.crank.key(),
    });

    msg!(
        "window {} opened: open={}e{} (publish {})",
        window_id,
        market.open_price,
        market.open_exp,
        market.open_publish_time
    );
    Ok(())
}
