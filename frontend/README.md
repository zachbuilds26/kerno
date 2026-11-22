# Kerno frontend

Next.js trading terminal for the Kerno 15-minute BTC up/down market on Solana
devnet. No wallet adapter: the devnet demo takes a pasted keypair (the same
`wallets/*.json` format the e2e uses), because the goal is to show a wallet
that holds **$0 SOL** trading successfully.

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

- `/` — trade: live window header + countdown, marginal-price chart, UP/DOWN
  order panel (FPMM quote), pool stats, positions + claim, gas banner,
  permissionless open/settle cranks.
- `/liquidity` — add/remove liquidity, LP position, fee accrual.
- `/history` — last windows: outcome, your position, claimable amounts.

## Devnet demo script

1. Paste the demo keypair (`wallets/demo.json`, holds 0 SOL and 100 tUSDC).
2. `open_window` is permissionless — anyone can crank it; the keeper does this
   every 15 min. Without a keeper the page shows "market not opened yet".
3. Buy UP/DOWN. The transaction is signed by the demo key, fee-paid by the
   sponsor key — the demo wallet's SOL balance never moves.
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
