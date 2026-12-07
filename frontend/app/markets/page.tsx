"use client";

// The terminal — a deliberately small surface: live chart and round clock,
// the amount to bet, and the round's calls. Everything else lives elsewhere.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { indicativeQuote, marginalPrices, quoteFpmm, type Side } from "@/lib/fpmm";
import { addActivity } from "@/lib/activity";
import WindowHeader from "@/components/WindowHeader";
import PriceChart from "@/components/PriceChart";
import OrderPanel from "@/components/OrderPanel";
import RoundDock from "@/components/trade/RoundDock";
import Odometer from "@/components/Odometer";

/** Full-page shimmer shown only on the first read of the live round. */
function MarketLoading() {
  return (
    <div className="app mk-loading" aria-busy="true" aria-label="Loading live round">
      <div className="trade-grid">
        <div className="market-chart-card">
          <div className="market-head">
            <div className="market-head-l">
              <div className="eyebrow">
                <span className="skeleton mk-skel-pill" />
                <span className="rule" />
                <span className="skeleton mk-skel-micro" />
              </div>
              <span className="skeleton mk-skel-title" />
              <div className="head-meta">
                <span className="skeleton mk-skel-badge" />
                <span className="skeleton mk-skel-badge" />
              </div>
            </div>
          </div>

          <div className="chart-card">
            <div className="chart-top">
              <div className="chart-prices">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/btc.png" alt="" width={26} height={26} className="coin" />
                <div className="chart-price-block">
                  <span className="chart-price-k">Strike price</span>
                  <span className="skeleton sk-price" />
                </div>
                <span className="chart-price-divider" />
                <div className="chart-price-block">
                  <span className="chart-price-k">Current price</span>
                  <span className="skeleton sk-price" />
                </div>
              </div>
              <div className="chart-clock">
                <span className="clock-k">Closes in</span>
                <div className="clock-ring">
                  <span className="skeleton sk-clock" />
                </div>
              </div>
            </div>
            <PriceChart strike={null} price={null} />
          </div>
        </div>

        <div className="trade-side">
          <div className="order-card mk-skel-order">
            <div className="order-head">
              <span className="skeleton mk-skel-micro" />
              <span className="skeleton mk-skel-micro" />
            </div>
            <span className="skeleton mk-skel-line" />
            <span className="skeleton mk-skel-line short" />
            <span className="skeleton mk-skel-input" />
            <div className="mk-skel-sides">
              <span className="skeleton mk-skel-side" />
              <span className="skeleton mk-skel-side" />
            </div>
            <span className="skeleton mk-skel-cta" />
          </div>
        </div>

        <div className="dock mk-skel-dock">
          <div className="dock-tabs">
            <span className="skeleton mk-skel-tab" />
            <span className="skeleton mk-skel-tab" />
          </div>
          <div className="dock-th">
            <span>Trader</span>
            <span>Call</span>
            <span>In</span>
          </div>
          <div className="dock-body">
            {Array.from({ length: 6 }, (_, i) => (
              <div className="call-row" key={i}>
                <span className="skeleton mk-skel-avatar" />
                <span className="skeleton mk-skel-pill" />
                <span className="skeleton mk-skel-line" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function TradePage() {
  const { connection, program } = useMemo(() => createClient(), []);
  const { wallet, connect } = useWallet();
  const [amount, setAmount] = useState("2");
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [market, setMarket] = useState<MarketInfo | null>(null);
  const [pool, setPool] = useState<PoolInfo | null>(null);
  const [position, setPosition] = useState<PositionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const firstLoad = useRef(true);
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
    if (firstLoad.current) setLoading(true);
    try {
      const m = marketPda(windowIdNow());
      const [marketInfo, poolInfo, positionInfo] = await Promise.all([
        getMarket(program, m),
        getPoolInfo(program, m),
        user ? getPosition(program, m, user.publicKey) : Promise.resolve(null),
      ]);
      setMarket(marketInfo);
      setPool(poolInfo);
      setPosition(positionInfo);
    } finally {
      if (firstLoad.current) {
        firstLoad.current = false;
        setLoading(false);
      }
    }
  }, [program, user]);

  // Poll faster while waiting for the keeper to open the current window.
  const hasMarket = !!market;
  useEffect(() => {
    void load();
    const iv = setInterval(() => void load(), hasMarket ? 15_000 : 5_000);
    return () => clearInterval(iv);
  }, [load, hasMarket]);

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

  const baseCents = useMemo(() => {
    if (!pool || !market || pool.reserve === 0n) return { up: 50, down: 50 };
    const m = marginalPrices(pool.reserve, market.upShares, market.downShares);
    return {
      up: Math.round(m.up * 100),
      down: Math.round(m.down * 100),
    };
  }, [pool, market]);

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

  const handleBuy = async (side: Side, onSent?: () => void): Promise<boolean> => {
    if (!user || !market) {
      setNotice({ kind: "err", text: "Connect your wallet to place a call" });
      return false;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setNotice({ kind: "err", text: "Enter a positive USDC amount" });
      return false;
    }
    if (balance != null && value > balance) {
      setNotice({ kind: "err", text: "Amount exceeds your USDC balance" });
      return false;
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
        onSent,
      );
      setNotice({ kind: "ok", text: `Bought $${value.toFixed(2)} of ${side.toUpperCase()} · ${sig.slice(0, 8)}…` });
      addActivity({
        type: "prediction",
        amount: value,
        side,
        signature: sig,
      });
      // Refresh in the background — the success state should not wait on RPC.
      void load();
      return true;
    } catch (e) {
      setNotice({ kind: "err", text: String((e as Error)?.message ?? e) });
      return false;
    } finally {
      setBusy(false);
      getUsdcAtaBalance(connection, user.publicKey).then(setBalance).catch(() => {});
    }
  };

  const handleClaim = async (onSent?: () => void): Promise<boolean> => {
    if (!user || !market) return false;
    setBusy(true);
    try {
      const sig = await claimTx(program, connection, user, market.market, null, onSent);
      addActivity({
        type: "claim",
        amount: claimable ? Number(claimable.amount) / 1e6 : 0,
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

  if (loading) return <MarketLoading />;

  return (
    <div className="app">
      <div className="trade-grid">
        <div className="market-chart-card">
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

          <div className="chart-card">
            <div className="chart-top">
              <div className="chart-prices">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/btc.png" alt="" width={26} height={26} className="coin" />
                <div className="chart-price-block">
                  <span className="chart-price-k">Strike price</span>
                  {market ? (
                    <b className="chart-price-v">
                      <Odometer value={priceLabel} direction="down" />
                    </b>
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

            <PriceChart strike={strikePrice} price={btc} />
          </div>
        </div>

        <div className="trade-side">
          <OrderPanel
            market={market}
            user={user}
            amount={amount}
            setAmount={setAmount}
            quote={quoteEstimate}
            odds={baseCents}
            onBuy={handleBuy}
            onConnect={connect}
            busy={busy}
            balance={balance}
            title={
              strikePrice != null
                ? `Bitcoin above or below ${priceLabel}?`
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
