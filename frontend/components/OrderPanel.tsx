"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, X } from "lucide-react";
import SuccessCheck from "@/components/SuccessCheck";
import type { WalletLike } from "@/lib/kerno";
import { formatUsdc, type Side } from "@/lib/fpmm";

const QUICK = ["5", "25", "100", "MAX"];

type Quote = { up: bigint; down: bigint; indicative?: boolean } | null;
type BaseCents = { up: number; down: number };

function PanelBody({
  side,
  setSide,
  upCents,
  downCents,
  amount,
  setAmount,
  pick,
  balance,
  amt,
  onPredict,
  title,
  subtitle,
  quote,
  baseCents,
  market,
  busy,
  insufficient,
  connected,
}: {
  side: Side;
  setSide: (s: Side) => void;
  upCents: number;
  downCents: number;
  amount: string;
  setAmount: (v: string) => void;
  pick: (q: string) => void;
  balance?: number | null;
  amt: number;
  onPredict: () => void;
  title: string;
  subtitle: string;
  quote: Quote;
  baseCents: BaseCents;
  market: { isOpen: boolean } | null;
  busy: boolean;
  insufficient: boolean;
  connected: boolean;
}) {
  const open = !!market?.isOpen;
  const payout = quote && open ? (side === "up" ? quote.up : quote.down) : null;
  const selectedCents = side === "up" ? upCents : downCents;
  const baseForSide = side === "up" ? baseCents.up : baseCents.down;
  const impact = Math.max(0, selectedCents - baseForSide);
  const highImpact = impact >= 5;
  return (
    <>
      <div className="oc-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/btc.png" alt="" width={30} height={30} />
        <div className="oc-head-copy">
          <span>{subtitle}</span>
          <b>{title}</b>
        </div>
      </div>

      <div className="oc-tabs">
        <button
          type="button"
          className={side === "up" ? "on" : ""}
          onClick={() => setSide("up")}
        >
          Higher <small>{upCents}¢</small>
        </button>
        <button
          type="button"
          className={`down${side === "down" ? " on" : ""}`}
          onClick={() => setSide("down")}
        >
          Lower <small>{downCents}¢</small>
        </button>
      </div>

      <div className="oc-amount-head">
        <span>Payout</span>
        <b>{payout ? formatUsdc(payout) : "—"}</b>
      </div>
      {!open && (
        <div className="oc-closed">Market closed · next round opens shortly</div>
      )}
      <div className="oc-input-row">
        <span>$</span>
        <input
          className="oc-input"
          disabled={!open}
          inputMode="decimal"
          value={amount}
          onChange={(e) =>
            setAmount(
              e.target.value
                .replace(/[^0-9.]/g, "")
                .replace(/(\..*)\./g, "$1"),
            )
          }
          aria-label="Amount in USDC"
          placeholder="0"
        />
        <span className="oc-unit">USDC</span>
      </div>

      <div className="oc-quick">
        {QUICK.map((q) => (
          <button key={q} type="button" disabled={!open} onClick={() => pick(q)}>
            {q === "MAX" ? "Max" : `+$${q}`}
          </button>
        ))}
      </div>

      <div className="bet-available">
        AVAILABLE : {balance == null ? "—" : balance.toFixed(2)} USDC
      </div>

      {open && highImpact && (
        <div className="oc-impact-warn" role="status">
          Price impact +{impact}¢ — this order is large for the pool. The payout
          above already reflects the new price.
        </div>
      )}

      <button
        type="button"
        className="cta-predict"
        disabled={busy || !open || insufficient || !connected}
        onClick={onPredict}
      >
        {!connected
          ? "Connect wallet"
          : insufficient
            ? "Insufficient balance"
            : "Predict"}
      </button>

      <div className="order-foot">
        <div className="row">
          <span>Platform fee · 1%</span>
          <b>${(amt * 0.01).toFixed(2)}</b>
        </div>
        <div className="row">
          <span>Network gas</span>
          <b className="muted">~0.000015 SOL</b>
        </div>
        <div className="row">
          <span>Price impact</span>
          <b className={highImpact ? "warn" : undefined}>
            {impact > 0 ? `+${impact}¢` : "—"}
          </b>
        </div>
        <div className="row">
          <span>Max payout</span>
          <b>{payout ? formatUsdc(payout) : "—"}</b>
        </div>
      </div>
    </>
  );
}

/** The trading card, mobile side bar and the two-step predict flow. */
export default function OrderPanel({
  user,
  amount,
  setAmount,
  quote,
  baseCents,
  onBuy,
  onConnect,
  busy,
  market,
  balance,
  title,
  subtitle,
}: {
  user: WalletLike | null;
  amount: string;
  setAmount: (v: string) => void;
  quote: Quote;
  baseCents: BaseCents;
  onBuy: (side: Side, onSent?: () => void) => Promise<boolean>;
  onConnect: () => void;
  busy: boolean;
  market: { isOpen: boolean } | null;
  balance?: number | null;
  title: string;
  subtitle: string;
}) {
  const [side, setSide] = useState<Side>("up");
  const [sheet, setSheet] = useState<"none" | "order" | "confirm" | "success">("none");
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const amt = Number(amount) || 0;

  useEffect(() => {
    if (sheet === "none") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheet("none");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet]);

  const pick = (q: string) => {
    if (q === "MAX") {
      if (balance == null) return;
      const max = Math.floor(balance * 100) / 100;
      setAmount(String(max));
      return;
    }
    const next = Math.round((amt + Number(q)) * 100) / 100;
    setAmount(String(next));
  };

  const cents = (payout: bigint) => {
    if (!quote || amt <= 0 || payout <= 0n) return 50;
    const perShare = Number(payout) / 1e6;
    if (!Number.isFinite(perShare) || perShare <= 0) return 50;
    const price = amt / perShare;
    if (!Number.isFinite(price)) return 50;
    return Math.min(99, Math.max(1, Math.round(price * 100)));
  };
  const upCents = cents(quote?.up ?? 0n);
  const downCents = 100 - upCents;
  const insufficient = balance != null && amt > balance;
  const payout = quote ? (side === "up" ? quote.up : quote.down) : null;

  const predict = () => {
    if (!user) {
      onConnect();
      return;
    }
    setOrderError(null);
    setSheet("confirm");
  };
  const confirm = async () => {
    if (placing) return;
    setPlacing(true);
    setOrderError(null);
    try {
      // Keep the drawer open while the wallet signs — closing it here makes
      // it look like the prediction failed while the user is still approving.
      const ok = await onBuy(side, () => setSheet("success"));
      if (ok) setSheet("success");
      else setOrderError("Prediction failed. Please try again.");
    } catch (e) {
      setOrderError(e instanceof Error ? e.message : String(e));
    } finally {
      setPlacing(false);
    }
  };

  const body = (onPredict: () => void) => (
    <PanelBody
      side={side}
      setSide={setSide}
      upCents={upCents}
      downCents={downCents}
      amount={amount}
      setAmount={setAmount}
      pick={pick}
      balance={balance}
      amt={amt}
      onPredict={onPredict}
      title={title}
      subtitle={subtitle}
      quote={quote}
      baseCents={baseCents}
      market={market}
      busy={busy}
      insufficient={insufficient}
      connected={!!user}
    />
  );

  return (
    <>
      <div className="order-card">{body(predict)}</div>

      <div className="mobile-trade-bar">
        <button
          type="button"
          className={`mtb-up${side === "up" ? " on" : ""}`}
          disabled={!market?.isOpen}
          onClick={() => {
            setSide("up");
            setSheet("order");
          }}
        >
          Higher <span>{upCents}¢</span>
        </button>
        <button
          type="button"
          className={`mtb-down${side === "down" ? " on" : ""}`}
          disabled={!market?.isOpen}
          onClick={() => {
            setSide("down");
            setSheet("order");
          }}
        >
          Lower <span>{downCents}¢</span>
        </button>
      </div>

      {sheet !== "none" && (
        <div className="predict-scrim" onClick={() => setSheet("none")}>
          <div className="predict-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ps-head">
              {sheet === "confirm" && (
                <button
                  type="button"
                  className="ps-back"
                  aria-label="Back to trade panel"
                  onClick={() => setSheet("order")}
                >
                  <ChevronLeft size={18} />
                </button>
              )}
              <b>
                {sheet === "order"
                  ? "Place a call"
                  : sheet === "success"
                    ? "Prediction successful"
                    : "Confirm prediction"}
              </b>
              <button type="button" aria-label="Close" onClick={() => setSheet("none")}>
                <X size={18} />
              </button>
            </div>
            {sheet === "order" ? (
              body(predict)
            ) : sheet === "success" ? (
              <div className="ps-success">
                <span className="ps-check">
                  <SuccessCheck />
                </span>
                <b>Prediction successful</b>
                <span className="ps-success-sub">
                  {side === "up" ? "Higher" : "Lower"} · ${amount || "0"} USDC
                </span>
                <button
                  type="button"
                  className="cta-predict"
                  onClick={() => setSheet("none")}
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                <div className="ps-market">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/btc.png" alt="" width={24} height={24} />
                  <span>{title}</span>
                </div>
                <div className="ps-row">
                  <span>Side</span>
                  <b className={side === "up" ? "up" : "down"}>
                    {side === "up" ? "Higher" : "Lower"}
                  </b>
                </div>
                <div className="ps-row">
                  <span>Amount</span>
                  <b>${amount || "0"}</b>
                </div>
                <div className="ps-row">
                  <span>Est. payout</span>
                  <b>{payout ? formatUsdc(payout) : "—"}</b>
                </div>
                <div className="ps-row">
                  <span>Network gas</span>
                  <b className="muted">~0.000015 SOL</b>
                </div>
                {orderError && <div className="ps-error">{orderError}</div>}
                <button
                  type="button"
                  className="cta-predict"
                  onClick={confirm}
                  disabled={placing || busy || amt <= 0 || !market?.isOpen || insufficient}
                >
                  {placing ? "Waiting for wallet…" : "Confirm prediction"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
