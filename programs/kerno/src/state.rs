//! Kerno account state.
//!
//! PDA layout (see BUILD_PLAN §4.1):
//! | Config      | `[b"config"]`                                  |
//! | Treasury    | `[b"treasury", config.key()]`   (token acct)    |
//! | SponsorVault| `[b"sponsor", config.key()]`    (token acct)    |
//! | Market      | `[b"market", window_id.to_le_bytes()]` (u64 LE)|
//! | Pool        | `[b"pool", market.key()]`                      |
//! | Position    | `[b"position", market.key(), user.key()]`      |

use anchor_lang::prelude::*;

/// Window length in seconds — 15 minutes, aligned to the clock.
/// `window_id = unix_ts / 900`, so windows start at :00/:15/:30/:45 UTC.
pub const WINDOW_SECS: i64 = 900;

/// Basis points denominator.
pub const BPS: u64 = 10_000;

/// Platform fee on every fill: 100 bps (1%).
pub const FEE_BPS: u64 = 100;
/// Of the fee: 50 bps stay in the pool for LPs.
pub const LP_BPS: u64 = 50;
/// Of the fee: 50 bps go to the Treasury.
pub const TREASURY_BPS: u64 = 50;

/// Max age of a Pyth update accepted at open/settlement (BTC trades 24/7,
/// so 30s is generous while still rejecting stale feeds). Shared by
/// `open_window` and `settle_window` — defined once to keep the glob
/// re-exports in `instructions/mod.rs` unambiguous.
pub const MAX_PRICE_AGE_SECONDS: u64 = 30;

/// Seed prefixes.
pub const CONFIG_SEED: &[u8] = b"config";
pub const TREASURY_SEED: &[u8] = b"treasury";
pub const SPONSOR_SEED: &[u8] = b"sponsor";
pub const MARKET_SEED: &[u8] = b"market";
pub const POOL_SEED: &[u8] = b"pool";
pub const POOL_VAULT_SEED: &[u8] = b"pool_vault";
pub const POSITION_SEED: &[u8] = b"position";
pub const LP_SEED: &[u8] = b"lp";
/// Signup-bonus vault token account: `[b"bonus_vault", config]`.
pub const BONUS_VAULT_SEED: &[u8] = b"bonus_vault";
/// One claim record per wallet: `[b"bonus", user]`.
pub const BONUS_SEED: &[u8] = b"bonus";

/// Default signup bonus: $100 (6 decimals).
pub const DEFAULT_BONUS_AMOUNT: u64 = 100_000_000;

/// One-time platform configuration. PDA: `[b"config"]`.
#[account]
#[derive(InitSpace)]
pub struct Config {
    /// Admin pubkey — sole signer for admin instructions.
    pub authority: Pubkey,
    /// Accepted collateral (devnet Circle USDC).
    pub usdc_mint: Pubkey,
    /// Pyth BTC/USD feed id (32 bytes) — the ONLY feed this program trusts.
    pub pyth_feed_id: [u8; 32],
    /// pm-AMM program (PREDICTSpark) — used by the P1 adapter; zeroed until wired.
    pub pm_amm_program: Pubkey,
    /// Total fee in bps taken from every fill (100 = 1%).
    pub fee_bps: u16,
    /// Slice of the fee (in bps of notional) that stays in the pool for LPs.
    pub lp_bps: u16,
    /// Slice of the fee (in bps of notional) sent to the Treasury.
    pub treasury_bps: u16,
    /// When false, the sponsor will not co-sign user transactions.
    pub gas_sponsor: bool,
    /// USDC a fresh wallet can claim once from the BonusVault ($100).
    pub bonus_amount: u64,
    /// Master switch for the signup bonus (admin can freeze it).
    pub bonus_enabled: bool,
    /// Wallets that have claimed — UI stats + a rough sybil cost signal.
    pub bonus_claimed: u64,
    /// PDA bumps — cached so every instruction derives with one `invoke` call.
    pub bump: u8,
    pub treasury_bump: u8,
    pub sponsor_bump: u8,
    pub bonus_vault_bump: u8,
    /// Number of windows opened through this config (stats for the UI).
    pub windows_opened: u64,
}

impl Config {
    /// Fee invariants enforced at init: `lp + treasury <= fee <= 10_000`.
    pub fn fees_valid(&self) -> bool {
        (self.lp_bps as u64) + (self.treasury_bps as u64) <= self.fee_bps as u64
            && self.fee_bps as u64 <= BPS
    }
}

/// Lifecycle of a single 15-minute market. One-way transitions only.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, InitSpace)]
pub enum MarketStatus {
    /// Placeholder — a freshly created market account is never in this state;
    /// it exists so the enum has a zero value before `open_window` runs.
    Uninitialized,
    /// Trading window: `window_start <= now < window_start + WINDOW_SECS`.
    Open,
    /// Settled with an outcome — final, immutable.
    Settled,
}

/// Settlement outcome.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq, InitSpace)]
pub enum Outcome {
    /// Still trading / awaiting settlement.
    Pending,
    /// close > open — UP shares pay $1.
    Up,
    /// close < open — DOWN shares pay $1.
    Down,
    /// close == open — full refund of every stake (fees reversed).
    Push,
}

/// One 15-minute BTC up/down market. PDA: `[b"market", window_id LE]`.
#[account]
#[derive(InitSpace)]
pub struct Market {
    /// `unix_ts / 900` at window start — globally predictable.
    pub window_id: u64,
    /// `window_id * 900` — the exact window open time (unix seconds).
    pub window_start: i64,
    /// `window_start + 900`.
    pub window_end: i64,
    pub status: MarketStatus,
    pub outcome: Outcome,

    // ── Oracle record (immutable once written; auditable/replayable) ──────
    /// Pyth BTC/USD price at window open (mantissa).
    pub open_price: i64,
    /// Pyth exponent for `open_price` (e.g. -8).
    pub open_exp: i32,
    /// Pyth publish time of the open update.
    pub open_publish_time: i64,
    /// Pyth BTC/USD price at window close (mantissa).
    pub close_price: i64,
    pub close_exp: i32,
    pub close_publish_time: i64,

    // ── Bookkeeping ───────────────────────────────────────────────────────
    /// Total UP shares minted (each costs USDC through the AMM).
    pub up_shares: u64,
    /// Total DOWN shares minted.
    pub down_shares: u64,
    /// Total USDC paid in for UP shares (used for push refunds / stats).
    pub up_cost: u64,
    /// Total USDC paid in for DOWN shares.
    pub down_cost: u64,

    /// PDA bump for this market account.
    pub bump: u8,
    /// PDA bump for `[b"pool", market]`.
    pub pool_bump: u8,
}

impl Market {
    /// Unix seconds at which trading opens for this window.
    pub fn window_start_of(window_id: u64) -> i64 {
        (window_id as i64).saturating_mul(WINDOW_SECS)
    }

    /// Is `now` inside the trading window?
    pub fn is_trading(&self, now: i64) -> bool {
        self.status == MarketStatus::Open && now >= self.window_start && now < self.window_end
    }

    /// Has the trading window elapsed (settlement eligible)?
    pub fn is_settleable(&self, now: i64) -> bool {
        self.status == MarketStatus::Open && now >= self.window_end
    }
}

/// AMM pool backing one market. PDA: `[b"pool", market.key()]`.
///
/// P0 uses the FPMM (fixed-product) adapter; all USDC lives in the pool's
/// token vault (`[b"pool_vault", market]`, authority = this PDA).
///
/// **Solvency invariant** (maintained by `amm/fpmm.rs`):
/// * while the market is open: `reserve >= max(up_cost + down_cost,
///   up_shares, down_shares)` — a Push refunds every stake, and either side's
///   `$1/share` is always coverable;
/// * after a decisive settle: `reserve >= max(up_cost + down_cost,
///   winning_shares)` — the losing side's shares are worthless from then on,
///   so only the refund floor and the winner's payout must stay covered.
///
/// The treasury fee slice is swept at settlement capped at
/// `reserve − max(up_cost + down_cost, winning_shares)` so the post-settle
/// invariant survives the sweep.
#[account]
#[derive(InitSpace)]
pub struct Pool {
    /// The market this pool belongs to.
    pub market: Pubkey,
    /// USDC held for payouts (matches the vault balance exactly).
    pub reserve: u64,
    /// LP share supply (1:1 with deposited USDC; P1 adds fee accounting).
    pub lp_shares: u64,
    /// Cumulative 50bps LP fee slice accrued (stays in `reserve`).
    pub lp_fees_accrued: u64,
    /// 50bps treasury slice of every fill, held here until settlement.
    /// Swept to the Treasury on a decisive outcome; absorbed by the pool
    /// on a Push so refunds are always whole.
    pub pending_treasury_fees: u64,
    /// Total USDC paid out to claimers so far — used by `remove_liquidity`
    /// (S2) to keep withdrawals behind the outstanding payout obligation.
    pub paid_out: u64,
    pub bump: u8,
}

/// A user's LP share balance in one pool. PDA: `[b"lp", pool, user]`.
///
/// Shares are bearer-style on the Pool account alone, so each depositor
/// gets their own PDA — `remove_liquidity` (S2) debits exactly this.
#[account]
#[derive(InitSpace)]
pub struct LpPosition {
    /// The pool these shares belong to.
    pub pool: Pubkey,
    /// The owner of the shares.
    pub user: Pubkey,
    /// LP shares held (1:1 with USDC deposited at S1; P1 adds fee accrual).
    pub shares: u64,
    pub bump: u8,
}

/// A user's stake in one market. PDA: `[b"position", market, user]`.
#[account]
#[derive(InitSpace)]
pub struct Position {
    /// The market this position belongs to (validates PDA linkage).
    pub market: Pubkey,
    /// The owner — the only account that can claim.
    pub user: Pubkey,
    pub up_shares: u64,
    pub down_shares: u64,
    /// USDC actually paid for those shares (push refunds this).
    pub up_cost: u64,
    pub down_cost: u64,
    /// Of the above, the slice that came from the signup credit. On a Push it
    /// goes back to the BonusVault (not to the user), so credit can never be
    /// laundered into withdrawable cash.
    pub bonus_cost: u64,
    /// Set BEFORE payout transfer (checks-effects-interactions) — claim is one-shot.
    pub claimed: bool,
    pub bump: u8,
}

impl Position {
    /// Payout in USDC base units if claimed after settlement.
    /// Winners: $1 per share of the winning side.
    /// Push: refund of both **cash** costs (fees reversed). Any signup-credit
    /// slice is refunded separately to the `BonusVault` by `claim`.
    /// Losers: 0.
    pub fn payout(&self, outcome: Outcome) -> u64 {
        match outcome {
            Outcome::Up => self.up_shares,
            Outcome::Down => self.down_shares,
            // 1 share == 1 USDC (6 decimals), so shares == payout base units.
            Outcome::Push => self.up_cost.saturating_add(self.down_cost),
            Outcome::Pending => 0,
        }
    }
}

/// A wallet's one-time signup credit. PDA: `[b"bonus", user]`.
///
/// The money never leaves the `BonusVault` until it is **spent on a market**:
/// `claim_bonus` only opens this account, and `buy_with_bonus` draws it down
/// straight into that market's pool vault. A wallet can therefore bet its
/// $100 but cannot withdraw it.
#[account]
#[derive(InitSpace)]
pub struct BonusCredit {
    pub user: Pubkey,
    /// Granted once at claim time (config.bonus_amount).
    pub granted: u64,
    /// Still spendable on markets.
    pub remaining: u64,
    /// When it was granted (unix seconds).
    pub claimed_at: i64,
    pub bump: u8,
}
