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
  const nextWindow = (windowId + 1n).toString();

  return (
    <div className="dev-body">
      <p className="mini">
        Opening and settling are permissionless. Both cranks post a Pyth price
        update in the same transaction, so an admin key is never required — it
        just needs a funded devnet keypair for the update.
      </p>

      <KeypairInput
        id="cranker"
        label="Cranker keypair (devnet)"
        value={crankerStr}
        onChange={onCrankerChange}
        placeholder="[12, 34, …] or base64 secret"
      />

      <div className="dev-actions">
        <button className="btn btn-sm" onClick={onOpen} disabled={busy || !cranker}>
          Open {nextWindow}
        </button>
        <button className="btn btn-sm" onClick={onSettle} disabled={busy || !cranker}>
          Settle {windowId.toString()}
        </button>
      </div>
      <p className="mini">
        User keypair loaded:{" "}
        {user ? (
          <span className="up">{user.publicKey.toBase58().slice(0, 6)}…</span>
        ) : (
          "no"
        )}
      </p>
    </div>
  );
}
