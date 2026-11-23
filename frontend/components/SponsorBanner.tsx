import { Zap } from "lucide-react";

// The gas-sponsorship promise, stated plainly. Sponsorship is client-side:
// the user signs, the Kerno sponsor key is the fee payer, so the user's
// wallet never needs SOL. (Config.gas_sponsor is an ops flag, not a gate
// on this path — don't surface it as UI copy.)
export default function SponsorBanner() {
  return (
    <div className="sponsor-strip">
      <span className="sponsor-ico">
        <Zap size={14} strokeWidth={2.2} />
      </span>
      <div className="sponsor-copy">
        <b>Gas is on us.</b>
        <span>
          Every fill, sale and claim is fee-paid by the Kerno sponsor. Your
          wallet needs $0 SOL.
        </span>
      </div>
      <span className="badge open">$0 SOL</span>
    </div>
  );
}
