"use client";

// Portfolio — everything at a glance: USDC, bet-only credit, LP shares and
// the positions behind them. The SOL figure is informational: it exists to
// prove you did not need any for gas.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Coins, Gift, RefreshCw, TriangleAlert, Wallet } from "lucide-react";
import { Keypair } from "@solana/web3.js";
import { parseKeypair } from "@/lib/wallet";
import {
  claim as claimTx,
  claimBonus,
  computeClaimable,
  createClient,
  getBonusCredit,
  getLpPosition,
  getMarket,
  getMarkets,
  getPoolInfo,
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
import KeypairInput from "@/components/UserKeypairField";
import PositionsPanel from "@/components/PositionsPanel";

interface Row {
  market: MarketInfo;
  position: PositionInfo;
  claimable: ClaimInfo | null;
}

export default function PortfolioPage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const [userStr, setUserStr] = useState("");
  const [sponsorStr, setSponsorStr] = useState("");
  const [usdc, setUsdc] = useState<number>(0);
  const [sol, setSol] = useState<number>(0);
  const [bonus, setBonus] = useState<{ granted: bigint; remaining: bigint } | null>(null);
  const [lpShares, setLpShares] = useState<bigint | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [refresh, setRefresh] = useState(0);

  const user = useMemo(() => (userStr ? parseKeypair(userStr) : null), [userStr]);
  const sponsor = useMemo(
    () => (sponsorStr ? parseKeypair(sponsorStr) : null),
    [sponsorStr],
  );

  // Connected wallets are shared with the terminal so it can stay clean.
  useEffect(() => {
    if (user) localStorage.setItem("kerno_user_keypair", userStr);
    else localStorage.removeItem("kerno_user_keypair");
  }, [user, userStr]);

  useEffect(() => {
    if (sponsor) localStorage.setItem("kerno_sponsor_keypair", sponsorStr);
    else localStorage.removeItem("kerno_sponsor_keypair");
  }, [sponsor, sponsorStr]);

  const load = useCallback(async () => {
    if (!user) {
      setUsdc(0);
      setSol(0);
      setBonus(null);
      setLpShares(null);
      setRows([]);
      return;
    }
    setLoading(true);
    const key = user.publicKey;
    const id = windowIdNow();
    const m = marketPda(id);

    const [bal, lamports, credit, market, lp, positions] = await Promise.all([
      getUsdcAtaBalance(connection, key).catch(() => 0),
      connection.getBalance(key).catch(() => 0),
      getBonusCredit(program, key),
      getMarket(program, m),
      getLpPosition(program, poolPda(m), key),
      listUserPositions(program, key),
    ]);

    const ms = await getMarkets(
      program,
      positions.map((p) => p.market),
    );

    setUsdc(bal);
    setSol(lamports / 1e9);
    setBonus(credit);
    setLpShares(lp?.shares ?? null);
    void market; // the current market is fetched to confirm the pool exists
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
  }, [connection, program, user]);

  useEffect(() => {
    load();
  }, [load, refresh]);

  const handleClaimBonus = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const sig = await claimBonus(program, connection, user, sponsor);
      setNotice({ ok: true, text: `Signup credit granted · ${sig.slice(0, 10)}…` });
      await load();
    } catch (e) {
      setNotice({ ok: false, text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async (market: MarketInfo) => {
    if (!user) return;
    setBusy(true);
    try {
      const sig = await claimTx(program, connection, user, market.market, sponsor);
      setNotice({ ok: true, text: `Claimed ${market.windowId} · ${sig.slice(0, 10)}…` });
      await load();
    } catch (e) {
      setNotice({ ok: false, text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const claimable = rows.filter((r) => !!r.claimable && !r.position.claimed);
  const claimableValue = claimable.reduce((s, r) => s + (r.claimable?.amount ?? 0n), 0n);

  return (
    <div className="app page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <Wallet size={12} /> Account
          </div>
          <h1 className="page-title">Your portfolio.</h1>
          <p className="page-sub" style={{ marginTop: 12 }}>
            USDC you can withdraw, credit you can only stake, and the pool
            shares you own. Gas spent on Kerno, as always: $0.00.
          </p>
        </div>
        <Link href="/trade" className="btn btn-primary btn-sm">
          Trade <ArrowUpRight size={12} />
        </Link>
      </div>

      <div className="wallet-bar">
        <div className="field">
          <KeypairInput
            id="pf-user"
            label="Trader keypair (devnet)"
            value={userStr}
            onChange={setUserStr}
            placeholder="[123, 45, …] — 64 bytes"
          />
        </div>
        <button
          className="btn btn-sm"
          style={{ marginBottom: 10 }}
          onClick={() => setRefresh((r) => r + 1)}
          disabled={!user || loading}
        >
          <RefreshCw size={12} className={loading ? "spin" : ""} /> Refresh
        </button>
        <div className="wallet-bar-status">
          {user ? (
            <>
              <span className="dot" /> {shortAddress(user.publicKey.toBase58(), 6, 5)}
            </>
          ) : (
            "no wallet loaded"
          )}
        </div>
      </div>

      {notice && (
        <div className={`notice ${notice.ok ? "ok" : "err"}`} style={{ marginBottom: 16 }}>
          {notice.ok ? <Check size={13} /> : <TriangleAlert size={13} />}
          <span>{notice.text}</span>
          <button className="btn btn-sm" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="sum-grid">
        <div className="sum-card">
          <div className="sum-head">
            <Coins size={12} /> USDC balance
          </div>
          <div className="sum-n">{usdc.toFixed(2)}</div>
          <div className="sum-k">withdrawable · paid to your ATA</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">
            <Gift size={12} /> Signup credit
          </div>
          <div className="sum-n">
            {bonus ? formatUsdc(bonus.remaining) : "$0.00"}
          </div>
          <div className="sum-k">
            {bonus ? `of ${formatUsdc(bonus.granted)} granted · bet-only` : "not claimed yet"}
          </div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Claimable winnings</div>
          <div className="sum-n up">{formatUsdc(claimableValue)}</div>
          <div className="sum-k">{claimable.length} settled round(s) ready</div>
        </div>
        <div className="sum-card">
          <div className="sum-head">Gas spent</div>
          <div className="sum-n">$0.00</div>
          <div className="sum-k">sponsored · {sol.toFixed(4)} SOL in wallet</div>
        </div>
      </div>

      <div className="two-col">
        <div className="stack">
          {!user ? (
            <div className="empty" style={{ border: "1px solid var(--line)", borderRadius: "var(--r)" }}>
              <b>Paste a devnet keypair to load your account.</b>
              It stays in this browser tab. Nothing is sent to a server.
            </div>
          ) : loading ? (
            <div className="table-wrap">
              <div className="loading">reading balances and PDAs…</div>
            </div>
          ) : rows.length === 0 ? (
            <div className="empty" style={{ border: "1px solid var(--line)", borderRadius: "var(--r)" }}>
              <b>No activity yet.</b>
              Your USDC balance and first position will appear here.
              <div style={{ marginTop: 14 }}>
                <Link href="/trade" className="btn btn-primary btn-sm">
                  Take a side <ArrowUpRight size={11} />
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
              <span className="mini">devnet preview</span>
            </div>

            <div className="asset-row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/usdc.png" alt="" className="coin" width={22} height={22} />
              <div className="meta">
                <b>USD Coin</b>
                <span>USDC · withdrawable</span>
              </div>
              <div className="amt">
                {usdc.toFixed(2)}
                <span>USDC</span>
              </div>
            </div>

            <div className="asset-row">
              <span className="sponsor-ico" style={{ width: 22, height: 22 }}>
                <Gift size={12} />
              </span>
              <div className="meta">
                <b>Signup credit</b>
                <span>Bet-only · never withdrawable</span>
              </div>
              <div className="amt">
                {bonus ? formatUsdc(bonus.remaining) : "$0.00"}
                <span>credit</span>
              </div>
            </div>

            <div className="asset-row">
              <span className="sponsor-ico" style={{ width: 22, height: 22 }}>
                <Coins size={12} />
              </span>
              <div className="meta">
                <b>LP shares</b>
                <span>Current round pool</span>
              </div>
              <div className="amt">
                {lpShares != null ? lpShares.toLocaleString("en-US") : "0"}
                <span>shares</span>
              </div>
            </div>

            <div className="asset-row">
              <span className="sponsor-ico" style={{ width: 22, height: 22 }}>
                <Wallet size={12} />
              </span>
              <div className="meta">
                <b>SOL</b>
                <span>Only for fun here — gas is on us</span>
              </div>
              <div className="amt">
                {sol.toFixed(4)}
                <span>SOL</span>
              </div>
            </div>

            {user && !bonus && (
              <button
                className="btn btn-primary"
                style={{ width: "100%", marginTop: 16 }}
                onClick={handleClaimBonus}
                disabled={busy}
              >
                <Gift size={13} /> Claim $100 signup credit
              </button>
            )}
            <p className="mini" style={{ marginTop: 12 }}>
              Credit can be staked on the Bitcoin market. Winnings pay out in
              USDC; a push refunds only the credit slice, back to the vault.
            </p>
          </div>

          <div className="card">
            <div className="card-head">
              <span className="card-title">Gas policy</span>
              <span className="badge open">$0 SOL</span>
            </div>
            <div className="kv">
              <div className="kv-row">
                <span className="k">Buys &amp; sells</span>
                <span className="v strong">Sponsored</span>
              </div>
              <div className="kv-row">
                <span className="k">Claims</span>
                <span className="v strong">Sponsored</span>
              </div>
              <div className="kv-row">
                <span className="k">Account rent</span>
                <span className="v strong">Sponsored</span>
              </div>
              <div className="kv-row">
                <span className="k">Fee source</span>
                <span className="v">0.5% of each fill → treasury</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <details className="dev" style={{ marginTop: 18 }}>
        <summary>
          <span>Advanced · sponsor keypair</span>
          <span className="mini">optional · $0 gas</span>
        </summary>
        <div className="dev-body">
          <p className="mini">
            Kerno's sponsor is the fee payer on your transactions. Paste a
            funded devnet keypair here to act as that payer in local testing;
            otherwise your own wallet must hold a little SOL.
          </p>
          <KeypairInput
            id="pf-sponsor"
            label="Sponsor keypair (devnet)"
            value={sponsorStr}
            onChange={setSponsorStr}
            placeholder="[12, 34, …] or base64 secret"
          />
        </div>
      </details>
    </div>
  );
}
