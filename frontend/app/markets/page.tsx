"use client";

// The terminal — a deliberately small surface: live chart and round clock,
// the amount to bet, and the round's calls. Everything else lives elsewhere.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWallet } from "@/components/WalletProvider";
import {
  ExternalLink,
  RotateCw,
} from "lucide-react";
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
  listMarkets,
  marketPda,
  windowIdNow,
  type ClaimInfo,
  type MarketInfo,
  type PoolInfo,
  type PositionInfo,
} from "@/lib/kerno";
import {
  formatUsdc,
  indicativeQuote,
  marginalPrices,
  quoteFpmm,
  type Side,
} from "@/lib/fpmm";
import { addActivity } from "@/lib/activity";
import PriceChart from "@/components/PriceChart";
import OrderPanel from "@/components/OrderPanel";
import RoundDock from "@/components/trade/RoundDock";
import Odometer from "@/components/Odometer";

/** Full-page shimmer shown only on the first read of the live round. */
function MarketLoading() {
  return (
    <div className="app trade-page mk-loading" aria-busy="true" aria-label="Loading live round">
      <h1 className="pf2-heading trade-heading">Markets</h1>
      <div className="trade-grid">
        <div className="market-chart-card pcard">
          <div className="pcard-head">
            <span className="pcard-coin skeleton mk-skel-coin" />
            <div className="pcard-head-copy">
              <span className="skeleton mk-skel-title-sm" />
              <span className="skeleton mk-skel-micro" />
            </div>
            <div className="pcard-head-actions">
              <span className="skeleton mk-skel-icon" />
              <span className="skeleton mk-skel-icon" />
            </div>
          </div>

          <div className="pcard-main">
            <div className="pcard-stats">
              <div className="pcard-stat">
                <span className="skeleton mk-skel-stat-k" />
                <span className="skeleton mk-skel-stat-v" />
              </div>
              <div className="pcard-stat">
                <span className="skeleton mk-skel-stat-k" />
                <span className="skeleton mk-skel-stat-v" />
              </div>
              <div className="pcard-clock">
                <span className="skeleton mk-skel-stat-k" />
                <span className="skeleton mk-skel-stat-v short" />
              </div>
            </div>
            <div className="skeleton mk-skel-chart" />
            <div className="pcard-foot">
              <span className="skeleton mk-skel-micro short" />
              <span className="skeleton mk-skel-micro short" />
            </div>
          </div>
        </div>

        <div className="trade-side">
          <div className="order-card mk-skel-order">
            <div className="oc-head">
              <div className="oc-head-copy">
                <span className="skeleton mk-skel-micro" />
                <span className="skeleton mk-skel-title-sm" />
              </div>
            </div>
            <div className="oc-tabs">
              <span className="skeleton mk-skel-tab-pill" />
              <span className="skeleton mk-skel-tab-pill" />
            </div>
            <div className="oc-amount-row">
              <span className="skeleton mk-skel-round" />
              <span className="skeleton mk-skel-amount" />
              <span className="skeleton mk-skel-round" />
            </div>
            <div className="oc-quick">
              {Array.from({ length: 4 }, (_, i) => (
                <span className="skeleton mk-skel-chip" key={i} />
              ))}
            </div>
            <div className="skeleton mk-skel-payout" />
            <div className="skeleton mk-skel-available" />
            <span className="skeleton mk-skel-cta big" />
          </div>
        </div>

        <div className="dock mk-skel-dock">
          <div className="dock-tabs">
            <span className="skeleton mk-skel-tab" />
            <span className="skeleton mk-skel-tab" />
          </div>
          <div className="dock-body">
            <div className="dock-th">
              <span>Trader</span>
              <span>Call</span>
              <span className="r">In</span>
              <span className="r">Payout</span>
            </div>
            {Array.from({ length: 6 }, (_, i) => (
              <div className="call-row" key={i}>
                <span className="skeleton mk-skel-line" />
                <span className="skeleton mk-skel-pill" />
                <span className="skeleton mk-skel-line short" />
                <span className="skeleton mk-skel-line short" />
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
  const [reloadToken, setReloadToken] = useState(0);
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
    const iv = setInterval(() => void load(), hasMarket ? 5_000 : 3_000);
    return () => clearInterval(iv);
  }, [load, hasMarket]);

  // All-time volume: every USDC staked on every market (cost paid in).
  const [allVol, setAllVol] = useState<bigint | null>(null);
  useEffect(() => {
    let alive = true;
    const loadVol = async () => {
      const all = await listMarkets(program);
      if (!alive || all.length === 0) return;
      setAllVol(all.reduce((s, m) => s + m.upCost + m.downCost, 0n));
    };
    void loadVol();
    const iv = setInterval(loadVol, 60_000);
    return () => {
      alive = false;
      clearInterval(iv);
    };
  }, [program]);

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
      setReloadToken((t) => t + 1);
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
      setReloadToken((t) => t + 1);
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
  const fmtTime = (epoch: number) =>
    new Date(epoch * 1000).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    });
  const current = btc;
  const mins = Math.floor(left / 60);
  const secs = left % 60;
  const programUrl =
    "https://explorer.solana.com/address/9hYXc9eyzHTMNcMoCX5ejaunJG4qhSRatpQjCyCEpb3m?cluster=devnet";

  if (loading) return <MarketLoading />;

  return (
    <div className="app trade-page">
      <h1 className="pf2-heading trade-heading">Markets</h1>
      <div className="trade-grid">
        <div className="market-chart-card pcard">
          <div className="pcard-head">
            <span className="pcard-coin">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/btc.png" alt="" width={22} height={22} />
            </span>
            <div className="pcard-head-copy">
              <b>
                BTC Up or Down 15m
              </b>
              <span>
                Total Vol {allVol == null ? "…" : formatUsdc(allVol)}
                {market
                  ? ` · ${fmtTime(market.windowStart)} – ${fmtTime(market.windowEnd)} UTC`
                  : " · next round opening"}
              </span>
            </div>
            <div className="pcard-head-actions">
              <button
                type="button"
                aria-label="Refresh page"
                title="Refresh page"
                onClick={() => window.location.reload()}
              >
                <RotateCw size={15} strokeWidth={2} />
              </button>
              <a href={programUrl} target="_blank" rel="noreferrer" aria-label="Open in explorer">
                <ExternalLink size={15} strokeWidth={2} />
              </a>
            </div>
          </div>

          <div className="pcard-main">
            <div className="pcard-stats">
              <div className="pcard-stat stat-strike">
                <span>Strike Price</span>
                <b>
                  <Odometer value={priceLabel} direction="down" />
                </b>
              </div>
              <div className="pcard-stat stat-current">
                <span>Current Price</span>
                <b className={belowStrike ? "down" : "up"}>
                  {current ? (
                    <Odometer value={fmtUsd(current)} direction={priceDir} />
                  ) : (
                    "—"
                  )}
                </b>
              </div>
              <div className="pcard-clock">
                <span className="clock-k">Closes in</span>
                <b className="pcard-timer">
                  <Odometer
                    value={`${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`}
                    direction="down"
                  />
                </b>
              </div>
            </div>

            <PriceChart strike={strikePrice} price={btc} />

            <div className="pcard-foot">
              <span className="pcard-foot-tag">
                {settling ? "Settling" : market?.status === "settled" ? "Settled" : "Live round"}
              </span>
              <span>{market ? `Window ${market.windowId.toString()}` : "Opening"}</span>
              <span>Pyth BTC/USD · Solana devnet</span>
            </div>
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
          reload={reloadToken}
        />
      </div>
    </div>
  );
}
