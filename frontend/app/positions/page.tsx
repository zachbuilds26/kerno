"use client";

// Positions — every prediction the connected wallet has made, with outcomes
// and one-tap claims.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Wallet } from "lucide-react";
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
import { addActivity } from "@/lib/activity";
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
  const firstLoad = useRef(true);
  const loadSeq = useRef(0);
  const walletKey = wallet?.publicKey.toBase58() ?? "";

  // A new wallet starts from a clean table: never show the previous account's
  // positions while its own read is in flight.
  useEffect(() => {
    firstLoad.current = true;
    setRows([]);
  }, [walletKey]);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    if (!wallet) {
      setRows([]);
      setLoading(false);
      return;
    }
    if (firstLoad.current) setLoading(true);
    const positions = await listUserPositions(program, wallet.publicKey);
    const markets = await getMarkets(program, positions.map((p) => p.market));
    // Drop answers that arrived after a newer load (or a wallet switch).
    if (seq !== loadSeq.current) return;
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
    firstLoad.current = false;
  }, [program, wallet]);

  useEffect(() => {
    void load();
  }, [load, refresh]);

  const handleClaim = async (
    market: MarketInfo,
    onSent?: () => void,
  ): Promise<boolean> => {
    if (!wallet) return false;
    setBusy(true);
    try {
      const sig = await claimTx(program, connection, wallet, market.market, null, onSent);
      const row = rows.find(
        (r) => r.market.market.toBase58() === market.market.toBase58(),
      );
      addActivity({
        type: "claim",
        amount: row?.claimable ? Number(row.claimable.amount) / 1e6 : 0,
        signature: sig,
      });
      void load();
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  };

  const sideCount = (r: Row) =>
    (r.position.upShares > 0n ? 1 : 0) + (r.position.downShares > 0n ? 1 : 0);
  const calls = rows.reduce((n, r) => n + sideCount(r), 0);
  const open = rows.reduce(
    (n, r) => (r.market.status === "open" ? n + sideCount(r) : n),
    0,
  );
  let won = 0;
  let lost = 0;
  for (const r of rows) {
    if (r.market.status !== "settled" || r.market.outcome === "push") continue;
    if (r.position.upShares > 0n) {
      if (r.market.outcome === "up") won++;
      else lost++;
    }
    if (r.position.downShares > 0n) {
      if (r.market.outcome === "down") won++;
      else lost++;
    }
  }
  const claimable = rows.filter((r) => !!r.claimable && !r.position.claimed);
  const value = claimable.reduce((s, r) => s + (r.claimable?.amount ?? 0n), 0n);

  return (
    <div className="app page pos2">
      <div className="pos2-header">
        <div className="pos2-heading">
          <h1>Positions</h1>
          <p>Fifteen-minute Bitcoin rounds, their outcome and what each one paid.</p>
          {wallet && (
            <span className="pos2-wallet">
              {shortAddress(wallet.publicKey.toBase58(), 5, 5)} · Solana devnet
            </span>
          )}
        </div>
        <div className="pos2-stats">
          <div className="pos2-stat">
            <span className="pos2-stat-label">Total predictions</span>
            <b>{calls}</b>
            <small>across all rounds</small>
          </div>
          <div className="pos2-stat">
            <span className="pos2-stat-label">Still open</span>
            <b>{open}</b>
            <small>waiting for the close</small>
          </div>
          <div className="pos2-stat">
            <span className="pos2-stat-label">W/L</span>
            <b className="wl">
              <span className="up">{won}</span>
              <span className="sep">/</span>
              <span className="down">{lost}</span>
            </b>
            <small>wins / losses</small>
          </div>
          <div className="pos2-stat">
            <span className="pos2-stat-label">Claimable</span>
            <b>{formatUsdc(value)}</b>
            <small>{claimable.length} ready to claim</small>
          </div>
        </div>
      </div>

      {!wallet ? (
        <div className="pos2-card pos2-empty">
          <b>Connect your wallet to see your predictions.</b>
          <span>Nothing is uploaded — your wallet stays in control.</span>
          <button className="btn btn-primary btn-sm" onClick={connect}>
            <Wallet size={13} /> Connect wallet
          </button>
        </div>
      ) : loading ? (
        <div className="pos2-card">
          <div className="pos2-scroll">
            <div className="pos2-row pos2-head">
              <span>#</span><span>MARKET</span><span>SIDE</span>
              <span className="r">CLAIMABLE</span>
              <span className="pos2-col-shares r">SHARES</span>
              <span className="pos2-col-cost r">COST</span>
              <span className="pos2-col-status">STATUS</span>
              <span className="r" />
            </div>
            <div className="pos2-body">
              {Array.from({ length: 5 }, (_, i) => (
                <div className="pos2-row pos2-skeleton" key={i}>
                  <span className="sk" /><span className="sk" /><span className="sk" />
                  <span className="sk" />
                  <span className="pos2-col-shares sk" /><span className="pos2-col-cost sk" />
                  <span className="pos2-col-status sk" /><span className="sk" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <div className="pos2-card pos2-empty">
          <b>No predictions yet.</b>
          <span>The next Bitcoin window is always a few minutes away.</span>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setRefresh((n) => n + 1)}
          >
            Refresh
          </button>
        </div>
      ) : (
        <PositionsPanel rows={rows} onClaim={handleClaim} busy={busy} />
      )}
    </div>
  );
}
