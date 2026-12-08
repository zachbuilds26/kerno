# Devnet wallets

Public keys only — secret key files stay in `wallets/` and are gitignored.

| role | address | key file | pays for |
| --- | --- | --- | --- |
| admin / keeper | `AHwqF8PVx1xku9WGvyPEJCxmKSsyW7ghAKAn9R8FSAF2` | `~/.config/solana/id.json` | `open_window` / `settle_window`, USDC mint, welcome gifts |
| gas sponsor | `D7iphAYd6ywxByXCS1kptA5CxPDkCew16iM92mcdNscw` | `wallets/sponsor.json` | fee payer for every user transaction |
| demo / QA | `4dCLoqCPsurYxciSV6bh81skEJ7dfXXeeweKaFjfEGsb` | `wallets/demo.json` | screenshots, live verification runs |

## New users

On first connect, `/api/welcome` sends **$100 devnet USDC + 0.02 SOL** to the
wallet (0.005 SOL when the admin balance is low; the SOL avoids "network fee"
warnings in some wallet apps). Users never need SOL to trade: `/api/sponsor`
co-signs as fee payer, so buys and claims are gas-free.

## Top up devnet SOL

```bash
solana airdrop 2 <address> --url devnet
```

Web faucets (pick Devnet):

- <https://faucet.solana.com>
- <https://faucet.helius.dev>

Devnet faucets rate-limit aggressively. If one is dry, wait a few minutes or try
another. The keeper pays rent for the market, pool and pool-vault accounts it
creates every window (~0.005 SOL per window, ~0.5 SOL/day at 96 windows), so top
the admin up regularly; the sponsor balance is the other one to watch because it
pays for every user transaction.
