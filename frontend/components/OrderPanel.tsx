import { ArrowUp, ArrowDown, Minus, Plus } from "lucide-react";
import type { WalletLike } from "@/lib/kerno";
import { formatUsdc, type Side } from "@/lib/fpmm";

const QUICK = ["2", "5", "10", "25"];

/** The trading panel: amount, quick sizes and the two calls. */
export default function OrderPanel({
  user,
  amount,
  setAmount,
  quote,
  onBuy,
  busy,
  market,
}: {
  user: WalletLike | null;
  amount: string;
  setAmount: (v: string) => void;
  quote: { up: bigint; down: bigint } | null;
  onBuy: (side: Side) => void;
  busy: boolean;
  market: { isOpen: boolean } | null;
}) {
  const amt = Number(amount);
  const bump = (delta: number) => {
    const next = Math.max(0, (Number.isFinite(amt) ? amt : 0) + delta);
    setAmount(String(next));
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
          <b>{amount || "0"}</b>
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

      <div className="quick">
        {QUICK.map((q) => (
          <button
            key={q}
            type="button"
            className={`qchip${amount === q ? " on" : ""}`}
            onClick={() => setAmount(q)}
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
            <small>{quote ? `wins ${formatUsdc(quote.up)}` : "wins —"}</small>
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
            <small>{quote ? `wins ${formatUsdc(quote.down)}` : "wins —"}</small>
          </span>
        </button>
      </div>
    </div>
  );
}
