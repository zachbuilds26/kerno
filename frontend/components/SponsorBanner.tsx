import { ConfigInfo } from "@/lib/kerno";

// The gas-sponsorship promise, stated plainly. Sponsorship is client-side:
// the user signs, the Kerno sponsor key is the fee payer, so the user's
// wallet never needs SOL. (Config.gas_sponsor is an ops flag, not a gate
// on this path — don't surface it as UI copy.)
export default function SponsorBanner({ config }: { config: ConfigInfo | null }) {
  if (!config) return null;
  return (
    <div
      className="panel reveal"
      style={{ padding: 12, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}
    >
      <span className="badge open">GAS ON US</span>
      <span className="num" style={{ fontSize: 12 }}>
        You pay <strong>$0 SOL</strong>. Every trade you sign is fee-paid by the Kerno sponsor
        wallet — your wallet needs no SOL, ever.
      </span>
    </div>
  );
}
