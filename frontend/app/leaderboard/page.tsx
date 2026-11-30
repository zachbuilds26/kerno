"use client";

// Leaderboard — aggregated across every on-chain position. Rankings are
// computed from the position accounts themselves (volume, calls, wins and
// realized PnL), so there is no off-chain scoreboard to trust.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createClient,
  getMarkets,
  listPositions,
  shortAddress,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";

type Mode = "total" | "trading" | "volume";

interface Row {
  user: string;
  volume: bigint;
  calls: number;
  settled: number;
  wins: number;
  pnl: bigint;
}

const MODES: { id: Mode; label: string; column: string }[] = [
  { id: "total", label: "Total", column: "POINTS" },
  { id: "trading", label: "Trading", column: "PNL" },
  { id: "volume", label: "Volume", column: "VOLUME" },
];

function payout(m: MarketInfo | undefined, p: PositionInfo): bigint {
  if (!m || m.status !== "settled") return 0n;
  if (m.outcome === "up") return p.upShares;
  if (m.outcome === "down") return p.downShares;
  if (m.outcome === "push") return p.upCost + p.downCost;
  return 0n;
}

function score(r: Row, mode: Mode): bigint {
  if (mode === "trading") return r.pnl;
  if (mode === "volume") return r.volume;
  return r.volume + (r.pnl > 0n ? r.pnl * 2n : 0n);
}

function compact(value: bigint): string {
  const n = Number(value) / 1_000_000;
  const sign = n < 0 ? "−" : "";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  if (abs >= 100) return `${sign}${Math.round(abs)}`;
  return `${sign}${abs.toFixed(1)}`;
}

export default function LeaderboardPage() {
  const { program } = useMemo(() => createClient(), []);
  const [positions, setPositions] = useState<PositionInfo[]>([]);
  const [markets, setMarkets] = useState<Map<string, MarketInfo>>(new Map());
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Mode>("total");
  const [query, setQuery] = useState("");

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
  }, [load]);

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
    return [...byUser.values()];
  }, [positions, markets]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => !q || r.user.toLowerCase().includes(q))
      .sort((a, b) => {
        const av = score(a, mode);
        const bv = score(b, mode);
        return av > bv ? -1 : av < bv ? 1 : 0;
      });
  }, [rows, mode, query]);

  const column = MODES.find((m) => m.id === mode)!.column;

  return (
    <div className="app page lb2">
      <div className="lb2-header">
        <div className="lb2-heading">
          <h1>Points Leaderboard</h1>
          <p>
            Rankings update as rounds settle. Calculations are not final and
            are subject to change.
          </p>
        </div>
        <div className="lb2-tabs" role="tablist" aria-label="Leaderboard view">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              className={mode === m.id ? "on" : ""}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <input
        className="lb2-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search address..."
        aria-label="Search address"
      />

      <div className="lb2-table">
        <div className="lb2-row lb2-thead">
          <span>RANK</span>
          <span>ADDRESS</span>
          <span>{column}</span>
        </div>

        <div className="lb2-body">
          {loading ? (
            Array.from({ length: 8 }, (_, i) => (
              <div className="lb2-row lb2-skeleton" key={i}>
                <span className="sk" />
                <span className="sk" />
                <span className="sk" />
              </div>
            ))
          ) : visible.length === 0 ? (
            <div className="lb2-empty">
              {query ? "No wallet matches that address." : "No calls on the board yet."}
            </div>
          ) : (
            visible.map((r, i) => (
              <div className="lb2-row lb2-trader" key={r.user}>
                <span className="lb2-rank">{i + 1}</span>
                <span className="lb2-address">
                  <span className="lb2-full">{r.user}</span>
                  <span className="lb2-short">{shortAddress(r.user, 5, 5)}</span>
                </span>
                <span className="lb2-points">{compact(score(r, mode))}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <p className="lb2-note">
        Devnet preview · points are derived from on-chain positions · not
        financial advice.
      </p>
    </div>
  );
}
