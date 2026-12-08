# Kerno keeper runbook

The keeper is a small loop that calls permissionless instructions. Anyone can
run it; the program never trusts the caller.

| entry point | purpose |
|---|---|
| `scripts/keeper.ts` | the loop: open + seed the current window, settle expired ones |
| `scripts/keeper.ts --once` | one pass, then exit (diagnostic) |
| `scripts/keeper-supervisor.ts` | restarts the keeper when it exits (`railway.toml` runs this) |

## Environment

| variable | used by | notes |
|---|---|---|
| `RPC_URL` | keeper, e2e, frontend routes | devnet endpoint; the public default is flaky |
| `KEEPER_KEYPAIR` | keeper | file path, default `~/.config/solana/id.json` |
| `KEEPER_SECRET_KEY` | keeper | JSON array; for hosted deploys; wins over `KEEPER_KEYPAIR` |
| `KEEPER_INTERVAL` | keeper | seconds between passes (default 10, clamped to ≥ 1) |
| `KEEPER_LOOKBACK` | keeper | past windows scanned for settlement (default 3; raise for backlog recovery) |
| `PYTH_API_KEY` | keeper, e2e | authenticated Hermes endpoint (optional) |

## Cadence

Windows are 15 minutes: `window_id = floor(unix_ts / 900)`, so windows start
at `:00 / :15 / :30 / :45` UTC.

| When (UTC) | Action | Instruction |
|---|---|---|
| `window_start` + one pass (10 s by default) | post a fresh Pyth BTC/USD update, then open | `open_window(window_id)` |
| every pass, for the last `KEEPER_LOOKBACK` windows (default 3 past + current) | if the market is open and `now >= window_end`, post a fresh Pyth update and settle | `settle_window(window_id)` |
| every pass, after open | top the window's pool up to 2,000 devnet USDC | `add_liquidity(amount)` |
| continuously | anyone with a position claims once `Settled` | `claim()` |

The settle lookback is 3 windows (45 minutes) by default. To recover a longer
backlog, run once with a wider lookback (96 windows = 24 h):

```bash
KEEPER_LOOKBACK=96 npx tsx scripts/keeper.ts --once
# PowerShell: $env:KEEPER_LOOKBACK=96; npx tsx scripts/keeper.ts --once
```

The program accepts a settle for any window after its end; there is no admin
override or UI crank button.

Both cranks are idempotent in the safe direction: a second `open_window` for
the same window fails with `AccountAlreadyInitialized`, a second settle with
`MarketAlreadySettled` (`6007`).

## Retry behavior

- Each pass retries `open_window` up to 3 times (5 s backoff) and
  `settle_window` up to 3 times (8 s backoff), then moves on. The next pass
  tries again, so settlement is retried every pass while the window is inside
  the configured lookback.
- A failed pass never kills the keeper: RPC errors, aborted fetches and
  program errors are logged and retried. The supervisor restarts the process
  only if it actually exits.
- Seeding failures are logged and retried on the next pass; they do not block
  opening or settling.

## The one liveness rule (audit F1)

`settle_window` requires the close update to satisfy **both**

- `publish_time + 30 >= now` (Pyth SDK freshness), and
- `publish_time >= market.window_end` (`ClosePriceTooEarly` otherwise).

So the keeper must post an update **published after the window ended**. If
BTC is quiet and Pyth has not published since `window_end − 5 s`, every settle
attempt reverts with `ClosePriceTooEarly` — that is intended (fail closed: no
market is ever settled on an in-window price). The keeper simply retries with
the next update; markets settle a few seconds late, never wrong.

Operationally: watch the keeper log for repeated `settle_window FAILED` on the
same window. Never force a settle with an in-window price; there is no admin
override by design.

## Failure codes worth alerting on

| Error | Code | Meaning |
|---|---|---|
| `WindowNotEnded` | 6006 | settle attempted before `window_end` |
| `MarketAlreadySettled` | 6007 | harmless, another crank won the race |
| `InvalidWindowId` | 6009 | open attempted outside the current window (clock skew?) |
| `PriceTooOld` | 6011 | Hermes update older than 30 s → refresh and retry |
| `WrongFeedId` | 6012 | posted an update for a different feed → bug in keeper |
| `ClosePriceTooEarly` | 6013 | see above, retry with a newer update |
| `TradingClosed` | 6028 | buy attempted inside the 45 s cutoff (not a keeper error) |
| `InvalidPrice` | 6031 | Pyth returned a non-positive price or absurd confidence → alert, keep retrying |

## Accounts per crank

`open_window`: `crank, config, priceUpdate, market, pool, poolVault, usdcMint,
tokenProgram, systemProgram`

`settle_window`: `crank, config, priceUpdate, market, pool, poolVault,
treasury, usdcMint, tokenProgram`

`add_liquidity`: `lp, config, market, pool, poolVault, lpUsdc, lpPosition,
usdcMint, associatedTokenProgram, tokenProgram, systemProgram`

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
