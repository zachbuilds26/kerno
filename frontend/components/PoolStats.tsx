import { PoolInfo } from "@/lib/kerno";
import { formatUsdc } from "@/lib/fpmm";

/** Pool readout — the house side of the market, as a compact key/value list. */
export default function PoolStats({ pool }: { pool: PoolInfo | null }) {
  if (!pool) {
    return (
      <div className="card">
        <div className="card-head">
          <span className="card-title">The pool</span>
        </div>
        <div className="loading" style={{ padding: "18px 0" }}>
          no open round · waiting for the keeper
        </div>
      </div>
    );
  }

  const rows: [string, string][] = [
    ["Reserve", formatUsdc(pool.reserve)],
    ["LP shares", pool.lpShares.toLocaleString("en-US")],
    ["LP fees · 50 bps", formatUsdc(pool.lpFeesAccrued)],
    ["Treasury pending", formatUsdc(pool.pendingTreasuryFees)],
    ["Paid out", formatUsdc(pool.paidOut)],
  ];

  return (
    <div className="card">
      <div className="card-head">
        <span className="card-title">The pool</span>
        <span className="badge">FPMM</span>
      </div>
      <div className="kv">
        {rows.map(([k, v]) => (
          <div className="kv-row" key={k}>
            <span className="k">{k}</span>
            <span className="v">{v}</span>
          </div>
        ))}
        <div className="kv-row">
          <span className="k">Marginal</span>
          <span className="v strong">
            <span className="up">${pool.marginal.up.toFixed(2)}</span>
            {" / "}
            <span className="down">${pool.marginal.down.toFixed(2)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
