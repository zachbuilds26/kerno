//! Kerno instruction handlers — one file per instruction (BUILD_PLAN §5).
//!
//! | # | Instruction              | Who    | Sprint |
//! |---|--------------------------|--------|--------|
//! | 1 | `initialize_config`      | admin  | P0/P2 |
//! | 2 | `open_window`            | anyone | P0     |
//! | 3 | `buy`                    | user   | P0     |
//! | 4 | `settle_window`          | anyone | P0     |
//! | 5 | `claim`                  | user   | P0     |
//! | 6 | `add_liquidity`          | LP     | P1 (seed) |
//! | 7 | `sell`                   | user   | P2     |
//! | 8 | `remove_liquidity`       | LP     | P2     |
//! | 9 | `collect_fees`           | admin  | P2     |
//! | 10| `set_policy`             | admin  | S2 — late-window cutoff + fee ramp |
//! | 11| `claim_bonus`            | user   | P0 — one-time **$100 signup credit** (`BonusCredit` PDA, no tokens move) |
//! | 12| `buy_with_bonus`         | user   | P0 — spend credit `BonusVault → pool_vault`; same `apply_fill` as `buy` |

pub mod add_liquidity;
pub mod buy;
pub mod buy_with_bonus;
pub mod claim;
pub mod claim_bonus;
pub mod collect_fees;
pub mod initialize_config;
pub mod open_window;
pub mod remove_liquidity;
pub mod sell;
pub mod set_policy;
pub mod settle_window;
pub mod withdraw_treasury;

// Anchor's `#[program]` codegen emits `pub use crate::__client_accounts_*::*`
// at the **crate root**, but `#[derive(Accounts)]` places those modules inside
// each instruction submodule (e.g. `instructions::open_window`). Glob
// re-exports hoist both the Accounts structs and the generated client-account
// modules to the root so that generated code resolves (E0432 otherwise).
// Handler wrappers call `kerno::<name>(...)` qualified, so the bare-name
// function globs below cannot collide with them.
pub use add_liquidity::*;
pub use buy::*;
pub use buy_with_bonus::*;
pub use claim::*;
pub use claim_bonus::*;
pub use collect_fees::*;
pub use initialize_config::*;
pub use open_window::*;
pub use remove_liquidity::*;
pub use sell::*;
pub use set_policy::*;
pub use settle_window::*;
pub use withdraw_treasury::*;
