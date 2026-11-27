import { ArrowUp, ArrowDown, Minus, Plus } from "lucide-react";
import type { WalletLike } from "@/lib/kerno";
import { formatUsdc, type Side } from "@/lib/fpmm";

const QUICK = ["5", "10", "25", "MAX"];

/** The trading panel: editable amount, quick sizes and the two calls. */
export default function OrderPanel({
  user,
  amount,
  setAmount,
  quote,
  onBuy,
  busy,
  market,
  balance,
}: {
  user: WalletLike | null;
  amount: string;
  setAmount: (v: string) => void;
  quote: { up: bigint; down: bigint; indicative?: boolean } | null;
  onBuy: (side: Side) => void;
  busy: boolean;
  market: { isOpen: boolean } | null;
  balance?: number | null;
}) {
  const amt = Number(amount);
  const bump = (delta: number) => {
    const next = Math.max(0, (Number.isFinite(amt) ? amt : 0) + delta);
    setAmount(String(next));
  };
  const pick = (q: string) => {
    if (q === "MAX") setAmount(String(Math.floor(balance ?? 0)));
    else setAmount(q);
  };
  const disabled = busy || !user || !market?.isOpen;

  return (
    <div className="order-card">
      <div className="bet-amount">
        <button
          type="button"
          className="round-step"
          aria-label="decrease amount"
          onClick={() => bump(-1)}
        >
          <Minus size={18} strokeWidth={2.4} />
        </button>
        <div className="bet-value">
          <input
            className="bet-input"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            aria-label="Amount in USDC"
            placeholder="0"
          />
          <span>USDC</span>
        </div>
        <button
          type="button"
          className="round-step"
          aria-label="increase amount"
          onClick={() => bump(1)}
        >
          <Plus size={18} strokeWidth={2.4} />
        </button>
      </div>

      <div className="bet-available">
        AVAILABLE : {balance == null ? "—" : balance.toFixed(2)} USDC
      </div>

      <div className="quick">
        {QUICK.map((q) => (
          <button
            key={q}
            type="button"
            className={`qchip${amount === q ? " on" : ""}`}
            onClick={() => pick(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <div className="sides">
        <button
          type="button"
          className="side-btn side-up"
          onClick={() => onBuy("up")}
          disabled={disabled}
        >
          <span className="side-ico">
            <ArrowUp size={18} strokeWidth={3} />
          </span>
          <span className="side-copy">
            <b>Higher</b>
            <small>
              {quote
                ? `wins ${formatUsdc(quote.up)}${quote.indicative ? " est." : ""}`
                : "wins —"}
            </small>
          </span>
        </button>

        <button
          type="button"
          className="side-btn side-down"
          onClick={() => onBuy("down")}
          disabled={disabled}
        >
          <span className="side-ico">
            <ArrowDown size={18} strokeWidth={3} />
          </span>
          <span className="side-copy">
            <b>Lower</b>
            <small>
              {quote
                ? `wins ${formatUsdc(quote.down)}${quote.indicative ? " est." : ""}`
                : "wins —"}
            </small>
          </span>
        </button>
      </div>

      <div className="order-foot">
        <div className="row">
          <span>Platform fee · 1%</span>
          <b>${Number.isFinite(amt) ? (amt * 0.01).toFixed(2) : "0.00"}</b>
        </div>
        <div className="row">
          <span>Network gas</span>
          <b className="up">$0.00 · on Kerno</b>
        </div>
        <div className="row">
          <span>Max payout</span>
          <b>{quote ? formatUsdc(quote.up) : "—"}</b>
        </div>
      </div>
    </div>
  );
}
