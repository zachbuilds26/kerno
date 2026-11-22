import { Keypair, PublicKey } from "@solana/web3.js";
import { MarketInfo, PoolInfo, PositionInfo, ClaimInfo } from "@/lib/kerno";
import { formatUsdc, formatShares, formatPrice } from "@/lib/fpmm";

export default function OrderPanel({
  pool,
  market,
  user,
  amount,
  setAmount,
  quote,
  onBuy,
  busy,
}: {
  pool: PoolInfo | null;
  market: MarketInfo | null;
  user: Keypair | null;
  amount: string;
  setAmount: (v: string) => void;
  quote: { up: bigint; down: bigint } | null;
  onBuy: (side: "up" | "down") => void;
  busy: boolean;
}) {
  const upPrice = pool?.marginal.up ?? 0.5;
  const downPrice = pool?.marginal.down ?? 0.5;

  return (
    <div className="panel" style={{ padding: 16 }}>
      <h2 style={{ margin: "0 0 12px 0" }}>Order — UP vs DOWN</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginBottom: 12 }}>
        {/* UP column */}
        <div className="panel" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6, background: "var(--accent-surface)", borderColor: "var(--accent-border)" }}>
          <span className="label up">UP</span>
          <span className="up num" style={{ fontSize: 22, fontWeight: 900 }}>{formatPrice(upPrice)}</span>
          <span className="num muted" style={{ fontSize: 12 }}>{formatShares(market?.upShares ?? 0n)} shares outstanding</span>
          <button
            className="btn btn-up"
            onClick={() => onBuy("up")}
            disabled={busy || !user}
          >
            Buy UP
          </button>
        </div>
        {/* DOWN column */}
        <div className="panel" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6, background: "var(--down)11", borderColor: "var(--down)44" }}>
          <span className="label down">DOWN</span>
          <span className="down num" style={{ fontSize: 22, fontWeight: 900 }}>{formatPrice(downPrice)}</span>
          <span className="num muted" style={{ fontSize: 12 }}>{formatShares(market?.downShares ?? 0n)} shares outstanding</span>
          <button
            className="btn btn-down"
            onClick={() => onBuy("down")}
            disabled={busy || !user}
          >
            Buy DOWN
          </button>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="amt">Amount (USD)</label>
        <input
          id="amt"
          className="input num"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="10"
          style={{ width: "100%", fontFamily: "var(--font-mono)" }}
        />
        {quote && (
          <div className="num" style={{ fontSize: 12, color: "#b0b0b0", marginTop: 6 }}>
            est. shares: UP {formatShares(quote.up)} / DOWN {formatShares(quote.down)}
            <span className="muted"> — priced by the FPMM curve, incl. the 1% platform fee</span>
          </div>
        )}
        {!user && (
          <div className="muted num" style={{ fontSize: 12, marginTop: 6 }}>
            Paste your user keypair above to trade.
          </div>
        )}
      </div>
      <div className="muted num" style={{ fontSize: 11, marginTop: 10 }}>
        Prices are the marginal share price of a $1 token. A balanced pool reads $0.50/$0.50; an
        over-sold side climbs toward $1.
      </div>
    </div>
  );
}
