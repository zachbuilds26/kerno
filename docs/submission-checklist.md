# Submission checklist — Perps & Prediction Markets (Solana Foundation)

Deadline: **Dec 5, 2026** · Submit early, never day-of.

## Before submitting
- [ ] Backend S3 gate passed: tests green, audit notes written, code freeze
- [ ] App page deployed (Vercel or similar), bet + claim works on desktop AND mobile
- [ ] Landing page published (Framer), responsive at 360 / 768 / 1440
- [ ] Keeper running — windows open/settle automatically
- [ ] Demo wallet batch funded (USDC + a bit of devnet SOL for sponsor)

## Submission form
- [ ] Registered + logged in on hackathons.solana.com
- [ ] GitHub repo linked (open source, clean README: problem → architecture → screenshots → fee model)
- [ ] Live app demo URL
- [ ] Landing page URL
- [ ] Pitch video ≤ 3 min — 96 windows/day, no house, Pyth-verified, gas-free
- [ ] Tech video ≤ 5 min — PDAs, state machine, oracle verification, fee split, audit notes
- [ ] **Sponsor track selected: PREDICTSpark pm-AMM** (up to 3 tracks allowed)
- [ ] Team members invited (if any)

## Pitch video beats (3 min)
1. Hook: "Bitcoin settles every 15 minutes. Now you can prove it." (0:00–0:20)
2. Problem: 15-min binary options = custody + latency + trust (0:20–0:50)
3. Live demo: connect → bet with USDC only → settle → claim (0:50–2:00)
4. How: Pyth on-chain resolution, pm-AMM pricing, 1% transparent fee, gas sponsored (2:00–2:40)
5. Close: link + "built on Solana" (2:40–3:00)

## Tech video beats (5 min)
1. Architecture diagram (0:00–0:40)
2. PDA seeds + state machine walk (0:40–1:40)
3. Pyth verification code (1:40–2:40)
4. Fee split + gas sponsorship flow (2:40–3:40)
5. Audit checklist highlights + tests (3:40–4:40)
6. Roadmap to mainnet (4:40–5:00)
