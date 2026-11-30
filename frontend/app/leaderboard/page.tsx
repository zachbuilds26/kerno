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
  { id: "pnl", label: "PnL" },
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

  const totals = useMemo(
    () => ({
      volume: rows.reduce((s, r) => s + r.volume, 0n),
      calls: rows.reduce((s, r) => s + r.calls, 0),
      wins: rows.reduce((s, r) => s + r.wins, 0),
      pnl: rows.reduce((s, r) => s + r.pnl, 0n),
    }),
    [rows],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => !q || r.user.toLowerCase().includes(q))
      .sort((a, b) => {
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
  }, [rows, sort, query]);

  return (
    <div className="app page lb2">
      <div className="lb2-header">
        <div className="lb2-heading">
          <h1>Kerno Leaderboard</h1>
          <p>
            Every wallet that has called a round, ranked by what the chain says.
          </p>
        </div>
        <div className="lb2-tabs" role="tablist" aria-label="Leaderboard view">
          {SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={sort === s.id}
              className={sort === s.id ? "on" : ""}
              onClick={() => setSort(s.id)}
            >
              {s.label}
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

      <div className="lb2-sums">
        <div className="lb2-sum">
          <div className="lb2-sum-label">Traders ranked</div>
          <div className="lb2-sum-value">{rows.length}</div>
          <div className="lb2-sum-k">wallets with at least one call</div>
        </div>
        <div className="lb2-sum">
          <div className="lb2-sum-label">Total volume</div>
          <div className="lb2-sum-value">{formatUsdc(totals.volume)}</div>
          <div className="lb2-sum-k">USDC committed across all rounds</div>
        </div>
        <div className="lb2-sum">
          <div className="lb2-sum-label">Calls made</div>
          <div className="lb2-sum-value">{totals.calls}</div>
          <div className="lb2-sum-k">{totals.wins} settled in the money</div>
        </div>
        <div className="lb2-sum">
          <div className="lb2-sum-label">Realized PnL</div>
          <div className={`lb2-sum-value ${totals.pnl >= 0n ? "up" : "down"}`}>
            {formatUsdc(totals.pnl)}
          </div>
          <div className="lb2-sum-k">including bet-only credit stakes</div>
        </div>
      </div>

      <div className="lb2-table">
        <div className="lb2-scroll">
          <div className="lb2-row lb2-thead">
            <span>#</span>
            <span>TRADER</span>
            <span className="r">VOLUME</span>
            <span className="r">CALLS</span>
            <span className="r">WINS</span>
            <span className="r">WIN RATE</span>
            <span className="r">REALIZED PNL</span>
          </div>

          <div className="lb2-body">
            {loading ? (
              Array.from({ length: 8 }, (_, i) => (
                <div className="lb2-row lb2-skeleton" key={i}>
                  <span className="sk" />
                  <span className="sk" />
                  <span className="sk" />
                  <span className="sk" />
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
                    {shortAddress(r.user, 6, 5)}
                    {i === 0 && <span className="lb2-leader"> · leader</span>}
                  </span>
                  <span className="lb2-cell r">{formatUsdc(r.volume)}</span>
                  <span className="lb2-cell r">{r.calls}</span>
                  <span className="lb2-cell r">{r.wins}</span>
                  <span className="lb2-cell r">
                    {r.settled ? `${Math.round((r.wins / r.settled) * 100)}%` : "—"}
                  </span>
                  <span
                    className={`lb2-cell r strong ${r.pnl >= 0n ? "up" : "down"}`}
                  >
                    {formatUsdc(r.pnl)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <p className="lb2-note">
        Rankings reflect the devnet preview only. Signup credit is bet-only and
        never withdrawable; a push refunds the credit slice to the bonus vault
        rather than to the wallet. This is not financial advice.
      </p>
    </div>
  );
}
