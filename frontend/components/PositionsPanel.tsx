import { ClaimInfo, MarketInfo, PositionInfo } from "@/lib/kerno";
import { formatUsdc } from "@/lib/fpmm";

export interface PositionRow {
  market: MarketInfo;
  position: PositionInfo;
  claimable: ClaimInfo | null;
}

export default function PositionsPanel({
  positions,
  onClaim,
}: {
  positions: PositionRow[];
  onClaim: () => void;
}) {
  if (positions.length === 0) {
    return (
      <div className="panel reveal" style={{ padding: 16, width: 320 }}>
        <h2 style={{ margin: 0 }}>My positions</h2>
        <span className="muted num" style={{ fontSize: 12, display: "block", marginTop: 8 }}>
          No bets this window yet.
        </span>
      </div>
    );
  }
  return (
    <div className="panel reveal" style={{ padding: 16, width: 320 }}>
      <h2 style={{ margin: "0 0 10px 0" }}>My positions</h2>
      {positions.map(({ market, position, claimable }) => (
        <div
          key={market.windowId.toString()}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            padding: "8px 0",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <span className="label num">Window {market.windowId.toString()}</span>
          <div className="num" style={{ fontSize: 12 }}>
            UP {position.upShares} · DOWN {position.downShares}
            <span className="muted">
              {" "}
              — cash: {formatUsdc(position.upCost + position.downCost)}
              (bonus: {formatUsdc(position.bonusCost)})
            </span>
          </div>
          {claimable ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="up num" style={{ fontSize: 12 }}>
                Claimable: {formatUsdc(claimable.amount)} ({claimable.kind}) — {claimable.note}
              </span>
              <button
                className="btn btn-primary"
                style={{ fontSize: 12, padding: "6px 10px" }}
                onClick={onClaim}
              >
                Claim
              </button>
            </div>
          ) : (
            <span className="muted num" style={{ fontSize: 12 }}>
              {market.status === "open" ? "Open until window end" : "Nothing to claim"}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
