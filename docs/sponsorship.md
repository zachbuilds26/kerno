# Gas sponsorship

The product promises **users pay $0 SOL**: the sponsor (a platform wallet)
is the transaction's fee payer, so the user signs for free.

## Design

- `Config.gas_sponsor: bool` — the platform opts in/out (admin-set at
  `initialize_config`).
- The sponsor is any wallet (a platform service or a dedicated PDA vault).
  The program itself needs no new accounts or instructions: gas sponsorship
  is a *client-side* property of who signs the transaction. The `Buy`
  structs document this ("may have zero SOL when gas is sponsored — the
  sponsor is then the transaction's fee payer, not this signer").
- The sponsor vault (`[b"sponsor", config]`, authority = config PDA) exists
  since `initialize_config`; it holds **USDC**, which is not what gas wants.
  The clean move for the hackathon+devnet: make the sponsor an external
  platform wallet, or add a `sponsor_sol_vault` later if the vault needs to
  back the sponsorship itself. (Decision log: no on-chain accounting of the
  sponsor budget yet — the hackathon doesn't need it; treasury wiring stays
  for mainnet.)

## Demonstration in the e2e

`scripts/e2e.ts` contains the sponsor step: the demo sends a `buy` while
**only signing** — the admin (sponsor) is the fee payer. The demo keeps its
small SOL balance; nothing is paid by anyone except the sponsor's fee.

Run it: `npx tsx scripts/e2e.ts` (the step runs whenever the market is open;
it is skipped on re-runs where the position/market state moved on).

## Wire-up for the frontend (S3)

- Frontend: on buy/claim, sign the tx with the user keypair, set
  `tx.feePayer = sponsorKeypair`, and have the sponsor wallet fund itself
  with SOL. The UI must say "Sponsored: 0 SOL paid by you".
- "Dust SOL for position rent on brand-new wallets": the sponsor should
  airdrop dust (e.g. 0.05 SOL) to new users at onboarding so their first
  buy can create the `Position` account (rent ~0.002 SOL on devnet).

## Server-side budget accounting (mainnet, out of scope for the hackathon)

- The sponsor budget is on the platform side (the sponsor service checks
  its own budget before fee-paying user txs).
- Optional later: a `sponsor_sol_vault` on chain + a sponsor-usage counter.
