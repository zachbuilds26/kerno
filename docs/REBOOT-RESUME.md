# Post-reboot resume checklist (SAC fix applied 2026-11-19 20:57)

## Audit pass (2026-11-29)

- **On-chain (CRITICAL):** nine instructions accepted an arbitrary `Config`
  account. Only `claim_bonus`, `initialize_config` and `set_policy` validated
  the PDA. A fake config could redirect the treasury sweep (`settle_window`,
  `collect_fees`) or the Push bonus refund (`claim`). Added
  `#[account(seeds = [CONFIG_SEED], bump = config.bump)]` to `buy`,
  `buy_with_bonus`, `sell`, `claim`, `add_liquidity`, `remove_liquidity`,
  `collect_fees`, `open_window` and `settle_window`. Built in CI and
  **deployed to devnet** (see "Gas sponsorship wired" below).
- **Frontend (CRITICAL):** all browser writes passed an injected wallet object
  to `sendAndConfirmTransaction`, which only accepts Keypairs — no real
  Phantom buy could ever succeed. Replaced with a signing path that supports
  both Keypairs (scripts) and injected wallets, with server-side co-signing.
- **Gas sponsorship wired:** new `/api/sponsor` returns the sponsor pubkey and
  co-signs a transaction whose fee payer is the sponsor and whose instructions
  are restricted to our program / compute budget / USDC ATA creation. Rate
  limited per IP. The client now compiles the tx with the sponsor as fee payer,
  creates a missing USDC ATA in the same tx, and the wallet signs last.
  Sponsor `D7iphAYd…` was funded with **0.5 SOL** from the admin devnet wallet.
  Program upgraded on 2026-11-29 under the same program id. The first upgrade
  (`579,424` bytes) shipped the S3 `Config` layout and broke every instruction
  with `AccountDidNotDeserialize` (3003) — no rounds could open. Rolled back to
  the known-good S2 binary from `dl2/` (`571,680` bytes), reverted the S3-only
  `exposure_cap_per_side` field/checks in source (`cf52f6c`), rebuilt in CI,
  and deployed the corrected `579,184`-byte binary
  (signature `2rLC8zVN…`). Keeper then settled window `1995519`, opened
  `1995520` and reseeded its 4M USDC pool; `scripts/frontend-smoke.ts` PASSED.
  Configure with `SPONSOR_SECRET_KEY` or
  `SPONSOR_KEYPAIR_PATH` (see `frontend/.env.example`).
  **Verified live on devnet:** the server co-signed,
  created a fresh wallet's USDC ATA with zero user SOL, and rejected a
  non-program transfer with HTTP 403. Confirmation polls
  `getSignatureStatuses` over HTTP because the proxy has no WebSocket and
  devnet's `lastValidBlockHeight` lags its slot.
- **Security:** `/api/rpc` now has a body cap, 12s timeout, no-store headers
  and no upstream error leakage. `NEXT_PUBLIC_PYTH_KEY` fallback removed from
  `lib/crank.ts` (a `NEXT_PUBLIC_*` var would ship the key to the browser).
- **Wallet:** connection errors now surface instead of being swallowed as
  "no wallet installed"; accountChanged/disconnect listeners are cleaned up.
- **UX:** `/liquidity` and `/history` no longer ask users to paste a private
  key — both use `useWallet()`; `UserKeypairField` is now unused by pages.
  Round dock no longer flashes "reading the round…" on every 15s refresh.
  Price direction is now state (not a ref mutated during render), a zero
  oracle price no longer paints the live price green, and insufficient
  balance is validated before sending.

## Current state (2026-11-23)

- **Frontend rebuilt** in the Kerno terminal visual language: landing at `/`,
  header **Launch App** → `/trade` (chart · order card · round dock), plus
  `/leaderboard`, `/portfolio`, `/positions` with lucide icons and a mobile
  bottom nav. Hand-written CSS design system in `frontend/app/globals.css`
  (no Tailwind). The legacy `/landing` route now redirects to `/`;
  `/liquidity` and `/history` were restyled to match.
- `lucide-react` 1.78.0, `btc.png` / `usdc.png` in `frontend/public/`.
  `npm run build` is green; all routes were smoke-tested at 1440px and 390px
  with no horizontal overflow.
- **24h soak ended early**: the keeper stopped opening windows (RPC 429s),
  so `scripts/soak.ts` logged three `market missing` anomalies and exited.
- **Keeper bug fixed**: `scripts/keeper.ts` derived the treasury PDA with only
  the `"treasury"` seed. On-chain it is `[b"treasury", config]` (same as the
  frontend), so every `settle_window` failed with `AccountNotInitialized`.
  Added retry-on-429 for the startup config/policy reads. Restart with
  `npx tsx --env-file=.env scripts/keeper.ts`.

## Previous state (2026-11-22)

- **Devnet runs the S2 binary** (571,680 bytes). The S3 upgrade
  (`03bf0e0`) was deployed, broke the live `Config`
  (`AccountDidNotDeserialize`, error 3003), and was **rolled back** from the
  `dl2/` CI artifacts. `idl/kerno.json` is the S2 IDL.
- **S1+S2 lifecycle passes on devnet** (`npx tsx scripts/e2e.ts`, 2026-11-22,
  attempt 3 of 3 after two transient `claim` failures on the zero-seed pool:
  no liquidity ⇒ the pool vault can't pay a winning position).
- **Frontend** (`frontend/`, Next 15.5.29) builds clean and its client lib
  reads live devnet state (`npx tsx scripts/frontend-smoke.ts`): config, policy,
  market, pool, position.
- Known devnet degeneracy: the admin never had enough tUSDC to seed a pool, so
  `add_liquidity`/`sell`/`remove_liquidity` run against a zero-reserve pool and
  winning claims can fail with `insufficient funds` from the pool vault.
- Next up: 24h soak (`docs/soak-24h.md`), landing page, final QA gate.
- **Final e2e re-run** (2026-11-22, after all fixes): PASSED — the full
  S1+S2 lifecycle again, including gas sponsorship, bonus drawdown,
  zero-SOL claim. Outcome: down.
- **Keeper + soak**: `scripts/keeper.ts` runs open_window every window and
  settles past windows when their end passes (verified: it opened
  1994820 while debugging, and fixed an `instruction()` await bug).
  `scripts/soak.ts` samples status/outcome/pos/SOL every 60s; soak log at
  `soak.log` during the 24h soak.

## What was done (2026-11-19)
- Smart App Control was blocking ALL freshly-compiled executables (cargo build
  scripts → cargo/anchor builds impossible; also blocked solana-keygen).
- Fix: registry `HKLM\SYSTEM\CurrentControlSet\Control\CI\Policy`
  `VerifiedAndReputablePolicyState = 0` (SAC off), applied via elevation.
- The kernel CI driver only applies SAC state at **boot** → reboot required.
  (Verified: ahash build-script still blocked at 21:00 despite registry=0.)

## After reboot — verify first
```powershell
# 1. registry should still be 0
(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy').VerifiedAndReputablePolicyState
# 2. fresh compile + run must succeed
$t = "$env:TEMP\wdac-probe3"; mkdir $t -Force | Out-Null
Set-Content "$t\main.rs" 'fn main(){ println!("post-reboot-ok"); }'
& rustc "$t\main.rs" -o "$t\p3.exe"; & "$t\p3.exe"   # expect: post-reboot-ok
```
If blocked again: Windows Security → App & browser control → Smart App
Control → Off (UI), reboot once more.

## Background jobs that DIED at reboot (restart them)
1. platform-tools download (curl, resumable):
   `curl -L -C - --retry 8 -o C:\Users\Emmanuel\.kerno-tools\platform-tools-v1.57-windows.tar.bz2 https://github.com/anza-xyz/platform-tools/releases/download/v1.57/platform-tools-windows-x86_64.tar.bz2`
   then extract to staging and place at `%USERPROFILE%\.cache\solana\v1.57\platform-tools\`
   (expected size 582353576 bytes; verify before extract).
   Alternative: `cargo-build-sbf --install-only --tools-version v1.57` may work now.
2. Devnet airdrop patient drip (rate-limited faucet): target balances
   admin 4.0 / sponsor 1.5 / demo 1.0 SOL, one attempt per ~3 min.
   Admin AHwqF8PV… / sponsor D7iphAYd… / demo 4dCLoqCP… (0 SOL at reboot).

## Resume order

**S1 lifecycle: PASSED on devnet (2026-11-21)** — `initialize_config`,
`set_policy` (cutoff+ramp), bonus vault funding, `claim_bonus` (+$100
credit; replay blocked), `open_window`, `add_liquidity`, `buy_with_bonus`
(UP, credit; drawdown asserted), `buy` (DOWN, cash), settle, claim.
Outcome: down.

1. Verify SAC off (above).
2. `cargo test --lib` in C:\Users\Emmanuel\kerno — 32 tests (FPMM properties,
   sweeps, Policy ramp/cutoff/validity, sell/remove_liquidity guards).
3. Build: **`pwsh -File scripts\ci-build.ps1`** — builds in GitHub Actions
   (`zachbuilds26/kerno`, private) and drops `target/deploy/kerno.so` +
   `target/idl/kerno.json` locally. The local `anchor build` is still blocked
   on missing Windows SDK import libs (`kernel32.lib`) — the MSVC-hosted
   Solana toolchain needs them even though the default `rustc` host is GNU.
4. `pwsh -File scripts\deploy.ps1` → devnet deploy under
   `9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m`.
5. `npx tsx scripts/e2e.ts` (~15–20 min: waits for a real window boundary) —
   **S1 lifecycle gate — PASSED** (2026-11-21, outcome: down).
6. **S2** (late-window policy + early exit): `pwsh -File scripts\ci-build.ps1`
   → copy artifacts → `pwsh -File scripts\deploy.ps1` (upgrade) →
   `npx tsx scripts/e2e.ts` again — now the e2e also runs `sell` (demo),
   `remove_liquidity` (admin), `collect_fees` (admin). Details in
   `docs/trading-window-policy.md`.
7. Collateral: **custom devnet mint** `BDVBJrse1k68UVCkshdMqtbcmXYiAhkvnF4BRm7LTLs2`
   (6 decimals, 5M supply, admin = mint authority, admin ATA
   `FGbUBPQQb1mK6QWzgZ1JVbBnEUwNNTBWBjXjwZE5urMA`). Circle's faucet
   (20 USDC/2h, mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`) is no
   longer used. The $5M splits as: **$500k → `BonusVault`** (5,000 × $100
   signup credit), **$4.4M → pool seed**, ~$100k admin. The demo wallet holds
   100 tUSDC for the cash leg.

## Signup credit (bet-only) — shipped with the first deploy
- `claim_bonus` **moves no tokens**; it creates `BonusCredit` PDA
  `[b"bonus", user]` = `{ user, granted, remaining, claimed_at, bump }`.
  One grant per wallet, enforced by `init` (replay → `AccountAlreadyInitialized`).
- `buy_with_bonus(side, amount_in)` spends credit: tokens go
  `BonusVault [b"bonus_vault", config] (authority = config PDA) → pool_vault`
  through the same `apply_fill` engine as `buy`, so the AMM/fee math is shared.
- `Position.bonus_cost` records the credit slice. `claim` takes `bonus_vault`
  and, on a **Push**, refunds that slice to the vault (never the wallet) while
  paying the cash stake to the user. Winnings on a bonus bet are normal cash.
- e2e: funds $500k into the vault, grants the demo credit, proves replay is
  blocked, buys UP with credit (asserts the drawdown), buys DOWN with cash,
  asserts `position.bonus_cost`/`down_cost`, then claims.
