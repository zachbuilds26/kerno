# Gas sponsorship

Users never need SOL for Kerno transactions: the platform pays the network fee
for buys, sells and claims. The user stays the only signer over their funds.

## Browser flow

1. The app builds the transaction (`frontend/lib/kerno.ts` → `submitTx`) and
   fetches the sponsor public key from `GET /api/sponsor`.
2. It sets the sponsor as fee payer and blockhash, and adds the user's USDC ATA
   creation instruction when the ATA is missing.
3. It POSTs the unsigned transaction to `/api/sponsor`.
4. The route validates the transaction, co-signs as fee payer, and returns it.
5. The wallet signs; the app sends it and confirms over HTTP
   (`getSignatureStatuses`, no WebSocket).

## Server policy (`/api/sponsor`)

- The fee payer must be the sponsor key.
- At most 4 instructions; each must be the Kerno program, a compute-budget
  instruction, or the idempotent USDC ATA creation.
- The transaction is capped at 4096 bytes.
- 12 sponsorships per minute per IP.

The sponsor secret never reaches the browser. `GET /api/sponsor` returns only
its public key. Configure it with `SPONSOR_KEYPAIR_PATH` (keypair file) or
`SPONSOR_SECRET_KEY` (JSON array).

## On-chain flag

`Config.gas_sponsor` records the intended mode and `SponsorVault`
(`[b"sponsor", config]`) is reserved for a future on-chain sponsorship budget.
The co-signer is the current enforcement point; the program does not inspect
the fee payer.

The first-connect gift (`/api/welcome`, 0.02 devnet SOL + $100 devnet USDC) is a
separate flow, handled by the admin key rather than the sponsor.
