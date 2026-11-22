"use client";

// Liquidity page — add/remove USDC into the pool (LP positions + stats).
import { useCallback, useEffect, useMemo, useState } from "react";
import { parseKeypair } from "@/lib/wallet";
import {
  addLiquidity,
  createClient,
  getMarket,
  getPoolInfo,
  lpPositionPda,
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
    const [poolInfo, marketInfo] = await Promise.all([
      getPoolInfo(program, m),
      getMarket(program, m),
    ]);
    setPool(poolInfo);
    setMarket(marketInfo);
    if (user) {
      try {
        const lpPos = await (program.account as any).lpPosition.fetch(
          lpPositionPda(poolPda(m), user.publicKey),
        );
        setLpShares(String(lpPos?.shares ?? 0));
      } catch {
        setLpShares("0");
      }
    }
  }, [program, user]);

  useEffect(() => {
    load();
    const iv = setInterval(load, 5000);
    return () => clearInterval(iv);
  }, [load]);

  const handleAdd = async () => {
    const usr = user;
    if (!usr || !market) {
      setNotice({ kind: "err", text: "paste your user keypair and market is loading…" });
      return;
    }
    const amtUsd = Number(amount);
    if (!Number.isFinite(amtUsd) || amtUsd <= 0) {
      setNotice({ kind: "err", text: "enter a positive USD amount" });
      return;
    }
    const amt = BigInt(Math.round(amtUsd * 1e6));
    setBusy(true);
    try {
      const sig = await addLiquidity(program, connection, usr, market.market, amt, null);
      setNotice({ kind: "ok", text: `added $${amtUsd.toFixed(2)} USDC to the pool — sig ${sig.slice(0, 8)}…` });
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
      setNotice({ kind: "err", text: "paste your user keypair first" });
      return;
    }
    const shares = BigInt(lpShares);
    if (shares <= 0n) {
      setNotice({ kind: "err", text: "you have no LP shares in the current window yet" });
      return;
    }
    const withdraw = shares / 2n;
    setBusy(true);
    try {
      const sig = await removeLiquidity(program, connection, usr, market.market, withdraw, null);
      setNotice({ kind: "ok", text: `removed ${withdraw.toString()} LP shares — sig ${sig.slice(0, 8)}…` });
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
      load();
    }
  };

  return (
    <div className="app" style={{ display: "flex", flexDirection: "column", gap: 16, minHeight: "100vh" }}>
      <h1 className="num" style={{ margin: 0, fontSize: 26 }}>Liquidity</h1>
      <KeypairInput
        id="user"
        label="User keypair (admin — add/remove move tokens)"
        value={userKeypairStr}
        onChange={setUserKeypairStr}
        placeholder="[123, 45, …] — 64 bytes"
      />
      {notice && (
        <div className="panel" style={{ padding: 10, display: "flex", gap: 8 }}>
          <span className={notice.kind === "ok" ? "up" : "down"}>{notice.kind === "ok" ? "✓" : "✗"}</span>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{notice.text}</span>
          <button className="btn" style={{ marginLeft: "auto" }} onClick={() => setNotice(null)}>clear</button>
        </div>
      )}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
        <PoolStats pool={pool} />
        <div className="panel" style={{ padding: 16, width: 320 }}>
          <h2 style={{ margin: 0 }}>LP shares</h2>
          <div
            className="num"
            style={{ fontSize: 16, marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}
          >
            <span>
              Your LP shares: <span className="up">{lpShares}</span>
              {pool?.lpShares ? ` / total ${pool.lpShares.toString()}` : ""}
              {pool ? ` — ${formatUsdc(pool.reserve)} reserve` : ""}
            </span>
            <span className="muted num" style={{ fontSize: 12 }}>
              1:1 with USDC deposited; LP fee accrual (50 bps) stays in the pool reserve.
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="input num"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="100"
                style={{ width: "45%" }}
              />
              <button className="btn btn-primary" onClick={handleAdd} disabled={busy || !user}>
                Add $ amount
              </button>
            </div>
            <div>
              <button
                className="btn"
                onClick={handleRemoveHalf}
                disabled={busy || !user || BigInt(lpShares) <= 0n}
              >
                Remove half of my shares
              </button>
              <span className="muted num" style={{ fontSize: 11, marginLeft: 8 }}>
                (up to $1,000 of withdrawable USDC — payout obligations are tracked)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
