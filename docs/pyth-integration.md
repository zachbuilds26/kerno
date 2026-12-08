# Pyth integration notes

Research from S0, verified against the shipped keeper and e2e.

Source: https://docs.pyth.network/price-feeds/use-real-time-data/solana

## Confirmed values

| Item | Value |
|---|---|
| BTC/USD feed ID | `0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43` (matches Pyth docs example ✅) |
| Rust crate | `pyth-solana-receiver-sdk` — **version 1.2.x for Anchor 0.32** (2.0.x is for Anchor 1.0 — do NOT use) |
| TS packages | `@pythnetwork/price-service-client` (fetch VAAs) + `@pythnetwork/pyth-solana-receiver` (post + build tx) |
| Hermes (free) | `https://hermes.pyth.network` — **no longer free**: `/api/latest_vaas` (requires `ids[]`) and `/v2/updates/price/latest` now return **401** — the free public endpoint was retired by Pyth on/around 2026-11-21. Both are now part of the authenticated Hermes API. |
| Hermes (authenticated) | `https://hermes.pyth.network` / `https://pyth.dourolabs.app/hermes` + **API key** (`Authorization: Bearer`). Keys are available via a **free trial**: sign up at [Pyth Terminal](https://app.pyth.com/signup) — "Sign up at Pyth Terminal: a free trial is included". |

## How to run the devnet e2e when the free endpoint is gated

```
# (1) Get a Pyth API key from the free trial — sign up at https://app.pyth.com/signup,
#     then click the 🔑 "View your API key" button.
# (2) Put it in .env and run the lifecycle:
PYTH_API_KEY=<key> npx tsx --env-file=.env scripts/e2e.ts

# (3) Escape hatch if you have a VAA from any source instead:
KERNO_TEST_VAA=/path/to/vaa.b64 npx tsx --env-file=.env scripts/e2e.ts
```

`PYTH_API_KEY` is passed to the Hermes-compatible endpoints (`hermes.pyth.network`
and `pyth.dourolabs.app/hermes`); `KERNO_TEST_VAA` bypasses the fetch entirely.

## On-chain pattern (used by open_window / settle_window)

```rust
use pyth_solana_receiver_sdk::price_update::{get_feed_id_from_hex, PriceUpdateV2};

#[derive(Accounts)]
pub struct OpenWindow<'info> {
    // Anchor auto-verifies this account is owned by the Pyth receiver program
    pub price_update: Account<'info, PriceUpdateV2>,
    // ... our PDAs
}

pub fn open_window(ctx: Context<OpenWindow>, window_id: u64) -> Result<()> {
    let feed_id = get_feed_id_from_hex("0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43")?;
    // fails if update is older than max age OR for a different feed
    let price = ctx.accounts.price_update.get_price_no_older_than(&Clock::get()?, 30, &feed_id)?;
    // price.price: i64, price.exponent: i32, price.publish_time: i64
    // store price + exponent + publish_time in Market
}
```

**Transaction shape (keeper/e2e):** one tx = [Pyth `post_update` instruction (creates ephemeral PriceUpdateV2 account)] + [our instruction passing that account]. Use `PythSolanaReceiver.newTransactionBuilder({ closeUpdateAccounts: true })` to reclaim rent after.

## Rules enforced by the program
- [x] Always `get_price_no_older_than` (never `get_price_unchecked`) on open AND settle
- [x] Feed ID must equal `config.pyth_feed_id` — never accept caller-supplied feed
- [x] Store `publish_time` alongside price; settle only accepts close price with `publish_time >= window_end`
- [x] Exponent handling: compare prices as `(price, exponent)` pairs scaled to a common expo with checked i128 math

The `settle_window` unit tests cover the exponent cases; the audit checklist in
`docs/audit-notes.md` tracks the review evidence.
