# Kerno frontend

Next.js trading terminal for the Kerno 15-minute BTC up/down market on Solana
devnet. Wallets are injected providers (Phantom, Solflare, Backpack, Magic
Eden); on first connect the app sends 0.1 devnet SOL and $100 devnet USDC, and
the sponsor pays transaction fees so a fresh wallet can trade immediately.

## Run

```powershell
cd frontend
npm install            # postinstall-free; `overrides` dedupes @solana/web3.js
npm run dev            # http://localhost:3000
npm run build          # type-check + production build (CI gate)
npm start              # serve the build
```

Environment (`.env`, all `NEXT_PUBLIC_*` are inlined at build time):

| var | default | notes |
| --- | --- | --- |
| `NEXT_PUBLIC_RPC_URL` | `https://api.devnet.solana.com` | put OrbitFlare here — see `docs/rpc-providers.md` |
| `NEXT_PUBLIC_PROGRAM_ID` | `9hYXc9…pb3m` | must be the **S2** build on devnet |
| `NEXT_PUBLIC_USDC_MINT` | `BDVBJr…Ls2` | custom devnet mint, 6 decimals |
| `NEXT_PUBLIC_LANDING_URL` | empty | hides the "back to site" link when empty |

## Pages

- `/` — landing (hero only).
- `/markets` — trade: live window header + countdown, price chart, Higher/Lower
  order panel (FPMM quote), payout and fee preview, positions + claim, round
  dock with paginated calls and results.
- `/portfolio` — net worth, assets, activity, 24h PnL.
- `/positions` — open positions, settled winners, claim.
- `/trade` — legacy redirect to `/markets`.

## Devnet demo script

1. Connect an injected wallet; the app funds it with 0.1 devnet SOL and $100
   devnet USDC on first connect.
2. `open_window` is permissionless — anyone can crank it; the keeper does this
   every 15 min. Without a keeper the page shows "market not opened yet".
3. Buy Higher/Lower. The transaction is signed by the user and fee-paid by the
   sponsor, so the user's SOL balance is not required.
4. After the window's Pyth close, `settle_window`, then `claim`.

## Verification

```powershell
npx tsx ../scripts/frontend-smoke.ts   # reads config/policy/market/pool/position from devnet
npm run build                          # must be green
```

## Dependency notes

- `next` is pinned to **15.5.29** (the patched 15.5 line). 15.5.4 had a
  critical advisory; after the bump `npm audit` reports **0 critical**.
- `overrides: { "@solana/web3.js": "$@solana/web3.js" }` forces one copy of
  web3.js (1.99.0). `jito-ts` (pulled in by `@pythnetwork/pyth-solana-receiver`)
  pins `~1.77.3`; with two copies installed the Pyth receiver threw on
  `PublicKey` interop. With the override no nested copy is installed, so a
  clean `npm ci` reproduces a working tree — no manual `rm -rf`.
- Remaining `npm audit` findings: **11 high, 8 moderate, 0 critical**, all in
  the Solana/Anchor transitive chain (`bigint-buffer`, `jayson`, `toml`,
  `rpc-websockets`, `uuid`) plus `postcss`/`sharp` via `next`. None are
  reachable from the app's code paths: `toml` is Anchor-CLI-only,
  `bigint-buffer` needs attacker-supplied account bytes, `sharp` is only used
  by `next/image` with remote patterns (we use neither), and the app never
  parses untrusted JSON with `jayson`. Tracked, not blocking the devnet demo.
