# KERNO — Build Plan

> **Kerno** — a 15-minute BTC up/down prediction market on Solana.
> Hackathon: *Perps and Prediction Markets* (Solana Foundation) · Deadline: **Dec 8, 2026, 4:00pm ET**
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
| Gas | **Platform-sponsored** — users need no SOL; first connect also receives 0.1 devnet SOL |
| Push rule | `close == open` → full stake refund |
| Brand accent | **`#ed6332`** orange (hover `#ff8961`, dark text `#1b0b05`) |
| Display font | **Fraunces** (self-hosted, `--font-display`) |
| UI font | **Space Grotesk** for small labels; **Onest** for body and CTAs |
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
| Display | **Fraunces** | Hero headline, section titles, large numbers |
| UI / labels | **Space Grotesk** | Eyebrows, countdowns, small captions, numeric labels |
| Body / CTA | **Onest** | Paragraphs, buttons, drawer copy |

- Fonts are self-hosted through `next/font` — zero layout shift.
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

1. **Header** — centred wordmark, no Launch App button.
2. **Hero** — headline, subhead, primary CTA into `/markets`.
3. **Powered by** — single-row marquee (Solana, Pyth, CoinMarketCap, OrbitFlare)
   inside the hero, behind the beams.

Sections below the hero remain in the repo but are not rendered.

### 3.3 App

| Route | Content |
|---|---|
| `/markets` | Window header + UTC countdown · live BTC chart · Higher/Lower order panel · payout and fee preview · positions · round dock (All calls / Round results) |
| `/portfolio` | Net Worth card with Deposit/Withdraw · Assets / Activities tabs · real 24h PnL · Solana-branded SOL asset |
| `/positions` | Open positions, settled winners, claim flow |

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
| `Config` | `[b"config"]` | authority, pyth_feed_id, usdc_mint, fee_bps, lp_bps, treasury_bps, sponsor flag |
| `Policy` | `[b"policy", config]` | trade cutoff and fee policy, kept out of `Config` so its layout stays frozen |
| `Treasury` | `[b"treasury", config]` | USDC token account for platform fees |
| `SponsorVault` | `[b"sponsor", config]` | reserve for gas sponsorship |
| `Market` | `[b"market", window_id.to_le_bytes()]` | one per 15-min window |
| `Pool` | `[b"pool", market]` | AMM reserves / program-owned USDC vault |
| `Position` | `[b"position", market, user]` | per user per window: up_shares, down_shares, cost, claimed |

### 4.2 Market state machine

```
[crank: open_window]        [user: buy/sell]          [crank: settle_window]     [user: claim]
  Uninitialized ──► Open/Trading ───────────────► Settled(Up|Down|Push) ─────► position closed
  captures Pyth OPEN price   100 bps fee split     captures Pyth CLOSE price   winners paid $1/share
                                                   push: full refund
```

- **Open** only between `window_start` and `window_start + 900`.
- `window_id = unix_ts / 900` — predictable, no init race.
- Cranks are **permissionless**; the keeper runs them automatically.

### 4.3 Instructions

| # | Instruction | Who | Notes |
|---|---|---|---|
| 1 | `initialize_config(...)` | admin | one-time |
| 2 | `open_window(window_id)` | anyone | posts Pyth update → stores `open_price` |
| 3 | `buy(side, amount_in)` | user | USDC in → shares out at AMM price; fee split; sponsored fee payer; closed 45s before end |
| 4 | `settle_window(window_id)` | anyone | posts Pyth update → `close_price` → Higher/Lower/Push |
| 5 | `claim()` | user | winners: `$1 × shares`; push: stake refunded |
| 6 | `add_liquidity()` | LP | LP shares, 1:1 with USDC |
| 7 | `sell(side, shares)` | user | early exit at the marginal price |
| 8 | `remove_liquidity(amount)` | LP | withdraw behind the payout obligation |
| 9 | `collect_fees()` | admin | flush pending treasury slice |
| 10 | `set_policy(cutoff, ramp, span)` | admin | create/update the `Policy` PDA |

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
- Store `open_price` / `close_price` as `(i64, u8 expo)` in `Market`.
- `close > open → Higher` · `close < open → Lower` · `equal → Push`.
- Chart data may come from Hermes; **settlement is always on-chain Pyth**.

### 4.6 Gas sponsorship

- Sponsor keypair is the **fee payer** on user transactions; the user still signs.
- Guards: sponsor only transactions with `amount_in > 0`; per-wallet rate cap.
- On first connect the app sends 0.1 devnet SOL and $100 devnet USDC, so a fresh
  wallet can trade immediately.

---

## 5. Repo structure

```
kerno/
├── BUILD_PLAN.md
├── README.md
├── programs/kerno/            ← on-chain program
│   └── src/
│       ├── lib.rs
│       ├── state.rs           (Config, Policy, Market, Pool, Position, enums)
│       ├── errors.rs
│       ├── events.rs
│       ├── instructions/      (one file per instruction)
│       └── amm/               (trait + fpmm)
├── frontend/                  ← Next.js app + landing
│   ├── app/                   (/, /markets, /portfolio, /positions)
│   ├── components/            (SiteHeader, OrderPanel, RoundDock, drawers, …)
│   └── lib/                   (kerno client, fpmm quotes, activity)
├── scripts/
│   ├── setup-devnet.ts
│   ├── keeper.ts              (open / seed / settle, aligned to :00/:15/:30/:45)
│   └── e2e.ts                 (full lifecycle on devnet)
└── docs/
    ├── audit-notes.md
    ├── trading-window-policy.md
    └── submission-checklist.md
```

**Tooling:** Rust stable, Solana CLI, Anchor, Node 20+, pnpm.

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
2. **TS integration** — full lifecycle against a local validator.
3. **Devnet e2e** (`scripts/e2e.ts`) — open → buy both sides → settle → claim.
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
| Keeper process dies | Windows look dead | Restart wrapper; permissionless UI crank buttons |
| Small pool, low volume | Both sides sit near 50¢ | Pool seeded at $2k so each bet visibly moves price |
| Gas sponsor drained | Sponsorship off | Sponsor only `amount_in > 0`; per-wallet rate cap |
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
| App (desktop + mobile) | ✅ bet and claim unaided on both |
| Landing page | ✅ published and responsive |
| Main-track submission | ✅ before Dec 8, 2026 |
