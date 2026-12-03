# Submission checklist — Perps & Prediction Markets (Solana Foundation)

Deadline: **Dec 8, 2026, 4:00pm ET** · Submit early, never day-of.

## Before submitting
- [x] Backend gate passed: 32/32 Rust tests, audit notes written
- [x] Live devnet e2e verified: buy → keeper settle → claim (see README)
- [ ] App page deployed (Vercel or similar), bet + claim works on desktop AND mobile
- [ ] Landing page published with the app deployment, responsive at 390 / 1440
- [x] Keeper running — windows open/settle automatically (supervised, HTTP-only confirmations)
- [ ] Demo wallet batch funded (USDC + a bit of devnet SOL for sponsor)

## Submission form
- [ ] Registered + logged in on hackathons.solana.com
- [ ] GitHub repo linked (open source, clean README: problem → architecture → screenshots → fee model)
- [ ] Screenshots added to the README (landing, markets, portfolio, claim)
- [ ] Live app demo URL
- [ ] Landing page URL
- [ ] Pitch video ≤ 3 min — 96 windows/day, no house, Pyth-verified, gas-free
- [ ] Tech video ≤ 5 min — PDAs, state machine, oracle verification, fee split, audit notes
- [ ] Sponsor bounty only if genuinely eligible — Kerno uses a custom FPMM, so don't claim a track it doesn't use
- [ ] Team members invited (if any)

## Pitch video beats (3 min)
1. Hook: "Bitcoin settles every 15 minutes. Now you can prove it." (0:00–0:20)
2. Problem: 15-min binary options = custody + latency + trust (0:20–0:50)
3. Live demo: connect → bet with USDC only → settle → claim (0:50–2:00)
4. How: Pyth on-chain resolution, fixed-product AMM pricing, 1% transparent fee, gas sponsored (2:00–2:40)
5. Close: link + "built on Solana" (2:40–3:00)

## Tech video beats (5 min)
1. Architecture diagram (0:00–0:40)
2. PDA seeds + state machine walk (0:40–1:40)
3. Pyth verification code (1:40–2:40)
4. Fee split + gas sponsorship flow (2:40–3:40)
5. Audit checklist highlights + tests (3:40–4:40)
6. Roadmap to mainnet (4:40–5:00)
