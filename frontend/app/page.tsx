"use client";

// Trade page — the main terminal surface:
//   window header + UTC countdown · live BTC chart (lightweight-charts) ·
//   UP/DOWN order panel w/ AMM prices · pool stats · my positions card +
//   claim · sponsor banner · permissionless open/settle crank buttons.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Keypair } from "@solana/web3.js";
import { parseKeypair } from "@/lib/wallet";
import {
  buy as buyTx,
  claim as claimTx,
  computeClaimable,
  createClient,
  ensureUsdcAta,
  getConfig,
  getMarket,
  getPoolInfo,
  getPosition,
  marketPda,
  windowIdNow,
  type ClaimInfo,
  type ConfigInfo,
  type MarketInfo,
  type PoolInfo,
  type PositionInfo,
} from "@/lib/kerno";
import { quoteFpmm, type Side } from "@/lib/fpmm";
import { openWindow, settleWindow } from "@/lib/crank";
import KeypairInput from "@/components/UserKeypairField";
import WindowHeader from "@/components/WindowHeader";
import PriceChart from "@/components/PriceChart";
import OrderPanel from "@/components/OrderPanel";
import PoolStats from "@/components/PoolStats";
import PositionsPanel from "@/components/PositionsPanel";
import SponsorBanner from "@/components/SponsorBanner";
import CrankButtons from "@/components/CrankButtons";

export default function TradePage() {
  const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL || null;
  const { connection, program } = useMemo(() => createClient(), []);
  const [userKeypairStr, setUserKeypairStr] = useState("");
  const [crankerStr, setCrankerStr] = useState("");
  const [amount, setAmount] = useState("10");
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [market, setMarket] = useState<MarketInfo | null>(null);
  const [pool, setPool] = useState<PoolInfo | null>(null);
  const [position, setPosition] = useState<PositionInfo | null>(null);
  const [config, setConfig] = useState<ConfigInfo | null>(null);

  const user = useMemo(
    () => (userKeypairStr ? parseKeypair(userKeypairStr) : null),
    [userKeypairStr],
  );
  const cranker = useMemo(
    () => (crankerStr ? parseKeypair(crankerStr) : null),
    [crankerStr],
  );

  const load = useCallback(async () => {
    const id = windowIdNow();
    const m = marketPda(id);
    const [marketInfo, poolInfo, positionInfo, configInfo] = await Promise.all([
      getMarket(program, m),
      getPoolInfo(program, m),
      user ? getPosition(program, m, user.publicKey) : Promise.resolve(null),
      getConfig(program),
    ]);
    setMarket(marketInfo);
    setPool(poolInfo);
    setPosition(positionInfo);
    setConfig(configInfo);
  }, [program, user]);

  useEffect(() => {
    load();
    const iv = setInterval(load, 3000);
    return () => clearInterval(iv);
  }, [load]);

  // On paste: make sure the user's USDC ATA exists (sponsor pays the rent).
  useEffect(() => {
    if (!user || !cranker) return;
    ensureUsdcAta(connection, user, cranker).catch(() => {});
  }, [connection, user, cranker]);

  const claimable: ClaimInfo | null = useMemo(
    () => (market && position ? computeClaimable(market, position) : null),
    [market, position],
  );

  const quoteEstimate = useMemo(() => {
    if (!pool || !market) return null;
    const amt = BigInt(Math.round(Number(amount) * 1e6));
    if (amt <= 0n) return null;
    return {
      up: quoteFpmm(pool.reserve, market.upShares, market.downShares, amt, "up"),
      down: quoteFpmm(pool.reserve, market.upShares, market.downShares, amt, "down"),
    };
  }, [pool, market, amount]);

  const handleBuy = async (side: Side) => {
    const usr = user;
    if (!usr || !market) {
      setNotice({ kind: "err", text: "paste your user keypair" });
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
      const sig = await buyTx(program, connection, usr, market.market, side, amt, cranker);
      setNotice({ kind: "ok", text: `bought $${amtUsd.toFixed(2)} of ${side.toUpperCase()} — sig ${sig.slice(0, 8)}…` });
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
      load();
    }
  };

  const handleClaim = async () => {
    const usr = user;
    if (!usr || !market) {
      setNotice({ kind: "err", text: "market not settled yet" });
      return;
    }
    setBusy(true);
    try {
      const sig = await claimTx(program, connection, usr, market.market, cranker);
      setNotice({ kind: "ok", text: `claimed — sig ${sig.slice(0, 8)}…` });
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
      load();
    }
  };

  const handleOpen = async () => {
    const usr = user;
    const cr = cranker;
    if (!usr || !cr) {
      setNotice({ kind: "err", text: "paste your user keypair (buyer) + the cranker (admin) keypair" });
      return;
    }
    const id = windowIdNow();
    setBusy(true);
    try {
      const sig = await openWindow(program, connection, cr, id);
      setNotice({ kind: "ok", text: `opened window ${id.toString()} — sig ${sig.slice(0, 8)}…` });
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
      load();
    }
  };

  const handleSettle = async () => {
    const cr = cranker;
    if (!cr) {
      setNotice({ kind: "err", text: "paste the cranker (admin) keypair to settle" });
      return;
    }
    const id = windowIdNow();
    setBusy(true);
    try {
      const sig = await settleWindow(program, connection, cr, id);
      setNotice({ kind: "ok", text: `settled window ${id.toString()} — sig ${sig.slice(0, 8)}…` });
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
      load();
    }
  };

  const positions = useMemo(
    () => (market && position ? [{ market, position, claimable }] : []),
    [market, position, claimable],
  );

  return (
    <div className="app" style={{ display: "flex", flexDirection: "column", gap: 16, minHeight: "100vh" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <h1 className="num" style={{ margin: 0, fontSize: 26 }}>Kerno</h1>
        <span className="label">The market never closes</span>
      </div>

      <KeypairInput
        id="user"
        label="User keypair (devnet — private, stays in your browser)"
        value={userKeypairStr}
        onChange={setUserKeypairStr}
        placeholder="[123, 45, …] — 64 bytes"
      />

      {notice && (
        <div className="panel" style={{ padding: 10, display: "flex", gap: 8, alignItems: "baseline" }}>
          <span className={notice.kind === "ok" ? "up" : "down"}>
            {notice.kind === "ok" ? "✓" : "✗"}
          </span>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{notice.text}</span>
          <button className="btn" style={{ marginLeft: "auto" }} onClick={() => setNotice(null)}>
            clear
          </button>
        </div>
      )}

      {market && <WindowHeader info={market} />}

      {market && pool && (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ flex: 1, minWidth: 320, display: "flex", flexDirection: "column", gap: 16 }}>
            <PriceChart
              upPrice={pool.marginal.up}
              downPrice={pool.marginal.down}
              marginValue={pool.marginal.up}
            />
            <OrderPanel
              pool={pool}
              market={market}
              user={user}
              amount={amount}
              setAmount={setAmount}
              quote={quoteEstimate}
              onBuy={handleBuy}
              busy={busy}
            />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 320 }}>
            <PoolStats pool={pool} />
            <PositionsPanel positions={positions} onClaim={handleClaim} />
            <SponsorBanner config={config} />
            <CrankButtons
              user={user}
              cranker={cranker}
              crankerStr={crankerStr}
              onCrankerChange={setCrankerStr}
              windowId={market.windowId}
              onOpen={handleOpen}
              onSettle={handleSettle}
              busy={busy}
            />
          </div>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
        {landingUrl && (
          <Link
            href={landingUrl}
            className="muted"
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            ← Back to site
          </Link>
        )}
      </div>
    </div>
  );
}
