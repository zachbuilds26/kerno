import Link from "next/link";
import {
  ArrowDown,
  ArrowUpRight,
  CircleDollarSign,
  Clock,
  Gift,
  ShieldCheck,
  Wallet,
  Zap,
} from "lucide-react";
import HeroDial from "@/components/landing/HeroDial";
import Faq from "@/components/landing/Faq";
import { BrandMark } from "@/components/Brand";

const STATS = [
  ["$0", "Gas per trade — sponsored"],
  ["15m", "Round length, every window"],
  ["1%", "Fill fee · 0.5% LP / 0.5% treasury"],
  ["$100", "Signup credit, bet-only"],
];

const STEPS = [
  {
    n: "01",
    kicker: "Choose",
    title: "Pick the quarter hour.",
    body: "A new Bitcoin market opens every 15 minutes. It records a strike at the open and asks one question: is BTC higher or lower when the clock hits zero?",
    meta: "Continuous windows · UTC aligned",
    art: "market",
  },
  {
    n: "02",
    kicker: "Commit",
    title: "Take a side.",
    body: "One press and your call is locked in at the live curve price. No order book, no counterparty hunt, no wallet gas — Kerno pays the fee, you only sign.",
    meta: "One tap · $0 SOL",
    art: "commit",
  },
  {
    n: "03",
    kicker: "Settle",
    title: "Let the close decide.",
    body: "At the window end a permissionless crank posts the Pyth BTC/USD close on-chain. Winners take $1 per winning share, instantly, from the pool.",
    meta: "Pyth close · permissionless",
    art: "settle",
  },
] as const;

const FEATURES = [
  {
    act: "01",
    title: ["Two sides.", "One press."],
    body: "Pick higher or lower. The curve prices both sides continuously, so there is always a fill — no book to cross, no maker to wait for.",
    keys: ["One-tap UP/DOWN", "Always liquid", "Live pricing"],
    art: "sides",
  },
  {
    act: "02",
    title: ["Leave when", "you like."],
    body: "Change your mind before the close and sell at the live curve value. Your shares are yours; the exit is one press away.",
    keys: ["Cash out anytime", "No lock-up", "Same 1% fill"],
    art: "exit",
  },
  {
    act: "03",
    title: ["Be the", "house."],
    body: "Deposit USDC into the pool that backs every round and earn half of the fill fee. The house here is not a company — it is a pool anyone can join.",
    keys: ["Join the pool", "Earn 50 bps", "Open to all"],
    art: "house",
  },
  {
    act: "04",
    title: ["Gas is", "on us."],
    body: "Kerno sponsors the network fee on every trade, sale and claim. Your wallet never needs SOL — a $0 balance is enough to trade.",
    keys: ["$0 SOL", "Sponsor fee payer", "Treasury funded"],
    art: "gas",
  },
  {
    act: "05",
    title: ["$100 on", "the house."],
    body: "A new wallet can claim $100 of bet-only credit on the Bitcoin market. Stake it, win real USDC, and never risk your own deposit to start.",
    keys: ["Bet-only credit", "Never withdrawable", "Refunded on push"],
    art: "bonus",
  },
  {
    act: "06",
    title: ["Settled", "by code."],
    body: "The Pyth close is verified on-chain and the outcome is deterministic. Anyone can crank the settle; nobody can pick the winner.",
    keys: ["Pyth pull oracle", "Permissionless", "Self-custodial"],
    art: "settle",
  },
] as const;

const SPEC = [
  ["Runs on", "Solana · devnet preview"],
  ["Payouts", "Automatic, on the closing price"],
  ["Prices", "Pyth BTC/USD, pulled on-chain"],
  ["Round length", "15 minutes, aligned to UTC"],
  ["Money", "USDC on Solana"],
  ["Gas", "$0 — sponsored by Kerno"],
  ["Fees", "1% per fill · 0.5% LP / 0.5% treasury"],
  ["Custody", "Self-custodial · only you can claim"],
] as const;

function StepArt({ kind }: { kind: string }) {
  if (kind === "market") {
    return (
      <div className="art-frame">
        <span className="corner tl" />
        <span className="corner tr" />
        <span className="corner bl" />
        <span className="corner br" />
        <svg viewBox="0 0 200 150" aria-hidden="true">
          <rect x="16" y="12" width="168" height="126" rx="4" fill="none" stroke="rgba(244,241,234,0.08)" />
          <rect x="26" y="22" width="46" height="12" rx="2" fill="rgba(244,241,234,0.05)" />
          <text x="32" y="31" fontSize="6" fill="rgba(244,241,234,0.5)" fontFamily="monospace">₿ BTC</text>
          <text x="172" y="31" fontSize="6" fill="rgba(244,241,234,0.3)" fontFamily="monospace" textAnchor="end">15 MIN</text>
          <line x1="26" y1="46" x2="174" y2="46" stroke="rgba(244,241,234,0.06)" />
          <text x="26" y="66" fontSize="9" fill="rgba(244,241,234,0.72)" fontFamily="system-ui">BTC above the open?</text>
          <rect x="26" y="78" width="148" height="18" rx="3" fill="none" stroke="rgba(244,241,234,0.08)" />
          <rect x="26" y="78" width="82" height="18" rx="3" fill="rgba(33,210,237,0.16)" />
          <text x="67" y="90" fontSize="7" fill="#21d2ed" fontFamily="monospace" textAnchor="middle">56% UP</text>
          <rect x="26" y="104" width="70" height="22" rx="3" fill="rgba(33,210,237,0.1)" stroke="rgba(33,210,237,0.3)" />
          <rect x="104" y="104" width="70" height="22" rx="3" fill="rgba(255,91,71,0.06)" stroke="rgba(255,91,71,0.24)" />
          <text x="61" y="118" fontSize="7" fill="#21d2ed" fontFamily="monospace" textAnchor="middle">UP</text>
          <text x="139" y="118" fontSize="7" fill="#ff5b47" fontFamily="monospace" textAnchor="middle">DOWN</text>
        </svg>
      </div>
    );
  }
  if (kind === "commit") {
    return (
      <div className="art-frame">
        <span className="corner tl" />
        <span className="corner tr" />
        <span className="corner bl" />
        <span className="corner br" />
        <svg viewBox="0 0 200 150" aria-hidden="true">
          <circle cx="100" cy="72" r="44" fill="none" stroke="rgba(244,241,234,0.08)" />
          <circle cx="100" cy="72" r="44" fill="none" stroke="#21d2ed" strokeWidth="2" pathLength="100" strokeDasharray="56 44" strokeLinecap="round" transform="rotate(-90 100 72)" />
          <text x="100" y="68" textAnchor="middle" fontSize="19" fontWeight="700" fill="rgba(244,241,234,0.92)" fontFamily="monospace">56%</text>
          <text x="100" y="82" textAnchor="middle" fontSize="6" fill="rgba(244,241,234,0.4)" fontFamily="monospace" letterSpacing="0.14em">UP</text>
          <line x1="30" y1="128" x2="170" y2="128" stroke="rgba(244,241,234,0.06)" />
          <text x="100" y="141" textAnchor="middle" fontSize="6" fill="rgba(244,241,234,0.32)" fontFamily="monospace" letterSpacing="0.12em">POSITION COMMITTED</text>
        </svg>
      </div>
    );
  }
  return (
    <div className="art-frame">
      <span className="corner tl" />
      <span className="corner tr" />
      <span className="corner bl" />
      <span className="corner br" />
      <svg viewBox="0 0 200 150" aria-hidden="true">
        <rect x="28" y="16" width="144" height="118" rx="4" fill="none" stroke="rgba(244,241,234,0.08)" />
        <line x1="28" y1="42" x2="172" y2="42" stroke="rgba(244,241,234,0.06)" />
        <text x="100" y="33" textAnchor="middle" fontSize="6" fill="rgba(244,241,234,0.4)" fontFamily="monospace" letterSpacing="0.14em">SETTLEMENT</text>
        <circle cx="100" cy="78" r="20" fill="none" stroke="#21d2ed" strokeWidth="1.5" />
        <path d="M91 78l6 6 13-13" fill="none" stroke="#21d2ed" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="100" y="112" textAnchor="middle" fontSize="6" fill="rgba(244,241,234,0.4)" fontFamily="monospace">PYTH CLOSE CONFIRMED</text>
        <text x="100" y="124" textAnchor="middle" fontSize="6" fill="#21d2ed" fontFamily="monospace">$1.00 / WINNING SHARE</text>
      </svg>
    </div>
  );
}

function FeatureArt({ kind }: { kind: string }) {
  const label: Record<string, string> = {
    sides: "TWO-SIDED CURVE",
    exit: "LIVE EXIT",
    house: "LP POOL",
    gas: "FEE RECEIPT",
    bonus: "SIGNUP CREDIT",
    settle: "DETERMINISTIC",
  };
  return (
    <svg viewBox="0 0 150 120" aria-hidden="true">
      <text x="75" y="12" textAnchor="middle" fontSize="6" fill="rgba(244,241,234,0.3)" fontFamily="monospace" letterSpacing="0.12em">
        {label[kind] ?? "KERNO"}
      </text>
      <line x1="14" y1="22" x2="136" y2="22" stroke="rgba(244,241,234,0.07)" />

      {kind === "sides" && (
        <>
          <rect x="20" y="34" width="52" height="66" rx="3" fill="rgba(33,210,237,0.1)" stroke="rgba(33,210,237,0.3)" />
          <text x="46" y="62" textAnchor="middle" fontSize="16" fill="#21d2ed" fontFamily="system-ui">↑</text>
          <text x="46" y="80" textAnchor="middle" fontSize="7" fill="#21d2ed" fontFamily="monospace">UP</text>
          <text x="46" y="91" textAnchor="middle" fontSize="6" fill="rgba(244,241,234,0.35)" fontFamily="monospace">56%</text>
          <rect x="78" y="34" width="52" height="66" rx="3" fill="rgba(255,91,71,0.06)" stroke="rgba(255,91,71,0.24)" />
          <text x="104" y="62" textAnchor="middle" fontSize="16" fill="#ff5b47" fontFamily="system-ui">↓</text>
          <text x="104" y="80" textAnchor="middle" fontSize="7" fill="#ff5b47" fontFamily="monospace">DOWN</text>
          <text x="104" y="91" textAnchor="middle" fontSize="6" fill="rgba(244,241,234,0.35)" fontFamily="monospace">44%</text>
        </>
      )}

      {kind === "exit" && (
        <>
          <rect x="20" y="34" width="110" height="28" rx="3" fill="rgba(244,241,234,0.03)" stroke="rgba(244,241,234,0.08)" />
          <text x="28" y="52" fontSize="7" fill="rgba(244,241,234,0.7)" fontFamily="monospace">40 shares · UP</text>
          <line x1="20" y1="74" x2="130" y2="74" stroke="rgba(244,241,234,0.06)" />
          <text x="20" y="92" fontSize="6" fill="rgba(244,241,234,0.3)" fontFamily="monospace">CURVE VALUE</text>
          <text x="130" y="92" textAnchor="end" fontSize="8" fill="#21d2ed" fontFamily="monospace">$31.60</text>
          <text x="20" y="108" fontSize="6" fill="rgba(33,210,237,0.75)" fontFamily="monospace">SELL ANYTIME →</text>
        </>
      )}

      {kind === "house" && (
        <>
          <rect x="20" y="34" width="110" height="14" rx="2" fill="rgba(244,241,234,0.05)" />
          <rect x="20" y="54" width="86" height="14" rx="2" fill="rgba(33,210,237,0.14)" />
          <rect x="20" y="74" width="62" height="14" rx="2" fill="rgba(244,241,234,0.03)" />
          <text x="26" y="44" fontSize="6" fill="rgba(244,241,234,0.4)" fontFamily="monospace">POOL RESERVE</text>
          <text x="26" y="64" fontSize="6" fill="#21d2ed" fontFamily="monospace">YOUR LP SHARES</text>
          <text x="20" y="104" fontSize="6" fill="rgba(244,241,234,0.3)" fontFamily="monospace">50 BPS OF EVERY FILL</text>
        </>
      )}

      {kind === "gas" && (
        <>
          <rect x="26" y="30" width="98" height="76" rx="3" fill="none" stroke="rgba(244,241,234,0.1)" />
          <text x="34" y="46" fontSize="6" fill="rgba(244,241,234,0.4)" fontFamily="monospace">NETWORK FEE</text>
          <text x="112" y="46" textAnchor="end" fontSize="7" fill="rgba(244,241,234,0.85)" fontFamily="monospace">$0.00</text>
          <line x1="34" y1="56" x2="112" y2="56" stroke="rgba(244,241,234,0.06)" />
          <text x="34" y="70" fontSize="6" fill="rgba(244,241,234,0.4)" fontFamily="monospace">PAID BY</text>
          <text x="112" y="70" textAnchor="end" fontSize="7" fill="#21d2ed" fontFamily="monospace">KERNO</text>
          <text x="34" y="92" fontSize="6" fill="rgba(244,241,234,0.25)" fontFamily="monospace">YOUR SOL BALANCE: ANY</text>
        </>
      )}

      {kind === "bonus" && (
        <>
          <rect x="26" y="32" width="98" height="70" rx="4" fill="rgba(33,210,237,0.06)" stroke="rgba(33,210,237,0.26)" />
          <text x="75" y="60" textAnchor="middle" fontSize="18" fontWeight="700" fill="#21d2ed" fontFamily="system-ui">$100</text>
          <text x="75" y="74" textAnchor="middle" fontSize="6" fill="rgba(244,241,234,0.55)" fontFamily="monospace" letterSpacing="0.1em">BET-ONLY CREDIT</text>
          <text x="75" y="90" textAnchor="middle" fontSize="5.5" fill="rgba(244,241,234,0.3)" fontFamily="monospace">NOT WITHDRAWABLE</text>
        </>
      )}

      {kind === "settle" && (
        <>
          <circle cx="42" cy="60" r="11" fill="none" stroke="rgba(244,241,234,0.18)" />
          <text x="42" y="63" textAnchor="middle" fontSize="7" fill="rgba(244,241,234,0.5)" fontFamily="monospace">1</text>
          <line x1="55" y1="60" x2="67" y2="60" stroke="rgba(33,210,237,0.4)" strokeDasharray="3 2" />
          <circle cx="78" cy="60" r="11" fill="none" stroke="rgba(33,210,237,0.4)" />
          <text x="78" y="63" textAnchor="middle" fontSize="7" fill="#21d2ed" fontFamily="monospace">2</text>
          <line x1="91" y1="60" x2="103" y2="60" stroke="rgba(33,210,237,0.4)" strokeDasharray="3 2" />
          <circle cx="114" cy="60" r="11" fill="none" stroke="#21d2ed" />
          <text x="114" y="63" textAnchor="middle" fontSize="7" fill="#21d2ed" fontFamily="monospace">3</text>
          <text x="42" y="88" textAnchor="middle" fontSize="5" fill="rgba(244,241,234,0.3)" fontFamily="monospace">ORACLE</text>
          <text x="78" y="88" textAnchor="middle" fontSize="5" fill="rgba(244,241,234,0.3)" fontFamily="monospace">CONTRACT</text>
          <text x="114" y="88" textAnchor="middle" fontSize="5" fill="rgba(244,241,234,0.3)" fontFamily="monospace">PAYOUT</text>
        </>
      )}
    </svg>
  );
}

export default function LandingPage() {
  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="hero">
        <div className="hero-grid-lines" aria-hidden="true" />
        <div className="hero-glow" aria-hidden="true" />
        <div className="shell hero-inner">
          <div className="stamp">
            <BrandMark size={26} />
            <div>
              Round One
              <br />
              <b>Every :00 · :15 · :30 · :45</b>
            </div>
          </div>

          <div className="hero-left">
            <div className="eyebrow">
              <span className="rule" />
              15-minute Bitcoin markets · Solana
            </div>

            <h1 className="hero-title">
              <span className="l1">Call the</span>
              <span className="l1">quarter hour.</span>
              <span className="l2">Before the clock does.</span>
            </h1>

            <p className="hero-sub">
              Bitcoin up or down, every fifteen minutes. One press to take a
              side, a Pyth close to settle it, and Kerno pays the gas — you need
              exactly $0 SOL.
            </p>

            <div className="cta-row">
              <Link href="/trade" className="cta-main">
                Launch app <ArrowUpRight size={15} strokeWidth={2.5} />
              </Link>
              <a href="#how" className="cta-ghost">
                How it works <ArrowDown size={14} />
              </a>
            </div>

            <div className="hero-trust">
              <span>
                <b>$0</b> gas
              </span>
              <span>
                <b>15m</b> rounds
              </span>
              <span>
                <b>1%</b> per fill
              </span>
              <span>
                <b>$100</b> signup credit
              </span>
            </div>
          </div>

          <div className="hero-right">
            <HeroDial />
          </div>
        </div>
      </section>

      {/* ── Stat band ────────────────────────────────────────────────── */}
      <div className="shell" style={{ paddingTop: 28, paddingBottom: 28 }}>
        <div className="stat-band">
          {STATS.map(([n, k]) => (
            <div className="stat" key={k}>
              <div className="stat-n">{n}</div>
              <div className="stat-k">{k}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── How it works ─────────────────────────────────────────────── */}
      <section className="section" id="how">
        <div className="shell">
          <div className="section-head">
            <div>
              <div className="eyebrow">
                <span className="rule" />
                02 · How it works
              </div>
              <h2 className="section-title">
                Three steps. <em>Before the clock runs out.</em>
              </h2>
            </div>
            <p className="section-sub">
              A window opens, you pick a side, the oracle closes it. The whole
              loop takes fifteen minutes — and then it starts again.
            </p>
          </div>

          <div className="steps">
            {STEPS.map((s) => (
              <article className="step reveal" key={s.n}>
                <div className="step-top">
                  <span className="step-kicker">{s.kicker}</span>
                  <span className="step-num">{s.n}</span>
                </div>
                <StepArt kind={s.art} />
                <h3>{s.title}</h3>
                <p>{s.body}</p>
                <div className="step-meta">{s.meta}</div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ─────────────────────────────────────────────────── */}
      <section className="section">
        <div className="shell">
          <div className="section-head">
            <div>
              <div className="eyebrow">
                <span className="rule" />
                03 · The floor
              </div>
              <h2 className="section-title">
                Built for the <em>next fifteen minutes.</em>
              </h2>
            </div>
            <p className="section-sub">
              No order books, no seed phrases, no gas anxiety. Just a clock, two
              sides, and a pool that always quotes.
            </p>
          </div>

          <div className="feature-grid">
            {FEATURES.map((f) => (
              <article className="feature reveal" key={f.act}>
                <div>
                  <div className="feature-act">ACT {f.act}</div>
                  <h3>
                    {f.title[0]} <em>{f.title[1]}</em>
                  </h3>
                  <p>{f.body}</p>
                  <div className="feature-keys">
                    {f.keys.map((k) => (
                      <span key={k}>{k}</span>
                    ))}
                  </div>
                </div>
                <div className="feature-art">
                  <FeatureArt kind={f.art} />
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ── Manifesto ────────────────────────────────────────────────── */}
      <section className="section">
        <div className="shell" style={{ maxWidth: 900 }}>
          <div style={{ textAlign: "center" }}>
            <div className="eyebrow" style={{ justifyContent: "center" }}>
              <span className="rule" />
              Manifesto
              <span className="rule" />
            </div>
            <blockquote
              style={{
                margin: "26px 0 0",
                fontFamily: "var(--font-serif)",
                fontStyle: "italic",
                fontSize: "clamp(26px, 3.8vw, 42px)",
                lineHeight: 1.25,
                letterSpacing: "-0.015em",
                color: "var(--ink)",
              }}
            >
              “Bitcoin doesn’t need a narrator. It needs a clock, a price, and a
              side. We built the quiet room where those three meet.”
            </blockquote>
            <div
              style={{
                marginTop: 26,
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: 10,
                color: "var(--faint)",
              }}
            >
              <BrandMark size={22} />
              <span className="label">Kerno · Tokyo / on-chain</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Architecture ─────────────────────────────────────────────── */}
      <section className="section">
        <div className="shell split">
          <div className="split-copy">
            <div className="eyebrow">
              <span className="rule" />
              04 · Architecture
            </div>
            <h2>
              Fast fills. <em>Only you can cash out.</em>
            </h2>
            <p>
              Every window is a Solana account with its own FPMM pool, vault and
              positions. Prices come from a Pyth pull update posted in the same
              transaction, and settlement is a permissionless crank — no admin
              key decides who wins.
            </p>
            <div className="footrule">
              <span>
                <b>Solana</b> · L1
              </span>
              <span>
                <b>Pyth</b> · pull oracle
              </span>
              <span>
                <b>FPMM</b> · on-chain curve
              </span>
            </div>
          </div>

          <div className="spec">
            <div className="spec-head">The basics</div>
            {SPEC.map(([k, v], i) => (
              <div className="spec-row" key={k}>
                <span className="n">{String(i + 1).padStart(2, "0")}</span>
                <span className="k">{k}</span>
                <span className="v">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────── */}
      <section className="section">
        <div className="shell faq-grid">
          <aside className="faq-aside">
            <div className="eyebrow">
              <span className="rule" />
              05 · Questions
            </div>
            <h2>
              Things people ask, <em>before they trade.</em>
            </h2>
            <p>
              Everything you need to know about Kerno, in plain language. Still
              curious? The terminal has the live numbers.
            </p>
            <div style={{ marginTop: 24 }}>
              <Link href="/trade" className="link-arrow">
                Open the terminal <ArrowUpRight size={12} />
              </Link>
            </div>
          </aside>
          <Faq />
        </div>
      </section>

      {/* ── CTA band ─────────────────────────────────────────────────── */}
      <section className="cta-band">
        <div className="shell cta-band-inner">
          <h2>
            The clock is always running. <em>Take a side.</em>
          </h2>
          <div className="actions">
            <span className="label">The floor is open</span>
            <Link href="/trade" className="cta-main">
              Launch app <ArrowUpRight size={15} strokeWidth={2.5} />
            </Link>
            <div
              style={{
                display: "flex",
                gap: 16,
                color: "var(--faint)",
                fontFamily: "var(--font-mono)",
                fontSize: 9,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
              }}
            >
              <span>
                <Zap size={11} style={{ verticalAlign: -1 }} /> $0 gas
              </span>
              <span>
                <Clock size={11} style={{ verticalAlign: -1 }} /> 15 min
              </span>
              <span>
                <Wallet size={11} style={{ verticalAlign: -1 }} /> USDC
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* tiny trust row for the icons used above */}
      <div className="shell" style={{ display: "none" }} aria-hidden="true">
        <Gift />
        <ShieldCheck />
        <CircleDollarSign />
      </div>
    </>
  );
}
