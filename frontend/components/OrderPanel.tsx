"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bitcoin, ChevronLeft, X } from "lucide-react";
import { FaArrowDown, FaArrowUp } from "react-icons/fa6";
import SuccessCheck from "@/components/SuccessCheck";
import SlideToConfirm from "@/components/SlideToConfirm";
import type { WalletLike } from "@/lib/kerno";
import { formatUsdc, formatUsdc2, type Side } from "@/lib/fpmm";

const QUICK = ["2", "5", "10", "MAX"];

type Quote = { up: bigint; down: bigint; indicative?: boolean } | null;
type Odds = { up: number; down: number };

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
  trading,
  phase,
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
  trading: boolean;
  phase: "live" | "closing" | "settling" | "opening";
  busy: boolean;
  insufficient: boolean;
  connected: boolean;
}) {
  const open = trading;
  const payout = quote && open ? (side === "up" ? quote.up : quote.down) : null;
  return (
    <>
      <h2 className="sr-only">{title}</h2>
      <div className="oc-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/btc.png" alt="" width={30} height={30} />
        <div className="oc-head-copy">
          <span>{subtitle}</span>
          <b>Bitcoin {side === "up" ? "higher" : "lower"}</b>
        </div>
      </div>

      <div className="oc-tabs">
        <button
          type="button"
          className={`up${side === "up" ? " on" : ""}`}
          aria-pressed={side === "up"}
          disabled={!open}
          onClick={() => setSide("up")}
        >
          <FaArrowUp className="oc-tri" aria-hidden="true" /> Higher{" "}
          <small>{upCents}¢</small>
        </button>
        <button
          type="button"
          className={`down${side === "down" ? " on" : ""}`}
          aria-pressed={side === "down"}
          disabled={!open}
          onClick={() => setSide("down")}
        >
          <FaArrowDown className="oc-tri" aria-hidden="true" /> Lower{" "}
          <small>{downCents}¢</small>
        </button>
      </div>

      {!open && (
        <div className="oc-closed">
          {phase === "closing"
            ? "Window closing · trading has closed for this round"
            : phase === "settling"
              ? "Settling · this window is closed"
              : "Market closed · next round opens shortly"}
        </div>
      )}

      <div className="oc-amount-row">
        <button
          type="button"
          className="oc-round"
          disabled={!open}
          onClick={() => setAmount(String(Math.max(0, Math.round((amt - 1) * 100) / 100)))}
          aria-label="Decrease amount"
        >
          −
        </button>
        <div className="oc-amount-field">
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
        </div>
        <button
          type="button"
          className="oc-round"
          disabled={!open}
          onClick={() => setAmount(String(Math.round((amt + 1) * 100) / 100))}
          aria-label="Increase amount"
        >
          +
        </button>
      </div>

      <div className="oc-quick">
        {QUICK.map((q) => (
          <button key={q} type="button" disabled={!open} onClick={() => pick(q)}>
            {q === "MAX" ? "MAX" : `+$${q}`}
          </button>
        ))}
      </div>

      <div className="oc-receipt">
        <div className="oc-payout">
          <span>{quote?.indicative ? "Est. payout" : "Payout"}</span>
          <b className={payout ? "" : "is-hint"}>
            {payout ? formatUsdc(payout) : amt <= 0 ? "$0 wins $0" : "—"}
          </b>
        </div>

        <div className="bet-available">
          <span>Balance</span>
          <b>{balance == null ? "—" : `${balance.toFixed(2)} USDC`}</b>
        </div>
      </div>

      <button
        type="button"
        className="cta-predict"
        disabled={busy || !open || insufficient}
        onClick={onPredict}
      >
        {!connected
          ? "Connect wallet"
          : insufficient
            ? "Insufficient balance"
            : "Review prediction"}
      </button>
    </>
  );
}

/** The trading card, mobile side bar and the two-step predict flow. */
export default function OrderPanel({
  user,
  amount,
  setAmount,
  quote,
  odds,
  onBuy,
  onConnect,
  busy,
  market,
  balance,
  title,
  subtitle,
  tradeCutoffSecs = 45,
}: {
  user: WalletLike | null;
  amount: string;
  setAmount: (v: string) => void;
  quote: Quote;
  odds: Odds;
  onBuy: (side: Side, onSent?: () => void) => Promise<boolean>;
  onConnect: () => void;
  busy: boolean;
  market: { isOpen: boolean; windowEnd?: number } | null;
  balance?: number | null;
  title: string;
  subtitle: string;
  /** Buys stop this many seconds before the window ends (on-chain policy). */
  tradeCutoffSecs?: number;
}) {
  const [side, setSide] = useState<Side>("up");
  const [sheet, setSheet] = useState<"none" | "order" | "confirm" | "success">("none");
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const dismissedRef = useRef(false);
  const dismiss = useCallback(() => {
    dismissedRef.current = true;
    setSheet("none");
  }, []);
  const amt = Number(amount) || 0;

  // A round is tradeable only while the window is open, the clock has not run
  // out, and the late-window cutoff has not been reached. The program rejects
  // buys inside the cutoff, so the panel disables them at the same point and
  // waits for the keeper to settle (Settling) or the next window (Opening).
  const endPassed = market?.windowEnd != null && Date.now() / 1000 >= market.windowEnd;
  const cutoffPassed =
    market?.windowEnd != null &&
    Date.now() / 1000 >= market.windowEnd - tradeCutoffSecs;
  const trading = !!market?.isOpen && !endPassed && !cutoffPassed;
  const phase: "live" | "closing" | "settling" | "opening" = trading
    ? "live"
    : market?.isOpen
      ? cutoffPassed && !endPassed
        ? "closing"
        : "settling"
      : "opening";
  const phaseLabel =
    phase === "settling" ? "Settling" : phase === "closing" ? "Closing" : "Opening";

  useEffect(() => {
    if (sheet === "none") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, dismiss]);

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

  const upCents = odds.up;
  const downCents = odds.down;
  const insufficient = balance != null && amt > balance;
  const payout = quote ? (side === "up" ? quote.up : quote.down) : null;

  // What this stake returns if the chosen side wins, at the current cents.
  const winText = (s: Side) => {
    if (amt <= 0) return "Enter an amount";
    const cents = s === "up" ? upCents : downCents;
    const fromQuote = quote ? (s === "up" ? quote.up : quote.down) : null;
    const won =
      fromQuote ??
      BigInt(Math.round((amt * 100 / Math.max(1, cents)) * 1e6));
    const stake = `$${amt.toFixed(2).replace(/\.00$/, "")}`;
    return `${quote?.indicative ? "est. " : ""}${stake} wins ${formatUsdc2(won)}`;
  };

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
    dismissedRef.current = false;
    try {
      // The success card is opened by onSent as soon as the tx is broadcast.
      // A late resolution must not reopen it after the user dismissed it.
      const ok = await onBuy(side, () => {
        if (!dismissedRef.current) setSheet("success");
      });
      if (!ok && !dismissedRef.current) {
        setOrderError("Prediction failed. Please try again.");
      }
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
      trading={trading}
      phase={phase}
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
          disabled={!trading}
          onClick={() => {
            setSide("up");
            setSheet("order");
          }}
        >
          {trading ? (
            <>
              <span className="mtb-line">
                Higher <span>{upCents}¢</span>
              </span>
              <small>{winText("up")}</small>
            </>
          ) : (
            <span className="mtb-line">{phaseLabel}</span>
          )}
        </button>
        <button
          type="button"
          className={`mtb-down${side === "down" ? " on" : ""}`}
          disabled={!trading}
          onClick={() => {
            setSide("down");
            setSheet("order");
          }}
        >
          {trading ? (
            <>
              <span className="mtb-line">
                Lower <span>{downCents}¢</span>
              </span>
              <small>{winText("down")}</small>
            </>
          ) : (
            <span className="mtb-line">{phaseLabel}</span>
          )}
        </button>
      </div>

      {sheet !== "none" && (
        <div className="predict-scrim" onClick={dismiss}>
          <div
            className={`predict-sheet bet-sheet${sheet === "success" ? " success" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label={
              sheet === "order"
                ? "Place a call"
                : sheet === "success"
                  ? "Prediction successful"
                  : "Confirm prediction"
            }
            onClick={(e) => e.stopPropagation()}
          >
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
              <button type="button" aria-label="Close" onClick={dismiss}>
                <X size={18} />
              </button>
            </div>
            {sheet === "order" ? (
              body(predict)
            ) : sheet === "success" ? (
              <div className="ps-success">
                <span className="ps-watermark" aria-hidden="true">
                  <Bitcoin size={168} strokeWidth={1} />
                </span>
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
                  onClick={dismiss}
                >
                  Done
                </button>
              </div>
            ) : (
              <>
                <div className="ps-market">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/btc.png" alt="" width={24} height={24} />
                  <span>Bitcoin {side === "up" ? "higher" : "lower"}</span>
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
                  <span>Platform fee · 1%</span>
                  <b>${(amt * 0.01).toFixed(2)}</b>
                </div>
                <div className="ps-row">
                  <span>Network gas</span>
                  <b className="muted">~0.000015 SOL</b>
                </div>
                {orderError && <div className="ps-error">{orderError}</div>}
                <button
                  type="button"
                  className="cta-predict confirm-btn-desktop"
                  onClick={confirm}
                  disabled={placing || busy || amt <= 0 || !trading || insufficient}
                >
                  {placing ? "Waiting for wallet…" : "Confirm prediction"}
                </button>
                <div className="slide-to-confirm-mobile">
                  <SlideToConfirm
                    onConfirm={() => void confirm()}
                    disabled={placing || busy || amt <= 0 || !trading || insufficient}
                    label={placing ? "Waiting for wallet…" : "Slide to confirm"}
                    doneLabel="Confirmed"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
