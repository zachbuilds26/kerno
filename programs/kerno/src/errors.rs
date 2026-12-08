//! Kerno error codes (Anchor numbers them from 6000 in the IDL).
//!
//! Grouped by area: config, time/state, oracle, positions/claims, signup
//! bonus, AMM math, sponsorship, late-window policy.

use anchor_lang::prelude::*;

#[error_code]
pub enum KernoError {
    // ── Config ─────────────────────────────────────────────────────────────
    #[msg("Config already initialized")]
    AlreadyInitialized,
    #[msg("Not the config authority")]
    NotAuthority,
    #[msg("Fee split invalid: lp_bps + treasury_bps must equal fee_bps (fee_bps <= 1000)")]
    InvalidFeeSplit,
    #[msg("Fee must be > 0")]
    ZeroFee,

    // ── Time / state machine ───────────────────────────────────────────────
    #[msg("Market is not open for trading")]
    MarketNotOpen,
    #[msg("Market is already open (or already settled)")]
    MarketAlreadyOpen,
    #[msg("Trading window has not ended yet")]
    WindowNotEnded,
    #[msg("Market already settled")]
    MarketAlreadySettled,
    #[msg("Market not yet settled")]
    MarketNotSettled,
    #[msg("window_id does not match the current clock window")]
    InvalidWindowId,
    #[msg("Market is outside its tradable window")]
    OutsideTradingWindow,

    // ── Oracle ─────────────────────────────────────────────────────────────
    #[msg("Pyth price update too old")]
    PriceTooOld,
    #[msg("Pyth update is for the wrong feed")]
    WrongFeedId,
    #[msg("Close price was published before window end")]
    ClosePriceTooEarly,
    #[msg("Open price already captured")]
    OpenPriceCaptured,

    // ── Positions / claims ─────────────────────────────────────────────────
    #[msg("Position already claimed")]
    AlreadyClaimed,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Insufficient pool liquidity for this fill")]
    InsufficientLiquidity,

    // ── Signup bonus ───────────────────────────────────────────────────────
    #[msg("Signup bonus is disabled or unconfigured")]
    BonusDisabled,
    #[msg("Signup credit account is missing or does not belong to this wallet")]
    BonusAccountMismatch,
    #[msg("Amount exceeds the remaining signup credit")]
    BonusCreditExceeded,

    // ── AMM / math ─────────────────────────────────────────────────────────
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("Division by zero")]
    DivisionByZero,

    // ── Gas sponsorship ────────────────────────────────────────────────────
    #[msg("Gas sponsorship is disabled")]
    SponsorDisabled,

    // ── Validation / token accounts ────────────────────────────────────────
    #[msg("Side must be 0 (UP) or 1 (DOWN)")]
    InvalidSide,
    #[msg("Token mint does not match the configured USDC mint")]
    WrongMint,
    #[msg("Pool does not belong to this market")]
    PoolMismatch,

    // ── Late-window protection (S2) ───────────────────────────────────────
    /// Buys are rejected once the window is within `trade_cutoff_secs` of its
    /// end — nobody may trade a window that is about to be decided.
    #[msg("Trading closed: the window is past its cutoff")]
    TradingClosed,
    /// Cutoff must be within the window (0 < trade_cutoff_secs < WINDOW_SECS).
    #[msg("Invalid cutoff: must be shorter than the 900s window")]
    InvalidCutoff,

    // ── Exposure caps (S3) ───────────────────────────────────────────────
    /// Reserved: a fill would push a side over an exposure cap (mainnet only).
    #[msg("Side exposure over the configured cap")]
    ExposureCapExceeded,

    // ── Oracle price sanity ────────────────────────────────────────────────
    #[msg("Pyth price is non-positive or has an unreasonable confidence interval")]
    InvalidPrice,
    #[msg("Open price was published before the window started")]
    OpenPriceTooEarly,
    #[msg("Close price was published too long after window end")]
    ClosePriceTooLate,
}
