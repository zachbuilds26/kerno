//! Kerno events — every state change emits one, so the indexer and UI
//! can rebuild history without trusting client-submitted data.

use anchor_lang::prelude::*;

use crate::state::{MarketStatus, Outcome};

/// A new 15-minute window opened; Pyth OPEN price captured.
#[event]
pub struct WindowOpened {
    pub window_id: u64,
    pub window_start: i64,
    pub window_end: i64,
    pub open_price: i64,
    pub open_exp: i32,
    pub open_publish_time: i64,
    /// Who cranked it (permissionless).
    pub crank: Pubkey,
}

/// A fill: user bought `shares` of `side` for `amount_in` USDC base units
/// (fee already split: `fee_total` = `lp_fee` + `treasury_fee`).
#[event]
pub struct Bought {
    pub window_id: u64,
    pub user: Pubkey,
    /// 0 = UP, 1 = DOWN (mirrors the `side` arg).
    pub side: u8,
    /// USDC base units paid by the user and added to the pool reserve.
    pub amount_in: u64,
    /// Shares credited to the position.
    pub shares: u64,
    /// Total fee taken (bps applied), before the LP/treasury split.
    pub fee_total: u64,
    pub lp_fee: u64,
    pub treasury_fee: u64,
    /// true when the fill was paid from the $100 signup credit instead of the
    /// user's own collateral — the UI badges these as "free bet".
    pub funded_by_bonus: bool,
}

/// Window settled with an outcome; Pyth CLOSE price captured.
#[event]
pub struct Settled {
    pub window_id: u64,
    pub outcome: Outcome,
    pub close_price: i64,
    pub close_exp: i32,
    pub close_publish_time: i64,
    pub open_price: i64,
    pub open_exp: i32,
    pub crank: Pubkey,
}

/// A user claimed their payout (or push refund).
#[event]
pub struct Claimed {
    pub window_id: u64,
    pub user: Pubkey,
    pub outcome: Outcome,
    pub payout: u64,
    /// Push only: the slice of the stake that came from signup credit, sent
    /// back to the BonusVault. The wallet's credit record is not restored
    /// (docs/audit-notes.md R1).
    pub bonus_refund: u64,
    pub up_shares: u64,
    pub down_shares: u64,
}

/// An LP seeded an open window's pool.
#[event]
pub struct LiquidityAdded {
    pub window_id: u64,
    pub lp: Pubkey,
    pub amount: u64,
    pub pool_reserve: u64,
    pub lp_shares: u64,
}

/// An LP withdrew USDC from a pool (`remove_liquidity`).
#[event]
pub struct LiquidityRemoved {
    pub window_id: u64,
    pub lp: Pubkey,
    pub amount: u64,
    pub pool_reserve: u64,
}

/// A user sold shares back to the pool at the AMM's marginal price (`sell`).
#[event]
pub struct Sold {
    pub window_id: u64,
    pub user: Pubkey,
    pub side: u8,
    pub shares: u64,
    pub amount_out: u64,
}

/// Treasury sweep (admin, P1).
#[event]
pub struct FeesCollected {
    pub amount: u64,
    pub to: Pubkey,
    pub authority: Pubkey,
}

/// Treasury withdrawal (admin): fees leave the Treasury vault for a wallet.
#[event]
pub struct TreasuryWithdrawn {
    pub amount: u64,
    pub to: Pubkey,
    pub authority: Pubkey,
}

/// Config initialized (one-time).
#[event]
pub struct ConfigInitialized {
    pub authority: Pubkey,
    pub usdc_mint: Pubkey,
    pub pyth_feed_id: [u8; 32],
    pub fee_bps: u16,
    pub lp_bps: u16,
    pub treasury_bps: u16,
}

/// Late-window policy (S2) was set: trading cutoff + time-ramped fee.
#[event]
pub struct PolicySet {
    pub trade_cutoff_secs: u16,
    pub fee_ramp_bps: u16,
    pub fee_ramp_window_secs: u16,
    pub policy_bump: u8,
}

/// A wallet took the one-time signup bonus ($100 by default).
#[event]
pub struct BonusClaimed {
    pub user: Pubkey,
    pub amount: u64,
    pub claimed_at: i64,
    /// Running total of wallets that have claimed.
    pub total_claims: u64,
}

/// Convenience: current market status as u8 for logs.
pub fn status_u8(s: MarketStatus) -> u8 {
    match s {
        MarketStatus::Uninitialized => 0,
        MarketStatus::Open => 1,
        MarketStatus::Settled => 2,
    }
}
