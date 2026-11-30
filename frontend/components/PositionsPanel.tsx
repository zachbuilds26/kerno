import { ArrowDown, ArrowUp } from "lucide-react";
import type { ClaimInfo, MarketInfo, PositionInfo } from "@/lib/kerno";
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

function status(m: MarketInfo) {
  if (m.status !== "settled") return <span className="badge open">Open</span>;
  if (m.outcome === "up") return <span className="badge settled-up">Up</span>;
  if (m.outcome === "down") return <span className="badge settled-down">Down</span>;
  return <span className="badge">Push</span>;
}

/** Card of the wallet's calls, one row per round, with a claim action. */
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
    <div className="pos2-card">
      <div className="pos2-scroll">
        <div className="pos2-row pos2-head">
          <span>#</span>
          <span>MARKET</span>
          <span>SIDE</span>
          <span className="pos2-col-shares r">SHARES</span>
          <span className="pos2-col-cost r">COST</span>
          <span className="pos2-col-status">STATUS</span>
          <span className="r">CLAIMABLE</span>
          <span className="r" />
        </div>

        <div className="pos2-body">
          {rows.map(({ market, position, claimable }, i) => {
            const up = position.upShares > 0n;
            const shares = up ? position.upShares : position.downShares;
            const cost = position.upCost + position.downCost;
            return (
              <div className="pos2-row pos2-trader" key={market.windowId.toString()}>
                <span className="pos2-rank">{i + 1}</span>
                <span className="pos2-market">
                  <span className="pos2-token" aria-hidden="true">₿</span>
                  <span className="pos2-market-name">
                    BTC · {win(market)} UTC
                    <small>window {market.windowId.toString().slice(-6)}</small>
                  </span>
                </span>
                <span className="pos2-side">
                  {up ? (
                    <span className="badge settled-up">
                      <ArrowUp size={11} strokeWidth={2.8} /> Up
                    </span>
                  ) : (
                    <span className="badge settled-down">
                      <ArrowDown size={11} strokeWidth={2.8} /> Down
                    </span>
                  )}
                </span>
                <span className="pos2-col-shares pos2-cell r">{formatShares(shares)}</span>
                <span className="pos2-col-cost pos2-cell r">{formatUsdc(cost)}</span>
                <span className="pos2-col-status">{status(market)}</span>
                <span className="pos2-cell r pos2-claimable">
                  {claimable ? formatUsdc(claimable.amount) : "—"}
                </span>
                <span className="r pos2-action">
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
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
