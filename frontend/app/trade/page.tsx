"use client";

// The terminal — a deliberately small surface: live chart and round clock,
// the amount to bet, and the round's calls. Everything else lives elsewhere.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock, TriangleAlert } from "lucide-react";
import { parseKeypair } from "@/lib/wallet";
import {
  buy as buyTx,
  claim as claimTx,
  computeClaimable,
  countdownToWindowEnd,
  createClient,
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
import WindowHeader from "@/components/WindowHeader";
import PriceChart from "@/components/PriceChart";
import OrderPanel from "@/components/OrderPanel";
import RoundDock from "@/components/trade/RoundDock";

export default function TradePage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const [userStr, setUserStr] = useState("");
  const [sponsorStr, setSponsorStr] = useState("");
  const [amount, setAmount] = useState("10");
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [market, setMarket] = useState<MarketInfo | null>(null);
  const [pool, setPool] = useState<PoolInfo | null>(null);
  const [position, setPosition] = useState<PositionInfo | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [, setTick] = useState(0);

  // Wallets are connected on the Portfolio page; the terminal just reads them.
  useEffect(() => {
    setUserStr(localStorage.getItem("kerno_user_keypair") ?? "");
    setSponsorStr(localStorage.getItem("kerno_sponsor_keypair") ?? "");
  }, []);

  const user = useMemo(() => (userStr ? parseKeypair(userStr) : null), [userStr]);
  const sponsor = useMemo(
    () => (sponsorStr ? parseKeypair(sponsorStr) : null),
    [sponsorStr],
  );

  const load = useCallback(async () => {
    const m = marketPda(windowIdNow());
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
    const iv = setInterval(load, 15000);
    return () => clearInterval(iv);
  }, [load]);

  useEffect(() => {
    const iv = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(iv);
  }, []);

  useEffect(() => {
    if (!user) return;
    getUsdcAtaBalance(connection, user.publicKey)
      .then(setBalance)
      .catch(() => setBalance(null));
  }, [connection, user, market?.windowId]);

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
    if (!user || !market) {
      setNotice({ kind: "err", text: "Connect a devnet wallet on the Portfolio page first" });
      return;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setNotice({ kind: "err", text: "Enter a positive USDC amount" });
      return;
    }
    setBusy(true);
    try {
      const sig = await buyTx(
        program,
        connection,
        user,
        market.market,
        side,
        BigInt(Math.round(value * 1e6)),
        sponsor,
      );
      setNotice({ kind: "ok", text: `Bought $${value.toFixed(2)} of ${side.toUpperCase()} · ${sig.slice(0, 8)}…` });
      await load();
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
      getUsdcAtaBalance(connection, user.publicKey).then(setBalance).catch(() => {});
    }
  };

  const handleClaim = async () => {
    if (!user || !market) return;
    setBusy(true);
    try {
      const sig = await claimTx(program, connection, user, market.market, sponsor);
      setNotice({ kind: "ok", text: `Claimed · ${sig.slice(0, 8)}…` });
      await load();
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const left = market ? countdownToWindowEnd(market.windowEnd) : 0;
  const clock = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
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
            <h1>Bitcoin up or down?</h1>
            <div className="head-meta">
              <span className="badge">Next round opens shortly</span>
            </div>
          </div>
          <div className="market-net">
            <b>Solana · devnet</b>
            <span>Pyth BTC/USD · pull oracle</span>
            <div className="market-count">--:--</div>
          </div>
        </div>
      )}

      <div className="trade-grid">
        <div className="chart-card">
          <div className="chart-top">
            <div className="chart-price">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/btc.png" alt="" width={34} height={34} className="coin-lg" />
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
                <Clock size={14} className="muted" />
                <span className="clock-n">{market ? clock : "--:--"}</span>
              </div>
              <div className="mini">{market ? `${closeAt} UTC` : "awaiting open"}</div>
            </div>
          </div>

          <div className="chart-legend">
            <span><span className="dot-inline up" /> UP <b>${(pool?.marginal.up ?? 0.5).toFixed(2)}</b></span>
            <span><span className="dot-inline down" /> DOWN <b>${(pool?.marginal.down ?? 0.5).toFixed(2)}</b></span>
            <span>Strike <b>{market ? formatBtc(market.openPrice, market.openExp) : "—"}</b></span>
          </div>

          <PriceChart
            upPrice={pool?.marginal.up ?? 0.5}
            downPrice={pool?.marginal.down ?? 0.5}
          />
        </div>

        <div className="trade-side">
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
        </div>

        <RoundDock
          market={market}
          position={position}
          claimable={claimable}
          onClaim={handleClaim}
          busy={busy}
        />
      </div>
    </div>
  );
}
