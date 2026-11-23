"use client";

// Liquidity — add/remove USDC into the pool behind the current round.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Coins, TriangleAlert } from "lucide-react";
import { parseKeypair } from "@/lib/wallet";
import {
  addLiquidity,
  createClient,
  getMarket,
  getPoolInfo,
  getLpPosition,
  marketPda,
  poolPda,
  removeLiquidity,
  windowIdNow,
  type MarketInfo,
  type PoolInfo,
} from "@/lib/kerno";
import { formatUsdc } from "@/lib/fpmm";
import KeypairInput from "@/components/UserKeypairField";
import PoolStats from "@/components/PoolStats";

export default function LiquidityPage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const [userKeypairStr, setUserKeypairStr] = useState("");
  const [amount, setAmount] = useState("100");
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pool, setPool] = useState<PoolInfo | null>(null);
  const [market, setMarket] = useState<MarketInfo | null>(null);
  const [lpShares, setLpShares] = useState<string>("0");

  const user = useMemo(
    () => (userKeypairStr ? parseKeypair(userKeypairStr) : null),
    [userKeypairStr],
  );

  const load = useCallback(async () => {
    const id = windowIdNow();
    const m = marketPda(id);
    const [poolInfo, marketInfo, lp] = await Promise.all([
      getPoolInfo(program, m),
      getMarket(program, m),
      user ? getLpPosition(program, poolPda(m), user.publicKey) : Promise.resolve(null),
    ]);
    setPool(poolInfo);
    setMarket(marketInfo);
    setLpShares(String(lp?.shares ?? 0));
  }, [program, user]);

  useEffect(() => {
    load();
    const iv = setInterval(load, 5000);
    return () => clearInterval(iv);
  }, [load]);

  const handleAdd = async () => {
    const usr = user;
    if (!usr || !market) {
      setNotice({ kind: "err", text: "add a devnet keypair — market is still loading" });
      return;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setNotice({ kind: "err", text: "enter a positive USDC amount" });
      return;
    }
    setBusy(true);
    try {
      const sig = await addLiquidity(
        program,
        connection,
        usr,
        market.market,
        BigInt(Math.round(value * 1e6)),
        null,
      );
      setNotice({ kind: "ok", text: `Added $${value.toFixed(2)} USDC · ${sig.slice(0, 8)}…` });
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
      load();
    }
  };

  const handleRemoveHalf = async () => {
    const usr = user;
    if (!usr || !market) {
      setNotice({ kind: "err", text: "add a devnet keypair first" });
      return;
    }
    const shares = BigInt(lpShares);
    if (shares <= 0n) {
      setNotice({ kind: "err", text: "no LP shares in this window yet" });
      return;
    }
    const withdraw = shares / 2n;
    setBusy(true);
    try {
      const sig = await removeLiquidity(
        program,
        connection,
        usr,
        market.market,
        withdraw,
        null,
      );
      setNotice({ kind: "ok", text: `Removed ${withdraw} LP shares · ${sig.slice(0, 8)}…` });
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
      load();
    }
  };

  return (
    <div className="app page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            <Coins size={12} /> Protocol · liquidity
          </div>
          <h1 className="page-title">Be the house.</h1>
          <p className="page-sub" style={{ marginTop: 12 }}>
            USDC in the pool backs every fill in the current round. LPs earn
            half of the 1% fee — 50 basis points on every trade.
          </p>
        </div>
        <Link href="/trade" className="btn btn-primary btn-sm">
          Back to markets <ArrowUpRight size={12} />
        </Link>
      </div>

      <div className="wallet-bar">
        <div className="field">
          <KeypairInput
            id="lp-user"
            label="LP keypair (devnet)"
            value={userKeypairStr}
            onChange={setUserKeypairStr}
            placeholder="[123, 45, …] — 64 bytes"
          />
        </div>
        <div className="wallet-bar-status">
          {market ? `round ${market.windowId.toString()}` : "loading round…"}
        </div>
      </div>

      {notice && (
        <div className={`notice ${notice.kind === "ok" ? "ok" : "err"}`} style={{ marginBottom: 16 }}>
          {notice.kind === "ok" ? <Check size={13} /> : <TriangleAlert size={13} />}
          <span>{notice.text}</span>
          <button className="btn btn-sm" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="two-col">
        <div className="stack">
          <div className="card">
            <div className="card-head">
              <span className="card-title">Your LP position</span>
              <span className="badge">50 bps</span>
            </div>

            <div className="asset-row" style={{ paddingTop: 0 }}>
              <span className="sponsor-ico">
                <Coins size={14} />
              </span>
              <div className="meta">
                <b>LP shares</b>
                <span>1:1 with USDC deposited</span>
              </div>
              <div className="amt">
                {lpShares}
                <span>of {pool?.lpShares.toString() ?? "0"}</span>
              </div>
            </div>

            <div className="order-amount-label" style={{ marginTop: 22 }}>
              <span className="card-title">Add liquidity</span>
              <span className="mini">USDC</span>
            </div>
            <div className="amount" style={{ marginBottom: 12 }}>
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="100"
                aria-label="Amount in USDC"
              />
              <span className="usdc">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/usdc.png" alt="" width={20} height={20} className="coin" />
                <span className="unit">USDC</span>
              </span>
            </div>

            <div className="dev-actions">
              <button className="btn btn-primary" onClick={handleAdd} disabled={busy || !user}>
                Add liquidity
              </button>
              <button
                className="btn"
                onClick={handleRemoveHalf}
                disabled={busy || !user || BigInt(lpShares) <= 0n}
              >
                Remove half
              </button>
            </div>

            <p className="mini" style={{ marginTop: 16 }}>
              Pool reserve {pool ? formatUsdc(pool.reserve) : "—"}. LP fee accrual
              stays in the reserve and is tracked on-chain; remove redemptions
              are capped at the pool's withdrawable USDC. On devnet the seeded
              reserve is intentionally tiny, so deposits and withdrawals can be
              degenerate.
            </p>
          </div>
        </div>

        <div className="stack">
          <PoolStats pool={pool} />
          <div className="card">
            <div className="card-head">
              <span className="card-title">Fee split</span>
            </div>
            <div className="kv">
              <div className="kv-row">
                <span className="k">Per fill</span>
                <span className="v strong">1%</span>
              </div>
              <div className="kv-row">
                <span className="k">To LPs</span>
                <span className="v strong up">0.5%</span>
              </div>
              <div className="kv-row">
                <span className="k">To treasury</span>
                <span className="v strong up">0.5%</span>
              </div>
              <div className="kv-row">
                <span className="k">Treasury uses it for</span>
                <span className="v">gas sponsorship</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
