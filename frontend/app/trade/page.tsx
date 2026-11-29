"use client";

// The terminal — a deliberately small surface: live chart and round clock,
// the amount to bet, and the round's calls. Everything else lives elsewhere.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CandlestickChart, ChartLine, Check, TriangleAlert } from "lucide-react";
import { useWallet } from "@/components/WalletProvider";
import {
  btcPrice,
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
import { indicativeQuote, quoteFpmm, type Side } from "@/lib/fpmm";
import WindowHeader from "@/components/WindowHeader";
import PriceChart, { type ChartMode } from "@/components/PriceChart";
import OrderPanel from "@/components/OrderPanel";
import RoundDock from "@/components/trade/RoundDock";
import Odometer from "@/components/Odometer";

export default function TradePage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const { wallet, connect } = useWallet();
  const [amount, setAmount] = useState("2");
  const [chartMode, setChartMode] = useState<ChartMode>("candles");
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [market, setMarket] = useState<MarketInfo | null>(null);
  const [pool, setPool] = useState<PoolInfo | null>(null);
  const [position, setPosition] = useState<PositionInfo | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [btc, setBtc] = useState<number | null>(null);
  const lastPrice = useRef<number | null>(null);
  // Direction is state, not a ref mutated during render: the odometer must
  // receive the new direction in the same render as the new price.
  const [priceDir, setPriceDir] = useState<"up" | "down">("up");
  const [, setTick] = useState(0);

  useEffect(() => {
    const loadPrice = async () => {
      try {
        const r = await fetch("/api/btc-price", { cache: "no-store" });
        const data = await r.json();
        if (typeof data.price === "number" && Number.isFinite(data.price)) {
          const prev = lastPrice.current;
          if (prev != null && data.price !== prev) {
            setPriceDir(data.price > prev ? "up" : "down");
          }
          lastPrice.current = data.price;
          setBtc(data.price);
        }
      } catch {
        /* keep last known price */
      }
    };
    loadPrice();
    const iv = setInterval(loadPrice, 2500);
    return () => clearInterval(iv);
  }, []);

  const user = wallet;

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
    const n = Number(amount);
    const amt = BigInt(Math.round(n * 1e6));
    if (!Number.isFinite(n) || amt <= 0n) return null;
    // No seeded liquidity on devnet yet — show an indicative payout from a
    // balanced reference curve rather than a dead "wins —".
    if (!pool || !market || pool.reserve === 0n) {
      return {
        up: indicativeQuote(amt, "up"),
        down: indicativeQuote(amt, "down"),
        indicative: true,
      };
    }
    return {
      up: quoteFpmm(pool.reserve, market.upShares, market.downShares, amt, "up"),
      down: quoteFpmm(pool.reserve, market.upShares, market.downShares, amt, "down"),
      indicative: false,
    };
  }, [pool, market, amount]);

  const handleBuy = async (side: Side) => {
    if (!user || !market) {
      setNotice({ kind: "err", text: "Connect your wallet to place a call" });
      return;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setNotice({ kind: "err", text: "Enter a positive USDC amount" });
      return;
    }
    if (balance != null && value > balance) {
      setNotice({ kind: "err", text: "Amount exceeds your USDC balance" });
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
        null,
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
      const sig = await claimTx(program, connection, user, market.market, null);
      setNotice({ kind: "ok", text: `Claimed · ${sig.slice(0, 8)}…` });
      await load();
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const left = market ? countdownToWindowEnd(market.windowEnd) : 0;
  const settling = !!market && market.isOpen && left === 0;
  const clock = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  const openPrice = market ? btcPrice(market.openPrice, market.openExp) : 0;
  // A zero/negative oracle price means the strike is not published yet. Never
  // treat it as a real $0 strike — that would paint every price green.
  const strikePrice = openPrice > 0 ? openPrice : null;
  const belowStrike = btc != null && strikePrice != null && btc < strikePrice;
  const priceLabel = market
    ? market.status === "settled" && market.closePrice > 0n
      ? formatBtc(market.closePrice, market.closeExp)
      : strikePrice != null
        ? formatBtc(market.openPrice, market.openExp)
        : "Strike pending"
    : "—";
  const fmtUsd = (n: number) =>
    `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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
        <WindowHeader info={market} phase={settling ? "Settling" : "Live round"} />
      ) : (
        <div className="market-head">
          <div className="market-head-l">
            <div className="eyebrow">
              <span className="pill-live">Opening</span>
              <span className="rule" /> Bitcoin · 15-minute market
            </div>
            <h1>Bitcoin up or down?</h1>
            <div className="head-meta">
              <span className="badge">Next round opens shortly</span>
            </div>
          </div>
        </div>
      )}

      <div className="trade-grid">
        <div className="chart-card">
          <div className="chart-top">
            <div className="chart-prices">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/btc.png" alt="" width={26} height={26} className="coin" />
              <div className="chart-price-block">
                <span className="chart-price-k">Strike price</span>
                {market ? (
                  <b className="chart-price-v">{priceLabel}</b>
                ) : (
                  <span className="skeleton sk-price" />
                )}
              </div>
              <span className="chart-price-divider" />
              <div className="chart-price-block">
                <span className="chart-price-k">Current price</span>
                {btc ? (
                  <b
                    className={`chart-price-v live ${belowStrike ? "below" : "above"}`}
                  >
                    <Odometer value={fmtUsd(btc)} direction={priceDir} />
                  </b>
                ) : (
                  <span className="skeleton sk-price" />
                )}
              </div>
            </div>
            <div className="chart-clock">
              <span className="clock-k">Closes in</span>
              <div className="clock-ring">
                {market ? (
                  <span className="clock-n">
                    <Odometer value={clock} direction="down" />
                  </span>
                ) : (
                  <span className="skeleton sk-clock" />
                )}
              </div>
            </div>
          </div>

          <div className="chart-tools">
            <div className="chart-mode" role="group" aria-label="Chart style">
              <button
                type="button"
                className={chartMode === "candles" ? "on" : ""}
                aria-label="Candlestick chart"
                aria-pressed={chartMode === "candles"}
                onClick={() => setChartMode("candles")}
              >
                <CandlestickChart size={14} />
              </button>
              <button
                type="button"
                className={chartMode === "line" ? "on" : ""}
                aria-label="Live price line"
                aria-pressed={chartMode === "line"}
                onClick={() => setChartMode("line")}
              >
                <ChartLine size={14} />
              </button>
            </div>
          </div>

          <PriceChart
            strike={strikePrice}
            price={btc}
            mode={chartMode}
          />
        </div>

        <div className="trade-side">
          <OrderPanel
            market={market}
            user={user}
            amount={amount}
            setAmount={setAmount}
            quote={quoteEstimate}
            onBuy={handleBuy}
            onConnect={connect}
            busy={busy}
            balance={balance}
            title={
              strikePrice != null
                ? `Bitcoin at or above ${priceLabel}?`
                : "Bitcoin up or down?"
            }
            subtitle={
              market
                ? `15-min round · ${new Date(market.windowEnd * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`
                : "15-min market"
            }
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
