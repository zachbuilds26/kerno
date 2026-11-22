import { useEffect, useState } from "react";
import { Keypair } from "@solana/web3.js";
import { parseKeypair } from "@/lib/wallet";

export default function KeypairInput({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [valid, setValid] = useState(false);
  useEffect(() => {
    setValid(value ? parseKeypair(value) !== null : false);
  }, [value]);

  return (
    <div>
      <label htmlFor={id} className="label block mb-1">
        {label}
      </label>
      <textarea
        id={id}
        className="textarea w-full min-h-[44px]"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        rows={2}
      />
      <div className="mt-1 text-[11px]">
        <span className={valid ? "text-green-400" : "text-[var(--text-3)]"}>
          {valid
            ? "✓ valid keypair"
            : value
              ? "✗ must be a 64-byte keypair (JSON array of 64 numbers or base64)"
              : "devnet wallets only — never paste your real mainnet key"}
        </span>
        {!valid && (
          <span className="text-[var(--down)]"> (hidden, paste is fine — it stays in your browser only)</span>
        )}
      </div>
    </div>
  );
}
