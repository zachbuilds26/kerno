import { useEffect, useState } from "react";
import { Check, TriangleAlert } from "lucide-react";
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
    <div className="field">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <textarea
        id={id}
        className="textarea"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        rows={2}
      />
      <div className="field-status">
        {valid ? (
          <span className="up">
            <Check size={11} /> keypair loaded · stays in this tab
          </span>
        ) : value ? (
          <span className="down">
            <TriangleAlert size={11} /> not a valid 64-byte keypair
          </span>
        ) : (
          <span>Paste a devnet keypair · never leaves your browser</span>
        )}
      </div>
    </div>
  );
}
