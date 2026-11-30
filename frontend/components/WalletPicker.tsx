"use client";

import { useState } from "react";
import { Wallet, X } from "lucide-react";
import { useWallet } from "@/components/WalletProvider";

/** Wallet chooser — bottom sheet on mobile, centred card on desktop. */
export default function WalletPicker({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { wallets, connectWith, connecting } = useWallet();
  const [error, setError] = useState<string | null>(null);
  if (!open) return null;

  const choose = async (id: string) => {
    setError(null);
    try {
      await connectWith(id);
      onClose();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(/reject|denied|cancel/i.test(message) ? "Connection cancelled." : message);
    }
  };

  return (
    <div className="predict-scrim" onClick={onClose}>
      <div
        className="predict-sheet wallet-picker"
        role="dialog"
        aria-modal="true"
        aria-label="Connect a wallet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ps-head">
          <b>Connect a wallet</b>
          <button type="button" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <p className="wp-sub">Choose a Solana wallet on this device.</p>
        {wallets.length === 0 ? (
          <div className="wp-empty">
            No Solana wallet detected. Install Phantom, Solflare or Backpack and
            refresh this page.
          </div>
        ) : (
          <div className="wp-list">
            {wallets.map((w) => (
              <button
                type="button"
                className="wp-item"
                key={w.id}
                disabled={connecting}
                onClick={() => choose(w.id)}
              >
                <span className="wp-ico">
                  <Wallet size={16} />
                </span>
                <span>{w.name}</span>
              </button>
            ))}
          </div>
        )}
        {error && <div className="ps-error">{error}</div>}
      </div>
    </div>
  );
}
