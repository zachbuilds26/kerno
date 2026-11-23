"use client";

// The terminal — one live Bitcoin round, priced by the on-chain FPMM.
// Chart + order card + round dock, with the devnet keypair/crank controls
// tucked into a disclosure so the trading surface stays clean.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Keypair } from "@solana/web3.js";
import { ArrowUpRight, Clock, Settings2, TriangleAlert, Check } from "lucide-react";
import { parseKeypair } from "@/lib/wallet";
import {
  buy as buyTx,
  claim as claimTx,
  computeClaimable,
  countdownToWindowEnd,
  createClient,
  ensureUsdcAta,
  formatBtc,
  getMarket,
  getPoolInfo,
  getPosition,
  getUsdcAtaBalance,
  marketPda,
  windowIdNow,
  type ClaimInfo,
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
import SponsorBanner from "@/components/SponsorBanner";
import CrankButtons from "@/components/CrankButtons";
import RoundDock from "@/components/trade/RoundDock";

const MODES = [
  { label: "15m", live: true },
  { label: "1h", live: false },
  { label: "4h", live: false },
];

export default function TradePage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const [userKeypairStr, setUserKeypairStr] = useState("");
  const [crankerStr, setCrankerStr] = useState("");
  const [amount, setAmount] = useState("10");
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [market, setMarket] = useState<MarketInfo | null>(null);
  const [pool, setPool] = useState<PoolInfo | null>(null);
  const [position, setPosition] = useState<PositionInfo | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [, setTick] = useState(0);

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
    const [marketInfo, poolInfo, positionInfo] = await Promise.all([
      getMarket(program, m),
      getPoolInfo(program, m),
      user ? getPosition(program, m, user.publicKey) : Promise.resolve(null),
    ]);
    setMarket(marketInfo);
    setPool(poolInfo);
    setPosition(positionInfo);
  }, [program, user]);

  useEffect(() => {
    load();
    const iv = setInterval(load, 4000);
    return () => clearInterval(iv);
  }, [load]);

  // One-second clock so the countdown is honest, not poll-bound.
  useEffect(() => {
    const iv = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(iv);
  }, []);

  // Once both keys are present, make sure the trader's USDC account exists.
  useEffect(() => {
    if (!user) return;
    getUsdcAtaBalance(connection, user.publicKey)
      .then(setBalance)
      .catch(() => setBalance(null));
  }, [connection, user, market]);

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
    if (!Number.isFinite(Number(amount)) || amt <= 0n) return null;
    return {
      up: quoteFpmm(pool.reserve, market.upShares, market.downShares, amt, "up"),
      down: quoteFpmm(pool.reserve, market.upShares, market.downShares, amt, "down"),
    };
  }, [pool, market, amount]);

  const handleBuy = async (side: Side) => {
    const usr = user;
    if (!usr || !market) {
      setNotice({ kind: "err", text: "add a devnet keypair under Advanced first" });
      return;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setNotice({ kind: "err", text: "enter a positive USDC amount" });
      return;
    }
    const amt = BigInt(Math.round(value * 1e6));
    setBusy(true);
    try {
      const sig = await buyTx(program, connection, usr, market.market, side, amt, cranker);
      setNotice({
        kind: "ok",
        text: `Bought $${value.toFixed(2)} of ${side.toUpperCase()} · ${sig.slice(0, 8)}…`,
      });
      await load();
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
      if (usr) getUsdcAtaBalance(connection, usr.publicKey).then(setBalance).catch(() => {});
    }
  };

  const handleClaim = async () => {
    const usr = user;
    if (!usr || !market) {
      setNotice({ kind: "err", text: "no wallet or market to claim" });
      return;
    }
    setBusy(true);
    try {
      const sig = await claimTx(program, connection, usr, market.market, cranker);
      setNotice({ kind: "ok", text: `Claimed · ${sig.slice(0, 8)}…` });
      await load();
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const handleOpen = async () => {
    if (!cranker) {
      setNotice({ kind: "err", text: "add the cranker keypair to open the next window" });
      return;
    }
    const id = windowIdNow();
    setBusy(true);
    try {
      const sig = await openWindow(program, connection, cranker, id);
      setNotice({ kind: "ok", text: `Opened window ${id.toString()} · ${sig.slice(0, 8)}…` });
      await load();
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const handleSettle = async () => {
    if (!cranker || !market) {
      setNotice({ kind: "err", text: "add the cranker keypair to settle this window" });
      return;
    }
    setBusy(true);
    try {
      const sig = await settleWindow(program, connection, cranker, market.windowId);
      setNotice({
        kind: "ok",
        text: `Settled window ${market.windowId.toString()} · ${sig.slice(0, 8)}…`,
      });
      await load();
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const left = market ? countdownToWindowEnd(market.windowEnd) : 0;
  const mm = Math.floor(left / 60);
  const ss = left % 60;
  const clock = `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
  const closeAt = market
    ? new Date(market.windowEnd * 1000).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      })
    : "—";

  const priceLabel = market
    ? market.status === "settled" && market.closePrice > 0n
      ? formatBtc(market.closePrice, market.closeExp)
      : formatBtc(market.openPrice, market.openExp)
    : "—";

  return (
    <div className="app">
      {notice && (
        <div className={`notice ${notice.kind === "ok" ? "ok" : "err"}`} role="status">
          {notice.kind === "ok" ? <Check size={13} /> : <TriangleAlert size={13} />}
          <span>{notice.text}</span>
          <button className="btn btn-sm" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}

      {market ? (
        <WindowHeader info={market} />
      ) : (
        <div className="market-head">
          <div className="market-head-l">
            <div className="eyebrow">
              <span className="pill-live">Waiting</span>
              <span className="rule" /> Bitcoin · 15-minute market
            </div>
            <h1>
              Bitcoin <em>up or down?</em>
            </h1>
            <p className="page-sub" style={{ marginTop: 14 }}>
              The next round has not been opened on-chain yet. A keeper opens a
              new window every fifteen minutes — this page will pick it up
              automatically.
            </p>
          </div>
          <div className="market-net">
            <b>Solana · devnet</b>
            <span>Pyth BTC/USD · pull oracle</span>
            <div className="market-count">--:--</div>
            <span className="mini">until the next close</span>
          </div>
        </div>
      )}

      <div className="toolbar">
        <div className="modes">
          {MODES.map((m) => (
            <button
              key={m.label}
              className={`chip${m.live ? " on" : ""}`}
              disabled={!m.live}
              title={m.live ? "Live round length" : "Coming soon"}
            >
              {m.label}
              {!m.live && <span className="soon">soon</span>}
            </button>
          ))}
        </div>
        <div className="toolbar-meta">
          <span className="label">Round</span>
          <span className="mono">{market ? market.windowId.toString() : "—"}</span>
          <span className="toolbar-sep" />
          <span className="label">Settles</span>
          <span className="mono">{closeAt} UTC</span>
        </div>
      </div>

      <div className="trade-grid" style={{ marginTop: 16 }}>
        {/* ── Chart ─────────────────────────────────────────────────── */}
        <div className="trade-col">
          <div className="chart-card">
            <div className="chart-top">
              <div className="chart-price">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/btc.png" alt="" width={38} height={38} className="coin-lg" />
                <div>
                  <div className="k">
                    BTC/USD · {market?.status === "settled" ? "close" : "strike at open"}
                  </div>
                  <div className="n">{priceLabel}</div>
                </div>
                <span className="badge">Bitcoin</span>
              </div>

              <div className="chart-clock">
                <div className="clock-ring">
                  <Clock size={15} className="muted" />
                  <span className="clock-n">{market ? clock : "--:--"}</span>
                </div>
                <div className="mini">
                  {market?.status === "settled" ? "settled" : "until the close"} · {closeAt} UTC
                </div>
              </div>
            </div>

            <div className="chart-legend">
              <span>
                <span className="dot-inline up" /> UP{" "}
                <b>${(pool?.marginal.up ?? 0.5).toFixed(2)}</b>
              </span>
              <span>
                <span className="dot-inline down" /> DOWN{" "}
                <b>${(pool?.marginal.down ?? 0.5).toFixed(2)}</b>
              </span>
              <span>
                Strike <b>{market ? formatBtc(market.openPrice, market.openExp) : "—"}</b>
              </span>
              <span className="legend-note">live curve · 2.5s samples</span>
            </div>

            <PriceChart
              upPrice={pool?.marginal.up ?? 0.5}
              downPrice={pool?.marginal.down ?? 0.5}
            />
          </div>

          <SponsorBanner />
        </div>

        {/* ── Order ─────────────────────────────────────────────────── */}
        <div className="trade-col">
          <OrderPanel
            pool={pool}
            market={market}
            user={user}
            amount={amount}
            setAmount={setAmount}
            quote={quoteEstimate}
            onBuy={handleBuy}
            busy={busy}
            balance={balance}
          />
          <PoolStats pool={pool} />
        </div>

        {/* ── Round dock ────────────────────────────────────────────── */}
        <div className="trade-col room">
          <RoundDock
            market={market}
            position={position}
            claimable={claimable}
            onClaim={handleClaim}
            busy={busy}
          />

          <details className="dev">
            <summary>
              <span>Advanced · devnet keys &amp; cranks</span>
              <Settings2 size={13} />
            </summary>
            <div className="dev-body">
              <KeypairInput
                id="user"
                label="Trader keypair (devnet)"
                value={userKeypairStr}
                onChange={setUserKeypairStr}
                placeholder="[123, 45, …] — 64 bytes, or base64"
              />
              <CrankButtons
                user={user}
                cranker={cranker}
                crankerStr={crankerStr}
                onCrankerChange={setCrankerStr}
                windowId={market?.windowId ?? windowIdNow()}
                onOpen={handleOpen}
                onSettle={handleSettle}
                busy={busy}
              />
            </div>
          </details>

          <Link href="/liquidity" className="link-arrow" style={{ alignSelf: "flex-start" }}>
            Provide liquidity to this pool <ArrowUpRight size={11} />
          </Link>
        </div>
      </div>
    </div>
  );
}
