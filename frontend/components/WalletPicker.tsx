"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useWallet } from "@/components/WalletProvider";
import { listWallets } from "@/lib/walletConnect";

// The four wallets we always show, whether or not the browser has them.
const WALLETS = [
  { id: "phantom", name: "Phantom", logo: "/wallets/phantom.svg" },
  { id: "solflare", name: "Solflare", logo: "/wallets/solflare.svg" },
  { id: "backpack", name: "Backpack", logo: "/wallets/backpack.svg" },
  { id: "magic-eden", name: "Magic Eden", logo: "/wallets/magic-eden.svg" },
];

/** Wallet chooser — bottom sheet on mobile, centred card on desktop. */
export default function WalletPicker({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { connectWith, connecting } = useWallet();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  // Re-read injected providers every render; some wallets inject after mount.
  const list = listWallets();
  const detected = (id: string) => list.some((w) => w.id === id);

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
        <div className="wp-rows">
          {WALLETS.map((w) => {
            const found = detected(w.id);
            return (
              <button
                type="button"
                className={`ps-row wp-row${found ? "" : " missing"}`}
                key={w.id}
                disabled={connecting || !found}
                onClick={() => choose(w.id, w.name)}
              >
                <span className="wp-left">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={w.logo} alt="" width={22} height={22} />
                  <span>{w.name}</span>
                </span>
                <b className={found ? "up" : ""}>
                  {found ? "Detected" : "Not installed"}
                </b>
              </button>
            );
          })}
        </div>
        {error && <div className="ps-error">{error}</div>}
      </div>
    </div>
  );
}
