# RPC providers (devnet)

Public `api.devnet.solana.com` rate-limits hard and drops transactions during
window boundaries — exactly when Kerno needs `settle_window` to land. We use
**OrbitFlare** for the devnet demo and the e2e, and keep the public endpoint as
a fallback for read-only poking.

## OrbitFlare (devnet, free tier)

- Endpoint shape: `https://devnet.rpc.orbitflare.com?api_key=<KEY>`
- Free tier: **10 requests/sec, 1 transaction/sec** — enough for the demo
  (the keeper makes a few reads per 10 s pass plus one open and one settle per
  window; the app makes a handful of account reads per page load).
- No Pyth service: OrbitFlare does **not** serve Hermes VAAs, so
  `scripts/e2e.ts` still needs `PYTH_API_KEY` (or a `KERNO_TEST_VAA` file).
  The free Hermes endpoint is API-key-gated.
- **WebSocket endpoint is rate-limited.** Its WSS handshake answers `429`
  under load, and `@solana/web3.js` emits that error asynchronously (outside a
  normal `try/catch`). The keeper and all client confirmation paths therefore
  confirm over **HTTP polling** (`getSignatureStatuses`) and never open a
  socket. Don't reintroduce `confirmTransaction` / `sendAndConfirmTransaction`.

## Helius (hackathon Developer plan)

The hackathon includes one month of Helius Developer, which is a good backup or
primary if OrbitFlare's free tier is tight:

- Claim: <https://dashboard.helius.dev/signup>
- Devnet endpoint: `https://devnet.helius-rpc.com/?api-key=<KEY>`
- Set `RPC_URL` (keeper, scripts and the frontend server routes). Only change
  `NEXT_PUBLIC_RPC_URL` if you bypass the `/api/rpc` proxy; it is inlined at
  build time.

Both providers work with the HTTP-only confirmation path.

### Where the key lives

Never commit it. The key is read from the environment in every entry point:

| consumer | variable | how |
| --- | --- | --- |
| `scripts/e2e.ts` | `RPC_URL` | `$env:RPC_URL = "https://devnet.rpc.orbitflare.com?api_key=..."` |
| `frontend/` (browser) | `NEXT_PUBLIC_RPC_URL` | usually `/api/rpc` (same-origin proxy); a direct provider URL also works |
| `frontend/` (server) | `RPC_URL` | upstream for `/api/rpc`, `/api/sponsor`, `/api/welcome` |
| Solana CLI | — | `solana config set --url "https://devnet.rpc.orbitflare.com?api_key=..."` |
| keeper | `RPC_URL` | same as e2e |
| keeper supervisor | — | `npx tsx scripts/keeper-supervisor.ts` restarts the keeper if it exits |

Defaults to `https://api.devnet.solana.com` when unset, so a fresh clone still
runs — just slower and flakier.

## Choosing an endpoint

1. **Writes / keeper / e2e** → OrbitFlare (needs TPS headroom at window ends).
2. **Read-only UI polling** → either; OrbitFlare avoids 429s on a 10s poll.
3. **CI** → public devnet only for `cargo test --lib`; the SBF build runs in
   GitHub Actions and the deploy is a local Solana CLI command
   (`scripts/deploy.ps1`), so CI itself never touches a devnet RPC.

## Rotation

If the OrbitFlare key leaks or hits its quota: create a new project in the
OrbitFlare dashboard, update `RPC_URL` / `NEXT_PUBLIC_RPC_URL` locally and in
any deployment env, and rebuild the frontend (the value is inlined at build
time).
