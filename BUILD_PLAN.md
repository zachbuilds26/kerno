# KERNO — Project Build Plan

> **BTC 15** — a 15-minute BTC up/down prediction market on Solana.
> Hackathon: *Perps and Prediction Markets* (Solana Foundation) · Deadline: **Dec 5, 2026**
> Plan authored: Nov 19, 2026 · Build window: **16 days**
> **Build order (locked): BACKEND FIRST → audit/test to done → THEN frontend (app + landing).**

---

## 1. Vision & Pitch

**Kerno** = 96 times a day, Bitcoin's price settles in under 400ms — verifiable, self-custodial, no house.
Traditional 15-minute binary options can't do this because of custody and settlement latency. Solana can,
Pyth proves it, and pm-AMM prices it.

**Product = two surfaces:**
1. **Landing page** — cinematic marketing site (hero → how it works → comparison → CTA)
2. **Main app** — the live trading terminal (window, chart, UP/DOWN, positions, claim, liquidity, history)

**Why it wins:**
- Fully on-theme (prediction markets), fully shippable end-to-end in the window
- **Two prize paths**: $100K main track **+** $1,000 PREDICTSpark pm-AMM sponsor bounty
- Judge-demoable live: working product > half-finished ambition
- Differentiated vs Jupiter Predict: **ultra-short 15-min BTC windows, natively built**

---

## 2. Locked decisions

| Decision | Value |
|---|---|
| Name / repo | **kerno** (monorepo at `C:\Users\Emmanuel\kerno`) |
| Chain / cluster | Solana, **devnet** (explicitly allowed; no mainnet funds) |
| Program framework | **Anchor (Rust)**, latest stable |
| Oracle | **Pyth Network** pull oracle (BTC/USD), verified on-chain |
| Collateral | **USDC** — custom 6-dec SPL mint on devnet (`BDVBJrse…LTLs2`, $5M supply; Circle faucet's 20/2h cap is unusable for a $5M vault) |
| Pricing engine | **PREDICTSpark pm-AMM** (bounty) → fallback: fixed-product binary AMM (FPMM) behind same trait |
| Window length | **900s (15 min)**, aligned to clock: `window_id = unix_ts / 900` |
| Platform fee | **100 bps (1%) on every fill** |
| Fee split | **50 bps → LPs (stays in AMM pool)** · **50 bps → Treasury PDA** |
| Gas | **Platform-sponsored** — users pay **$0 SOL**; treasury funds the sponsor wallet |
| Push rule | `close == open` → full stake refund (fee reversed) |
| **UI template** | **Verity** (Framer) — dark cinematic SaaS: deep black palette, animated shader backgrounds, bold type, fully responsive |
| **Fonts (locked)** | **Onest** (headings/display) · **Inter** (body/UI) · **Fragment Mono** (labels, countdowns, price numerics) — identical to Verity, all Google Fonts |
| **Landing page** | Framer + Verity template, rebranded for Kerno |
| **App page** | Next.js + Tailwind, **porting Verity's design system** (tokens, type, motion) so both surfaces match |
| Responsive | **PC + mobile on both surfaces** — mobile-first, tested on real viewports |
| RPC | **OrbitFlare free Developer plan** (claim the sponsor perk) + Helius free backup |

### Fee & money flow (locked)

```
User buys $100 of UP
 ├─ $1.00 (50 bps) → Treasury PDA ....... platform revenue + gas sponsorship fund
 └─ $0.50 (50 bps) → AMM pool ........... LP incentive (stays in pool)
    $99.50         → AMM pool ........... pricing reserves

Window settles
 ├─ UP wins   → UP holders claim $1.00/share from pool
 ├─ DOWN loses → DOWN stakes remain in pool (funds payouts, LP value)
 └─ PUSH      → both sides refunded in full (treasury reverses its fee)
```

---

## 3. Pages & UI design

### 3.1 Design language — Verity template (source of truth)

Reference: https://www.framer.com/marketplace/templates/verity/ · preview: https://verity-template.framer.website/
Tokens below were **extracted from Verity's live source** — these are exact, not guesses.

**Typography (locked — used on BOTH surfaces):**

| Role | Font | Weights | Usage |
|---|---|---|---|
| Headings / display | **Onest** | 400 / 500 / 700 | Hero, section titles, big numbers |
| Body / UI | **Inter** | 400 / 500 / 700 / 900 | Paragraphs, buttons, labels |
| Mono accents | **Fragment Mono** | 400 | Eyebrow labels, **countdowns, prices, tickers**, code |

- Next.js app loads them via `next/font/google` (self-hosted, zero layout shift)
- Framer landing uses them natively (already in the template)
- Rule: **no other typefaces anywhere** — app price/countdown numerics in Fragment Mono for the trading-terminal feel

**Color tokens:**

| Token | Hex | Usage |
|---|---|---|
| Base background | `#09090b` | page canvas |
| Alt background | `#0d0d0f` / `#080a0e` | hero/shader depth |
| Surfaces / cards | `#111113` · `#141416` · `#18181b` | panels, order card, tables |
| Borders | `#ffffff0f` / `#ffffff1f` | hairline white-alpha borders |
| Text primary | `#ffffff` | headlines, key values |
| Text secondary | `#b0b0b0` | body copy |
| Text muted | `#55607a` | captions, disabled |
| **Accent** | **`#21d2ed`** | electric cyan — CTAs, UP side, highlights |
| Accent surface | `#0d1f1a` | tinted accent backgrounds |

> UP = `#21d2ed` (cyan), DOWN = warm red (add token in S4) — high contrast on black.
> Motion: animated shader/gradient backgrounds, smooth section reveals, generous spacing, conversion-focused layout.

### 3.2 Landing page (Framer — Verity remix)

Sections (Verity structure adapted to Kerno):

1. **Nav** — logo · How it works · Fees · FAQ · `[Launch App]`
2. **Hero** — shader background, bold headline (*"The market never closes."* / *"BTC settles every 15 minutes. On-chain, provable, gas-free."*), CTA → Launch App + Watch demo
3. **Social proof strip** — *Built on Solana · Secured by Pyth · Priced by pm-AMM · Settled in USDC*
4. **Feature cards** — 15-min windows · verifiable settlement · gas-free bets · earn as an LP (with product UI shots)
5. **How it works** — 3 steps: Pick a window → Choose UP/DOWN → Claim $1/share
6. **Live market preview** (use-case tabs slot) — real window history / dashboard screenshots
7. **Comparison table** — Kerno vs Polymarket vs Kalshi vs Jupiter Predict (speed, custody, fees, gas, horizon)
8. **Fees section** — transparent 1% (0.5% LPs / 0.5% treasury), gas sponsored — *what you see is what you pay*
9. **Ecosystem/integrations** — Solana, Pyth, PREDICTSpark, USDC, OrbitFlare
10. **FAQ** — push rule, how payouts work, testnet vs mainnet, who pays gas, fairness of resolution
11. **Final CTA + footer** (legal pages optional)

Responsive: mobile-first, verified at 360 / 768 / 1440 px before launch.

### 3.3 Main app page (Next.js)

| Route | Content |
|---|---|
| `/` **Trade** | Window header + UTC countdown · live BTC chart (lightweight-chards) · UP/DOWN order panel with AMM prices · pool stats · my positions card + claim button · permissionless open/settle crank buttons |
| `/liquidity** | Add/remove liquidity, pool size, LP fee accrual (50 bps) |
| `/history` | Past windows table (open/close price, result, volume) + leaderboard — fed by indexer |

**Responsive behavior:**
- **PC:** multi-column dashboard (chart center, order panel right, positions below)
- **Mobile:** bottom tab bar (Trade / Liquidity / History), stacked cards, thumb-sized (≥44px) UP/DOWN buttons, sheet-style order modal, safe-area insets, countdown always visible on scroll

**App QA gate:** a fresh wallet with **only USDC (zero SOL)** must place a bet and claim, unaided, on a phone-sized viewport.

---

## 4. Architecture (backend)

### 4.1 Accounts (PDAs)

| Account | Seeds | Purpose |
|---|---|---|
| `Config` | `[b"config"]` | authority, pyth_feed_id, usdc_mint, pm_amm_program, fee_bps, lp_bps, treasury_bps, gas_sponsor flag |
| `Treasury` | `[b"treasury", config.key()]` | USDC token account for platform fees |
| `SponsorVault` | `[b"sponsor", config.key()]` | reserve for gas sponsorship |
| `Market` | `[b"market", window_id.to_le_bytes()]` (u64 LE) | one per 15-min window |
| `Pool` | `[b"pool", market.key()]` | AMM reserves / vault (program-owned USDC) |
| `Position` | `[b"position", market.key(), user.key()]` | per user per window: up_shares, down_shares, cost, claimed |

### 4.2 Market state machine

```
[crank: open_window]              [user: buy/sell]                [crank: settle_window]        [user: claim]
   Uninitialized ──► Open/Trading ────────────────────► Settled(Up|Down|Push) ───────► (position closed)
   captures Pyth OPEN price        fee: 100 bps split             captures Pyth CLOSE price      winners paid $1/share
                                                                  push: full refund
```

- **Open** only between `window_start` and `window_start + 900`
- `window_id = unix_ts / 900` — globally predictable, no init race
- Cranks are **permissionless** (anyone can poke) + keeper script runs automatically

### 4.3 Instructions

| # | Instruction | Who | P | Notes |
|---|---|---|---|---|
| 1 | `initialize_config(fee_bps, pyth_feed_id, ...)` | admin | P0 | one-time (S2 policy in `set_policy`) |
| 2 | `open_window(window_id)` | anyone | P0 | posts Pyth update → stores `open_price` (i64 + expo) |
| 3 | `buy(side, amount_in)` | user | P0 | USDC in → shares out at AMM price; fee split; **sponsored fee payer**; **S2: closed at `window_end - now <= trade_cutoff_secs` (`TradingClosed`) + time-ramped fee** (policy = the `Policy` PDA) |
| 4 | `settle_window(window_id)` | anyone | P0 | posts Pyth update → `close_price` → Up/Down/Push |
| 5 | `claim()` | user | P0 | winners: `$1 × shares`; push: cash stake refunded + credit slice back to `BonusVault` |
| 6 | `add_liquidity()` | LP | P1 (seed) | LP shares; 1:1 with USDC deposited |
| 7 | `sell(side, shares)` | user | P2 | early exit at the AMM marginal price before close |
| 8 | `remove_liquidity(amount)` | LP | P2 | withdraw USDC behind the payout obligation (`Pool.paid_out`) |
| 9 | `collect_fees()` | admin | P2 | flush the pending treasury slice to the Treasury vault early (`sweep_cap`, shared with settle) |
| 10 | `claim_bonus()` | user | P0 | one-time **$100 signup credit**: creates a `BonusCredit` PDA (`[b"bonus", user]`) — **no tokens move**, credit is bet-only |
| 11 | `buy_with_bonus(side, amount_in)` | user | P0 | spends credit `BonusVault → pool_vault`; same `apply_fill` engine as `buy`, so the AMM/fee math is identical |
| 12 | `set_policy(cutoff, ramp, span)` | admin | S2 | create/update the late-window policy (trading cutoff + time-ramped fee) in the `Policy` PDA — see `docs/trading-window-policy.md` |

**S2 verification status (live on devnet):** `sell` (marginal-price sell-out, `Position` bookkeeping, 9 unit tests), `remove_liquidity` (payout-obligation floor: `Pool.paid_out` + decisive winner's shares, 3 unit tests), `collect_fees` (shared `sweep_cap` with settle), `set_policy` — exercised by the S2 e2e steps; `state.rs` unit tests 32/32.

**S3 (optional, not built):** per-window exposure caps on the pool (`Config` knob + checks in `buy`/`buy_with_bonus`) would make the LVR gap hard-capped; see `docs/trading-window-policy.md` §3.4.

**$5M devnet supply split:** $500k → `BonusVault` (5,000 signups × $100), $4.4M → AMM pool seed, ~$100k → admin (tests/faucet top-ups). The bonus vault is a hard budget: when it empties, claims fail; sybil resistance across multiple wallets is devnet-accepted.

**Why credit, not cash:** the $100 must be bet on the BTC 15-minute window, not withdrawn. `claim_bonus` only opens a `BonusCredit` record (`granted`/`remaining`); `buy_with_bonus` moves tokens from the `BonusVault` straight into that market's pool. Winnings on a bonus-funded position are ordinary withdrawable cash (that is the point of a free bet); on a Push the unspent stake returns to the `BonusVault`, never to the wallet. Neither path ever debits a pool's `reserve` for a bonus — that would make the AMM insolvent.

**Late-window policy (S2)** — the anti-arbitrage half of the S1 economic risk review: buys stop `trade_cutoff_secs` (45s) before `window_end`, and the fill fee ramps from the base (1%) to base+`fee_ramp_bps` (5% at expiry) over the final `fee_ramp_window_secs` (180s). Full design + rationale: `docs/trading-window-policy.md`; decision recorded in `docs/audit-notes.md` §4.6.1. Policy lives in the `Policy` PDA (`[b"policy", config]`) so `Config` keeps the deployed layout (no migration).

**Late-window economics (S2, continued)**: `sell(side, shares)` exits a position at the AMM's marginal price before close; `remove_liquidity(amount)` lets an LP withdraw USDC behind the payout obligation (`Pool.paid_out` + decisive winner's shares); `collect_fees()` (admin) flushes the pending treasury slice to the Treasury vault (shared `sweep_cap` with settle). Per-window exposure caps (S3, optional) would bound worst-case LP loss further.

### 4.4 AMM layer (adapter pattern)

```
amm/
├── mod.rs      → trait Amm { quote(); swap(); add(); remove(); }
├── fpmm.rs     → fixed-product binary AMM (P0 fallback, works early)
└── pm_amm.rs   → PREDICTSpark pm-AMM adapter (P1, unlocks $1K bounty)
```

**Task #1 (S0):** obtain pm-AMM IDL/docs (bounty page → PREDICTSpark site/Discord/GitHub).

### 4.5 Oracle rules

- Pyth **pull oracle** — each crank posts a signed price update
- Store `open_price` / `close_price` as `(i64, u8 expo)` in `Market` → transparent, replayable
- `close > open → Up` · `close < open → Down` · `equal → Push`
- UI chart data may come from Hermes/Binance — **settlement is always on-chain Pyth**

### 4.6 Gas sponsorship

- Sponsor keypair = **fee payer** on user txs; user still signs as authority
- Guards: sponsor only txs with `amount_in > 0`; per-wallet rate cap; devnet SOL from faucet
- UI copy: *"Gas covered by Kerno — you only need USDC"*

---

## 5. Repo structure

```
kerno/
├── BUILD_PLAN.md              ← this document
├── README.md                  ← submission-facing (problem, how it works, screenshots, video links)
├── anchor/                    ← BACKEND (phase 1, built first)
│   ├── Anchor.toml
│   ├── Cargo.toml
│   ├── programs/kerno/
│   │   ├── Cargo.toml
│   │   └── src/
│   │       ├── lib.rs
│   │       ├── state.rs        (Config, Market, Pool, Position, enums)
│   │       ├── errors.rs
│   │       ├── events.rs       (WindowOpened, Bought, Settled, Claimed, FeesCollected)
│   │       ├── instructions/   (one file per instruction)
│   │       └── amm/            (trait + fpmm + pm_amm adapter)
│   └── tests/                  (TS integration tests)
├── app/                        ← FRONTEND (phase 2, after backend gate)
│   ├── src/app/                (/, /liquidity, /history)
│   ├── src/components/         (WindowHeader, PriceChart, OrderPanel, PositionCard, HistoryTable, BottomNav, WalletButton)
│   └── src/lib/                (idl.ts, pyth.ts, windows.ts, tx.ts)
├── scripts/
│   ├── setup-devnet.ts         (faucets, mints, config init)
│   ├── keeper.ts               (open/settle cranks aligned to :00/:15/:30/:45)
│   ├── indexer.ts              (parses events → SQLite)
│   └── e2e.ts                  (full lifecycle on devnet)
├── docs/
│   ├── pm-amm-notes.md         (research dump)
│   ├── audit-notes.md          ← threat model + audit checklist results (S3 gate)
│   ├── design-tokens.md        ← copy of §3.1 tokens + font setup notes (S4)
│   └── submission-checklist.md
└── .env.example
```

**Tooling:** Rust (stable), Solana CLI, Anchor (latest stable), Node 20+, pnpm, Framer (landing).

---

## 6. Milestones — backend-first (16 days)

| Sprint | Dates | Deliverable | Definition of Done |
|---|---|---|---|
| **S0 · Backend foundation** | Nov 19–20 | Tooling, repo, devnet wallets, faucets (SOL + Circle USDC), Pyth BTC feed ID, **pm-AMM docs hunt**, OrbitFlare claim | `anchor build` passes; funded devnet wallets; feed ID documented |
| **S1 · Core loop** | Nov 21–23 | Config, open/buy/settle/claim, FPMM, events, Rust unit tests | `scripts/e2e.ts` full lifecycle passes on devnet |
| **S2 · Economics** | Nov 24–26 | Fee split (50/50), Treasury, gas sponsorship, LP add/remove, early sell, **pm-AMM adapter, late-window policy (cutoff + fee ramp)** | Fees verified in tests; fresh zero-SOL wallet bets via sponsor; bounty criteria checked |
| **S3 · Backend audit & hardening — 🚦 GATE** | Nov 27–28 | Full test suite green, **threat model + audit checklist** (`docs/audit-notes.md`), security review: signer/PDA checks, checked math, time-window guards, idempotent cranks, double-claim/double-settle impossibility, vault-drain analysis · clippy/fmt clean · 24h keeper soak started | **Backend 100% done, audited, tested — code freeze. Frontend does not start until this gate passes.** |
| **S4 · App page** | Nov 29 – Dec 1 | Next.js app on Verity design system: `/` Trade + `/liquidity` + `/history`, chart, order panel, claim, wallet, **responsive PC + mobile**, design tokens extracted to `docs/design-tokens.md` | Judge can bet + claim unaided on desktop **and** phone viewport |
| **S5 · Landing page** | Dec 2–3 | Framer Verity remix rebranded for Kerno (all 11 sections), responsive pass, SEO basics, nav → Launch App | Published URL live; sections render at 360/768/1440 |
| **S6 · Artifacts** | Dec 4 | README, ≤3 min pitch video, ≤5 min tech video, repo cleanup, submission | Submitted **before Dec 5** with pm-AMM track selected |
| **Buffer** | Dec 5 | Contingency only — no new scope | ✅ |

> If the S3 gate lands early, pull S4/S5 forward. If S3 slips >1 day, cut landing to hero + how-it-works + FAQ + CTA (minimum viable landing) and keep app quality high.

### Scope discipline

- **P0 (never cut):** core loop, fees, sponsored gas, audit gate, trade page working
- **P1 (cut first):** LP flow, early sell, history/leaderboard, pm-AMM adapter, full landing section list
- **P2 (aspirational):** streaks, shareable P&L cards, testimonials section, mainnet prep

---

## 7. Testing strategy (backend-first)

1. **Rust unit tests** — fee math, AMM quote math, push/refund, state-machine guards (window edges)
2. **TS integration** (`anchor test`) — full lifecycle against local validator
3. **Devnet e2e** (`scripts/e2e.ts`) — faucet → init → open → buy both sides → settle → claim; assert balances
4. **Audit checklist** (`docs/audit-notes.md`) — signer checks, PDA seed validation, checked arithmetic, owner checks on token accounts, CPI safety, admin authority, fee invariants, vault-drain scenarios, double-settle/double-claim impossibility
5. **Keeper soak** — 24h+ across multiple windows; cron alignment + failure recovery
6. **Edge cases** — buy at t+1s and t+899s; settle twice (fails); claim twice (fails); push refund; one-sided book
7. **Frontend QA (S4)** — zero-SOL wallet bets on mobile viewport; countdown accuracy; claim shows correct payout

---

## 8. Submission checklist (hackathons.solana.com)

- [ ] Registered + logged in, project submitted **before Dec 5, 2026**
- [ ] GitHub repo (open source) with clean README: problem → architecture → screenshots → fee model
- [ ] **Landing page URL** (Framer, published)
- [ ] **Live app demo URL** (hosted frontend, e.g. Vercel) on devnet
- [ ] Pitch video ≤ 3 min (96 windows/day, no house, Pyth-verified, gas-free)
- [ ] Technical video ≤ 5 min (PDAs, state machine, oracle verification, fee split, audit notes)
- [ ] **Sponsor track selected: PREDICTSpark pm-AMM** (up to 3 tracks allowed)
- [ ] Team members invited (if any)

---

## 9. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| pm-AMM docs/IDL unavailable | Loses $1K bounty track | FPMM behind same trait keeps product alive; research S0, decide by S2; main track unaffected |
| Backend gate slips | Compresses frontend | P1 cuts per §6; minimum viable landing defined; sprints are hard dates |
| Devnet USDC faucet rate-limit | Blocks demo wallets | Pre-fund demo wallet batch; fallback = own mock mint (6 decimals) |
| Public devnet RPC flaky | Demo fails live | OrbitFlare free plan + Helius backup; local read cache for chart |
| Pyth devnet receiver address confusion | Crank fails | Verify feed ID + receiver per cluster in S0; store in `.env.example` |
| Verity rebrand in Framer slower than expected | Landing late | Template is free + sectioned — ship subset (hero/how-it-works/FAQ/CTA); fallback = port landing to Next.js with same tokens |
| Gas sponsor drained by spam | Sponsorship off | Sponsor only txs with `amount_in > 0`; per-wallet rate cap |
| Video production eats build time | Weak submission | Record incrementally during S4–S5, edit in S6 |
| Judges test on odd hours | Windows look dead | Keeper 24/7 + permissionless UI crank buttons + cached history |

---

## 10. Conventions

- **Fonts locked: Onest (headings) · Inter (body) · Fragment Mono (labels/prices/countdowns)** — no other typefaces; load via `next/font/google` in the app, Framer uses template defaults
- Design tokens per BUILD_PLAN §3.1 — every component inherits them (landing + app)

- Fee constants as bps in `Config`, defaults `fee_bps=100, lp_bps=50, treasury_bps=50`
- All user-facing times shown in **UTC** with live countdown
- Events emitted for every state change (indexer + judge transparency)
- Cranks **idempotent-safe**: re-running is a clean error, never double-settles
- Never hardcode keypairs — `.env.example` only
- Commit style: `feat(program): ...`, `feat(app): ...`, `fix(scripts): ...`
- **No frontend work before the S3 backend gate** (unless S3 finishes early)

---

## 11. Success criteria

| Metric | Target |
|---|---|
| Backend complete + audited | ✅ gate passed by Nov 28 |
| App page (PC + mobile) | ✅ bet & claim unaided on both viewports |
| Landing page | ✅ published, responsive, matches Verity design language |
| Main-track submission | ✅ before Dec 5 |
| Bounty track (pm-AMM) | ✅ submitted if adapter lands |
| Prize | Main track top 3 ($50K/$30K/$20K) + $1K bounty |
