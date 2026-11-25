"use client";

// Portfolio — assets, credit and prediction history for the connected wallet.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Coins,
  Gift,
  Layers,
  RefreshCw,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useWallet } from "@/components/WalletProvider";
import {
  claim as claimTx,
  claimBonus,
  computeClaimable,
  createClient,
  getBonusCredit,
  getLpPosition,
  getMarket,
  getMarkets,
  getUsdcAtaBalance,
  listUserPositions,
  marketPda,
  poolPda,
  shortAddress,
  windowIdNow,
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

export default function PortfolioPage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const { wallet, connect } = useWallet();
  const [usdc, setUsdc] = useState(0);
  const [sol, setSol] = useState(0);
  const [bonus, setBonus] = useState<{ granted: bigint; remaining: bigint } | null>(null);
  const [lpShares, setLpShares] = useState<bigint | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [btc, setBtc] = useState<number | null>(null);
  const [refresh, setRefresh] = useState(0);

  const load = useCallback(async () => {
    if (!wallet) {
      setUsdc(0);
      setSol(0);
      setBonus(null);
      setLpShares(null);
      setRows([]);
      return;
    }
    setLoading(true);
    const key = wallet.publicKey;
    const m = marketPda(windowIdNow());
    const [bal, lamports, credit, market, lp, positions] = await Promise.all([
      getUsdcAtaBalance(connection, key).catch(() => 0),
      connection.getBalance(key).catch(() => 0),
      getBonusCredit(program, key),
      getMarket(program, m),
      getLpPosition(program, poolPda(m), key),
      listUserPositions(program, key),
    ]);
    const ms = await getMarkets(program, positions.map((p) => p.market));
    setUsdc(bal);
    setSol(lamports / 1e9);
    setBonus(credit);
    setLpShares(lp?.shares ?? null);
    void market;
    setRows(
      positions
        .map((position) => {
          const info = ms.get(position.market.toBase58());
          return info
            ? { market: info, position, claimable: computeClaimable(info, position) }
            : null;
        })
        .filter((r): r is Row => !!r)
        .sort((a, b) => Number(b.market.windowId - a.market.windowId)),
    );
    setLoading(false);
  }, [connection, program, wallet]);

  useEffect(() => {
    load();
  }, [load, refresh]);

  useEffect(() => {
    fetch("/api/btc-price", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (typeof d.price === "number") setBtc(d.price);
      })
      .catch(() => {});
  }, []);

  const handleClaimBonus = async () => {
    if (!wallet) return;
    setBusy(true);
    try {
      await claimBonus(program, connection, wallet, null);
      await load();
    } finally {
      setBusy(false);
    }
  };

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

  const claimable = rows.filter((r) => !!r.claimable && !r.position.claimed);
  const claimableValue = claimable.reduce((s, r) => s + (r.claimable?.amount ?? 0n), 0n);
  const open = rows.filter((r) => r.market.status === "open").length;
  const totalValue = usdc + Number(claimableValue) / 1e6;

  return (
    <div className="app page">
      <div className="page-head">
        <div>
          <div className="eyebrow"><Wallet size={12} /> Account</div>
          <h1 className="page-title">Portfolio.</h1>
          <p className="page-sub" style={{ marginTop: 10 }}>
            Your balance, your credit and every prediction you have made.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-sm" onClick={() => setRefresh((r) => r + 1)} disabled={loading}>
            <RefreshCw size={12} className={loading ? "spin" : ""} /> Refresh
          </button>
          <Link href="/trade" className="btn btn-primary btn-sm">
            New prediction <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      {!wallet ? (
        <div className="empty" style={{ border: "1px solid var(--line)", borderRadius: 12 }}>
          <b>Connect a wallet to see your portfolio.</b>
          Your keys stay with your wallet — Kerno never sees them.
          <div style={{ marginTop: 16 }}>
            <button className="btn btn-primary btn-sm" onClick={connect}>
              <Wallet size={13} /> Connect wallet
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="pf-wallet">
            <span className="pf-avatar">
              {shortAddress(wallet.publicKey.toBase58(), 3, 3)}
            </span>
            <div>
              <b>{shortAddress(wallet.publicKey.toBase58(), 6, 5)}</b>
              <span>Connected · Solana devnet</span>
            </div>
            <span className="badge open">Active</span>
          </div>

          <div className="sum-grid">
            <div className="sum-card">
              <div className="sum-head"><Wallet size={12} /> Portfolio value</div>
              <div className="sum-n">${totalValue.toFixed(2)}</div>
              <div className="sum-k">USDC plus claimable winnings</div>
            </div>
            <div className="sum-card">
              <div className="sum-head"><Coins size={12} /> Available USDC</div>
              <div className="sum-n">{usdc.toFixed(2)}</div>
              <div className="sum-k">withdrawable balance</div>
            </div>
            <div className="sum-card">
              <div className="sum-head"><Layers size={12} /> Predictions</div>
              <div className="sum-n">{rows.length}</div>
              <div className="sum-k">{open} still open</div>
            </div>
            <div className="sum-card">
              <div className="sum-head"><TrendingUp size={12} /> Claimable</div>
              <div className="sum-n up">{formatUsdc(claimableValue)}</div>
              <div className="sum-k">{claimable.length} settled round(s)</div>
            </div>
          </div>

          <div className="two-col">
            <div className="stack">
              {loading ? (
                <div className="table-wrap"><div className="loading">reading your account…</div></div>
              ) : rows.length === 0 ? (
                <div className="empty" style={{ border: "1px solid var(--line)", borderRadius: 12 }}>
                  <b>No predictions yet.</b>
                  Pick a side on the Bitcoin market and it will appear here.
                  <div style={{ marginTop: 14 }}>
                    <Link href="/trade" className="btn btn-primary btn-sm">
                      Make a prediction <ArrowUpRight size={11} />
                    </Link>
                  </div>
                </div>
              ) : (
                <PositionsPanel rows={rows} onClaim={handleClaim} busy={busy} />
              )}
            </div>

            <div className="stack">
              <div className="card">
                <div className="card-head">
                  <span className="card-title">Assets</span>
                  <span className="mini">devnet</span>
                </div>
                <div className="asset-row">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/usdc.png" alt="" className="coin" width={22} height={22} />
                  <div className="meta"><b>USD Coin</b><span>USDC · withdrawable</span></div>
                  <div className="amt">{usdc.toFixed(2)}<span>USDC</span></div>
                </div>
                <div className="asset-row">
                  <span className="sponsor-ico"><Gift size={13} /></span>
                  <div className="meta"><b>Signup credit</b><span>Bet-only · never withdrawable</span></div>
                  <div className="amt">{bonus ? formatUsdc(bonus.remaining) : "$0.00"}<span>credit</span></div>
                </div>
                <div className="asset-row">
                  <span className="sponsor-ico"><Coins size={13} /></span>
                  <div className="meta"><b>LP shares</b><span>Current round pool</span></div>
                  <div className="amt">{lpShares != null ? lpShares.toLocaleString("en-US") : "0"}<span>shares</span></div>
                </div>
                <div className="asset-row">
                  <span className="sponsor-ico"><Wallet size={13} /></span>
                  <div className="meta"><b>SOL</b><span>Network fee balance</span></div>
                  <div className="amt">{sol.toFixed(4)}<span>SOL</span></div>
                </div>
                {!bonus && (
                  <button className="btn btn-primary" style={{ width: "100%", marginTop: 16 }} onClick={handleClaimBonus} disabled={busy}>
                    <Gift size={13} /> Claim $100 signup credit
                  </button>
                )}
              </div>

              <div className="card">
                <div className="card-head">
                  <span className="card-title">BTC reference</span>
                  <span className="badge">Pyth</span>
                </div>
                <div className="kv">
                  <div className="kv-row"><span className="k">Current price</span><span className="v strong">{btc ? `$${btc.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "—"}</span></div>
                  <div className="kv-row"><span className="k">Settlement</span><span className="v">Pyth BTC/USD close</span></div>
                </div>
                <p className="mini" style={{ marginTop: 12 }}>
                  Signup credit can be staked on the Bitcoin market but never withdrawn.
                  Winnings pay out in USDC.
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
