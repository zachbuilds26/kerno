# Pyth integration notes (S0/S1 research, updated 2026-11-21)

Source: https://docs.pyth.network/price-feeds/use-real-time-data/solana

## Confirmed values

| Item | Value |
|---|---|
| BTC/USD feed ID | `0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43` (matches Pyth docs example ✅) |
| Rust crate | `pyth-solana-receiver-sdk` — **version 1.2.x for Anchor 0.32** (2.0.x is for Anchor 1.0 — do NOT use) |
| TS packages | `@pythnetwork/hermes-client` (fetch) + `@pythnetwork/pyth-solana-receiver` (post + build tx) |
| Hermes (free) | `https://hermes.pyth.network` — **no longer free as of ~2026-11-21**: `/api/latest_vaas` and `/v2/updates/price/latest` now return `401` (the public endpoint moved to an API-key model; Pyth's "Pyth Pro" API keys are for the enterprise product). The Kerno e2e therefore accepts a pre-fetched VAA via `KERNO_TEST_VAA=<file>` (base64 VAA) and falls back from `PriceServiceConnection` to the raw endpoint. |
| Hermes (pro) | `https://pyth.dourolabs.app/hermes` + API key — not needed for hackathon |

## How to run the devnet e2e when the free endpoint is gated

```
# fetch a recent VAA (any source; see the probe table below) → save base64 to .env.vaa
KERNO_TEST_VAA=.env.vaa npx tsx scripts/e2e.ts
```

Probe suggestions (no key): none reliable — the free endpoint is closed. A
paid Pyth Pro API key works: pass it in code (`fetchBtcVaa` can be extended).
Alternative: reconstruct a VAA via the Pyth on-chain update accounts on
mainnet (too slow for the hackathon). The e2e escape hatch stays documented
here so the lifecycle can be validated by anyone with any VAA source.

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

**Transaction shape (keeper/frontend):** one tx = [Pyth `post_update` instruction (creates ephemeral PriceUpdateV2 account)] + [our instruction passing that account]. Use `PythSolanaReceiver.newTransactionBuilder({ closeUpdateAccounts: true })` to reclaim rent after.

## Rules to enforce (feeds into audit checklist)
- [ ] Always `get_price_no_older_than` (never `get_price_unchecked`) on open AND settle
- [ ] Feed ID must equal `config.pyth_feed_id` — never accept caller-supplied feed
- [ ] Store `publish_time` alongside price; settle only accepts close price with `publish_time >= window_end`
- [ ] Exponent handling: compare prices as `(price, exponent)` pairs scaled to a common expo with checked i128 math (audit item)
