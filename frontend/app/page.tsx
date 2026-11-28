import Link from "next/link";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock,
  Gift,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Zap,
} from "lucide-react";
import LiveRoundCard from "@/components/landing/LiveRoundCard";

const STEPS = [
  {
    n: "01",
    icon: Clock,
    title: "The clock opens a window.",
    body: "Every fifteen minutes a new Bitcoin market appears on Solana. It writes down a starting price and starts the countdown. Nothing to join, nothing to wait for.",
  },
  {
    n: "02",
    icon: TrendingUp,
    title: "You take a side.",
    body: "Up or down. The on-chain curve prices both sides live, so there is always a fill. Hit one button — the sponsor pays the network fee and you sign.",
  },
  {
    n: "03",
    icon: ShieldCheck,
    title: "The price settles it.",
    body: "At zero, a Pyth BTC/USD close is posted on-chain. Winners collect a dollar a share. Anyone can crank the close; nobody can choose the outcome.",
  },
] as const;

const FAQ = [
  {
    q: "Do I need SOL to trade?",
    a: "No. Kerno's sponsor wallet is the fee payer on every buy, sell and claim. You only sign. A wallet with exactly zero SOL can trade normally.",
  },
  {
    q: "What does the $100 signup credit actually do?",
    a: "It is bet-only credit for the Bitcoin market. You can stake it and win real USDC, but the credit itself can never be withdrawn. On a push, the credit slice goes back to the bonus vault — not your wallet.",
  },
  {
    q: "Who decides if BTC went up or down?",
    a: "The Pyth BTC/USD price published at the end of the window. The contract compares it to the recorded opening price. There is no admin decision in the outcome.",
  },
  {
    q: "Where does the 1% fee go?",
    a: "Half stays in the pool for liquidity providers, half goes to the treasury. The treasury's job is to keep paying gas so traders pay nothing.",
  },
  {
    q: "Can I leave before the window closes?",
    a: "Yes. Sell your shares at any time at the live curve price, with the same 1% fill fee. There is no lock-up.",
  },
] as const;

export default function LandingPage() {
  return (
    <div className="lp">
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="lp-hero">
        <div className="lp-hero-glow" aria-hidden="true" />
        <div className="shell lp-hero-inner">
          <div className="lp-hero-copy">
            <span className="lp-kicker">
              <span className="lp-kicker-dot" /> Live on devnet · a new round every 15 minutes
            </span>

            <h1 className="lp-h1">
              Bitcoin never stops.
              <br />
              <span>Neither does the market.</span>
            </h1>

            <p className="lp-lede">
              Up or down, every quarter hour. Pick a side on Solana, let the
              Pyth close settle it, and pay nothing for gas — Kerno covers it.
            </p>

            <div className="lp-hero-actions">
              <Link href="/trade" className="lp-btn-primary">
                Launch app <ArrowUpRight size={16} strokeWidth={2.6} />
              </Link>
              <a href="#how" className="lp-btn-ghost">
                See how it works <ArrowRight size={15} strokeWidth={2.3} />
              </a>
            </div>

            <div className="lp-hero-note">
              <span><Check size={13} /> $0 gas</span>
              <span><Check size={13} /> $100 signup credit</span>
              <span><Check size={13} /> Self-custodial</span>
            </div>
          </div>

          <div className="lp-hero-art">
            <div className="lp-orbit" aria-hidden="true" />
            <LiveRoundCard />
          </div>
        </div>
      </section>

      {/* ── Static fact rail (not a marquee) ─────────────────────────── */}
      <div className="shell">
        <div className="lp-facts">
          {[
            ["15 min", "Round length"],
            ["Pyth", "BTC/USD close"],
            ["1%", "Fee per fill"],
            ["$0", "Gas, always"],
          ].map(([v, k]) => (
            <div className="lp-fact" key={k}>
              <b>{v}</b>
              <span>{k}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── How it works ─────────────────────────────────────────────── */}
      <section className="lp-section" id="how">
        <div className="shell">
          <div className="lp-head">
            <span className="lp-eyebrow">01 / How it works</span>
            <h2>One round, start to finish.</h2>
            <p>
              The whole loop fits inside a quarter hour — then a fresh window
              opens and the clock resets.
            </p>
          </div>
          <div className="lp-steps">
            {STEPS.map((s) => {
              const Icon = s.icon;
              return (
                <article className="lp-step" key={s.n}>
                  <div className="lp-step-top">
                    <span className="lp-step-n">{s.n}</span>
                    <Icon size={22} strokeWidth={2.2} />
                  </div>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Bento ────────────────────────────────────────────────────── */}
      <section className="lp-section lp-section-tint">
        <div className="shell">
          <div className="lp-head lp-head-row">
            <div>
              <span className="lp-eyebrow">02 / Why Kerno</span>
              <h2>Built around the clock.</h2>
            </div>
            <p>
              No order book to watch, no wallet to fund, no committee to trust.
              Just a price and a timer.
            </p>
          </div>

          <div className="lp-bento">
            <article className="lp-tile lp-tile-wide">
              <div className="lp-tile-icon"><Activity size={18} strokeWidth={2.3} /></div>
              <h3>Always a price.</h3>
              <p>
                A fixed-product curve quotes UP and DOWN continuously. The
                more one side is bought, the more expensive it gets.
              </p>
              <div className="lp-quote">
                <div><span>UP</span><b className="up">$0.50</b></div>
                <div><span>DOWN</span><b className="down">$0.50</b></div>
                <div><span>Balanced pool</span><b>$1.00</b></div>
              </div>
            </article>

            <article className="lp-tile">
              <div className="lp-tile-icon"><Zap size={18} strokeWidth={2.3} /></div>
              <h3>Gas is ours.</h3>
              <p>The sponsor signs as fee payer. Your wallet needs no SOL — ever.</p>
              <span className="lp-tile-tag">$0 SOL</span>
            </article>

            <article className="lp-tile">
              <div className="lp-tile-icon"><Gift size={18} strokeWidth={2.3} /></div>
              <h3>$100 to begin.</h3>
              <p>New wallets get bet-only credit on the Bitcoin market. Win real USDC with it.</p>
              <span className="lp-tile-tag">Bet-only</span>
            </article>

            <article className="lp-tile lp-tile-wide">
              <div className="lp-tile-icon"><Lock size={18} strokeWidth={2.3} /></div>
              <h3>Settled by code, not opinion.</h3>
              <p>
                The close is a verified Pyth price update posted in the same
                transaction as settlement. The outcome is arithmetic.
              </p>
              <div className="lp-flow">
                <span>Pyth close</span><ArrowRight size={13} /><span>On-chain check</span><ArrowRight size={13} /><span>Payout</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* ── Numbers ──────────────────────────────────────────────────── */}
      <section className="lp-section">
        <div className="shell">
          <div className="lp-numbers">
            <div><b>15m</b><span>Every window</span></div>
            <div><b>2</b><span>Sides, no more</span></div>
            <div><b>0.5%</b><span>To LPs per fill</span></div>
            <div><b>0.5%</b><span>To the gas treasury</span></div>
          </div>
        </div>
      </section>

      {/* ── Terminal teaser ──────────────────────────────────────────── */}
      <section className="lp-section lp-section-tint">
        <div className="shell lp-split">
          <div className="lp-split-copy">
            <span className="lp-eyebrow">03 / The terminal</span>
            <h2>A small desk for a very short market.</h2>
            <p>
              One live round, two sides, and everything you need to decide in
              one screen. The chart is the actual curve — not a candle from
              somewhere else.
            </p>
            <div className="lp-checks">
              <span><Check size={14} /> Live UP / DOWN curve</span>
              <span><Check size={14} /> Round results and calls</span>
              <span><Check size={14} /> One-tap claims</span>
            </div>
            <Link href="/trade" className="lp-btn-primary">
              Open the terminal <ArrowUpRight size={16} strokeWidth={2.6} />
            </Link>
          </div>

          <div className="lp-mock" aria-hidden="true">
            <div className="lp-mock-bar">
              <span>BTC / USD</span>
              <span className="lp-mock-live">● LIVE</span>
            </div>
            <div className="lp-mock-price">$63,105 <small>strike</small></div>
            <div className="lp-mock-chart">
              <svg viewBox="0 0 400 130" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="lpArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgba(33,210,237,0.28)" />
                    <stop offset="100%" stopColor="rgba(33,210,237,0)" />
                  </linearGradient>
                </defs>
                <path d="M0 84 C30 78 48 90 74 76 S118 58 146 66 S190 88 218 70 S262 44 292 56 S340 80 400 48 L400 130 L0 130 Z" fill="url(#lpArea)" />
                <path d="M0 84 C30 78 48 90 74 76 S118 58 146 66 S190 88 218 70 S262 44 292 56 S340 80 400 48" fill="none" stroke="#21d2ed" strokeWidth="2" />
              </svg>
            </div>
            <div className="lp-mock-sides">
              <div>
                <span><ArrowUp size={11} strokeWidth={2.8} /> UP</span>
                <b>$0.50</b>
              </div>
              <div>
                <span><ArrowDown size={11} strokeWidth={2.8} /> DOWN</span>
                <b>$0.50</b>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────── */}
      <section className="lp-section">
        <div className="shell lp-faq">
          <div className="lp-faq-aside">
            <span className="lp-eyebrow">04 / Questions</span>
            <h2>The useful details.</h2>
            <p>Everything you need before the first round. The terminal has the live numbers.</p>
          </div>
          <div className="lp-faq-list">
            {FAQ.map((item, i) => (
              <details key={item.q} className="lp-faq-item" open={i === 0}>
                <summary>
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  <b>{item.q}</b>
                  <ChevronDown size={17} />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── Closing CTA ──────────────────────────────────────────────── */}
      <section className="lp-cta">
        <div className="shell lp-cta-inner">
          <div>
            <span className="lp-eyebrow">The next window is already coming</span>
            <h2>Fifteen minutes is all it takes.</h2>
          </div>
          <Link href="/trade" className="lp-btn-primary">
            Launch app <ArrowUpRight size={16} strokeWidth={2.6} />
          </Link>
        </div>
      </section>

      <div className="shell lp-foot-note">
        <span><CircleDollarSign size={13} /> USDC on Solana</span>
        <span><Sparkles size={13} /> Pyth pull oracle</span>
        <span><ShieldCheck size={13} /> Self-custodial</span>
      </div>
    </div>
  );
}
