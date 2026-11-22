// Kerno landing page — public product pitch with the Verity token system.
// Static, no hooks. Linked from the trade page via NEXT_PUBLIC_LANDING_URL
// ("Back to site") and from the footer links below.
import Link from "next/link";

export default function LandingPage() {
  const facts = [
    "15-minute windows keyed to the Pyth BTC/USD close",
    "UP / DOWN, $1 = 1 share — the two outcomes sum to 1",
    "Paste your keypair; trade with $0 SOL (platform gas sponsorship)",
    "$100 signup credit on a new wallet — bet-only, not withdrawable",
    "1% per fill: 0.5% to LPs, 0.5% to the Treasury (funds gas)",
  ];
  return (
    <main className="app" style={{ maxWidth: 960, margin: "0 auto", padding: 48 }}>
      {/* ── Hero ── */}
      <h1
        style={{
          fontFamily: "var(--font-onest)",
          fontSize: 52,
          fontWeight: 900,
          letterSpacing: "-0.02em",
          margin: 0,
          color: "#ffffff",
        }}
      >
        Kerno — the market never closes.
      </h1>
      <p
        style={{
          marginTop: 8,
          fontSize: 20,
          color: "var(--text-2)",
          maxWidth: 720,
        }}
      >
        Real-time Bitcoin up/down prediction markets on Solana — every window is
        15 minutes, settles itself, and always has someone trading.
      </p>

      {/* ── Quick facts ── */}
      <div
        className="panel reveal"
        style={{ marginTop: 40, padding: 16, display: "flex", flexDirection: "column", gap: 8 }}
      >
        <span className="label">What you get with Kerno</span>
        <ul style={{ paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
          {facts.map((f) => (
            <li key={f} style={{ display: "flex", gap: 8, color: "var(--text-2)" }}>
              <span className="up">●</span> {f}
            </li>
          ))}
        </ul>
      </div>

      {/* ── How it works ── */}
      <div style={{ display: "flex", gap: 16, marginTop: 24, flexWrap: "wrap" }}>
        <div className="panel reveal" style={{ flex: 1, minWidth: 300, padding: 16 }}>
          <h2 style={{ margin: 0, fontSize: 22 }}>How it works</h2>
          <ol style={{ display: "flex", flexDirection: "column", gap: 8, paddingLeft: 20, marginTop: 16 }}>
            <li>
              <span className="label">1 — Open a window</span>
              <p className="muted" style={{ fontSize: 13 }}>
                Every 15 minutes the Pyth OPEN update lands. Trades are live.
              </p>
            </li>
            <li>
              <span className="label">2 — Trade the market</span>
              <p className="muted" style={{ fontSize: 13 }}>
                On each side, $1 of USDC buys a share of an outcome — the AMM
                settles the price at all times, so you bet on movement.
              </p>
            </li>
            <li>
              <span className="label">3 — The clock settles the window</span>
              <p className="muted" style={{ fontSize: 13 }}>
                At window end a cranker verifies the Pyth CLOSE update — and the
                payouts clear instantly.
              </p>
            </li>
          </ol>
        </div>
        <div className="panel reveal" style={{ flex: 1, minWidth: 300, padding: 16 }}>
          <h2 style={{ margin: 0, fontSize: 22 }}>For holders of new wallets</h2>
          <p style={{ marginTop: 8, color: "var(--text-2)", fontSize: 13 }}>
            Paste your Solana keypair (the same format as{" "}
            <code style={{ color: "var(--text-1)" }}>wallets/demo.json</code>) and
            you get a $100 signup credit — purely bet credit on this market,
            never withdrawable. Smart money can take the spot.
          </p>
        </div>
      </div>

      {/* ── Try it ── */}
      <div className="panel reveal" style={{ marginTop: 32, padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="label">Try the terminal</span>
          <Link href="/">
            <button className="btn btn-primary">Kerno terminal</button>
          </Link>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
          Devnet: no capital, pasted keypair, 0 SOL. Watch the market run.
        </p>
      </div>

      {/* ── Footer ── */}
      <div style={{ marginTop: 32, padding: 16, borderTop: "1px solid var(--border)", display: "flex", gap: 16, justifyContent: "space-between", flexWrap: "wrap" }}>
        <p className="muted" style={{ fontSize: 12 }}>
          Kerno — the market never closes. 15-minute Bitcoin markets on Solana.
        </p>
        <Link href="/" className="muted">
          ← Trade terminal
        </Link>
      </div>
    </main>
  );
}
