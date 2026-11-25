import { ArrowLeftRight, Minus, Plus } from "lucide-react";
import type { Keypair } from "@solana/web3.js";
import { MarketInfo, PoolInfo } from "@/lib/kerno";
import { formatShares } from "@/lib/fpmm";

const QUICK = ["5", "10", "50", "100"];

/**
 * The order card: one big amount, two sides, and a receipt of what the fill
 * actually costs. No order book, no slippage fields — the curve quotes it.
 */
export default function OrderPanel({
  pool,
  market,
  user,
  amount,
  setAmount,
  quote,
  onBuy,
  busy,
  balance,
}: {
  pool: PoolInfo | null;
  market: MarketInfo | null;
  user: Keypair | null;
  amount: string;
  setAmount: (v: string) => void;
  quote: { up: bigint; down: bigint } | null;
  onBuy: (side: "up" | "down") => void;
  busy: boolean;
  balance?: number | null;
}) {
  const upPrice = pool?.marginal.up ?? 0.5;
  const downPrice = pool?.marginal.down ?? 0.5;
  const isOpen = !!market?.isOpen;
  const amt = Number(amount);
  const fee = Number.isFinite(amt) ? (amt * 0.01).toFixed(2) : "0.00";

  const bump = (delta: number) => {
    const next = Math.max(0, (Number.isFinite(amt) ? amt : 0) + delta);
    setAmount(String(next));
  };

  return (
    <div className="order-card">
      <div className="order-modes">
        <button type="button" className="on">
          <ArrowLeftRight size={13} /> Higher or lower
        </button>
        <button type="button" disabled>
          Range
        </button>
      </div>

      <div className="order-amount-label">
        <span className="card-title">Size your call</span>
        <span className="mini">
          {balance == null ? "balance · —" : `${balance.toFixed(2)} USDC available`}
        </span>
      </div>

      <div className="amount">
        <button
          type="button"
          className="step-btn"
          aria-label="decrease amount"
          onClick={() => bump(-5)}
        >
          <Minus size={14} />
        </button>
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="10"
          aria-label="Amount in USDC"
        />
        <span className="usdc">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/usdc.png" alt="" width={20} height={20} className="coin" />
          <span className="unit">USDC</span>
        </span>
        <button
          type="button"
          className="step-btn"
          aria-label="increase amount"
          onClick={() => bump(5)}
        >
          <Plus size={14} />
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
            ${q}
          </button>
        ))}
      </div>

      <div className="sides">
        <button
          type="button"
          className="side-btn side-up"
          onClick={() => onBuy("up")}
          disabled={busy || !user || !isOpen}
        >
          <span className="side-l">↑ Up</span>
          <span className="side-p">${upPrice.toFixed(2)}</span>
          <span className="side-sub">
            {quote ? `≈ ${formatShares(quote.up)} shares` : "above the open"}
          </span>
        </button>

        <button
          type="button"
          className="side-btn side-down"
          onClick={() => onBuy("down")}
          disabled={busy || !user || !isOpen}
        >
          <span className="side-l">↓ Down</span>
          <span className="side-p">${downPrice.toFixed(2)}</span>
          <span className="side-sub">
            {quote ? `≈ ${formatShares(quote.down)} shares` : "below the open"}
          </span>
        </button>
      </div>

      <div className="order-foot">
        <div className="row">
          <span>Platform fee · 1%</span>
          <b>${fee}</b>
        </div>
        <div className="row">
          <span>Network gas</span>
          <b className="up">$0.00 · on Kerno</b>
        </div>
        <div className="row">
          <span>Max payout</span>
          <b>{quote ? `$${formatShares(quote.up)}` : "—"}</b>
        </div>
      </div>

      {!user && (
        <p className="mini" style={{ marginTop: 10 }}>
          Connect a devnet wallet on the Portfolio page to place a call.
          Prices come from the on-chain FPMM curve.
        </p>
      )}
    </div>
  );
}
