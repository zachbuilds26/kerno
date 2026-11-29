"use client";

import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { WalletLike } from "@/lib/kerno";
import { formatUsdc, type Side } from "@/lib/fpmm";

const QUICK = ["5", "25", "100", "MAX"];

/** The trading card: side, amount, quick sizes and the confirm flow. */
export default function OrderPanel({
  user,
  amount,
  setAmount,
  quote,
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
  quote: { up: bigint; down: bigint; indicative?: boolean } | null;
  onBuy: (side: Side) => void;
  onConnect: () => void;
  busy: boolean;
  market: { isOpen: boolean } | null;
  balance?: number | null;
  title: string;
  subtitle: string;
}) {
  const [side, setSide] = useState<Side>("up");
  const [drawer, setDrawer] = useState(false);
  const amt = Number(amount) || 0;

  const pick = (q: string) => {
    if (q === "MAX") setAmount(String(Math.floor(balance ?? 0)));
    else setAmount(String(Number(amount) + Number(q)));
  };

  const cents = (payout: bigint) => {
    if (!quote || amt <= 0 || payout <= 0n) return 50;
    return Math.round((amt / (Number(payout) / 1e6)) * 100);
  };
  const upCents = cents(quote?.up ?? 0n);
  const downCents = 100 - upCents;
  const payout = quote ? (side === "up" ? quote.up : quote.down) : null;

  const confirm = () => {
    setDrawer(false);
    onBuy(side);
  };

  return (
    <>
      <div className="order-card">
        <div className="oc-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/btc.png" alt="" width={30} height={30} />
          <div className="oc-head-copy">
            <span>{subtitle}</span>
            <b>{title}</b>
          </div>
        </div>

        <div className="oc-tabs">
          <button type="button" className="on">Buy</button>
          <button type="button" disabled>Sell</button>
          <button type="button" className="oc-market">
            Market <ChevronDown size={13} />
          </button>
        </div>

        <div className="oc-sides">
          <button
            type="button"
            className={`oc-side up${side === "up" ? " sel" : ""}`}
            onClick={() => setSide("up")}
          >
            <b>Higher</b>
            <small>{upCents}¢</small>
          </button>
          <button
            type="button"
            className={`oc-side down${side === "down" ? " sel" : ""}`}
            onClick={() => setSide("down")}
          >
            <b>Lower</b>
            <small>{downCents}¢</small>
          </button>
        </div>

        <div className="oc-amount-head">
          <span>Amount</span>
          <b>${amount || "0"}</b>
        </div>
        <div className="oc-input-row">
          <span>$</span>
          <input
            className="oc-input"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            aria-label="Amount in USDC"
            placeholder="0"
          />
          <span className="oc-unit">USDC</span>
        </div>

        <div className="oc-quick">
          {QUICK.map((q) => (
            <button key={q} type="button" onClick={() => pick(q)}>
              {q === "MAX" ? "Max" : `+$${q}`}
            </button>
          ))}
        </div>

        <div className="bet-available">
          AVAILABLE : {balance == null ? "—" : balance.toFixed(2)} USDC
        </div>

        <button
          type="button"
          className="cta-predict"
          disabled={busy || !market?.isOpen}
          onClick={() => (user ? setDrawer(true) : onConnect())}
        >
          {user ? "Predict" : "Connect to trade"}
        </button>

        <div className="order-foot">
          <div className="row">
            <span>Platform fee · 1%</span>
            <b>${(amt * 0.01).toFixed(2)}</b>
          </div>
          <div className="row">
            <span>Network gas</span>
            <b className="up">$0.00 · on Kerno</b>
          </div>
          <div className="row">
            <span>Max payout</span>
            <b>{payout ? formatUsdc(payout) : "—"}</b>
          </div>
        </div>
      </div>

      {drawer && (
        <div className="predict-scrim" onClick={() => setDrawer(false)}>
          <div className="predict-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ps-head">
              <b>Confirm prediction</b>
              <button type="button" aria-label="Close" onClick={() => setDrawer(false)}>
                <X size={18} />
              </button>
            </div>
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
              <b className="up">$0.00 · on Kerno</b>
            </div>
            <button
              type="button"
              className="cta-predict"
              onClick={confirm}
              disabled={busy || amt <= 0}
            >
              {busy ? "Placing…" : "Confirm prediction"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
