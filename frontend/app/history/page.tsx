"use client";

// History page — past windows (current + previous): open/close price,
// result, and what a claim pays you.
import { useEffect, useMemo, useState } from "react";
import { parseKeypair } from "@/lib/wallet";
import {
  computeClaimable,
  createClient,
  getMarket,
  getPosition,
  marketPda,
  windowIdNow,
  type ClaimInfo,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";
import KeypairInput from "@/components/UserKeypairField";
import { formatShares, formatUsdc } from "@/lib/fpmm";

function btcPrice(p: bigint, exp: number): number {
  if (p === 0n) return 0;
  return Number(p) * Math.pow(10, exp);
}

interface Row {
  market: MarketInfo;
  position: PositionInfo | null;
  claimable: ClaimInfo | null;
}

export default function HistoryPage() {
  const { program } = useMemo(() => createClient(), []);
  const [userStr, setUserStr] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);

  const user = useMemo(
    () => (userStr ? parseKeypair(userStr) : null),
    [userStr],
  );

  const load = useMemo(
    () => async () => {
      setLoading(true);
      try {
        const id = windowIdNow();
        const out: Row[] = [];
        for (let back = 0n; back < 3n; back++) {
          const wid = id - back;
          const m = await getMarket(program, marketPda(wid));
          if (!m) continue;
          const pos = user ? await getPosition(program, m.market, user.publicKey) : null;
          const claimable = pos ? computeClaimable(m, pos) : null;
          out.push({ market: m, position: pos, claimable });
        }
        setRows(out);
      } catch {
        setRows([]);
      } finally {
        setLoading(false);
      }
    },
    [program, user],
  );

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="app" style={{ display: "flex", flexDirection: "column", gap: 16, minHeight: "100vh" }}>
      <h1 className="num" style={{ margin: 0, fontSize: 26 }}>History</h1>
      <KeypairInput
        id="user"
        label="User keypair (to see your claimable payout per window)"
        value={userStr}
        onChange={setUserStr}
        placeholder="[123, 45, …] — 64 bytes"
      />
      <div className="panel reveal" style={{ padding: 16, width: 900, maxWidth: "100%" }}>
        <h2 style={{ margin: 0 }}>Windows</h2>
        {loading ? (
          <span className="muted num" style={{ fontSize: 12, display: "block", marginTop: 8 }}>
            loading…
          </span>
        ) : rows.length === 0 ? (
          <span className="muted num" style={{ fontSize: 12, display: "block", marginTop: 8 }}>
            No windows yet.
          </span>
        ) : (
          <table style={{ width: "100%", fontFamily: "var(--font-mono)", fontSize: 11, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ color: "#55607a", textAlign: "left" }}>
                <th style={{ padding: "6px 8px" }}>Window</th>
                <th style={{ padding: "6px 8px" }}>Status</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Open $</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Close $</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>Result</th>
                <th style={{ padding: "6px 8px", textAlign: "right" }}>You</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const m = row.market;
                const openPx = btcPrice(m.openPrice, m.openExp);
                const closePx = btcPrice(m.closePrice, m.closeExp);
                const result =
                  m.status !== "settled"
                    ? "—"
                    : m.outcome === "up"
                      ? "UP wins"
                      : m.outcome === "down"
                        ? "DOWN wins"
                        : "PUSH (refund)";
                return (
                  <tr key={m.windowId.toString()} style={{ borderTop: "1px solid var(--border)" }}>
                    <td className="num" style={{ padding: "6px 8px" }}>{m.windowId.toString()}</td>
                    <td style={{ padding: "6px 8px" }}>
                      <span className={`badge ${m.isOpen ? "open" : m.outcome === "up" ? "settled-up" : m.outcome === "down" ? "settled-down" : ""}`}>
                        {m.isOpen ? "open" : result}
                      </span>
                    </td>
                    <td className="up num" style={{ padding: "6px 8px", textAlign: "right" }}>
                      {openPx ? `$${openPx.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "—"}
                    </td>
                    <td className="up num" style={{ padding: "6px 8px", textAlign: "right" }}>
                      {closePx ? `$${closePx.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "—"}
                    </td>
                    <td className="up num" style={{ padding: "6px 8px", textAlign: "right" }}>
                      {m.status === "settled" ? result : "—"}
                    </td>
                    <td className="up num" style={{ padding: "6px 8px", textAlign: "right" }}>
                      {row.position ? formatShares(row.position.upShares + row.position.downShares) : "—"}
                      {row.claimable ? (
                        <span className="down" style={{ marginLeft: 8 }}>
                          claim {formatUsdc(row.claimable.amount)}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
