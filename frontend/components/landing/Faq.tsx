"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

const ITEMS = [
  {
    q: "What does Kerno settle on?",
    a: "The Pyth BTC/USD price at the close of each 15-minute window. Every window records an opening price when it is created and a closing price when it is settled — the contract compares the two. No house decision, no discretion.",
    tags: ["Pyth oracle", "On-chain"],
  },
  {
    q: "How do I pay for gas?",
    a: "You don't. Kerno sponsors the fee for every trade: the sponsor wallet is the fee payer, you only sign. You can hold exactly $0 SOL and still buy, sell and claim. A slice of the 1% fill fee funds the sponsor.",
    tags: ["$0 SOL", "Sponsored"],
  },
  {
    q: "What is the $100 signup credit?",
    a: "A new wallet can claim $100 of bet-only credit on the Bitcoin market. It can be staked, but never withdrawn — winnings from credit are paid as normal USDC, and a push refunds the credit slice back to the bonus vault so it can't be laundered into cash.",
    tags: ["Bonus", "Bet-only"],
  },
  {
    q: "How is the price of a side decided?",
    a: "A fixed-product market maker. $1 of USDC buys shares on one side; the curve keeps the two reserves in product balance, so the marginal price of UP plus DOWN is always at or below $1. A balanced pool reads $0.50 / $0.50.",
    tags: ["FPMM", "Always liquid"],
  },
  {
    q: "Where does the 1% fee go?",
    a: "Half to the liquidity providers backing the pool, half to the Kerno treasury — which pays for the gas sponsorship. Settlement is permissionless: anyone can crank the close once the window ends.",
    tags: ["0.5% LP", "0.5% treasury"],
  },
  {
    q: "Can I leave a position early?",
    a: "Yes. Selling before the close returns the live curve value of your shares, minus the same 1% fill fee. There is no lock-up and no penalty beyond the fee. In the final seconds the policy applies a small late-window fee ramp to protect the pool from stale-price sniping.",
    tags: ["Cash out", "Late-window fee"],
  },
];

export default function Faq() {
  const [open, setOpen] = useState(0);

  return (
    <div className="faq-list">
      {ITEMS.map((item, i) => {
        const isOpen = open === i;
        return (
          <div className={`faq-item${isOpen ? " open" : ""}`} key={item.q}>
            <button
              type="button"
              className="faq-q"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? -1 : i)}
            >
              <span className="n">{String(i + 1).padStart(2, "0")}</span>
              <span className="t">{item.q}</span>
              <ChevronDown size={16} className="chev" />
            </button>
            <div className="faq-a">
              <div className="faq-a-inner">
                <p>{item.a}</p>
                <div className="faq-tags">
                  {item.tags.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
