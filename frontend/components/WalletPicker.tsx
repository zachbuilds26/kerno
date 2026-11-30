"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useWallet } from "@/components/WalletProvider";

// The four wallets we always show, whether or not the browser has them.
const WALLETS = [
  { id: "phantom", name: "Phantom", logo: "/wallets/phantom.svg" },
  { id: "solflare", name: "Solflare", logo: "/wallets/solflare.svg" },
  { id: "backpack", name: "Backpack", logo: "/wallets/backpack.svg" },
  { id: "okx", name: "OKX Wallet", logo: "/wallets/okx.svg" },
];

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

  const detected = (id: string) => wallets.some((w) => w.id === id);

  const choose = async (id: string, name: string) => {
    setError(null);
    if (!detected(id)) {
      setError(`${name} is not detected on this device. Install it and refresh.`);
      return;
    }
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
        <p className="wp-sub">Choose a Solana wallet to continue.</p>
        <div className="wp-list">
          {WALLETS.map((w) => {
            const found = detected(w.id);
            return (
              <button
                type="button"
                className={`wp-item${found ? "" : " missing"}`}
                key={w.id}
                disabled={connecting}
                onClick={() => choose(w.id, w.name)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={w.logo} alt="" width={28} height={28} />
                <span className="wp-name">{w.name}</span>
                <span className="wp-state">{found ? "Detected" : "Not installed"}</span>
              </button>
            );
          })}
        </div>
        {error && <div className="ps-error">{error}</div>}
      </div>
    </div>
  );
}
