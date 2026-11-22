import { formatUsdc } from "@/lib/fpmm";
import { PoolInfo } from "@/lib/kerno";

export default function PoolStats({ pool }: { pool: PoolInfo | null }) {
  if (!pool) {
    return (
      <div className="panel reveal" style={{ padding: 16, width: 320 }}>
        <h2 style={{ margin: 0 }}>Pool</h2>
        <span className="muted num" style={{ fontSize: 12, marginTop: 8, display: "block" }}>loading…</span>
      </div>
    );
  }
  const rows: [string, string][] = [
    ["Reserve", formatUsdc(pool.reserve)],
    ["LP shares", `${pool.lpShares}`],
    ["LP fee accrued (50 bps)", formatUsdc(pool.lpFeesAccrued)],
    ["Pending treasury fees", formatUsdc(pool.pendingTreasuryFees)],
    ["Paid out so far", formatUsdc(pool.paidOut)],
    ["Marginal UP price", `$${pool.marginal.up.toFixed(2)}`],
    ["Marginal DOWN price", `$${pool.marginal.down.toFixed(2)}`],
  ];
  return (
    <div className="panel reveal" style={{ padding: 16, width: 320 }}>
      <h2 style={{ margin: "0 0 12px 0" }}>Pool stats</h2>
      <table style={{ width: "100%", fontFamily: "var(--font-mono)", fontSize: 11, borderCollapse: "collapse" }}>
        <tbody>
          {rows.map(([label, value], i) => (
            <tr key={label} style={{ borderBottom: i === rows.length - 1 ? "none" : "1px solid var(--border)" }}>
              <td className="muted" style={{ padding: "4px 0", width: "55%" }}>{label}</td>
              <td className="up num" style={{ padding: "4px 0", textAlign: "right", fontWeight: label.includes("Reserve") ? 700 : 400 }}>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
