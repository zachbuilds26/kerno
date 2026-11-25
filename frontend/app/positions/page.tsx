"use client";

// Positions — every prediction the connected wallet has made, with outcomes
// and one-tap claims.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Layers, RefreshCw, Trophy, Wallet } from "lucide-react";
import { useWallet } from "@/components/WalletProvider";
import {
  claim as claimTx,
  computeClaimable,
  createClient,
  getMarkets,
  listUserPositions,
  shortAddress,
  type ClaimInfo,
  type MarketInfo,
  type PositionInfo,
} from "@/lib/kerno";
import { formatUsdc } from "@/lib/fpmm";
import PositionsPanel from "@/components/PositionsPanel";

interface Row {
  market: MarketInfo;
  position: PositionInfo;
  claimable: ClaimInfo | null;
}

export default function PositionsPage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const { wallet, connect } = useWallet();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const load = useCallback(async () => {
    if (!wallet) {
      setRows([]);
      return;
    }
    setLoading(true);
    const positions = await listUserPositions(program, wallet.publicKey);
    const markets = await getMarkets(program, positions.map((p) => p.market));
    setRows(
      positions
        .map((position) => {
          const market = markets.get(position.market.toBase58());
          return market
            ? { market, position, claimable: computeClaimable(market, position) }
            : null;
        })
        .filter((r): r is Row => !!r)
        .sort((a, b) => Number(b.market.windowId - a.market.windowId)),
    );
    setLoading(false);
  }, [program, wallet]);

  useEffect(() => {
    load();
  }, [load, refresh]);

  const handleClaim = async (market: MarketInfo) => {
    if (!wallet) return;
    setBusy(true);
    try {
      await claimTx(program, connection, wallet, market.market, null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const open = rows.filter((r) => r.market.status === "open").length;
  const won = rows.filter(
    (r) =>
      r.market.outcome === "up" && r.position.upShares > 0n ||
      r.market.outcome === "down" && r.position.downShares > 0n,
  ).length;
  const claimable = rows.filter((r) => !!r.claimable && !r.position.claimed);
  const value = claimable.reduce((s, r) => s + (r.claimable?.amount ?? 0n), 0n);

  return (
    <div className="app page">
      <div className="page-head">
        <div>
          <div className="eyebrow"><Layers size={12} /> Your predictions</div>
          <h1 className="page-title">Every call you made.</h1>
          <p className="page-sub" style={{ marginTop: 10 }}>
            Fifteen-minute Bitcoin rounds, their outcome and what each one paid.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-sm" onClick={() => setRefresh((r) => r + 1)} disabled={!wallet || loading}>
            <RefreshCw size={12} className={loading ? "spin" : ""} /> Refresh
          </button>
          <Link href="/trade" className="btn btn-primary btn-sm">
            New prediction <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      {!wallet ? (
        <div className="empty" style={{ border: "1px solid var(--line)", borderRadius: 12 }}>
          <b>Connect your wallet to see your predictions.</b>
          Nothing is uploaded — your wallet stays in control.
          <div style={{ marginTop: 16 }}>
            <button className="btn btn-primary btn-sm" onClick={connect}>
              <Wallet size={13} /> Connect wallet
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="pf-wallet">
            <span className="pf-avatar">{shortAddress(wallet.publicKey.toBase58(), 3, 3)}</span>
            <div>
              <b>{shortAddress(wallet.publicKey.toBase58(), 6, 5)}</b>
              <span>Connected · Solana devnet</span>
            </div>
            <span className="badge open">Active</span>
          </div>

          <div className="sum-grid">
            <div className="sum-card">
              <div className="sum-head"><Layers size={12} /> Total predictions</div>
              <div className="sum-n">{rows.length}</div>
              <div className="sum-k">across all rounds</div>
            </div>
            <div className="sum-card">
              <div className="sum-head">Still open</div>
              <div className="sum-n">{open}</div>
              <div className="sum-k">waiting for the close</div>
            </div>
            <div className="sum-card">
              <div className="sum-head"><Trophy size={12} /> Won</div>
              <div className="sum-n up">{won}</div>
              <div className="sum-k">settled in the money</div>
            </div>
            <div className="sum-card">
              <div className="sum-head">Claimable</div>
              <div className="sum-n">{formatUsdc(value)}</div>
              <div className="sum-k">{claimable.length} ready to claim</div>
            </div>
          </div>

          {loading ? (
            <div className="table-wrap"><div className="loading">reading your positions…</div></div>
          ) : rows.length === 0 ? (
            <div className="empty" style={{ border: "1px solid var(--line)", borderRadius: 12 }}>
              <b>No predictions yet.</b>
              The next Bitcoin window is always a few minutes away.
              <div style={{ marginTop: 14 }}>
                <Link href="/trade" className="btn btn-primary btn-sm">
                  Make your first call <ArrowUpRight size={11} />
                </Link>
              </div>
            </div>
          ) : (
            <PositionsPanel rows={rows} onClaim={handleClaim} busy={busy} />
          )}
        </>
      )}
    </div>
  );
}
