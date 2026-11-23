"use client";

// Leaderboard — aggregated across every on-chain position. Rankings are
// computed from the position accounts themselves (volume, calls, wins and
// realized PnL), so there is no off-chain scoreboard to trust.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, RefreshCw, Trophy } from "lucide-react";
import {
  createClient,
  getMarkets,
  listPositions,
  shortAddress,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";
import { formatUsdc } from "@/lib/fpmm";

type Sort = "pnl" | "volume" | "wins" | "calls";

interface Row {
  user: string;
  volume: bigint;
  calls: number;
  settled: number;
  wins: number;
  pnl: bigint;
}

const SORTS: { id: Sort; label: string }[] = [
  { id: "pnl", label: "Realized PnL" },
  { id: "volume", label: "Volume" },
  { id: "wins", label: "Wins" },
  { id: "calls", label: "Calls" },
];

function payout(m: MarketInfo | undefined, p: PositionInfo): bigint {
  if (!m || m.status !== "settled") return 0n;
  if (m.outcome === "up") return p.upShares;
  if (m.outcome === "down") return p.downShares;
  if (m.outcome === "push") return p.upCost + p.downCost;
  return 0n;
}

export default function LeaderboardPage() {
  const { program } = useMemo(() => createClient(), []);
  const [positions, setPositions] = useState<PositionInfo[]>([]);
  const [markets, setMarkets] = useState<Map<string, MarketInfo>>(new Map());
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<Sort>("pnl");
  const [refresh, setRefresh] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const all = await listPositions(program);
    const ms = await getMarkets(
      program,
      all.map((p) => p.market),
    );
    setPositions(all);
    setMarkets(ms);
    setLoading(false);
  }, [program]);

  useEffect(() => {
    load();
  }, [load, refresh]);

  const rows = useMemo<Row[]>(() => {
    const byUser = new Map<string, Row>();
    for (const p of positions) {
      const key = p.user.toBase58();
      const row: Row =
        byUser.get(key) ??
        { user: key, volume: 0n, calls: 0, settled: 0, wins: 0, pnl: 0n };
      const cost = p.upCost + p.downCost;
      const m = markets.get(p.market.toBase58());
      const won = payout(m, p);
      row.volume += cost;
      row.calls += 1;
      if (m?.status === "settled") {
        row.settled += 1;
        row.pnl += won - cost;
        if (won > cost) row.wins += 1;
      }
      byUser.set(key, row);
    }
    return [...byUser.values()].sort((a, b) => {
      switch (sort) {
        case "volume":
          return b.volume > a.volume ? 1 : b.volume < a.volume ? -1 : 0;
        case "wins":
          return b.wins - a.wins || Number(b.pnl - a.pnl);
        case "calls":
          return b.calls - a.calls;
        default:
          return b.pnl > a.pnl ? 1 : b.pnl < a.pnl ? -1 : 0;
      }
    });
  }, [positions, markets, sort]);

  const totals = useMemo(
    () => ({
      volume: rows.reduce((s, r) => s + r.volume, 0n),
      calls: rows.reduce((s, r) => s + r.calls, 0),
      wins: rows.reduce((s, r) => s + r.wins, 0),
      pnl: rows.reduce((s, r) => s + r.pnl, 0n),
    }),
    [rows],
  );

  return (
    <div className="app page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <Trophy size={12} /> Rankings · all rounds
          </div>
          <h1 className="page-title">The leaderboard.</h1>
          <p className="page-sub" style={{ marginTop: 12 }}>
            Every wallet that has called a round, ranked by what the chain says.
            PnL is realized on settled windows; open positions count toward
            volume only.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button
            className="btn btn-sm"
            onClick={() => setRefresh((r) => r + 1)}
            disabled={loading}
          >
            <RefreshCw size={12} className={loading ? "spin" : ""} /> Refresh
          </button>
          <Link href="/trade" className="btn btn-primary btn-sm">
            Take a side <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      <div className="sum-grid">
        <div className="sum-card">
          <div className="sum-head">
            <Trophy size={12} /> Traders ranked
          </div>
          <div className="sum-n">{rows.length}</div>
          <div className="sum-k">wallets with at least one call</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Total volume</div>
          <div className="sum-n">{formatUsdc(totals.volume)}</div>
          <div className="sum-k">USDC committed across all rounds</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Calls made</div>
          <div className="sum-n">{totals.calls}</div>
          <div className="sum-k">{totals.wins} settled in the money</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Realized PnL</div>
          <div className={`sum-n ${totals.pnl >= 0n ? "up" : "down"}`}>
            {formatUsdc(totals.pnl)}
          </div>
          <div className="sum-k">including bet-only credit stakes</div>
        </div>
      </div>

      <div className="table-wrap">
        <div className="table-top">
          <span className="card-title">Standings</span>
          <div className="modes">
            {SORTS.map((s) => (
              <button
                key={s.id}
                className={`chip${sort === s.id ? " on" : ""}`}
                onClick={() => setSort(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="loading">reading positions from devnet…</div>
        ) : rows.length === 0 ? (
          <div className="empty">
            <b>No calls on the board yet.</b>
            The first wallet to take a side will hold the top slot. Open the
            terminal to claim it.
            <div style={{ marginTop: 14 }}>
              <Link href="/trade" className="btn btn-primary btn-sm">
                Open the terminal <ArrowUpRight size={11} />
              </Link>
            </div>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Trader</th>
                  <th className="r">Volume</th>
                  <th className="r">Calls</th>
                  <th className="r">Wins</th>
                  <th className="r">Win rate</th>
                  <th className="r">Realized PnL</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.user}>
                    <td>
                      <span className={`rank${i < 3 ? " top" : ""}`}>{i + 1}</span>
                    </td>
                    <td className="strong">
                      {shortAddress(r.user, 6, 5)}
                      {i === 0 && <span className="up"> · leader</span>}
                    </td>
                    <td className="r">{formatUsdc(r.volume)}</td>
                    <td className="r">{r.calls}</td>
                    <td className="r">{r.wins}</td>
                    <td className="r">
                      {r.settled ? `${Math.round((r.wins / r.settled) * 100)}%` : "—"}
                    </td>
                    <td className={`r strong ${r.pnl >= 0n ? "up" : "down"}`}>
                      {formatUsdc(r.pnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="mini" style={{ marginTop: 14 }}>
        Rankings reflect the devnet preview only. Signup credit is bet-only and
        never withdrawable; a push refunds the credit slice to the bonus vault
        rather than to the wallet. This is not financial advice.
      </p>
    </div>
  );
}
