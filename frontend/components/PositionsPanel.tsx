import { ArrowDown, ArrowUp } from "lucide-react";
import { ClaimInfo, MarketInfo, PositionInfo } from "@/lib/kerno";
import { formatShares, formatUsdc } from "@/lib/fpmm";

export interface PositionRow {
  market: MarketInfo;
  position: PositionInfo;
  claimable: ClaimInfo | null;
}

const win = (m: MarketInfo) =>
  new Date(m.windowEnd * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

function outcomeBadge(m: MarketInfo) {
  if (m.status !== "settled") return <span className="badge open">Open</span>;
  if (m.outcome === "up")
    return <span className="badge settled-up">Up</span>;
  if (m.outcome === "down")
    return <span className="badge settled-down">Down</span>;
  return <span className="badge">Push</span>;
}

/** A table of the user's positions, one row per round, with a claim action. */
export default function PositionsPanel({
  rows,
  onClaim,
  busy,
}: {
  rows: PositionRow[];
  onClaim: (market: MarketInfo) => void;
  busy?: boolean;
}) {
  return (
    <div className="table-wrap">
      <div className="table-top">
        <span className="card-title">Your calls</span>
        <span className="mini">{rows.length} position{rows.length === 1 ? "" : "s"}</span>
      </div>
      <div className="table-scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th>Round closes</th>
              <th>Side</th>
              <th className="r">Shares</th>
              <th className="r">Cost</th>
              <th>Outcome</th>
              <th className="r">Claimable</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ market, position, claimable }) => {
              const up = position.upShares > 0n;
              const shares = up ? position.upShares : position.downShares;
              const cost = position.upCost + position.downCost;
              return (
                <tr key={market.windowId.toString()}>
                  <td className="strong">
                    {win(market)} UTC
                    <span className="mono-dim"> · {market.windowId.toString().slice(-6)}</span>
                  </td>
                  <td>
                    {up ? (
                      <span className="badge settled-up">
                        <ArrowUp size={11} strokeWidth={2.8} /> Up
                      </span>
                    ) : (
                      <span className="badge settled-down">
                        <ArrowDown size={11} strokeWidth={2.8} /> Down
                      </span>
                    )}
                  </td>
                  <td className="r">{formatShares(shares)}</td>
                  <td className="r">{formatUsdc(cost)}</td>
                  <td>{outcomeBadge(market)}</td>
                  <td className="r strong">
                    {claimable ? formatUsdc(claimable.amount) : "—"}
                  </td>
                  <td className="r">
                    {position.claimed ? (
                      <span className="mini">claimed</span>
                    ) : claimable ? (
                      <button
                        className="btn btn-sm btn-primary"
                        disabled={busy}
                        onClick={() => onClaim(market)}
                      >
                        Claim
                      </button>
                    ) : (
                      <span className="mini">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
