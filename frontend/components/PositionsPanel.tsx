"use client";

import { useCallback, useEffect, useState } from "react";
import SuccessCheck from "@/components/SuccessCheck";
import { ArrowDown, ArrowUp, CircleDollarSign, X } from "lucide-react";
import type { ClaimInfo, MarketInfo, PositionInfo } from "@/lib/kerno";
import { formatShares, formatUsdc, formatUsdc2 } from "@/lib/fpmm";

export interface PositionRow {
  market: MarketInfo;
  position: PositionInfo;
  claimable: ClaimInfo | null;
}

type Side = "up" | "down";

interface SideRow {
  key: string;
  market: MarketInfo;
  position: PositionInfo;
  side: Side;
  shares: bigint;
  cost: bigint;
  claimable: ClaimInfo | null;
}

/** A Position account aggregates both sides of a round. The positions table
 *  is a list of calls, so show one row per side the wallet actually bought. */
export function sidesForRows(rows: PositionRow[]): SideRow[] {
  const out: SideRow[] = [];
  for (const row of rows) {
    const { market, position, claimable } = row;
    const sides: Side[] = [];
    if (position.upShares > 0n) sides.push("up");
    if (position.downShares > 0n) sides.push("down");

    // One claim covers the whole position. Attach it to the winning side, or
    // to the first side on a Push (which refunds both).
    const claimSide: Side | null =
      market.outcome === "up"
        ? "up"
        : market.outcome === "down"
          ? "down"
          : market.outcome === "push"
            ? sides[0] ?? null
            : null;

    for (const side of sides) {
      out.push({
        key: `${market.windowId.toString()}:${side}`,
        market,
        position,
        side,
        shares: side === "up" ? position.upShares : position.downShares,
        cost: side === "up" ? position.upCost : position.downCost,
        claimable: side === claimSide ? claimable : null,
      });
    }
  }
  return out;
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

/** Card of the wallet's calls, one row per round, with a claim drawer. */
export default function PositionsPanel({
  rows,
  onClaim,
  busy,
}: {
  rows: PositionRow[];
  onClaim: (market: MarketInfo, onSent?: () => void) => Promise<boolean>;
  busy?: boolean;
}) {
  const [target, setTarget] = useState<SideRow | null>(null);
  const [phase, setPhase] = useState<"confirm" | "success">("confirm");
  const [error, setError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  const close = useCallback(() => {
    setTarget(null);
    setError(null);
    setPhase("confirm");
  }, []);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, close]);

  const confirmClaim = async () => {
    if (!target || claiming) return;
    setClaiming(true);
    setError(null);
    try {
      const ok = await onClaim(target.market, () => setPhase("success"));
      if (ok) setPhase("success");
      else {
        setPhase("confirm");
        setError("Claim failed. Please try again.");
      }
    } catch (e) {
      setPhase("confirm");
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setClaiming(false);
    }
  };

  const sides = sidesForRows(rows);
  const amount = target?.claimable ? formatUsdc2(target.claimable.amount) : "$0.00";
  const shares = target ? formatShares(target.shares) : "0";

  return (
    <>
      <div className="pos2-card">
        <div className="pos2-scroll">
          <div className="pos2-row pos2-head">
            <span>#</span>
            <span>MARKET</span>
            <span>SIDE</span>
            <span className="r">CLAIMABLE</span>
            <span className="pos2-col-shares r">SHARES</span>
            <span className="pos2-col-cost r">COST</span>
            <span className="pos2-col-status">STATUS</span>
            <span className="r" />
          </div>

          <div className="pos2-body">
            {sides.map((row, i) => {
              const { market, position, side, shares, cost, claimable } = row;
              const up = side === "up";
              const canClaim = !!claimable && !position.claimed;
              return (
                <div className="pos2-row pos2-trader" key={row.key}>
                  <span className="pos2-rank">{i + 1}</span>
                  <span className="pos2-market">
                    <span className="pos2-token" aria-hidden="true">₿</span>
                    <span className="pos2-market-name">
                      <span className="pos2-market-full">BTC · {win(market)} UTC</span>
                      <span className="pos2-market-short">BTC</span>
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
                  <span className="pos2-cell r pos2-claimable">
                    {position.claimed ? (
                      <span className="mini">claimed</span>
                    ) : claimable ? (
                      formatUsdc(claimable.amount)
                    ) : market.status === "open" ? (
                      "—"
                    ) : market.outcome === "push" ? (
                      <span className="mini">push</span>
                    ) : (
                      <span className="mini lost">lost</span>
                    )}
                  </span>
                  <span className="pos2-col-shares pos2-cell r">
                    {formatShares(shares)}
                  </span>
                  <span className="pos2-col-cost pos2-cell r">{formatUsdc(cost)}</span>
                  <span className="pos2-col-status">{status(market)}</span>
                  <span className="r pos2-action">
                    {canClaim && (
                      <button
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          setTarget(row);
                          setPhase("confirm");
                          setError(null);
                        }}
                      >
                        Claim
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {target && (
        <div className="predict-scrim" onClick={close}>
          <div
            className="predict-sheet claim-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={phase === "success" ? "Claim successful" : "Claim your winnings"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ps-head">
              <b>{phase === "success" ? "Claim successful" : "Claim your winnings"}</b>
              <button type="button" aria-label="Close" onClick={close}>
                <X size={18} />
              </button>
            </div>

            {phase === "success" ? (
              <div className="cl-success">
                <span className="cl-watermark" aria-hidden="true">
                  <CircleDollarSign size={168} strokeWidth={1} />
                </span>
                <span className="cl-check">
                  <SuccessCheck />
                </span>
                <b>Claim successful</b>
                <span>{amount} is on its way to your wallet.</span>
                <button type="button" className="cta-predict" onClick={close}>
                  Done
                </button>
              </div>
            ) : (
              <div className="cl-confirm">
                <span className="cl-lead">
                  {target.market.outcome === "push" ? "Push round" : "You won"}
                </span>
                <span className="cl-amount">{amount}</span>
                <span className="cl-sub">
                  {target.market.outcome === "push"
                    ? `Full stake refunded · BTC ${win(target.market)} UTC`
                    : `${shares} winning shares on ${
                        target.side === "up" ? "Higher" : "Lower"
                      } · BTC ${win(target.market)} UTC`}
                </span>
                <p className="cl-copy">
                  Click the claim button below to redeem your payout and send it
                  to your wallet.
                </p>
                {error && <div className="ps-error">{error}</div>}
                <button
                  type="button"
                  className="cta-predict"
                  onClick={confirmClaim}
                  disabled={claiming || busy}
                >
                  {claiming ? "Claiming…" : "Claim"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
