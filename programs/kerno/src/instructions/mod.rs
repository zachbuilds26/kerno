//! Kerno instruction handlers — one file per instruction (BUILD_PLAN §5).
//!
//! | # | Instruction              | Who    | Sprint |
//! |---|--------------------------|--------|--------|
//! | 1 | `initialize_config`      | admin  | S1     |
//! | 2 | `open_window`            | anyone | S1     |
//! | 3 | `buy`                    | user   | S1     |
//! | 4 | `settle_window`          | anyone | S1     |
//! | 5 | `claim`                  | user   | S1     |
//! | 6 | `add_liquidity`          | LP     | S1 (seed) |
//! | 7 | `claim_bonus`            | user   | S1 (signup) |
//! | 8 | `buy_with_bonus`         | user   | S1 (signup) |
//! | 9 | `remove_liquidity`       | LP     | S2     |
//! | 10| `sell`                   | user   | S2     |
//! | 11| `collect_fees`           | admin  | S2     |
//! | 12| `close_config`           | admin  | S2+    | devnet migration (pre-S2 config layout) |

pub mod add_liquidity;
pub mod buy;
pub mod buy_with_bonus;
pub mod claim;
pub mod claim_bonus;
pub mod close_config;
pub mod initialize_config;
pub mod open_window;
pub mod settle_window;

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
pub use close_config::*;
pub use initialize_config::*;
pub use open_window::*;
pub use settle_window::*;
