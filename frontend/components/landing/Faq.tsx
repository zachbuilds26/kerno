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
    q: "How do I pay network fees?",
    a: "Your first connect sends a little devnet SOL to your wallet, and that covers the network fee for your trades. Fees are fractions of a cent. If the SOL ever runs out, top up from a faucet.",
    tags: ["SOL included", "First connect"],
  },
  {
    q: "What do I get when I first connect?",
    a: "Your first connect adds $100 of real devnet USDC straight to your wallet, plus a little SOL for network fees. It is not credit: spend it on any Bitcoin round or keep it.",
    tags: ["$100 USDC", "Yours to keep"],
  },
  {
    q: "How is the price of a side decided?",
    a: "A fixed-product market maker. $1 of USDC buys shares on one side; the curve keeps the two reserves in product balance, so the marginal price of UP plus DOWN is always at or below $1. A balanced pool reads $0.50 / $0.50.",
    tags: ["FPMM", "Always liquid"],
  },
  {
    q: "Where does the 1% fee go?",
    a: "Half to the liquidity providers backing the pool, half to the Kerno treasury. Settlement is permissionless: anyone can crank the close once the window ends.",
    tags: ["0.5% LP", "0.5% treasury"],
  },
  {
    q: "Can I leave a position early?",
    a: "Not in the current app. Positions stay open until the round settles, then winning shares are claimed. The on-chain program includes a sell instruction, but the app does not expose early exit yet.",
    tags: ["Held to settlement", "45s cutoff"],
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
