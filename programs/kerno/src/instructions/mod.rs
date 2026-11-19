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
//! | 7 | `remove_liquidity`       | LP     | S2     |
//! | 8 | `sell`                   | user   | S2     |
//! | 9 | `collect_fees`           | admin  | S2     |

pub mod add_liquidity;
pub mod buy;
pub mod claim;
pub mod initialize_config;
pub mod open_window;
pub mod settle_window;
