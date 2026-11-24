"use client";

// The round dock — everything that happened in this 15-minute window:
// every call placed, your own calls, the last few settled rounds, and the
// biggest wallets in this round.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import {
  createClient,
  formatBtc,
  getMarket,
  listPositionsForMarket,
  marketPda,
  shortAddress,
  windowIdNow,
  type ClaimInfo,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";
import { formatShares, formatUsdc } from "@/lib/fpmm";

type Tab = "all" | "mine" | "results" | "leaders";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All calls" },
  { id: "mine", label: "Your calls" },
  { id: "results", label: "Round results" },
  { id: "leaders", label: "Leaders" },
];

const time = (epoch: number) =>
  new Date(epoch * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

function CallRow({
  position,
  index,
}: {
  position: PositionInfo;
  index: number;
}) {
  const up = position.upShares >= position.downShares;
  const shares = up ? position.upShares : position.downShares;
  const cost = position.upCost + position.downCost;
  return (
    <div className="call-row">
      <div className="call-trader">
        <span className={`call-avatar ${up ? "up" : "down"}`}>
          {up ? "↑" : "↓"}
        </span>
        <b>{shortAddress(position.user.toBase58(), 6, 4)}</b>
      </div>
      <span>
        <span className={`call-pill ${up ? "up" : "down"}`}>
          {up ? "↑ Higher" : "↓ Lower"}
        </span>
      </span>
      <span className="call-amt">{formatUsdc(cost)}</span>
      <span className={`call-amt ${up ? "up" : "down"}`}>
        {formatUsdc(shares)}
      </span>
      <span className="call-when">
        {index < 3 ? "just now" : "this round"}
      </span>
    </div>
  );
}

export default function RoundDock({
  market,
  position,
  claimable,
  onClaim,
  busy,
}: {
  market: MarketInfo | null;
  position: PositionInfo | null;
  claimable: ClaimInfo | null;
  onClaim: () => void;
  busy: boolean;
}) {
  const { program } = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<Tab>("all");
  const [calls, setCalls] = useState<PositionInfo[]>([]);
  const [recent, setRecent] = useState<MarketInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!market) {
      setCalls([]);
      setRecent([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const id = market.windowId;

    const [allCalls, m1, m2, m3] = await Promise.all([
      listPositionsForMarket(program, market.market),
      id > 0n ? getMarket(program, marketPda(id - 1n)) : Promise.resolve(null),
      id > 1n ? getMarket(program, marketPda(id - 2n)) : Promise.resolve(null),
      id > 2n ? getMarket(program, marketPda(id - 3n)) : Promise.resolve(null),
    ]);

    setCalls(allCalls);
    setRecent([m1, m2, m3].filter((m): m is MarketInfo => !!m));
    setLoading(false);
  }, [program, market]);

  useEffect(() => {
    load();
    const iv = setInterval(load, 20_000);
    return () => clearInterval(iv);
  }, [load]);

  // Skip the window that is currently open when listing results.
  const results = useMemo(
    () => recent.filter((m) => m.status === "settled" || m.windowId < windowIdNow()),
    [recent],
  );

  const leaders = useMemo(() => {
    const byUser = new Map<string, { volume: bigint; calls: number; up: bigint; down: bigint }>();
    for (const p of calls) {
      const key = p.user.toBase58();
      const row = byUser.get(key) ?? { volume: 0n, calls: 0, up: 0n, down: 0n };
      row.volume += p.upCost + p.downCost;
      row.calls += 1;
      row.up += p.upShares;
      row.down += p.downShares;
      byUser.set(key, row);
    }
    return [...byUser.entries()]
      .sort((a, b) => (b[1].volume > a[1].volume ? 1 : -1))
      .slice(0, 6);
  }, [calls]);

  return (
    <div className="dock">
      <div className="dock-tabs" role="tablist" aria-label="Round data">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`dock-tab${tab === t.id ? " on" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === "all" && calls.length > 0 && (
              <span className="dock-count">{calls.length}</span>
            )}
            {t.id === "results" && results.length > 0 && (
              <span className="dock-count">{results.length}</span>
            )}
            {t.id === "leaders" && leaders.length > 0 && (
              <span className="dock-count">{leaders.length}</span>
            )}
          </button>
        ))}
      </div>

      <div className="dock-body">
        {!loading && tab === "all" && (
          <div className="dock-th" aria-hidden="true">
            <span>Trader</span>
            <span>Call</span>
            <span>In</span>
            <span>Pays</span>
            <span>When</span>
          </div>
        )}
        {loading && <div className="loading">reading the round…</div>}

        {!loading && tab === "all" && (
          <>
            {calls.length === 0 ? (
              <div className="empty">
                <b>No calls in this round yet.</b>
                Be the first to take a side — the curve is quoting.
              </div>
            ) : (
              calls
                .slice()
                .sort((a, b) => (b.upCost + b.downCost > a.upCost + a.downCost ? 1 : -1))
                .map((p, i) => (
                  <CallRow key={p.user.toBase58() + i} position={p} index={i} />
                ))
            )}
          </>
        )}

        {!loading && tab === "mine" && (
          <>
            {!position ? (
              <div className="empty">
                <b>You haven't called this round.</b>
                Pick a side on the order card to open a position.
              </div>
            ) : (
              <>
                <div className="kv">
                  <div className="kv-row">
                    <span className="k">Up shares</span>
                    <span className="v strong">{formatShares(position.upShares)}</span>
                  </div>
                  <div className="kv-row">
                    <span className="k">Down shares</span>
                    <span className="v strong">{formatShares(position.downShares)}</span>
                  </div>
                  <div className="kv-row">
                    <span className="k">Paid</span>
                    <span className="v">
                      {formatUsdc(position.upCost + position.downCost)}
                    </span>
                  </div>
                  <div className="kv-row">
                    <span className="k">From signup credit</span>
                    <span className="v">{formatUsdc(position.bonusCost)}</span>
                  </div>
                  <div className="kv-row">
                    <span className="k">Status</span>
                    <span className="v strong">
                      {position.claimed ? "Claimed" : claimable ? "Ready to claim" : "Open"}
                    </span>
                  </div>
                </div>
                {claimable && !position.claimed && (
                  <div style={{ marginTop: 12 }}>
                    <button
                      className="btn btn-primary"
                      style={{ width: "100%" }}
                      onClick={onClaim}
                      disabled={busy}
                    >
                      Claim {formatUsdc(claimable.amount)}
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {!loading && tab === "results" && (
          <>
            {results.length === 0 ? (
              <div className="empty">
                <b>No settled rounds nearby.</b>
                Results appear here as soon as a window is cranked closed.
              </div>
            ) : (
              results.map((m) => (
                <div className="dock-row3" key={m.windowId.toString()}>
                  <span
                    className={`call-side ${
                      m.outcome === "up" ? "up" : m.outcome === "down" ? "down" : ""
                    }`}
                  >
                    {m.outcome === "up" ? "↑" : m.outcome === "down" ? "↓" : "="}
                  </span>
                  <div className="call-who">
                    <b>{time(m.windowEnd)} UTC</b>
                    <span>
                      {formatBtc(m.openPrice, m.openExp)} →{" "}
                      {formatBtc(m.closePrice, m.closeExp)}
                    </span>
                  </div>
                  <span
                    className={`call-amt ${
                      m.outcome === "up" ? "up" : m.outcome === "down" ? "down" : ""
                    }`}
                  >
                    {m.outcome === "push" ? "push" : `${m.outcome} won`}
                  </span>
                </div>
              ))
            )}
          </>
        )}

        {!loading && tab === "leaders" && (
          <>
            {leaders.length === 0 ? (
              <div className="empty">
                <b>Nobody on the board yet.</b>
                The first call of the round takes the top slot.
              </div>
            ) : (
              leaders.map(([user, row], i) => (
                <div className="dock-row3" key={user}>
                  <span className={`rank${i === 0 ? " top" : ""}`}>{i + 1}</span>
                  <div className="call-who">
                    <b>{shortAddress(user, 6, 4)}</b>
                    <span>
                      {row.calls} call{row.calls === 1 ? "" : "s"} ·{" "}
                      {formatShares(row.up)} up / {formatShares(row.down)} down
                    </span>
                  </div>
                  <span className="call-amt">{formatUsdc(row.volume)}</span>
                </div>
              ))
            )}
            <div style={{ padding: "10px 6px 0" }}>
              <Link href="/leaderboard" className="link-arrow">
                Full leaderboard <ArrowUpRight size={11} />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
