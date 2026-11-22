import { Keypair } from "@solana/web3.js";
import KeypairInput from "@/components/UserKeypairField";

export default function CrankButtons({
  user,
  cranker,
  crankerStr,
  onCrankerChange,
  windowId,
  onOpen,
  onSettle,
  busy,
}: {
  user: Keypair | null;
  cranker: Keypair | null;
  crankerStr: string;
  onCrankerChange: (v: string) => void;
  windowId: bigint;
  onOpen: () => void;
  onSettle: () => void;
  busy: boolean;
}) {
  return (
    <div className="panel reveal" style={{ padding: 12 }}>
      <h2 style={{ margin: "0 0 8px 0" }}>Cranks (permissionless)</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button className="btn" onClick={onOpen} disabled={busy || !user}>
          [Open window {windowId.toString()}]
        </button>
        <button className="btn" onClick={onSettle} disabled={busy || !cranker}>
          [Settle window]
        </button>
      </div>
      <span className="muted num" style={{ fontSize: 11, display: "block", marginTop: 6 }}>
        Open is anyone-can-poke. Settle needs the cranker (admin) keypair below — it posts the
        Pyth CLOSE update and calls `settle_window` atomically.
      </span>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 10 }}>
        <KeypairInput
          id="cranker"
          label="Cranker (admin) keypair"
          value={crankerStr}
          onChange={onCrankerChange}
          placeholder="[123, 45, ...] — 64 bytes"
        />
        {cranker && (
          <span className="up num" style={{ fontSize: 11 }}>
            ✓ cranker loaded ({cranker.publicKey.toBase58().slice(0, 8)}…)
          </span>
        )}
      </div>
    </div>
  );
}
