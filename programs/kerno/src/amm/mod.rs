//! AMM adapter layer (BUILD_PLAN §4.4).
//!
//! ```text
//! amm/
//! ├── mod.rs      → trait Amm { quote(); swap(); add(); remove(); }
//! ├── fpmm.rs     → fixed-product binary AMM (P0, used now)
//! └── pm_amm.rs   → PREDICTSpark pm-AMM adapter (P1, unlocks $1K bounty)
//! ```
//!
//! The program talks to this trait only, so swapping FPMM for the
//! pm-AMM CPI adapter is a module change, not a state-machine change.

pub mod fpmm;

use anchor_lang::prelude::*;

/// Which side of the market a trade targets.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    Up,
    Down,
}

impl Side {
    /// Wire format used in events and instruction args (0 = UP, 1 = DOWN).
    pub fn to_u8(&self) -> u8 {
        match self {
            Side::Up => 0,
            Side::Down => 1,
        }
    }

    pub fn from_u8(v: u8) -> Result<Self> {
        match v {
            0 => Ok(Side::Up),
            1 => Ok(Side::Down),
            _ => err!(crate::errors::KernoError::InvalidSide),
        }
    }
}

/// Everything an AMM implementation needs to quote a fill.
#[derive(Debug, Clone, Copy)]
pub struct QuoteParams {
    /// Pool USDC reserve before the trade (base units).
    pub reserve: u64,
    /// Outstanding UP shares before the trade.
    pub up_shares: u64,
    /// Outstanding DOWN shares before the trade.
    pub down_shares: u64,
    /// Collateral the user is paying in (base units, pre-fee is handled
    /// by the caller — the AMM only ever sees what reaches the pool).
    pub amount_in: u64,
}

/// Binary-outcome AMM. P0: [`fpmm::Fpmm`]. P1: pm-AMM CPI adapter.
pub trait Amm {
    /// Shares out for `amount_in` on `side`, or an error if the fill
    /// would break the pool's solvency invariant.
    fn quote(params: &QuoteParams, side: Side) -> Result<u64>;
}
