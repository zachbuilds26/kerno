"use client";

// History — recent windows, their open/close prices and how each settled.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, History, RefreshCw } from "lucide-react";
import { parseKeypair } from "@/lib/wallet";
import {
  computeClaimable,
  createClient,
  formatBtc,
  getMarket,
  getPosition,
  marketPda,
  shortAddress,
  windowIdNow,
  type ClaimInfo,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";
import { formatShares, formatUsdc } from "@/lib/fpmm";
import KeypairInput from "@/components/UserKeypairField";

interface Row {
  market: MarketInfo;
  position: PositionInfo | null;
  claimable: ClaimInfo | null;
}

const WINDOWS = 6;

const stamp = (epoch: number) =>
  new Date(epoch * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });

export default function HistoryPage() {
  const { program } = useMemo(() => createClient(), []);
  const [userStr, setUserStr] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const user = useMemo(() => (userStr ? parseKeypair(userStr) : null), [userStr]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const id = windowIdNow();
        const windows = await Promise.all(
          Array.from({ length: WINDOWS }, (_, i) =>
            getMarket(program, marketPda(id - BigInt(i))).catch(() => null),
          ),
        );
        const positions = await Promise.all(
          windows.map((m) =>
            m && user
              ? getPosition(program, m.market, user.publicKey).catch(() => null)
              : Promise.resolve(null),
          ),
        );
        const out: Row[] = [];
        windows.forEach((m, i) => {
          if (!m) return;
          const pos = positions[i];
          out.push({
            market: m,
            position: pos,
            claimable: pos ? computeClaimable(m, pos) : null,
          });
        });
        if (!cancelled) setRows(out);
      } catch {
        if (!cancelled) setRows([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [program, user, refresh]);

  const settled = rows.filter((r) => r.market.status === "settled").length;
  const upWins = rows.filter((r) => r.market.outcome === "up").length;
  const downWins = rows.filter((r) => r.market.outcome === "down").length;

  return (
    <div className="app page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <History size={12} /> Protocol · round history
          </div>
          <h1 className="page-title">The last six rounds.</h1>
          <p className="page-sub" style={{ marginTop: 12 }}>
            The open and close price for each window, and which side the Pyth
            close decided. Paste a keypair to see your own call in each round.
          </p>
        </div>
        <button
          className="btn btn-sm"
          onClick={() => setRefresh((r) => r + 1)}
          disabled={loading}
        >
          <RefreshCw size={12} className={loading ? "spin" : ""} /> Refresh
        </button>
      </div>

      <div className="sum-grid">
        <div className="sum-card">
          <div className="sum-head">Windows read</div>
          <div className="sum-n">{rows.length}</div>
          <div className="sum-k">from the last {WINDOWS} 15-minute slots</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Settled</div>
          <div className="sum-n">{settled}</div>
          <div className="sum-k">closed by a Pyth update</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Up / down</div>
          <div className="sum-n">
            <span className="up">{upWins}</span>
            <span className="muted"> / </span>
            <span className="down">{downWins}</span>
          </div>
          <div className="sum-k">outcomes across these windows</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Your wallet</div>
          <div className="sum-n" style={{ fontSize: 18 }}>
            {user ? shortAddress(user.publicKey.toBase58(), 5, 4) : "—"}
          </div>
          <div className="sum-k">optional · shows your call &amp; claim</div>
        </div>
      </div>

      <div className="wallet-bar">
        <div className="field">
          <KeypairInput
            id="hist-user"
            label="Trader keypair (optional — shows your call per window)"
            value={userStr}
            onChange={setUserStr}
            placeholder="[123, 45, …] — 64 bytes"
          />
        </div>
      </div>

      <div className="table-wrap">
        <div className="table-top">
          <span className="card-title">Windows</span>
          <span className="mini">all times UTC</span>
        </div>
        {loading ? (
          <div className="loading">reading market accounts…</div>
        ) : rows.length === 0 ? (
          <div className="empty">
            <b>No windows opened yet.</b>
            A keeper posts the Pyth open update and creates a market account
            every fifteen minutes.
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
                  <th>Window</th>
                  <th>Closed</th>
                  <th>Status</th>
                  <th className="r">Open</th>
                  <th className="r">Close</th>
                  <th>Result</th>
                  <th className="r">Your call</th>
                  <th className="r">Claim</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ market: m, position, claimable }) => {
                  const result =
                    m.outcome === "up"
                      ? "Up wins"
                      : m.outcome === "down"
                        ? "Down wins"
                        : "Push · refund";
                  const shares = position
                    ? position.upShares + position.downShares
                    : 0n;
                  return (
                    <tr key={m.windowId.toString()}>
                      <td className="strong mono-dim">{m.windowId.toString().slice(-8)}</td>
                      <td>{stamp(m.windowEnd)} UTC</td>
                      <td>
                        <span
                          className={`badge ${
                            m.isOpen
                              ? "open"
                              : m.outcome === "up"
                                ? "settled-up"
                                : m.outcome === "down"
                                  ? "settled-down"
                                  : ""
                          }`}
                        >
                          {m.isOpen ? "Open" : "Settled"}
                        </span>
                      </td>
                      <td className="r strong">{formatBtc(m.openPrice, m.openExp)}</td>
                      <td className="r strong">{formatBtc(m.closePrice, m.closeExp)}</td>
                      <td
                        className={
                          m.outcome === "up"
                            ? "up"
                            : m.outcome === "down"
                              ? "down"
                              : ""
                        }
                      >
                        {m.status === "settled" ? result : "—"}
                      </td>
                      <td className="r">
                        {position && shares > 0n
                          ? `${formatShares(shares)} sh`
                          : "—"}
                      </td>
                      <td className="r">
                        {claimable && !position?.claimed ? (
                          <span className="up">{formatUsdc(claimable.amount)}</span>
                        ) : position?.claimed ? (
                          <span className="mini">claimed</span>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
