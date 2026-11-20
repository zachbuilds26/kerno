# Kerno keeper runbook (S1)

The keeper is just a cron loop that calls two permissionless instructions.
Anyone can run it; the program never trusts the caller.

## Cadence

Windows are 15 minutes: `window_id = floor(unix_ts / 900)`, so windows start
at `:00 / :15 / :30 / :45` UTC.

| When (UTC) | Action | Instruction |
|---|---|---|
| `window_start + 0..5 s` | post a fresh Pyth BTC/USD update, then open | `open_window(window_id)` |
| `window_end + 0..5 s` | post a fresh Pyth update (published **at/after** `window_end`), then settle | `settle_window(window_id)` |
| continuously | anyone with a position claims once `Settled` | `claim()` |

Both cranks are idempotent in the safe direction: a second `open_window` for
the same window fails with `AccountAlreadyInitialized`, a second settle with
`MarketAlreadySettled` (`6007`).

## The one liveness rule (audit F1)

`settle_window` requires the close update to satisfy **both**

- `publish_time + 30 >= now` (Pyth SDK freshness), and
- `publish_time >= market.window_end` (`ClosePriceTooEarly` otherwise).

So the keeper must post an update **published after the window ended**. If
BTC is quiet and Pyth has not published since `window_end − 5 s`, every settle
attempt reverts with `ClosePriceTooEarly` — that is intended (fail closed: no
market is ever settled on an in-window price). The keeper simply retries with
the next update; markets settle a few seconds late, never wrong.

Operationally: retry `settle_window` every 5 s for up to ~2 minutes, requesting
a fresh Hermes update each time (`/v2/updates/price/latest`). If it still
fails, alert — do not attempt any manual intervention, there is no admin
override by design.

## Failure codes worth alerting on

| Error | Code | Meaning |
|---|---|---|
| `WindowNotEnded` | 6006 | settle attempted before `window_end` |
| `MarketAlreadySettled` | 6007 | harmless, another crank won the race |
| `InvalidWindowId` | 6009 | open attempted outside the current window |
| `PriceTooOld` | 6011 | Hermes update older than 30 s → refresh and retry |
| `WrongFeedId` | 6012 | posted an update for a different feed → bug in keeper |
| `ClosePriceTooEarly` | 6013 | see above, retry with a newer update |

## Accounts per crank

`open_window`: `crank, config, priceUpdate, market, pool, poolVault, usdcMint,
tokenProgram, systemProgram`

`settle_window`: `crank, config, priceUpdate, market, pool, poolVault,
treasury, usdcMint, tokenProgram`

The Pyth update account is created by the Pyth receiver program in the same
transaction (`post_update` → `open_window`/`settle_window` in one tx, or a
separate tx; the update only has to be < 30 s old).

## Invariants the keeper can rely on

- While open: `reserve >= max(up_cost + down_cost, up_shares, down_shares)`.
- After a decisive settle: `reserve >= max(up_cost + down_cost, winning_shares)`
  — the treasury sweep is capped to preserve this, so winner claims always
  clear.
- Push (`close == open`): nothing is swept, `pending_treasury_fees` is zeroed,
  and every position refunds `up_cost + down_cost` exactly — the platform fee
  is reversed with the trade.
