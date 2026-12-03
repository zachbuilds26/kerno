"use client";

import { X } from "lucide-react";
import { useWallet } from "@/components/WalletProvider";

/** First-connect gift notice: bottom sheet on mobile, centred card on desktop. */
export default function WelcomeBonus() {
  const { welcomeOpen, closeWelcome } = useWallet();
  if (!welcomeOpen) return null;

  return (
    <div className="predict-scrim" onClick={closeWelcome}>
      <div
        className="predict-sheet welcome-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to Kerno"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ps-head">
          <b>Welcome to Kerno</b>
          <button type="button" aria-label="Close" onClick={closeWelcome}>
            <X size={18} />
          </button>
        </div>
        <div className="wb-center">
          <span className="wb-lead">You just got</span>
          <span className="wb-amount">
            $100 <span className="wb-unit">USDC</span>
          </span>
        </div>
        <p className="wb-copy">
          Real devnet USDC in your wallet — not credit. Deposit it, withdraw it,
          or put it on a Bitcoin round. We also sent a little SOL for network
          fees, though gas is always on us.
        </p>
        <button type="button" className="cta-predict wb-got-it" onClick={closeWelcome}>
          Got it
        </button>
      </div>
    </div>
  );
}
