# KERNO — Build Plan

> **Kerno** — a 15-minute BTC up/down prediction market on Solana.
> Hackathon: *Perps and Prediction Markets* (Solana Foundation) · Deadline: **Dec 15, 2026**
> Cluster: **Solana devnet** · Status: live and demoable.

---

## 1. Vision & Pitch

**Kerno** runs a BTC up/down market every 15 minutes — 96 windows a day, aligned
to the clock at `:00 / :15 / :30 / :45` UTC. A user picks Higher or Lower, buys
shares with USDC, and at the close the market settles against Pyth's on-chain
BTC/USD price. Winners redeem $1 per share. No house, no custody, no discretion.

Traditional 15-minute binary options depend on a custodian holding funds and
setting the odds. Kerno replaces both with a program-owned pool and a
deterministic on-chain quote, so the same market can settle in seconds.

**Two surfaces:**
1. **Landing page** — hero-only marketing page with the product pitch.
2. **App** — live trading terminal at `/markets`, plus `/portfolio` and `/positions`.

**Why it stands out:**
- Fully on-theme: a real prediction market, not a wrapper or a mock.
- Ultra-short 15-minute BTC windows, natively built rather than a long-dated
  event market.
- End-to-end: connect → fund → bet → settle → claim works on desktop and mobile.
- Verifiable resolution: Pyth pull-oracle prices are posted and checked on-chain.

---

## 2. Locked decisions

| Decision | Value |
|---|---|
| Name / repo | **kerno** (monorepo at `C:\Users\Emmanuel\kerno`) |
| Chain / cluster | Solana, **devnet** |
| Program framework | **Anchor (Rust)** |
| Oracle | **Pyth Network** pull oracle (BTC/USD), verified on-chain |
| Collateral | **USDC** — 6-dec SPL mint on devnet (`BDVBJrse…LTLs2`) |
| Pricing engine | **Custom fixed-product AMM (FPMM)** — Rust and TypeScript quote parity |
| Window length | **900s (15 min)**, aligned to clock: `window_id = unix_ts / 900` |
| Platform fee | **100 bps (1%) on every fill**, flat |
| Fee split | **50 bps → LPs (stays in the pool)** · **50 bps → Treasury PDA** |
| Trading cutoff | Buys stop **45s** before `window_end` (`TradingClosed`) |
| Gas | **Platform-sponsored** — users need no SOL; first connect also receives 0.02 devnet SOL |
| Push rule | `close == open` → full stake refund |
| Brand accent | **`#ed6332`** orange (hover `#ff8961`, dark text `#1b0b05`) |
| Display font | **Fraunces** (self-hosted via `@font-face`, `--font-display`) |
| UI font | **Josefin Sans** for headings/labels; **Onest** for body and CTAs |
| Landing | Hero-only, built in Next.js |
| App | Next.js App Router, injected Solana wallets |
| Responsive | Desktop and mobile, tested at 390px and 1440px |
| RPC | OrbitFlare devnet endpoint |

### Fee & money flow

```
User buys $100 of Higher
 ├─ $1.00 total fee (100 bps)
 │   ├─ $0.50 → Treasury PDA ....... platform revenue + gas sponsorship fund
 │   └─ $0.50 → AMM pool ........... LP incentive (stays in pool)
 └─ $99.00 → AMM pool .............. pricing reserves

Window settles
 ├─ Higher wins → Higher holders claim $1.00/share from the pool
 ├─ Lower loses → Lower stakes remain in the pool
 └─ PUSH       → both sides refunded in full
```

---

## 3. Pages & UI

### 3.1 Design language

**Typography:**

| Role | Font | Usage |
|---|---|---|
| Display | **Fraunces** (`@font-face`) | Hero headline, section titles, editorial accents |
| Headings / numbers | **Josefin Sans** | Headings, eyebrows, countdowns, large numbers |
| Body / CTA | **Onest** | Paragraphs, buttons, drawer copy |
| Mono | **JetBrains Mono** | Addresses, code, small numeric labels |
| Price | **Hedvig Letters Serif** | BTC price values |

- Fonts are self-hosted (Fraunces via `@font-face`, the rest through `next/font`) — zero layout shift.
- **No blue or cyan anywhere**, including hover, focus, and tap highlights.

**Color tokens:**

| Token | Value | Usage |
|---|---|---|
| Canvas | `#08080a` | page background |
| Surface | `#111113` / `#161618` | panels, order card, tables |
| Border | `rgba(255,255,255,0.08)` | hairline borders |
| Text primary | `#ffffff` | headlines, key values |
| Text secondary | `#a8a29e` | body copy |
| Text muted | `#6b6560` | captions, disabled |
| **Accent** | **`#ed6332`** | CTAs, active states, highlights |
| Higher | `#2ecf87` | Higher side, positive PnL |
| Lower | `#ff5b47` | Lower side, negative PnL |

### 3.2 Landing page

Hero-only, rendered from `app/page.tsx`:

1. **Header / footer** — global site chrome (the same `SiteHeader` as the app).
2. **Hero** — headline, subhead, primary CTA into `/markets`, secondary CTA into `/docs`.
3. **Powered by** — single-row marquee (Solana, Pyth, CoinMarketCap, OrbitFlare)
   inside the hero, behind the beams.

Sections below the hero remain in the repo but are not rendered.

### 3.3 App

| Route | Content |
|---|---|
| `/markets` | Window header + UTC countdown · live BTC chart · Higher/Lower order panel · payout and fee preview · positions · round dock (All calls / Round results) |
| `/portfolio` | Net Worth card with Deposit/Withdraw · Assets / Activities tabs · real 24h PnL · Solana-branded SOL asset |
| `/positions` | Open positions, settled winners, claim flow |
| `/docs` | Product docs: rounds, pricing, payouts, claims, oracle, contracts |

Legacy `/trade` and `/landing` routes redirect to `/markets` and `/`.

**Mobile:** bottom tab bar with exactly three icons — Markets, Portfolio,
Positions. Wallet picker and all confirm/claim/success drawers are bottom
sheets on mobile and centred cards on desktop.

**App QA gate:** a fresh wallet with only devnet USDC must place a bet and claim,
unaided, on a phone-sized viewport.

---

## 4. Architecture

### 4.1 Accounts (PDAs)

| Account | Seeds | Purpose |
|---|---|---|
| `Config` | `[b"config"]` | authority, pyth_feed_id, usdc_mint, fee split, gas-sponsor flag, signup-bonus settings |
| `Policy` | `[b"policy", config]` | trade cutoff and fee ramp, kept out of `Config` so its layout stays frozen |
| `Treasury` | `[b"treasury", config]` | USDC token account for platform fees |
| `SponsorVault` | `[b"sponsor", config]` | reserved USDC account for on-chain sponsorship |
| `BonusVault` | `[b"bonus_vault", config]` | USDC backing the one-time signup credit |
| `Market` | `[b"market", window_id.to_le_bytes()]` | one per 15-min window: oracle record, shares, costs |
| `Pool` | `[b"pool", market]` | AMM reserves and fee accounting |
| `PoolVault` | `[b"pool_vault", market]` | program-owned USDC vault (authority = `Pool`) |
| `Position` | `[b"position", market, user]` | per user per window: up/down shares, cost, bonus cost, claimed |
| `LpPosition` | `[b"lp", pool, user]` | LP share balance in one pool |
| `BonusCredit` | `[b"bonus", user]` | one-time signup credit (granted / remaining) |

### 4.2 Market state machine

```
[crank: open_window]        [user: buy/sell]          [crank: settle_window]     [user: claim]
  Uninitialized ──► Open ───────────────────────► Settled(Up|Down|Push) ─────► position.claimed
  captures Pyth OPEN price   100 bps fee split     captures Pyth CLOSE price   winners paid $1/share
                                                   push: full refund
```

`MarketStatus` is `Uninitialized → Open → Settled`; `Outcome` is
`Pending → Up | Down | Push`. Claiming is tracked per `Position`, not on the
market.

- **Open** only between `window_start` and `window_start + 900`.
- `window_id = unix_ts / 900` — predictable, no init race.
- Cranks are **permissionless**; the keeper runs them automatically.

### 4.3 Instructions

| # | Instruction | Who | Notes |
|---|---|---|---|
| 1 | `initialize_config(...)` | admin | one-time: fee split, feed, mint, PDAs, bonus amount |
| 2 | `open_window(window_id)` | anyone | posts Pyth update → stores `open_price`, creates pool + vault |
| 3 | `buy(side, amount_in)` | user | USDC in → shares out at AMM price; fee split; sponsored fee payer; closed 45s before end |
| 4 | `settle_window(window_id)` | anyone | posts Pyth update → `close_price` → Higher/Lower/Push |
| 5 | `claim()` | user | winners: `$1 × shares`; push: stake refunded |
| 6 | `add_liquidity(amount)` | LP | LP shares, 1:1 with USDC |
| 7 | `sell(side, shares)` | user | early exit at the marginal price |
| 8 | `remove_liquidity(amount)` | LP | withdraw behind the payout obligation |
| 9 | `collect_fees()` | admin | flush pending treasury slice |
| 10 | `set_policy(cutoff, ramp, span)` | admin | create/update the `Policy` PDA |
| 11 | `buy_with_bonus(side, amount_in)` | user | spend the signup credit; same AMM/fee path as `buy` |
| 12 | `claim_bonus()` | user | open the one-time `BonusCredit` PDA (bet-only, never withdrawable) |

### 4.4 AMM

```
amm/
├── mod.rs    → trait Amm { quote(); swap(); add(); remove(); }
└── fpmm.rs   → fixed-product binary AMM (the pricing engine)
```

The pool holds `reserve` USDC and owes $1 per winning share. Every fill
preserves `reserve ≥ up_shares` and `reserve ≥ down_shares`, and the minted
amount is capped by the real post-trade slack, so a large bet can never make
the pool insolvent — it simply moves the marginal price toward $1.

### 4.5 Oracle rules

- Pyth **pull oracle** — each crank posts a signed price update.
- Store `open_price` / `close_price` as `(i64, i32 expo)` in `Market`.
- `close > open → Higher` · `close < open → Lower` · `equal → Push`.
- Chart data may come from Hermes; **settlement is always on-chain Pyth**.

### 4.6 Gas sponsorship

- Sponsor keypair is the **fee payer** on user transactions; the user still signs.
- Guards: `/api/sponsor` only co-signs allowlisted Kerno instructions (plus
  compute budget and USDC ATA creation), caps the transaction at 4 KiB, and
  rate-limits per IP (12/min). See `docs/sponsorship.md`.
- On first connect the app sends 0.02 devnet SOL and $100 devnet USDC, so a fresh
  wallet can trade immediately. The program also has a separate one-time $100
  bet-only credit (`claim_bonus` / `buy_with_bonus`), exercised by the e2e.

---

## 5. Repo structure

```
kerno/
├── BUILD_PLAN.md
├── README.md
├── programs/kerno/            ← on-chain program
│   └── src/
│       ├── lib.rs
│       ├── state.rs           (Config, Policy, Market, Pool, Position, LpPosition, BonusCredit, enums)
│       ├── errors.rs
│       ├── events.rs
│       ├── instructions/      (one file per instruction)
│       └── amm/               (trait + fpmm)
├── frontend/                  ← Next.js app + landing
│   ├── app/                   (/, /markets, /portfolio, /positions, /docs)
│   ├── components/            (SiteHeader, OrderPanel, RoundDock, drawers, …)
│   └── lib/                   (kerno client, fpmm quotes, activity)
├── scripts/
│   ├── keeper.ts              (open / seed / settle, aligned to :00/:15/:30/:45)
│   ├── keeper-supervisor.ts   (restart wrapper used by the hosted deploy)
│   ├── e2e.ts                 (full lifecycle on devnet)
│   ├── verify-live.ts         (buy → settle → claim against the live app client)
│   ├── verify-sponsor.ts      (exercises /api/sponsor co-signing)
│   ├── frontend-smoke.ts      (read-only client smoke test)
│   ├── ci-build.ps1 / deploy.ps1
│   └── fix-jito-web3.cjs      (postinstall dependency fix)
└── docs/
    ├── audit-notes.md
    ├── devnet-wallets.md
    ├── keeper-runbook.md
    ├── pyth-integration.md
    ├── rpc-providers.md
    ├── sponsorship.md
    ├── submission-checklist.md
    └── trading-window-policy.md
```

**Tooling:** Rust stable, Solana CLI, Anchor, Node 20+, npm.

---

## 6. Milestones

| Sprint | Deliverable | Status |
|---|---|---|
| S0 · Foundation | Tooling, repo, devnet wallets, Pyth feed | done |
| S1 · Core loop | Config, open/buy/settle/claim, FPMM, events, unit tests | done |
| S2 · Economics | Fee split, Treasury, gas sponsorship, sell, remove_liquidity, collect_fees, policy PDA | done |
| S3 · Audit & hardening | Full test suite, threat model, checked math, idempotent cranks, keeper soak | done |
| S4 · App | Trade page, portfolio, positions, wallet flows, responsive pass | done |
| S5 · Landing | Hero-only page, responsive pass, SEO basics | done |
| S6 · Artifacts | README, pitch video, tech video, submission | in progress |

---

## 7. Testing strategy

1. **Rust unit tests** — fee math, AMM quote math, push/refund, state guards.
2. **Devnet e2e** (`scripts/e2e.ts`) — policy, bonus credit, cash + credit buys,
   sponsorship, sell, liquidity, fees, settle → claim.
3. **Live verification** (`scripts/verify-live.ts`, `scripts/verify-sponsor.ts`,
   `scripts/frontend-smoke.ts`) — the client path against the deployed program.
4. **Audit checklist** (`docs/audit-notes.md`) — signer/PDA checks, checked
   arithmetic, owner checks, CPI safety, fee invariants, double-settle/claim.
5. **Keeper soak** — multiple windows, alignment and failure recovery.
6. **Edge cases** — buys at the window edges; settle twice; claim twice; push;
   one-sided book.
7. **Frontend QA** — zero-SOL wallet bets on a phone viewport; countdown
   accuracy; correct payout on claim.

---

## 8. Submission checklist

- [ ] Registered and logged in on hackathons.solana.com
- [ ] GitHub repo linked with a clean README
- [ ] Live app demo URL on devnet
- [ ] Landing page URL
- [ ] Pitch video ≤ 3 min
- [ ] Technical video ≤ 5 min
- [ ] Sponsor track only if genuinely eligible (Kerno uses a custom FPMM)
- [ ] Team members invited (if any)

---

## 9. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Devnet RPC flaky | Demo fails live | OrbitFlare endpoint + retry logic in keeper and client |
| Keeper process dies | Windows look dead | Supervisor restarts it; cranks stay permissionless (CLI) even if the keeper is down |
| Small pool, low volume | Both sides sit near 50¢ | Pool seeded at $2k so each bet visibly moves price |
| Gas sponsor drained | Sponsorship off | Instruction allowlist + 4 KiB cap; 12 sponsorships/min per IP |
| Pyth devnet receiver mismatch | Crank fails | Feed ID verified per cluster and stored in `.env` |
| Judges test at odd hours | Empty windows | Keeper runs 24/7 |

---

## 10. Conventions

- Fee constants in bps: `fee_bps=100, lp_bps=50, treasury_bps=50`.
- All user-facing times in **UTC** with a live countdown.
- Events emitted for every state change.
- Cranks are **idempotent-safe** — re-running is a clean error, never a double settle.
- Never hardcode keypairs — `.env.example` only.
- Commit style: `feat(program): …`, `feat(app): …`, `fix(scripts): …`.

---

## 11. Success criteria

| Metric | Target |
|---|---|
| Backend complete + audited | ✅ |
| App (desktop + mobile) | bet and claim unaided on both |
| Landing page | published and responsive |
| Main-track submission | submitted before Dec 15, 2026 |
