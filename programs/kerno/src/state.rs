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

/// The platform admin. A fresh deployment can only be initialized by this
/// key, so nobody can front-run `initialize_config` and take the config.
pub const ADMIN: Pubkey = Pubkey::new_from_array([
    138, 16, 121, 73, 168, 246, 172, 207, 76, 88, 111, 9, 199, 94, 214, 62, 3, 157, 216, 8, 111,
    199, 20, 155, 12, 168, 190, 34, 126, 204, 38, 153,
]);

/// Platform fee on every fill: 100 bps (1%).
pub const FEE_BPS: u64 = 100;
/// Cap for the effective fee of any fill: 10% of notional.
pub const MAX_FEE_BPS: u16 = 1_000;
/// Of the fee: 50 bps stay in the pool for LPs.
pub const LP_BPS: u64 = 50;
/// Of the fee: 50 bps go to the Treasury.
pub const TREASURY_BPS: u64 = 50;

/// Max age of a Pyth update accepted at open/settlement (BTC trades 24/7,
/// so 30s is generous while still rejecting stale feeds). Shared by
/// `open_window` and `settle_window` — defined once to keep the glob
/// re-exports in `instructions/mod.rs` unambiguous.
pub const MAX_PRICE_AGE_SECONDS: u64 = 30;

/// Default seconds after `window_end` during which buys are rejected.
pub const DEFAULT_TRADE_CUTOFF_SECS: u16 = 45;
/// Default extra fee (bps) a fill pays at the end of the window. Disabled
/// (0) so every fill pays the flat base fee; can be raised via `set_policy`.
pub const DEFAULT_FEE_RAMP_BPS: u16 = 0;
/// Default ramp duration in seconds (the fee ramps from the base to the
/// full `fee_ramp_bps` over the last this many seconds of the window).
pub const DEFAULT_FEE_RAMP_WINDOW_SECS: u16 = 0;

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
/// Late-window policy: `[b"policy", config]`.
pub const POLICY_SEED: &[u8] = b"policy";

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
    /// Reserved program slot (stored, unused). Kept so the deployed `Config`
    /// layout is unchanged.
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
    /// Master switch for the signup bonus (checked by the bonus
    /// instructions; set at init).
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
    /// Fee invariants: `fee_bps > 0`, `fee_bps <= MAX_FEE_BPS` and the split
    /// must account for the whole fee (`lp + treasury == fee`).
    pub fn fees_valid(&self) -> bool {
        self.fee_bps > 0
            && self.fee_bps <= MAX_FEE_BPS
            && (self.lp_bps as u64) + (self.treasury_bps as u64) == self.fee_bps as u64
    }

    /// Is the signup bonus usable?
    pub fn bonus_valid(&self) -> bool {
        self.bonus_enabled && self.bonus_amount > 0
    }
}

/// Late-window policy (S2) — stored in its own PDA so `Config` keeps the
/// layout of accounts created by earlier program versions (no migration).
/// PDA: `[b"policy", config]`.
#[account]
#[derive(InitSpace)]
pub struct Policy {
    /// No buys once `window_end - now <= trade_cutoff_secs` — the pool stops
    /// selling "already-decided" tickets near expiry (`TradingClosed`).
    pub trade_cutoff_secs: u16,
    /// Extra fee (bps of notional) a fill pays at the end of the window:
    /// the time-ramp that makes late flow pay for LPs' risk. 0 = flat fee.
    pub fee_ramp_bps: u16,
    /// Ramp duration: the fee ramps from the base up to the full
    /// `fee_ramp_bps` over the last this many seconds of the window.
    /// Must be ≤ `WINDOW_SECS`.
    pub fee_ramp_window_secs: u16,
    pub bump: u8,
}

impl Policy {
    /// Policy invariants enforced by `set_policy`: cutoff within the window;
    /// ramp is enabled only as a pair (ramp > 0 AND span > 0) with span ≤
    /// `WINDOW_SECS`; base + ramp ≤ `MAX_FEE_BPS` (`base` = `config.fee_bps`).
    pub fn valid(&self, config: &Config) -> bool {
        if self.trade_cutoff_secs >= WINDOW_SECS as u16 {
            return false;
        }
        if self.fee_ramp_bps == 0 {
            // Flat fee: the span must be off too.
            return self.fee_ramp_window_secs == 0;
        }
        self.fee_ramp_window_secs > 0
            && self.fee_ramp_window_secs <= WINDOW_SECS as u16
            && self.fee_ramp_bps as u64 + config.fee_bps as u64 <= MAX_FEE_BPS as u64
    }

    /// Is trading still allowed at `now`? Separate from `Market::is_trading`
    /// so the cutoff applies to *fills* only — settling, which is the
    /// arbitrage-relevant moment, stays open until the window ends.
    pub fn accepting_trades(&self, market: &Market, now: i64) -> bool {
        market.is_trading(now)
            && market.window_end.saturating_sub(now) > self.trade_cutoff_secs as i64
    }

    /// The fee charged by a fill that starts `seconds_left` seconds before
    /// `window_end`: flat base plus the time-ramp slice (see the field docs
    /// and `docs/trading-window-policy.md`). The ramp starts
    /// `fee_ramp_window_secs` before the window ends; the fee reaches
    /// `base + fee_ramp_bps` exactly at expiry.
    pub fn effective_fee_bps(&self, base_fee_bps: u16, seconds_left: u64) -> Result<u16> {
        let base = base_fee_bps as u128;
        if self.fee_ramp_bps == 0 || self.fee_ramp_window_secs == 0 {
            return Ok(base_fee_bps);
        }
        let span = self.fee_ramp_window_secs as u128;
        if span > WINDOW_SECS as u128 {
            // `valid()` rejects this; defensive clamp for a hand-edited account.
            return Ok(base_fee_bps);
        }
        let ramp_start = (WINDOW_SECS as u128).saturating_sub(span);
        let ttes = seconds_left.min(WINDOW_SECS as u64) as u128;
        let elapsed = WINDOW_SECS as u128 - ttes; // seconds since window opened
        let used = elapsed.saturating_sub(ramp_start).min(span);
        let extra = (self.fee_ramp_bps as u128 * used) / span;
        Ok((base + extra).min(MAX_FEE_BPS as u128) as u16)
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
    /// USDC cost basis of the outstanding UP shares (Push-refund floor and
    /// stats; reduced pro-rata when shares are sold).
    pub up_cost: u64,
    /// USDC cost basis of the outstanding DOWN shares.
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
    /// Total USDC paid out by claims (payouts + Push bonus refunds) — used by
    /// `remove_liquidity` to keep withdrawals behind the outstanding
    /// payout obligation.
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
    /// Stake funded by the signup credit, tracked separately from
    /// `up_cost`/`down_cost`. On a Push it goes back to the BonusVault (not
    /// to the user), so credit can never be laundered into withdrawable cash.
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

#[cfg(test)]
mod tests {
    use super::*;

    fn test_config() -> Config {
        Config {
            authority: Pubkey::default(),
            usdc_mint: Pubkey::default(),
            pyth_feed_id: [0u8; 32],
            pm_amm_program: Pubkey::default(),
            fee_bps: 100,
            lp_bps: 50,
            treasury_bps: 50,
            gas_sponsor: true,
            bonus_amount: 100_000_000,
            bonus_enabled: true,
            bonus_claimed: 0,
            bump: 0,
            treasury_bump: 0,
            sponsor_bump: 0,
            bonus_vault_bump: 0,
            windows_opened: 0,
        }
    }

    fn test_policy(cutoff: u16, ramp: u16, span: u16) -> Policy {
        Policy {
            trade_cutoff_secs: cutoff,
            fee_ramp_bps: ramp,
            fee_ramp_window_secs: span,
            bump: 0,
        }
    }

    fn test_market() -> Market {
        Market {
            window_id: 1,
            window_start: 1000,
            window_end: 1900,
            status: MarketStatus::Open,
            outcome: Outcome::Pending,
            open_price: 0,
            open_exp: 0,
            open_publish_time: 0,
            close_price: 0,
            close_exp: 0,
            close_publish_time: 0,
            up_shares: 0,
            down_shares: 0,
            up_cost: 0,
            down_cost: 0,
            bump: 0,
            pool_bump: 0,
        }
    }

    #[test]
    fn effective_fee_is_flat_when_ramp_disabled() {
        let p = test_policy(45, 0, 180);
        for ttes in [0, 450, 900] {
            assert_eq!(p.effective_fee_bps(100, 900 - ttes).unwrap(), 100);
        }
    }

    #[test]
    fn fee_ramp_is_zero_until_the_ramp_window_starts() {
        let p = test_policy(45, 500, 180);
        assert_eq!(p.effective_fee_bps(100, 900).unwrap(), 100); // just opened
        assert_eq!(p.effective_fee_bps(100, 601).unwrap(), 100); // mid-window
        assert_eq!(p.effective_fee_bps(100, 181).unwrap(), 100); // ramp not started
    }

    #[test]
    fn fee_ramp_is_linear_in_the_final_window() {
        let p = test_policy(45, 500, 180);
        // elapsed = 900 - ttes; ramp_start = 900 - 180 = 720.
        assert_eq!(p.effective_fee_bps(100, 180).unwrap(), 100); // elapsed=720
        assert_eq!(p.effective_fee_bps(100, 179).unwrap(), 102); // elapsed=721: 500*1/180 = 2
        assert_eq!(p.effective_fee_bps(100, 1).unwrap(), 597); // elapsed=899: 500*179/180
        assert_eq!(p.effective_fee_bps(100, 0).unwrap(), 600); // elapsed=900
    }

    #[test]
    fn fee_ramp_is_monotonic_as_the_window_expires() {
        let p = test_policy(45, 500, 180);
        let mut prev = 0u16;
        for ttes in 0..=900u64 {
            let f = p.effective_fee_bps(100, 900 - ttes).unwrap();
            assert!(f >= prev);
            prev = f;
        }
        assert_eq!(prev, 600);
    }

    #[test]
    fn fee_ramp_is_capped_at_max() {
        let p = test_policy(45, 500, 180);
        let mut config = test_config();
        config.fee_bps = 600; // base + ramp = 1100 > MAX
        assert_eq!(p.effective_fee_bps(config.fee_bps, 0).unwrap(), MAX_FEE_BPS);
    }

    #[test]
    fn policy_validity_checks() {
        let config = test_config();
        assert!(test_policy(45, 500, 180).valid(&config));
        assert!(test_policy(0, 0, 0).valid(&config));
        assert!(!test_policy(900, 0, 0).valid(&config)); // cutoff ≥ window
        assert!(!test_policy(45, 500, 901).valid(&config)); // span > window
        assert!(!test_policy(45, 500, 0).valid(&config)); // ramp off but span on
        assert!(!test_policy(45, 0, 180).valid(&config)); // ramp on but span 0
        assert!(!test_policy(45, 950, 180).valid(&config)); // base + ramp > MAX
    }

    #[test]
    fn accepting_trades_blocks_after_the_cutoff() {
        let p = test_policy(45, 500, 180);
        let m = test_market();
        assert!(p.accepting_trades(&m, 1000));
        assert!(p.accepting_trades(&m, 1854)); // window_end - now = 46 > 45
        assert!(!p.accepting_trades(&m, 1855)); // window_end - now = 45
        assert!(!p.accepting_trades(&m, 1900)); // window closed
    }

    #[test]
    fn zero_cutoff_never_blocks_while_trading() {
        let p = test_policy(0, 500, 180);
        let m = test_market();
        assert!(p.accepting_trades(&m, 1001));
        assert!(p.accepting_trades(&m, 1899));
        assert!(!p.accepting_trades(&m, 1900));
    }
}
